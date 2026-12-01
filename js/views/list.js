// 歌曲列表（同一個 group_id 的版本併成一首顯示）
//   切換：卡片／清單（記在這台電腦的瀏覽器）
//   搜尋：曲名、歌手、標籤
//   篩選：全部、我的最愛、某位歌手、某個標籤（一次一個）

import { listSongGroups, loadAll, sheetTitle, getLines, splitTags, isFavorite, setFavorite, listPlaylists, savePlaylist, setInPlaylist } from '../store.js';
import { langOf, langName, LANGS } from '../fields.js';
import { runWrite } from '../ui.js';
import { parseVideoId } from '../youtube.js';
import { esc, formatTime, who } from '../util.js';
import { currentEmail } from '../auth.js';

const VIEW_KEY = 'jsp.listView';
// 搜尋字和篩選在這次瀏覽中保留（從播放畫面回來還在）
let query = '';
let filter = { type: 'all', value: '' };

function getView() { try { return localStorage.getItem(VIEW_KEY) || 'grid'; } catch { return 'grid'; } }
function setView(v) { try { localStorage.setItem(VIEW_KEY, v); } catch { /* 忽略 */ } }

/** 每首歌整理好要顯示的資料 */
function collect() {
  return listSongGroups().map(({ main: s, versions }) => {
    const ids = versions.map((v) => v.song_id);
    const lines = getLines(s.song_id);
    const tags = splitTags(versions.map((v) => v.tags).join(','));
    return {
      s, versions, ids, tags,
      lines: lines.length,
      timed: lines.filter((l) => l.start_sec != null).length,
      fav: isFavorite(ids),
      thumb: parseVideoId(s.youtube_url),
      artist: String(s.artist || '').trim(),
      lang: langOf(s),
      creator: String(s.created_by || '').trim().toLowerCase(),
    };
  });
}

function matches(g) {
  if (filter.type === 'fav' && !g.fav) return false;
  if (filter.type === 'mine' && g.creator !== (currentEmail() || '').toLowerCase()) return false;
  if (filter.type === 'artist' && g.artist !== filter.value) return false;
  if (filter.type === 'tag' && !g.tags.includes(filter.value)) return false;
  if (filter.type === 'lang' && g.lang !== filter.value) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [g.s.title, g.artist, ...g.tags].some((x) => String(x || '').toLowerCase().includes(q));
}

