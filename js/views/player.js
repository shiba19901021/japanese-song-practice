// 卡拉 OK 式播放畫面＋練習控制

import { getSong, getLines, getVersions } from '../store.js';
import { getSettings, setSetting } from '../settings.js';
import { loadYouTubeApi, parseVideoId, ERROR_TEXT } from '../youtube.js';
import { rubyToHtml } from '../ruby.js';
import { esc, formatTime } from '../util.js';
import { queueFor, stepQueue, playRandomNext, clearQueue, takeAutoplay, refreshQueue } from '../queue.js';

const RATES = [0.5, 0.75, 1, 1.25];

// 原曲／伴奏切換時，要帶到另一個版本的播放狀態
let carry = null;
// 播放速度只在這次瀏覽有效（不寫進設定）
let sessionRate = 1;

export function renderPlayer(root, songId) {
  const song = getSong(songId);
  if (!song) { root.innerHTML = '<p class="empty">找不到這首歌。<a href="#/">回列表</a></p>'; return; }
  const lines = getLines(songId);
  const versions = getVersions(song);
  const videoId = parseVideoId(song.youtube_url);
  const st = getSettings();
  const incoming = carry && carry.groupId === song.group_id ? carry : null;
  const autoStart = takeAutoplay();
  const queue = queueFor(songId);
  carry = null;

  root.innerHTML = `
    <div class="page-head">
      <h2>${esc(song.title)} <small>${esc(song.artist || '')}</small></h2>
      <div class="actions">
        ${versions.length > 1 ? `<span class="version-switch">${versions.map((v) => `
          <button class="btn ${v.song_id === songId ? 'primary' : ''}" data-version="${esc(v.song_id)}">${esc(v.version_label || '未命名版本')}</button>`).join('')}</span>` : ''}
        <a class="btn" href="#/tap/${esc(song.song_id)}">打點</a>
        <a class="btn" href="#/edit/${esc(song.song_id)}">編輯</a>
        <a class="btn" href="#/">回列表</a>
      </div>
    </div>

    ${queue ? `
    <div class="queue-bar">
      <span class="ms">queue_music</span><span>播放清單：<b>${esc(queue.name)}</b>（${queue.pos + 1}／${queue.ids.length}${queue.random ? '，隨機' : ''}）</span>
      <span class="spacer"></span>
      <button class="btn small" id="qPrev" ${queue.pos > 0 ? '' : 'disabled'}><span class="ms">skip_previous</span>上一首</button>
      <button class="btn small" id="qNext" ${queue.pos + 1 < queue.ids.length ? '' : 'disabled'}><span class="ms">skip_next</span>下一首</button>
      <button class="btn small" id="qStop" title="停止連續播放（這首歌繼續）"><span class="ms">close</span>結束清單</button>
    </div>` : ''}
    <div id="stage" class="stage">
      <div class="video-box">
        <div id="yt"></div>
        <div class="video-msg" hidden></div>
        <div class="side left">
          <button data-cmd="first" title="回第一句（↓）"><span class="ms">first_page</span><span class="lbl">第一句</span></button>
          <button data-cmd="prev" title="上一句（←）"><span class="ms">skip_previous</span><span class="lbl">上一句</span></button>
          <button data-cmd="replay" title="重播這句（↑）"><span class="ms">replay</span><span class="lbl">重播這句</span></button>
        </div>
        <div class="side right">
          <button data-cmd="next" title="下一句（→）"><span class="ms">skip_next</span><span class="lbl">下一句</span></button>
          <button data-cmd="nextSong" title="下一首（有播放清單就照清單，沒有就隨機）"><span class="ms">queue_play_next</span><span class="lbl">下一首</span></button>
          <button data-cmd="loop" title="單句循環"><span class="ms">repeat_one</span><span class="lbl">單句循環</span></button>
          <button data-cmd="fs" title="全螢幕"><span class="ms">fullscreen</span><span class="lbl">全螢幕</span></button>
        </div>
        <div class="fs-bar">
          <button class="btn small" data-cmd="fs"><span class="ms">close</span>退出全螢幕</button>
          <span class="fs-title">${esc(song.title)}</span><span class="fs-artist">${esc(song.artist || '')}</span>
          ${song.version_label ? `<span class="tag">${esc(song.version_label)}</span>` : ''}
        </div>
      </div>
      <div class="lyric-panel">
        <div class="slot s0"><div class="zh"></div><div class="jp"></div><div class="line-progress"><i></i></div></div>
        <div class="slot s1"><div class="zh"></div><div class="jp"></div><div class="line-progress"><i></i></div></div>
      </div>
    </div>

    <div class="card practice-bar">
      <label title="沒有播放清單時，這首歌播完要做什麼">播完 <select data-set="endAction"><option value="next">隨機播下一首</option><option value="stop">停止</option><option value="restart">這首從頭再播</option></select></label>
      <label>速度 <select id="rate">${RATES.map((r) => `<option value="${r}">${r} 倍</option>`).join('')}</select></label>
      <span class="ab">
        A–B 循環：
        <button class="btn small" id="setA">A 點＝現在</button>
        <button class="btn small" id="setB">B 點＝現在</button>
        <button class="btn small" id="pickLines">選兩句</button>
        <button class="btn small" id="clearAB">取消</button>
        <span id="abInfo" class="hint"></span>
      </span>
      <span class="hint keys">快捷鍵：空白鍵 播放／暫停、← → 上下句、↑ 重播這句、↓ 回第一句</span>
    </div>

    <details class="card settings-box">
      <summary>顯示設定</summary>
      <div class="settings-row">
        <label><input type="checkbox" data-set="showZh"> 中文</label>
        <label><input type="checkbox" data-set="showJp"> 日文</label>
        <label><input type="checkbox" data-set="showFurigana"> 振假名</label>
        <label><input type="checkbox" data-set="showNext"> 下一句預覽</label>
        <label>下一句樣式
          <select data-set="nextStyle"><option value="dim">淡一點</option><option value="same">同樣清楚</option></select>
        </label>
      </div>
      <div class="settings-row">
        <label>提前顯示 <input type="range" min="0" max="1" step="0.1" data-set="leadSec"> <output data-out="leadSec"></output> 秒</label>
        <label>字體大小 <input type="range" min="0.7" max="1.8" step="0.1" data-set="fontScale"> <output data-out="fontScale"></output></label>

      </div>
    </details>

    <div class="card">
      <h3>完整歌詞 <small class="hint" id="listHint">點一句跳到那裡</small></h3>
      ${lines.length ? `<ol class="lyric-list">${lines.map((l, i) => `
        <li data-i="${i}" class="${l.start_sec == null ? 'untimed' : ''}">
          <span class="t">${l.start_sec == null ? '—' : formatTime(l.start_sec)}</span>
          <span class="txt"><span class="jp">${rubyToHtml(l.jp_ruby)}</span><span class="zh">${esc(l.zh || '')}</span></span>
        </li>`).join('')}</ol>` : '<p class="empty">這首歌還沒有歌詞。到「編輯」加入。</p>'}
    </div>
  `;

  const page = root;
  const stage = root.querySelector('#stage');
  const listEl = root.querySelector('.lyric-list');
  // KTV 式兩行：第 1、3、5… 句固定在上面那行，第 2、4、6… 句固定在下面那行，輪流換
  const slotEls = [...stage.querySelectorAll('.lyric-panel .slot')];
  const msgEl = stage.querySelector('.video-msg');
  const loopBtn = stage.querySelector('[data-cmd="loop"]');
  const fsBtn = stage.querySelector('.side [data-cmd="fs"]');
  let progEl = null;
  const abInfo = root.querySelector('#abInfo');
  const rateSel = root.querySelector('#rate');

  // ---------- 顯示設定 ----------
  let lastShown = null, lastListIdx = null;
  function applySettings() {
    page.classList.toggle('hide-zh', !st.showZh);
    page.classList.toggle('hide-jp', !st.showJp);
    page.classList.toggle('hide-rt', !st.showFurigana);
    page.classList.toggle('hide-next', !st.showNext);
    page.classList.toggle('next-same', st.nextStyle === 'same');
    stage.style.setProperty('--lyric-scale', st.fontScale);
    requestAnimationFrame(() => { try { refitAll(); } catch { /* 第一次套用設定時還沒初始化 */ } });
    root.querySelectorAll('[data-out]').forEach((o) => { o.textContent = Number(st[o.dataset.out]).toFixed(1); });
  }
  root.querySelectorAll('[data-set]').forEach((el) => {
    const k = el.dataset.set;
    if (el.type === 'checkbox') el.checked = !!st[k]; else el.value = st[k];
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      setSetting(k, v); applySettings(); lastShown = null;
    });
  });
  applySettings();

  // ---------- 時間計算 ----------
  const timed = lines.map((l, i) => ({ i, t: l.start_sec })).filter((x) => x.t != null).sort((a, b) => a.t - b.t);
  const clipStart = song.clip_start_sec ?? 0;
  let duration = null;
  const clipEnd = () => song.clip_end_sec ?? duration ?? Infinity;

  function endOf(i) {
    const l = lines[i];
    if (l.end_sec != null) return l.end_sec;
    const k = timed.findIndex((x) => x.i === i);
    return k >= 0 && k + 1 < timed.length ? timed[k + 1].t : clipEnd();
  }
  /** 最後一個已經開始的句子；沒有回傳 -1 */
  function startedAt(t) {
    let found = -1;
    for (const x of timed) { if (x.t <= t) found = x.i; else break; }
    return found;
  }
  function upcomingAt(t) { const x = timed.find((y) => y.t > t); return x ? x.i : -1; }

  // ---------- 循環狀態 ----------
  let loopIdx = null;          // 單句循環的句子
  let ab = null;               // A–B 循環 { a, b }（秒）
  let pendingA = null;         // 已設 A 點、還沒設 B 點
  let picking = null;          // 「選兩句」模式：null／'first'／{ first: i }

  function updateLoopUi() {
    loopBtn.classList.toggle('active', loopIdx != null);
    if (ab) abInfo.textContent = `循環中：${formatTime(ab.a)} → ${formatTime(ab.b)}`;
    else if (pendingA != null) abInfo.textContent = `A 點 ${formatTime(pendingA)}，請設 B 點`;
    else if (picking === 'first') abInfo.textContent = '請在下面的歌詞列表點第一句';
    else if (picking) abInfo.textContent = '請點最後一句';
    else abInfo.textContent = '';
    root.querySelector('#listHint').textContent = picking ? '選擇 A–B 循環的範圍' : '點一句跳到那裡';
    listEl?.classList.toggle('picking', !!picking);
    listEl?.querySelectorAll('li').forEach((li) => {
      const l = lines[li.dataset.i];
      li.classList.toggle('in-ab', !!ab && l.start_sec != null && l.start_sec >= ab.a - 0.01 && l.start_sec < ab.b);
    });
  }
  function setAB(a, b) {
    if (a == null || b == null) return;
    if (b < a) [a, b] = [b, a];
    if (b - a < 0.3) { abInfo.textContent = 'A、B 兩點太近了'; return; }
    ab = { a, b }; loopIdx = null; pendingA = null; picking = null;
    updateLoopUi();
  }
  function clearLoops() { ab = null; pendingA = null; picking = null; loopIdx = null; updateLoopUi(); }

  // ---------- 播放器 ----------
  let player = null, ready = false, raf = 0, prevT = null, destroyed = false;

  if (!videoId) showMsg('這首歌還沒有正確的 YouTube 網址，請到「編輯」填入。');
  else loadYouTubeApi().then((YT) => {
    if (destroyed) return;
    player = new YT.Player(stage.querySelector('#yt'), {
      videoId,
      playerVars: { start: Math.floor(clipStart), fs: 0, playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => {
          ready = true;
          player.setPlaybackRate(sessionRate);
          if (incoming) resumeFrom(incoming);
          else if (autoStart) { player.seekTo(clipStart, true); player.playVideo(); }
          else if (clipStart % 1) player.cueVideoById({ videoId, startSeconds: clipStart });
          raf = requestAnimationFrame(tick);
        },
        // 影片本身播完（沒有設結束時間的歌）
        onStateChange: (e) => { if (e.data === 0) onSongEnd(); },
        onPlaybackRateChange: (e) => { sessionRate = e.data; rateSel.value = String(e.data); },
        onError: (e) => showMsg((ERROR_TEXT[e.data] || '影片無法播放') + `（錯誤代碼 ${e.data}）`),
      },
    });
  });
  rateSel.value = String(sessionRate);
  rateSel.addEventListener('change', () => {
    sessionRate = Number(rateSel.value);
    if (ready) player.setPlaybackRate(sessionRate);
  });

  // ---------- 播完一首：清單的下一首／隨機下一首／停止／從頭 ----------
  let ending = false;
  async function onSongEnd() {
    if (ending) return;
    ending = true;
    let q = queueFor(songId);
    if (q) {
      player.pauseVideo();
      q = await refreshQueue(); // 先看看清單有沒有被（例如用手機）加歌
      if (destroyed) return;
      if (stepQueue(+1, song.version_label)) return;
      clearQueue();
      root.querySelector('.queue-bar')?.remove();
      showMsg('播放清單播完了');
    } else if (st.endAction === 'next') {
      player.pauseVideo();
      if (playRandomNext(songId, song.version_label)) return;
    }
    ending = false;
    player.seekTo(clipStart, true);
    if (st.endAction !== 'restart' || q) player.pauseVideo();
  }
  root.querySelector('#qPrev')?.addEventListener('click', () => stepQueue(-1, song.version_label));
  root.querySelector('#qNext')?.addEventListener('click', async () => { await refreshQueue(); stepQueue(+1, song.version_label); });
  root.querySelector('#qStop')?.addEventListener('click', () => { clearQueue(); root.querySelector('.queue-bar')?.remove(); });

  function showMsg(text) { msgEl.textContent = text; msgEl.hidden = false; }

  function tick() {
    if (destroyed) return;
    raf = requestAnimationFrame(tick);
    if (!ready || !player.getCurrentTime) return;
    const t = player.getCurrentTime();
    if (!duration) { const d = player.getDuration(); if (d > 0) duration = d; }
    const lead = Number(st.leadSec) || 0;
    const playing = player.getPlayerState() === 1;

    // 單句循環／A–B 循環
    if (playing && loopIdx != null && t >= endOf(loopIdx)) { seekTo(lines[loopIdx].start_sec); prevT = null; return; }
    if (playing && ab && (t >= ab.b || t < ab.a - 1)) { seekTo(ab.a); prevT = null; return; }

    // 播到結束時間
    const ce = clipEnd();
    if (prevT != null && prevT < ce && t >= ce && t - prevT < 1.5) { prevT = null; onSongEnd(); return; }
    prevT = t;

    // 目前這句與下一句
    const tl = t + lead;
    const s = startedAt(tl);
    const cur = s >= 0 && tl < endOf(s) ? s : -1;
    let nxt;
    if (cur >= 0) { const k = timed.findIndex((x) => x.i === cur); nxt = k + 1 < timed.length ? timed[k + 1].i : -1; }
    else nxt = upcomingAt(tl);

    // 這一句的播放進度（從這句開始到這句結束），不是逐字
    if (progEl) {
      const p = cur >= 0 ? Math.min(1, Math.max(0, (tl - lines[cur].start_sec) / Math.max(0.1, endOf(cur) - lines[cur].start_sec))) : 0;
      progEl.style.width = (p * 100).toFixed(1) + '%';
    }
    const key = cur + ',' + nxt;
    if (key !== lastShown) { lastShown = key; showSlots(cur, nxt); }
    const listIdx = cur >= 0 ? cur : s;
    if (listIdx !== lastListIdx) { lastListIdx = listIdx; highlightList(listIdx, cur >= 0); }
  }

  /** 依照句子在時間軸上的順序決定放上面或下面：目前這句亮，另一行放下一句 */
  function showSlots(cur, nxt) {
    const anchor = cur >= 0 ? cur : nxt;
    const k = timed.findIndex((x) => x.i === anchor);
    const other = k >= 0 && k + 1 < timed.length ? timed[k + 1].i : -1;
    const top = k % 2 === 0 ? anchor : other;
    const bottom = k % 2 === 0 ? other : anchor;
    [top, bottom].forEach((i, n) => {
      const el = slotEls[n];
      fill(el, k < 0 ? -1 : i);
      el.classList.toggle('active', cur >= 0 && i === cur);
      el.classList.toggle('upcoming', !(cur >= 0 && i === cur));
      el.classList.toggle('anchor', i === anchor);
    });
    progEl = cur >= 0 ? slotEls[k % 2 === 0 ? 0 : 1].querySelector('.line-progress i') : null;
    slotEls.forEach((el) => { const p = el.querySelector('.line-progress i'); if (p !== progEl) p.style.width = '0%'; });
  }

  function fill(el, i) {
    const l = lines[i];
    el.querySelector('.zh').innerHTML = `<span class="fit">${l ? esc(l.zh || '') : ''}</span>`;
    el.querySelector('.jp').innerHTML = `<span class="fit">${l ? rubyToHtml(l.jp_ruby) : ''}</span>`;
    el.classList.toggle('empty-line', !l);
    fitSlot(el);
  }

  /** 每行的高度固定（中文 1 行、歌詞 2 行），太長的句子把字縮小塞進去，畫面才不會跳 */
  function fitSlot(el) {
    el.querySelectorAll('.zh, .jp').forEach((box) => {
      const inner = box.firstElementChild;
      if (!inner) return;
      inner.style.fontSize = '';
      if (!box.clientHeight) return; // 被隱藏（例如關掉中文）
      let k = 1;
      while (inner.offsetHeight > box.clientHeight + 1 && k > 0.55) {
        k -= 0.05;
        inner.style.fontSize = k + 'em';
      }
    });
  }
  const refitAll = () => slotEls.forEach(fitSlot);
  let lastPanelW = 0;
  const panelObs = new ResizeObserver((ents) => {
    const w = Math.round(ents[0].contentRect.width);
    if (w !== lastPanelW) { lastPanelW = w; refitAll(); }
  });
  panelObs.observe(stage.querySelector('.lyric-panel'));

  function highlightList(i, active) {
    if (!listEl) return;
    listEl.querySelectorAll('li.on, li.passed').forEach((li) => li.classList.remove('on', 'passed'));
    const li = listEl.children[i];
    if (!li) return;
    li.classList.add(active ? 'on' : 'passed');
    const top = li.offsetTop - listEl.offsetTop - listEl.clientHeight / 2 + li.clientHeight / 2;
    listEl.scrollTo({ top, behavior: 'smooth' });
  }

  // ---------- 操作 ----------
  function baseIdx() {
    if (!ready) return -1;
    return startedAt(player.getCurrentTime() + (Number(st.leadSec) || 0));
  }
  function seekTo(t) {
    if (!ready || t == null) return;
    player.seekTo(t, true);
    if (player.getPlayerState() !== 1) player.playVideo();
  }
  function stepTimed(fromIdx, dir) {
    const k = timed.findIndex((x) => x.i === fromIdx);
    if (k < 0) return timed[0]?.i;
    return timed[Math.min(timed.length - 1, Math.max(0, k + dir))].i;
  }
  function go(i) {
    if (i == null || lines[i]?.start_sec == null) return;
    if (loopIdx != null) loopIdx = i;
    if (ab) { ab = null; updateLoopUi(); }
    seekTo(lines[i].start_sec);
  }
  function togglePlay() {
    if (!ready) return;
    if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
  }
  const commands = {
    first: () => go(timed[0]?.i),
    prev: () => go(stepTimed(baseIdx(), -1)),
    next: () => go(baseIdx() < 0 ? timed[0]?.i : stepTimed(baseIdx(), +1)),
    replay: () => go(baseIdx() < 0 ? timed[0]?.i : baseIdx()),
    loop: () => {
      if (loopIdx != null) loopIdx = null;
      else { const b = baseIdx(); loopIdx = b >= 0 ? b : timed[0]?.i ?? null; ab = null; pendingA = null; picking = null; }
      updateLoopUi();
    },
    fs: () => toggleFullscreen(),
    nextSong: async () => {
      if (queueFor(songId)) {
        await refreshQueue(); // 先看看清單有沒有被（例如用手機）加歌
        if (stepQueue(+1, song.version_label)) return;
      }
      playRandomNext(songId, song.version_label);
    },
  };
  stage.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => commands[b.dataset.cmd]()));

  listEl?.addEventListener('click', (e) => {
    const li = e.target.closest('li'); if (!li) return;
    const i = Number(li.dataset.i);
    if (lines[i].start_sec == null) return;
    if (picking === 'first') { picking = { first: i }; updateLoopUi(); return; }
    if (picking) {
      const a = Math.min(picking.first, i), b = Math.max(picking.first, i);
      setAB(lines[a].start_sec, endOf(b));
      seekTo(lines[a].start_sec);
      return;
    }
    go(i);
  });

  root.querySelector('#setA').addEventListener('click', () => {
    if (!ready) return;
    ab = null; picking = null; loopIdx = null; pendingA = player.getCurrentTime(); updateLoopUi();
  });
  root.querySelector('#setB').addEventListener('click', () => {
    if (!ready) return;
    if (pendingA == null) { abInfo.textContent = '請先設 A 點'; return; }
    setAB(pendingA, player.getCurrentTime());
    seekTo(ab?.a);
  });
  root.querySelector('#pickLines').addEventListener('click', () => {
    ab = null; pendingA = null; loopIdx = null; picking = 'first'; updateLoopUi();
  });
  root.querySelector('#clearAB').addEventListener('click', clearLoops);

  // ---------- 鍵盤快捷鍵 ----------
  function onKey(e) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const map = { Space: togglePlay, ArrowLeft: commands.prev, ArrowRight: commands.next, ArrowUp: commands.replay, ArrowDown: commands.first };
    const fn = map[e.code];
    if (!fn) return;
    e.preventDefault();
    fn();
  }
  document.addEventListener('keydown', onKey);

  // ---------- 原曲／伴奏切換 ----------
  root.querySelectorAll('[data-version]').forEach((b) => b.addEventListener('click', () => {
    const target = b.dataset.version;
    if (target === songId) return;
    const t = ready ? player.getCurrentTime() : null;
    const base = ready ? baseIdx() : -1;
    // 把時間點換成「第幾句＋句內偏移」，另一版用自己的時間碼還原
    const pos = (x) => {
      if (x == null) return null;
      const i = startedAt(x);
      return i >= 0 ? { lineNo: i + 1, offset: x - lines[i].start_sec } : null;
    };
    carry = {
      groupId: song.group_id,
      lineNo: base >= 0 ? base + 1 : null,
      playing: ready && player.getPlayerState() === 1,
      loopLineNo: loopIdx != null ? loopIdx + 1 : null,
      abPos: ab ? { a: pos(ab.a), b: pos(ab.b) } : null,
    };
    location.hash = '#/play/' + target;
  }));

  function resumeFrom(c) {
    const lineAt = (no) => lines[Math.min(lines.length, Math.max(1, no)) - 1]; // 句數不同就跳到最接近的句子
    const timeOf = (p) => {
      if (!p) return null;
      const l = lineAt(p.lineNo);
      return l?.start_sec != null ? l.start_sec + p.offset : null;
    };
    if (c.loopLineNo != null && lines.length) {
      const idx = lines.indexOf(lineAt(c.loopLineNo));
      if (lines[idx]?.start_sec != null) loopIdx = idx;
    }
    if (c.abPos) setAB(timeOf(c.abPos.a), timeOf(c.abPos.b));
    updateLoopUi();
    const start = c.lineNo != null ? lineAt(c.lineNo)?.start_sec : null;
    player.seekTo(start ?? clipStart, true);
    if (c.playing) player.playVideo(); else player.pauseVideo();
  }

  // ---------- 自訂全螢幕 ----------
  const canFs = !!(stage.requestFullscreen || stage.webkitRequestFullscreen);
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  function toggleFullscreen() {
    if (fsElement() || stage.classList.contains('pseudo-fs')) {
      if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      stage.classList.remove('pseudo-fs'); document.body.classList.remove('no-scroll');
      syncFs();
    } else if (canFs) {
      const r = (stage.requestFullscreen || stage.webkitRequestFullscreen).call(stage);
      if (r && r.catch) r.catch(pseudoFs); // 瀏覽器拒絕時改用「填滿畫面」
    } else {
      pseudoFs(); // iPhone 等不支援全螢幕 API 的瀏覽器：改用「填滿畫面」
    }
  }
  function pseudoFs() {
    stage.classList.add('pseudo-fs'); document.body.classList.add('no-scroll');
    syncFs();
  }
  function syncFs() {
    const on = fsElement() === stage || stage.classList.contains('pseudo-fs');
    stage.classList.toggle('is-fs', on);
    fsBtn.innerHTML = on ? '<span class="ms">fullscreen_exit</span><span class="lbl">縮小</span>' : '<span class="ms">fullscreen</span><span class="lbl">全螢幕</span>';
    fsBtn.title = on ? '縮小全螢幕' : '全螢幕';
  }
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);

  // 離開這個畫面時清理
  return () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    panelObs.disconnect();
    document.removeEventListener('fullscreenchange', syncFs);
    document.removeEventListener('webkitfullscreenchange', syncFs);
    document.body.classList.remove('no-scroll');
    if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    try { player && player.destroy(); } catch { /* 忽略 */ }
  };
}
