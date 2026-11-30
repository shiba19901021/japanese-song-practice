// 編輯畫面：歌曲資料、逐句文字、版本（原曲／伴奏）設定。打點在「打點」畫面。

import { getSong, getLines, saveSong, deleteSong, getVersions, copyAsVersion, setGroupSync, overwriteOthers, snapshot } from '../store.js';
import { parseVideoId, loadYouTubeApi, ERROR_TEXT } from '../youtube.js';
import { esc, parseTime, formatTime } from '../util.js';
import { parseRuby, serializeRuby } from '../ruby.js';
import { autoRuby } from '../furigana.js';
import { runWrite } from '../ui.js';

export function renderEdit(root, songId) {
  const song = songId ? getSong(songId) : null;
  if (songId && !song) { root.innerHTML = '<p class="empty">找不到這首歌。<a href="#/">回列表</a></p>'; return; }
  const original = songId ? getLines(songId) : [];
  const rows = original.map((l) => ({ ...l, _orig: l }));
  const versions = song ? getVersions(song) : [];
  const others = versions.filter((v) => v.song_id !== songId);
  const syncOn = song?.sync_text !== 'off';
  // 開啟時各版本的修改時間，存檔時用來偵測別人是否改過
  let expect = song ? snapshot(versions.map((v) => v.song_id)) : {};
  let dirty = false;
  let loopRange = null; // 邊聽邊改：正在重複播放的句子 { row, start, end }

  root.innerHTML = `
    <div class="page-head">
      <h2>${song ? '編輯歌曲' : '新增歌曲'} ${song?.version_label ? `<span class="tag">${esc(song.version_label)}</span>` : ''}</h2>
      <div class="actions">
        ${song ? `<a class="btn" href="#/tap/${esc(song.song_id)}">打點</a><a class="btn" href="#/play/${esc(song.song_id)}">到播放畫面</a>` : ''}
        <a class="btn" href="#/">回列表</a>
      </div>
    </div>
    ${song && !song.youtube_url ? '<p class="notice">這是新複製的版本，請先填入這個版本的 YouTube 影片網址，再按儲存。</p>' : ''}
    ${song?.updated_by ? `<p class="hint">最後修改：${esc(song.updated_by)}，${esc(new Date(song.updated_at).toLocaleString('zh-TW', { hour12: false }))}</p>` : ''}
    <form id="songForm" class="card form-grid" autocomplete="off">
      <label>曲名<input name="title" required value="${esc(song?.title)}"></label>
      <label>歌手<input name="artist" value="${esc(song?.artist)}"></label>
      <label class="wide">YouTube 影片網址<input name="youtube_url" required value="${esc(song?.youtube_url)}" placeholder="https://youtu.be/…"></label>
      <label>從幾分幾秒開始<input name="clip_start_sec" value="${esc(formatTime(song?.clip_start_sec))}" placeholder="例如 0:15，空白＝影片開頭"></label>
      <label>到幾分幾秒結束<input name="clip_end_sec" value="${esc(formatTime(song?.clip_end_sec))}" placeholder="例如 5:38，空白＝影片結尾"></label>
      <p class="hint wide">整場演唱會的影片，用這兩格設定這首歌的範圍。時間可以寫「5:38」或「338」，也可以帶小數。</p>
      ${versions.length > 1 ? `<label>版本名稱<input name="version_label" value="${esc(song.version_label)}" placeholder="例如 原曲、伴奏"></label>` : ''}
    </form>

    ${song ? `
    <div class="card">
      <h3>版本</h3>
      ${others.length ? `
        <p>這首歌還有：${others.map((o) => `<a href="#/edit/${esc(o.song_id)}">${esc(o.version_label || '未命名版本')}</a>`).join('、')}</p>
        <label class="check"><input type="checkbox" id="syncText" ${syncOn ? 'checked' : ''}> 歌詞、振假名、翻譯和備註與其他版本同步（時間碼各自設定）</label>
        <p class="hint" id="syncHint">${syncOn ? '儲存時，這一版的文字會自動更新到其他版本。' : '目前各版本各改各的，不會自動合併。'}</p>
        <button type="button" class="btn" id="overwriteOthers">以這一版的文字覆蓋其他版本</button>
      ` : '<p class="hint">只有一個版本。需要伴奏版時，按下面的按鈕複製一份，再填伴奏影片網址並打點。</p>'}
      <button type="button" class="btn" id="copyVersion">複製成伴奏版</button>
      <span class="hint" id="versionMsg"></span>
    </div>` : ''}

    <div class="card">
      <h3>歌詞（一句一列）</h3>
      <p class="hint">日文的振假名寫法：<code>今日{きょう}</code>（讀音套用到前面連續的漢字）、<code>東京|大学{だいがく}</code>（用 | 隔開）、<code>[本気]{マジ}</code>（中括號指定範圍）。時間碼建議用「打點」畫面處理。</p>
      <div class="row-tools">
        <button type="button" class="btn" id="autoRuby">自動標振假名</button>
        <span class="hint" id="autoMsg">只處理還沒確認的句子。第一次會下載約 18 MB 的字典，要等幾秒。</span>
      </div>
      <p class="hint">預覽欄裡的漢字可以直接點，修改讀音。自動標的讀音不一定對，請對照歌曲確認。</p>
      ${song && parseVideoId(song.youtube_url) ? `
      <div class="edit-player">
        <div class="video-box"><div id="yt"></div><div class="video-msg" hidden></div></div>
        <div class="edit-player-controls">
          <div><button type="button" class="btn" id="epPlay">▶ 播放／暫停</button></div>
          <label class="check"><input type="checkbox" id="epLoop" checked> 重複播放這一句</label>
          <label>速度 <select id="epRate">
            <option value="0.5">0.5 倍</option><option value="0.75">0.75 倍</option><option value="1" selected>1 倍</option>
          </select></label>
          <div class="hint" id="epNow">按每句右邊的 ♪ 開始聽那一句。</div>
        </div>
      </div>` : ''}
      <details class="paste-box">
        <summary>整段貼上日文（一行一句，會加在最後面）</summary>
        <textarea id="bulk" rows="6" placeholder="一行一句"></textarea>
        <button type="button" class="btn" id="bulkAdd">加入</button>
      </details>
      <table class="line-table">
        <thead><tr><th>#</th><th>開始時間</th><th>日文（振假名格式）</th><th>預覽（點漢字改讀音）</th><th>讀音</th><th>中文</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table>
      <button type="button" class="btn" id="addRow">＋ 新增一句</button>
    </div>

    <div class="save-bar">
      ${song ? '<button type="button" class="btn danger" id="deleteBtn">刪除這個版本</button>' : ''}
      <span class="spacer"></span>
      <span id="msg" class="hint"></span>
      <button class="btn primary" id="saveBtn">儲存</button>
    </div>
  `;

  const msg = root.querySelector('#msg');
  const setDirty = () => { dirty = true; msg.textContent = '有未儲存的變更'; msg.classList.remove('error'); };
  root.querySelector('#songForm').addEventListener('input', setDirty);

  const tbody = root.querySelector('#rows');
  const draw = () => {
    tbody.innerHTML = rows.map((r, i) => `
      <tr data-i="${i}">
        <td class="num">${i + 1}</td>
        <td><input class="t" data-k="start_sec" value="${esc(r._timeText ?? formatTime(r.start_sec, 2))}" size="8"></td>
        <td><input class="jp" data-k="jp_ruby" value="${esc(r.jp_ruby)}"></td>
        <td class="preview">${previewHtml(r.jp_ruby)}</td>
        <td class="status">${statusHtml(r)}</td>
        <td><input class="zh" data-k="zh" value="${esc(r.zh)}"></td>
        <td class="row-btns">
          ${song ? `<button type="button" class="btn small" data-act="listen" title="聽這一句" ${rowStart(r) == null ? 'disabled' : ''}>♪</button>` : ''}
          <button type="button" class="btn small" data-act="up" title="上移">↑</button>
          <button type="button" class="btn small" data-act="down" title="下移">↓</button>
          <button type="button" class="btn small" data-act="ins" title="在下面插入一句">＋</button>
          <button type="button" class="btn small danger" data-act="del" title="刪除這句">✕</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="7" class="empty">還沒有歌詞</td></tr>';
    if (loopRange) markListening();
  };
  draw();

  tbody.addEventListener('input', (e) => {
    const tr = e.target.closest('tr'); const k = e.target.dataset.k;
    if (!tr || !k) return;
    const r = rows[tr.dataset.i];
    if (k === 'start_sec') { r._timeText = e.target.value; e.target.classList.toggle('invalid', Number.isNaN(parseTime(e.target.value))); }
    else r[k] = e.target.value;
    if (k === 'jp_ruby') {
      r.reading_status = 'confirmed';
      tr.querySelector('.preview').innerHTML = previewHtml(r.jp_ruby);
      tr.querySelector('.status').innerHTML = statusHtml(r);
    }
    setDirty();
  });
  tbody.addEventListener('click', (e) => {
    const word = e.target.closest('[data-seg]');
    if (word) { editReading(Number(word.closest('tr').dataset.i), word); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'listen') { listen(Number(b.closest('tr').dataset.i)); return; }
    if (b.dataset.act === 'confirm') { rows[b.closest('tr').dataset.i].reading_status = 'confirmed'; setDirty(); draw(); return; }
    const i = Number(b.closest('tr').dataset.i);
    if (b.dataset.act === 'del') rows.splice(i, 1);
    if (b.dataset.act === 'ins') rows.splice(i + 1, 0, newRow(''));
    if (b.dataset.act === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
    if (b.dataset.act === 'down' && i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]];
    setDirty(); draw();
  });
  root.querySelector('#addRow').addEventListener('click', () => { rows.push(newRow('')); setDirty(); draw(); });
  root.querySelector('#bulkAdd').addEventListener('click', () => {
    const ta = root.querySelector('#bulk');
    const added = ta.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    added.forEach((s) => rows.push(newRow(s, null))); // 貼上的句子還沒標讀音，自動標記會處理
    ta.value = '';
    if (added.length) { setDirty(); draw(); }
  });

  // ---------- 邊聽邊改：播放某一句，可重複 ----------
  let player = null, ytReady = false, raf = 0, destroyed = false;
  if (root.querySelector('#yt')) {
    loadYouTubeApi().then((YT) => {
      if (destroyed) return;
      player = new YT.Player(root.querySelector('#yt'), {
        videoId: parseVideoId(song.youtube_url),
        playerVars: { start: Math.floor(song.clip_start_sec ?? 0), fs: 0, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => { ytReady = true; raf = requestAnimationFrame(tick); },
          onError: (e) => { const m = root.querySelector('.video-msg'); m.textContent = (ERROR_TEXT[e.data] || '影片無法播放') + `（錯誤代碼 ${e.data}）`; m.hidden = false; },
        },
      });
    });
    root.querySelector('#epPlay').addEventListener('click', () => {
      if (!ytReady) return;
      if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
    });
    root.querySelector('#epRate').addEventListener('change', (e) => { if (ytReady) player.setPlaybackRate(Number(e.target.value)); });
  }
  function tick() {
    if (destroyed) return;
    raf = requestAnimationFrame(tick);
    if (!loopRange || loopRange.end == null || !root.querySelector('#epLoop').checked) return;
    if (player.getCurrentTime() >= loopRange.end) player.seekTo(loopRange.start, true);
  }
  /** 這一句的播放範圍：從這句開始，到下一句（時間比它晚的）開始；最後一句到 end_sec 或歌曲結尾 */
  function rangeOf(i) {
    const start = rowStart(rows[i]);
    if (start == null) return null;
    let end = null;
    for (let j = i + 1; j < rows.length; j++) { const t = rowStart(rows[j]); if (t != null && t > start) { end = t; break; } }
    if (end == null) end = rows[i].end_sec ?? song.clip_end_sec ?? null;
    return { row: rows[i], start, end };
  }
  function listen(i) {
    if (!ytReady) return;
    loopRange = rangeOf(i);
    if (!loopRange) return;
    player.seekTo(loopRange.start, true);
    player.playVideo();
    markListening();
  }
  function markListening() {
    const i = loopRange ? rows.indexOf(loopRange.row) : -1;
    tbody.querySelectorAll('tr.listening').forEach((tr) => tr.classList.remove('listening'));
    if (i >= 0) tbody.children[i]?.classList.add('listening');
    const now = root.querySelector('#epNow');
    if (now) now.textContent = i >= 0 ? `正在聽：第 ${i + 1} 句` : '按每句右邊的 ♪ 開始聽那一句。';
  }

  // ---------- 振假名 ----------
  /** 點預覽裡的漢字詞：修改（或新增）讀音 */
  function editReading(i, el) {
    const r = rows[i];
    const segs = parseRuby(r.jp_ruby);
    const seg = segs[Number(el.dataset.seg)];
    if (!seg) return;
    const a = el.dataset.a != null ? Number(el.dataset.a) : 0;
    const b = el.dataset.b != null ? Number(el.dataset.b) : seg.text.length;
    const word = seg.text.slice(a, b);
    const ans = prompt(`「${word}」的讀音（清空＝不標讀音）`, seg.reading && el.dataset.a == null ? seg.reading : '');
    if (ans === null) return;
    const reading = ans.trim();
    let next;
    if (el.dataset.a == null) next = [{ text: seg.text, ...(reading ? { reading } : {}) }];
    else next = [{ text: seg.text.slice(0, a) }, { text: word, ...(reading ? { reading } : {}) }, { text: seg.text.slice(b) }];
    segs.splice(Number(el.dataset.seg), 1, ...next);
    r.jp_ruby = serializeRuby(segs);
    r.reading_status = 'confirmed';
    setDirty(); draw();
  }

  root.querySelector('#autoRuby').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const amsg = root.querySelector('#autoMsg');
    const todo = rows.filter((r) => r.reading_status !== 'confirmed' && (r.jp_ruby || '').trim());
    const skipped = rows.filter((r) => r.reading_status === 'confirmed').length;
    if (!todo.length) { amsg.textContent = `沒有要處理的句子（${skipped} 句已確認，不會被改動）。`; return; }
    btn.disabled = true;
    amsg.classList.remove('error');
    amsg.textContent = '載入字典中…（第一次約 18 MB）';
    try {
      let done = 0, failed = 0;
      for (const r of todo) {
        const out = await autoRuby(r.jp_ruby);
        if (out == null) { failed++; continue; }
        if (r.reading_status === 'confirmed') continue; // 等待期間被手動改過，就不動
        r.jp_ruby = out;
        r.reading_status = 'auto';
        done++;
      }
      if (done) setDirty();
      draw();
      amsg.textContent = `已自動標記 ${done} 句${skipped ? `，跳過 ${skipped} 句已確認的` : ''}${failed ? `，${failed} 句含有 { } [ ] | 符號沒辦法自動標` : ''}。記得按「儲存」。`;
    } catch (err) {
      amsg.textContent = err.message || String(err);
      amsg.classList.add('error');
    } finally { btn.disabled = false; }
  });

  // ---------- 儲存 ----------
  function collect() {
    const f = new FormData(root.querySelector('#songForm'));
    const title = String(f.get('title')).trim();
    const url = String(f.get('youtube_url')).trim();
    const cs = parseTime(f.get('clip_start_sec'));
    const ce = parseTime(f.get('clip_end_sec'));
    const errors = [];
    if (!title) errors.push('請填曲名');
    if (!parseVideoId(url)) errors.push('看不懂這個 YouTube 網址');
    if (Number.isNaN(cs) || Number.isNaN(ce)) errors.push('開始或結束時間格式不對');
    if (cs != null && ce != null && ce <= cs) errors.push('結束時間要比開始時間晚');
    const lines = rows.map((r, i) => {
      const t = r._timeText !== undefined ? parseTime(r._timeText) : r.start_sec;
      if (Number.isNaN(t)) errors.push(`第 ${i + 1} 句的時間格式不對`);
      const before = r._orig;
      const jp = (r.jp_ruby || '').trim();
      const zh = (r.zh || '').trim();
      return {
        start_sec: Number.isNaN(t) ? null : t,
        end_sec: r.end_sec ?? null,
        jp_ruby: jp,
        // 使用者在這裡改過的欄位就算 confirmed；沒改的保留原本狀態
        reading_status: jp ? (r.reading_status ?? null) : null,
        zh: zh || null,
        zh_status: !zh ? null : (before && before.zh === zh ? before.zh_status : 'confirmed'),
        note: r.note ?? null,
      };
    });
    const songData = {
      ...(song || {}), title, artist: String(f.get('artist')).trim() || null,
      youtube_url: url, clip_start_sec: cs, clip_end_sec: ce,
    };
    if (f.has('version_label')) songData.version_label = String(f.get('version_label')).trim() || null;
    return { errors, songData, lines };
  }

  /** 存檔；成功回傳存好的歌，失敗或取消回傳 null */
  async function doSave(btn) {
    const { errors, songData, lines } = collect();
    if (errors.length) { msg.textContent = errors.join('；'); msg.classList.add('error'); return null; }
    if (song) songData.sync_text = getSong(songId)?.sync_text ?? songData.sync_text;
    const origNos = rows.map((r) => r._orig?.line_no ?? null);
    const saved = await runWrite(btn, msg, (force) => saveSong(songData, lines, { expect, force, origNos }));
    if (!saved) return null;
    dirty = false;
    return saved;
  }

  root.querySelector('#saveBtn').addEventListener('click', async (e) => {
    const saved = await doSave(e.currentTarget);
    if (saved) location.hash = '#/play/' + saved.song_id;
  });

  // ---------- 版本 ----------
  const vmsg = root.querySelector('#versionMsg');
  root.querySelector('#syncText')?.addEventListener('change', async (e) => {
    const box = e.target;
    const on = box.checked;
    if (on && !confirm('打開同步後，下次儲存時，這一版的歌詞、振假名、翻譯和備註會覆蓋其他版本。確定嗎？')) { box.checked = false; return; }
    const ok = await runWrite(box, vmsg, () => setGroupSync(song.group_id, on));
    if (!ok) { box.checked = !on; return; }
    expect = snapshot(versions.map((v) => v.song_id));
    root.querySelector('#syncHint').textContent = on ? '儲存時，這一版的文字會自動更新到其他版本。' : '目前各版本各改各的，不會自動合併。';
  });
  root.querySelector('#overwriteOthers')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const names = others.map((o) => o.version_label || '未命名版本').join('、');
    if (!confirm(`確定要用這一版的歌詞、振假名、翻譯和備註，覆蓋「${names}」嗎？\n時間碼不會被改動。覆蓋後無法復原。`)) return;
    if (dirty) {
      if (!confirm('這一版有還沒儲存的修改，要先儲存再覆蓋嗎？\n（按「取消」就不覆蓋）')) return;
      if (!(await doSave(btn))) return;
    }
    const ok = await runWrite(btn, vmsg, (force) => overwriteOthers(songId, { expect: snapshot(versions.map((v) => v.song_id)), force }));
    if (ok) vmsg.textContent = `已覆蓋「${names}」的文字`;
  });
  root.querySelector('#copyVersion')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (dirty) {
      if (!confirm('要先儲存目前的修改，再複製嗎？')) return;
      if (!(await doSave(btn))) return;
    }
    const copy = await runWrite(btn, vmsg, (force) => copyAsVersion(songId, '伴奏', { expect: snapshot([songId]), force }), { busyText: '複製中…' });
    if (copy) location.hash = '#/edit/' + copy.song_id;
  });
  root.querySelector('#deleteBtn')?.addEventListener('click', async (e) => {
    const name = song.version_label ? `「${song.title}」的${song.version_label}版` : `「${song.title}」`;
    if (!confirm(`確定要刪除${name}嗎？刪除後無法復原。`)) return;
    const ok = await runWrite(e.currentTarget, msg, (force) => deleteSong(songId, { expect: snapshot([songId]), force }), { busyText: '刪除中…' });
    if (ok) { dirty = false; location.hash = '#/'; }
  });

  const onUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onUnload);
  const cleanup = () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    try { player && player.destroy(); } catch { /* 忽略 */ }
    window.removeEventListener('beforeunload', onUnload);
  };
  cleanup.isDirty = () => dirty;
  return cleanup;
}

const HAN_RUN = /[\p{Script=Han}々〆ヶ]+/gu;

/** 預覽：有讀音的詞、沒讀音的連續漢字都可以點 */
function previewHtml(src) {
  return parseRuby(src).map((p, i) => {
    if (p.reading) return `<ruby class="pick" data-seg="${i}">${esc(p.text)}<rt>${esc(p.reading)}</rt></ruby>`;
    let html = '', last = 0;
    for (const m of p.text.matchAll(HAN_RUN)) {
      html += esc(p.text.slice(last, m.index));
      html += `<span class="pick" data-seg="${i}" data-a="${m.index}" data-b="${m.index + m[0].length}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    return html + esc(p.text.slice(last));
  }).join('');
}

/** 表格裡這句目前的開始時間（含還沒存的修改） */
function rowStart(r) {
  const t = r._timeText !== undefined ? parseTime(r._timeText) : r.start_sec;
  return t == null || Number.isNaN(t) ? null : t;
}

function statusHtml(r) {
  if (!(r.jp_ruby || '').trim()) return '';
  if (r.reading_status === 'confirmed') return '<span class="tag">已確認</span>';
  if (r.reading_status === 'auto') return '<span class="tag auto">自動</span> <button type="button" class="btn small" data-act="confirm" title="讀音沒問題，標成已確認">確認</button>';
  return '<span class="tag muted">未標記</span>';
}

function newRow(jp, status = 'confirmed') {
  return { start_sec: null, end_sec: null, jp_ruby: jp, reading_status: status, zh: '', zh_status: null, note: null, _orig: null };
}