function countBy(arr) {
  const m = new Map();
  arr.forEach((k) => m.set(k, (m.get(k) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
}

function timedTag(g) {
  if (!g.lines) return '<span class="tag muted">還沒有歌詞</span>';
  if (g.timed === g.lines) return `<span class="tag mint" title="全部 ${g.lines} 句都打好點了"><span class="ms">check_circle</span>已打點</span>`;
  if (g.timed) return `<span class="tag auto"><span class="ms">timelapse</span>打點 ${g.timed}／${g.lines}</span>`;
  return '<span class="tag muted"><span class="ms">schedule</span>未打點</span>';
}
function versionTags(g) {
  return (g.lang !== 'ja' ? `<span class="tag lav">${langName(g.lang)}</span>` : '') + (g.versions.length > 1 ? g.versions.map((v, i) => `<span class="tag ${i ? 'lav' : ''}">${esc(v.version_label || '未命名版本')}</span>`).join('') : '');
}
function plBtn(g) {
  return `<button class="pl-add" data-pl="${esc(g.s.song_id)}" title="加入播放清單"><span class="ms">playlist_add</span></button>`;
}
function favBtn(g) {
  return `<button class="fav ${g.fav ? 'on' : ''}" data-fav="${esc(g.ids.join(' '))}" title="${g.fav ? '從我的最愛移除' : '加入我的最愛'}" aria-pressed="${g.fav}"><span class="ms">favorite</span></button>`;
}
function clipText(s) {
  return s.clip_start_sec != null || s.clip_end_sec != null
    ? `${formatTime(s.clip_start_sec ?? 0, 0)} – ${s.clip_end_sec != null ? formatTime(s.clip_end_sec, 0) : '結尾'}` : '';
}
function editLinks(g, small) {
  return g.versions.map((v) => `<a class="btn ${small ? 'small' : ''}" href="#/edit/${esc(v.song_id)}" title="編輯${esc(v.version_label || '')}"><span class="ms">edit</span>${g.versions.length > 1 ? esc(v.version_label || '') : small ? '' : '編輯'}</a>`).join('');
}

function gridHtml(list) {
  return `<ul class="song-grid">${list.map((g) => `
    <li class="tile">
      <a class="thumb" href="#/play/${esc(g.s.song_id)}" title="開始練唱">
        ${g.thumb ? `<img src="https://i.ytimg.com/vi/${esc(g.thumb)}/mqdefault.jpg" alt="" loading="lazy">` : '<span class="ms">music_note</span>'}
        <span class="play"><span class="ms">play_arrow</span></span>
      </a>
      <div class="tile-btns">${plBtn(g)}${favBtn(g)}</div>
      <div class="tile-body">
        <a class="song-title" href="#/play/${esc(g.s.song_id)}">${esc(g.s.title || '（未命名）')}</a>
        <div class="song-artist">${esc(g.artist)}</div>
        ${g.creator ? `<div class="creator"><span class="ms">person</span>${esc(who(g.creator))}</div>` : ''}
        <div class="tags">${versionTags(g)}${timedTag(g)}${g.tags.map((t) => `<span class="tag muted">${esc(t)}</span>`).join('')}</div>
        <div class="tile-actions">${editLinks(g, true)}</div>
      </div>
    </li>`).join('')}</ul>`;
}

function rowsHtml(list) {
  return `<ul class="song-rows">${list.map((g) => `
    <li class="song-row">
      ${favBtn(g)}
      <a class="song-main" href="#/play/${esc(g.s.song_id)}">
        <span class="song-title">${esc(g.s.title || '（未命名）')}</span>
        <span class="song-artist">${esc(g.artist)}${g.creator ? ` · ${esc(who(g.creator))} 新增` : ''}</span>
      </a>
      <span class="tags">${versionTags(g)}${timedTag(g)}${g.tags.map((t) => `<span class="tag muted">${esc(t)}</span>`).join('')}</span>
      <span class="clip">${clipText(g.s)}</span>
      <span class="row-actions">
        <a class="btn small primary" href="#/play/${esc(g.s.song_id)}"><span class="ms">play_arrow</span>練唱</a>
        ${plBtn(g)}
        ${editLinks(g, true)}
      </span>
    </li>`).join('')}</ul>`;
}

export function renderList(root) {
  const all = collect();
  const view = getView();
  const artists = countBy(all.map((g) => g.artist).filter(Boolean));
  const tags = countBy(all.flatMap((g) => g.tags));
  const langs = countBy(all.map((g) => g.lang)).sort((a, b) => LANGS.findIndex(([k]) => k === a[0]) - LANGS.findIndex(([k]) => k === b[0]));
  const favCount = all.filter((g) => g.fav).length;
  const mineCount = all.filter((g) => g.creator && g.creator === (currentEmail() || '').toLowerCase()).length;
  // 篩選的對象不存在了（例如標籤被改掉），回到全部
  if (filter.type === 'lang' && !all.some((g) => g.lang === filter.value)) filter = { type: 'all', value: '' };
  if ((filter.type === 'artist' && !artists.some(([a]) => a === filter.value)) || (filter.type === 'tag' && !tags.some(([t]) => t === filter.value))) filter = { type: 'all', value: '' };
  const chip = (type, value, label, n, icon) => {
    const on = filter.type === type && filter.value === value;
    return `<button class="chip ${on ? 'on' : ''}" data-ft="${type}" data-fv="${esc(value)}">${icon ? `<span class="ms">${icon}</span>` : ''}${esc(label)}${n != null ? ` <span class="n">${n}</span>` : ''}</button>`;
  };

  root.innerHTML = `
    <div class="eyebrow">
      <span class="tag lav"><span class="ms">library_music</span>歌庫：${esc(sheetTitle())}</span>
      <span class="tag muted">共 ${all.length} 首</span>
    </div>
    <div class="page-head">
      <h2 class="big">歌曲列表</h2>
      <div class="actions">
        <a class="btn primary" href="#/new"><span class="ms">add</span>新增歌曲</a>
        <button class="btn" id="reload" title="重新讀取試算表，看另一個人新增或修改的內容"><span class="ms">refresh</span>重新整理</button>
        <a class="btn" href="#/playlists"><span class="ms">queue_music</span>播放清單</a>
      </div>
    </div>

    <div class="list-tools">
      <label class="search"><span class="ms">search</span><input id="q" type="search" placeholder="搜尋曲名、歌手或標籤" value="${esc(query)}"></label>
      <span class="view-switch" role="group" aria-label="顯示方式">
        <button class="${view === 'grid' ? 'on' : ''}" data-view="grid" title="卡片"><span class="ms">grid_view</span></button>
        <button class="${view === 'rows' ? 'on' : ''}" data-view="rows" title="清單"><span class="ms">view_list</span></button>
      </span>
    </div>
    <div class="chips">
      ${chip('all', '', '全部', all.length)}
      ${chip('fav', '', '我的最愛', favCount, 'favorite')}
      ${chip('mine', '', '我新增的', mineCount, 'person')}
      ${langs.length > 1 ? `<span class="chip-label">語言</span>${langs.map(([l, n]) => chip('lang', l, langName(l), n, 'translate')).join('')}` : ''}
      ${artists.length ? `<span class="chip-label">歌手</span><select class="artist-select ${filter.type === 'artist' ? 'on' : ''}" aria-label="依歌手篩選"><option value="">全部歌手</option>${[...artists].sort((x, y) => x[0].localeCompare(y[0], 'zh-TW')).map(([a, n]) => `<option value="${esc(a)}" ${filter.type === 'artist' && filter.value === a ? 'selected' : ''}>${esc(a)}（${n}）</option>`).join('')}</select>` : ''}
      ${tags.length ? `<span class="chip-label">標籤</span>${tags.map(([t, n]) => chip('tag', t, t, n, 'sell')).join('')}` : ''}
    </div>
    <p class="hint" id="listMsg"></p>
    <div id="songsBox"></div>
    <dialog class="modal" id="dlgPl">
      <div class="modal-head"><h3><span class="ms">playlist_add</span>加入播放清單</h3><button type="button" class="btn small" data-close><span class="ms">close</span></button></div>
      <p class="hint" id="plSong"></p>
      <ul class="pl-checks" id="plChecks"></ul>
      <div class="pl-new"><input id="plNewName" placeholder="新清單的名稱"><label class="check"><input type="checkbox" id="plNewShared"> 共用給大家</label><button type="button" class="btn" id="plNewBtn"><span class="ms">add</span>建立並加入</button></div>
      <div class="modal-foot"><span class="hint" id="plMsg"></span><a class="btn" href="#/playlists">管理清單</a><button type="button" class="btn primary" data-close>完成</button></div>
    </dialog>
  `;

  const box = root.querySelector('#songsBox');
  const listMsg = root.querySelector('#listMsg');
  function drawSongs() {
    const list = all.filter(matches);
    if (!all.length) box.innerHTML = '<p class="empty">還沒有歌曲。按「新增歌曲」開始。</p>';
    else if (!list.length) box.innerHTML = `<p class="empty">${filter.type === 'fav' && !query ? '還沒有最愛的歌。按歌曲上的愛心加入。' : filter.type === 'mine' && !query ? '還沒有你新增的歌（之前加的歌沒有記錄新增者，可以在試算表的 created_by 欄補上信箱）。' : '找不到符合的歌。'}</p>`;
    else box.innerHTML = getView() === 'rows' ? rowsHtml(list) : gridHtml(list);
  }
  drawSongs();

  root.querySelector('#q').addEventListener('input', (e) => { query = e.target.value; drawSongs(); });
  root.querySelector('.view-switch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    setView(b.dataset.view);
    root.querySelectorAll('.view-switch button').forEach((x) => x.classList.toggle('on', x === b));
    drawSongs();
  });
  root.querySelector('.chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ft]'); if (!b) return;
    filter = { type: b.dataset.ft, value: b.dataset.fv };
    root.querySelectorAll('.chips .chip').forEach((x) => x.classList.toggle('on', x === b));
    const sel = root.querySelector('.artist-select');
    if (sel) { sel.value = ''; sel.classList.remove('on'); }
    drawSongs();
  });
  root.querySelector('.artist-select')?.addEventListener('change', (e) => {
    const v = e.target.value;
    filter = v ? { type: 'artist', value: v } : { type: 'all', value: '' };
    root.querySelectorAll('.chips .chip').forEach((x) => x.classList.toggle('on', !v && x.dataset.ft === 'all'));
    e.target.classList.toggle('on', !!v);
    drawSongs();
  });
  // ---------- 加入播放清單 ----------
  const dlg = root.querySelector('#dlgPl');
  const plMsg = root.querySelector('#plMsg');
  let plSongId = null;
  function drawChecks() {
    const lists = listPlaylists();
    root.querySelector('#plChecks').innerHTML = lists.map((p) => `<li><label class="check"><input type="checkbox" data-plid="${esc(p.playlist_id)}" ${p.ids.includes(plSongId) ? 'checked' : ''}> ${esc(p.name)} <span class="hint">（${p.ids.length} 首）</span>${p.shared ? '<span class="tag mint">共用</span>' : ''}</label></li>`).join('')
      || '<li class="hint">還沒有清單，在下面輸入名稱建立一個。</li>';
  }
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === dlg) { dlg.close(); renderList(root); } });
  root.querySelector('#plChecks').addEventListener('change', async (e) => {
    const box = e.target.closest('[data-plid]'); if (!box) return;
    const p = listPlaylists().find((x) => x.playlist_id === box.dataset.plid);
    if (!p) return;
    const ok = await runWrite(box, plMsg, () => setInPlaylist(p.playlist_id, plSongId, box.checked), { busyText: '儲存中…' });
    if (!ok) box.checked = !box.checked; else plMsg.textContent = box.checked ? `已加入「${p.name}」` : `已從「${p.name}」拿掉`;
  });
  root.querySelector('#plNewBtn').addEventListener('click', async (e) => {
    const input = root.querySelector('#plNewName');
    const name = input.value.trim();
    if (!name) { plMsg.textContent = '請輸入清單名稱'; return; }
    const ok = await runWrite(e.currentTarget, plMsg, () => savePlaylist({ name, ids: [plSongId], shared: root.querySelector('#plNewShared').checked }), { busyText: '建立中…' });
    if (ok) { input.value = ''; drawChecks(); plMsg.textContent = `已建立「${name}」並加入`; }
  });

  box.addEventListener('click', async (e) => {
    const pb = e.target.closest('[data-pl]');
    if (pb) {
      e.preventDefault();
      plSongId = pb.dataset.pl;
      const g = all.find((x) => x.s.song_id === plSongId);
      root.querySelector('#plSong').textContent = g ? `「${g.s.title}」` : '';
      plMsg.textContent = '';
      drawChecks();
      dlg.showModal();
      return;
    }
    const b = e.target.closest('[data-fav]'); if (!b) return;
    e.preventDefault();
    const ids = b.dataset.fav.split(' ');
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on); // 先改畫面，存好再整頁更新
    const ok = await runWrite(b, listMsg, () => setFavorite(ids, on), { busyText: on ? '加入最愛中…' : '移除中…' });
    if (ok) renderList(root); else b.classList.toggle('on', !on);
  });
  root.querySelector('#reload').addEventListener('click', async (e) => {
    const ok = await runWrite(e.currentTarget, listMsg, () => loadAll(), { busyText: '讀取中…' });
    if (ok) renderList(root);
  });
}
