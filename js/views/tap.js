// 時間軸打點編輯器
//   Enter：記下「目前要打的句子」的開始時間，並跳到下一句
//   Backspace：回到上一句重打（影片倒回那句前 2 秒）
//   空白鍵：播放／暫停
// 只修改時間碼，不動歌詞文字。

import { getSong, getLines, saveTimes, getVersions, snapshot } from '../store.js';
import { runWrite } from '../ui.js';
import { loadYouTubeApi, parseVideoId, ERROR_TEXT } from '../youtube.js';
import { rubyToHtml } from '../ruby.js';
import { esc, formatTime, parseTime } from '../util.js';

const REWIND_SEC = 2;

export function renderTap(root, songId) {
  const song = getSong(songId);
  if (!song) { root.innerHTML = '<p class="empty">找不到這首歌。<a href="#/">回列表</a></p>'; return; }
  const lines = getLines(songId);
  const times = lines.map((l) => ({ start_sec: l.start_sec, end_sec: l.end_sec }));
  const videoId = parseVideoId(song.youtube_url);
  const versionNote = getVersions(song).length > 1 ? `<span class="tag">${esc(song.version_label || '')}</span>` : '';
  let pointer = Math.max(0, times.findIndex((t) => t.start_sec == null));
  if (times.every((t) => t.start_sec != null)) pointer = 0;
  let dirty = false;
  let expect = snapshot([songId]); // 開啟時的修改時間，存檔時用來偵測別人是否改過

  root.innerHTML = `
    <div class="page-head">
      <h2>打點：${esc(song.title)} ${versionNote}</h2>
      <div class="actions">
        <a class="btn" href="#/edit/${esc(songId)}">回編輯</a>
        <a class="btn" href="#/play/${esc(songId)}">到播放畫面</a>
      </div>
    </div>
    ${!lines.length ? '<p class="empty">這首歌還沒有歌詞，請先到「編輯」加入歌詞。</p>' : ''}
    <div class="tap-layout">
      <div class="tap-video">
        <div class="video-box"><div id="yt"></div><div class="video-msg" hidden></div></div>
        <div class="tap-clock"><b id="nowT">0:00.0</b><span>目前影片時間</span></div>
        <div class="tap-controls">
          <button class="btn" id="fromStart"><span class="ms">first_page</span>從這首歌開頭</button>
          <button class="btn primary big" id="playBtn"><span class="ms">play_arrow</span>播放／暫停</button>
          <label>速度 <select id="rate">
            <option value="0.5">0.5 倍</option><option value="0.75">0.75 倍</option><option value="1" selected>1 倍</option>
          </select></label>
        </div>
        <div class="card keys-help">
          <h3><span class="ms">keyboard</span>打點鍵盤指引</h3>
          <div class="key-row"><kbd>Enter</kbd><span>記下目前這句的開始時間，跳到下一句</span></div>
          <div class="key-row"><kbd>Backspace</kbd><span>回到上一句重打（影片倒回 ${REWIND_SEC} 秒前）</span></div>
          <div class="key-row"><kbd>空白鍵</kbd><span>播放／暫停</span></div>
          <div class="hint">點句子可以選擇要從哪一句開始打；按 ▶ 試聽；±0.1 秒微調。</div>
        </div>
      </div>
      <div>
        <div class="card tap-progress" id="tapProgress"></div>
        <div class="tap-list-wrap">
          <ol class="tap-list" id="tapList"></ol>
        </div>
      </div>
    </div>
    <div class="save-bar"><span id="msg" class="hint"></span><button class="btn primary" id="saveBtn">儲存時間軸</button></div>
  `;

  const listEl = root.querySelector('#tapList');
  const progressEl = root.querySelector('#tapProgress');
  const msg = root.querySelector('#msg');
  const setDirty = (v) => { dirty = v; msg.textContent = v ? '有未儲存的變更' : ''; msg.classList.remove('error'); };

  function drawList() {
    listEl.innerHTML = lines.map((l, i) => {
      const t = times[i].start_sec;
      const prev = i > 0 ? times[i - 1].start_sec : null;
      const bad = t != null && prev != null && t < prev;
      return `
      <li data-i="${i}" class="${i === pointer ? 'pointer' : ''} ${bad ? 'bad' : ''}">
        <span class="pointer-tag tag"><span class="ms">star</span>下一個要打點的句子（按 Enter）</span>
        <div class="head">
          <span class="mark">#${String(i + 1).padStart(2, '0')}</span>
          ${t != null ? '<span class="tag mint">已打點</span>' : '<span class="tag muted">待打點</span>'}
          <input class="t" value="${esc(formatTime(t, 2))}" size="8" title="${bad ? '比上一句還早，請檢查' : '可以直接輸入時間'}">
          <span class="nudge">
            <button class="btn small" data-act="minus" title="提早 0.1 秒">−0.1</button>
            <button class="btn small" data-act="plus" title="延後 0.1 秒">+0.1</button>
          </span>
          <span class="spacer"></span>
          <button class="btn small" data-act="listen" title="跳到這裡試聽" ${t == null ? 'disabled' : ''}><span class="ms">play_arrow</span>試聽</button>
        </div>
        <span class="jp">${rubyToHtml(l.jp_ruby)}</span>
        ${l.zh ? `<span class="zh">${esc(l.zh)}</span>` : ''}
      </li>`;
    }).join('');
    const done = times.filter((x) => x.start_sec != null).length;
    const pct = lines.length ? Math.round(done / lines.length * 100) : 0;
    progressEl.innerHTML = `<span>打點進度：<b>${done} / ${lines.length}</b> 句</span><span class="hint">${pct}%</span><div class="bar"><i style="width:${pct}%"></i></div>`;
  }
  drawList();

  function scrollToPointer() {
    // 讓「要打的這句」排在第 3 列，上面留剛打完的兩句，方便檢查有沒有對準
    const first = listEl.children[Math.max(0, pointer - 2)];
    if (!first) return;
    const wrap = listEl.parentElement;
    const top = wrap.scrollTop + first.getBoundingClientRect().top - wrap.getBoundingClientRect().top;
    wrap.scrollTo({ top, behavior: 'smooth' });
  }
  scrollToPointer();

  listEl.addEventListener('click', (e) => {
    const li = e.target.closest('li'); if (!li) return;
    const i = Number(li.dataset.i);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'minus' || act === 'plus') {
      if (times[i].start_sec == null) return;
      times[i].start_sec = Math.max(0, Math.round((times[i].start_sec + (act === 'plus' ? 0.1 : -0.1)) * 100) / 100);
      setDirty(true); drawList();
      seek(times[i].start_sec);
      return;
    }
    if (act === 'listen') { seek(times[i].start_sec); return; }
    if (e.target.tagName === 'INPUT') return;
    pointer = i; drawList();
  });
  listEl.addEventListener('change', (e) => {
    if (!e.target.matches('input.t')) return;
    const i = Number(e.target.closest('li').dataset.i);
    const v = parseTime(e.target.value);
    if (Number.isNaN(v)) { e.target.classList.add('invalid'); return; }
    times[i].start_sec = v; setDirty(true); drawList();
  });

  // ---------- 播放器 ----------
  let player = null, ready = false, raf = 0, destroyed = false;
  const msgEl = root.querySelector('.video-msg');
  if (!videoId) { msgEl.textContent = '這首歌還沒有正確的 YouTube 網址，請先到「編輯」填入。'; msgEl.hidden = false; }
  else loadYouTubeApi().then((YT) => {
    if (destroyed) return;
    player = new YT.Player(root.querySelector('#yt'), {
      videoId,
      playerVars: { start: Math.floor(song.clip_start_sec ?? 0), fs: 0, playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => { ready = true; raf = requestAnimationFrame(tick); },
        onError: (e) => { msgEl.textContent = (ERROR_TEXT[e.data] || '影片無法播放') + `（錯誤代碼 ${e.data}）`; msgEl.hidden = false; },
      },
    });
  });
  const nowEl = root.querySelector('#nowT');
  let lastPlaying = -2;
  function tick() {
    if (destroyed) return;
    raf = requestAnimationFrame(tick);
    const t = player.getCurrentTime();
    nowEl.textContent = formatTime(t);
    // 標出影片目前正在唱的句子
    let playing = -1;
    times.forEach((x, i) => { if (x.start_sec != null && x.start_sec <= t) playing = i; });
    if (playing !== lastPlaying) {
      listEl.querySelector('li.playing')?.classList.remove('playing');
      listEl.children[playing]?.classList.add('playing');
      lastPlaying = playing;
    }
  }
  function seek(t) {
    if (!ready || t == null) return;
    player.seekTo(t, true);
    if (player.getPlayerState() !== 1) player.playVideo();
  }
  function togglePlay() {
    if (!ready) return;
    if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
  }
  root.querySelector('#playBtn').addEventListener('click', togglePlay);
  root.querySelector('#fromStart').addEventListener('click', () => seek(song.clip_start_sec ?? 0));
  root.querySelector('#rate').addEventListener('change', (e) => { if (ready) player.setPlaybackRate(Number(e.target.value)); });

  // ---------- 鍵盤 ----------
  function onKey(e) {
    const inInput = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (inInput) { if (e.key === 'Enter') e.target.blur(); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!ready || pointer >= lines.length) return;
      times[pointer].start_sec = Math.round(player.getCurrentTime() * 100) / 100;
      pointer = Math.min(lines.length, pointer + 1);
      setDirty(true); drawList(); scrollToPointer();
      if (pointer >= lines.length) { msg.textContent = '最後一句也打完了，記得按「儲存時間軸」'; }
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      pointer = Math.max(0, Math.min(pointer, lines.length) - 1);
      const ref = times[pointer].start_sec ?? (pointer > 0 ? times[pointer - 1].start_sec : null);
      if (ref != null) seek(Math.max(0, ref - REWIND_SEC));
      drawList(); scrollToPointer();
    } else if (e.code === 'Space') {
      e.preventDefault(); togglePlay();
    }
  }
  document.addEventListener('keydown', onKey);

  root.querySelector('#saveBtn').addEventListener('click', async (e) => {
    const ok = await runWrite(e.currentTarget, msg, (force) => saveTimes(songId, times, { expect, force }));
    if (!ok) return;
    expect = snapshot([songId]);
    setDirty(false);
    msg.textContent = '已儲存';
  });
  const onUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onUnload);

  const cleanup = () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', onUnload);
    try { player && player.destroy(); } catch { /* 忽略 */ }
  };
  cleanup.isDirty = () => dirty;
  return cleanup;
}
