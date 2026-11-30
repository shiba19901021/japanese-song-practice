// 歌曲列表（同一個 group_id 的版本併成一首顯示）
//   切換：卡片／清單（記在這台電腦的瀏覽器）
//   搜尋：曲名、歌手、標籤
//   篩選：全部、我的最愛、某位歌手、某個標籤（一次一個）

import { listSongGroups, saveSong, loadAll, sheetTitle, getLines, splitTags, isFavorite, setFavorite } from '../store.js';
import { runWrite } from '../ui.js';
import { parseVideoId } from '../youtube.js';
import { esc, formatTime } from '../util.js';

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
    };
  });
}

function matches(g) {
  if (filter.type === 'fav' && !g.fav) return false;
  if (filter.type === 'artist' && g.artist !== filter.value) return false;
  if (filter.type === 'tag' && !g.tags.includes(filter.value)) return false;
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
  return g.versions.length > 1 ? g.versions.map((v, i) => `<span class="tag ${i ? 'lav' : ''}">${esc(v.version_label || '未命名版本')}</span>`).join('') : '';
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
      ${favBtn(g)}
      <div class="tile-body">
        <a class="song-title" href="#/play/${esc(g.s.song_id)}">${esc(g.s.title || '（未命名）')}</a>
        <div class="song-artist">${esc(g.artist)}</div>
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
        <span class="song-artist">${esc(g.artist)}</span>
      </a>
      <span class="tags">${versionTags(g)}${timedTag(g)}${g.tags.map((t) => `<span class="tag muted">${esc(t)}</span>`).join('')}</span>
      <span class="clip">${clipText(g.s)}</span>
      <span class="row-actions">
        <a class="btn small primary" href="#/play/${esc(g.s.song_id)}"><span class="ms">play_arrow</span>練唱</a>
        ${editLinks(g, true)}
      </span>
    </li>`).join('')}</ul>`;
}

export function renderList(root) {
  const all = collect();
  const view = getView();
  const artists = countBy(all.map((g) => g.artist).filter(Boolean));
  const tags = countBy(all.flatMap((g) => g.tags));
  const favCount = all.filter((g) => g.fav).length;
  // 篩選的對象不存在了（例如標籤被改掉），回到全部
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
        <button class="btn" id="addDemo" title="加入示範歌曲（假歌詞）"><span class="ms">library_add</span>示範歌曲</button>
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
      ${artists.length ? `<span class="chip-label">歌手</span>${artists.map(([a, n]) => chip('artist', a, a, n)).join('')}` : ''}
      ${tags.length ? `<span class="chip-label">標籤</span>${tags.map(([t, n]) => chip('tag', t, t, n, 'sell')).join('')}` : ''}
    </div>
    <p class="hint" id="listMsg"></p>
    <div id="songsBox"></div>
  `;

  const box = root.querySelector('#songsBox');
  const listMsg = root.querySelector('#listMsg');
  function drawSongs() {
    const list = all.filter(matches);
    if (!all.length) box.innerHTML = '<p class="empty">還沒有歌曲。按「新增歌曲」或「示範歌曲」開始。</p>';
    else if (!list.length) box.innerHTML = `<p class="empty">${filter.type === 'fav' && !query ? '還沒有最愛的歌。按歌曲上的愛心加入。' : '找不到符合的歌。'}</p>`;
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
    drawSongs();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fav]'); if (!b) return;
    e.preventDefault();
    const ids = b.dataset.fav.split(' ');
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on); // 先改畫面，存好再整頁更新
    const ok = await runWrite(b, listMsg, () => setFavorite(ids, on), { busyText: on ? '加入最愛中…' : '移除中…' });
    if (ok) renderList(root); else b.classList.toggle('on', !on);
  });
  root.querySelector('#addDemo').addEventListener('click', async (e) => {
    const s = await runWrite(e.currentTarget, listMsg, () => saveSong(DEMO_SONG, DEMO_LINES()), { busyText: '加入中…' });
    if (s) location.hash = '#/play/' + s.song_id;
  });
  root.querySelector('#reload').addEventListener('click', async (e) => {
    const ok = await runWrite(e.currentTarget, listMsg, () => loadAll(), { busyText: '讀取中…' });
    if (ok) renderList(root);
  });
}

// 示範歌曲：影片用 CONNECT WITH 3.11 的第一首時段，歌詞全是自編的假句子
const DEMO_SONG = {
  title: '示範歌曲（假歌詞）',
  artist: '測試',
  youtube_url: 'https://youtu.be/7p6nC78cwpg',
  clip_start_sec: 15,
  clip_end_sec: 338,
};
const DEMO_TEXT = [
  ['今日{きょう}は練習{れんしゅう}の日{ひ}', '今天是練習的日子'],
  ['空{そら}が青{あお}くてきれいだね', '天空好藍好漂亮呢'],
  ['[本気]{マジ}で歌{うた}おう', '認真來唱吧'],
  ['東京|大学{だいがく}の前{まえ}で', '在東京大學前面'],
  ['明日{あした}もまた会{あ}いましょう', '明天也再見面吧'],
  ['これは自分{じぶん}で作{つく}った文{ぶん}', '這是自己編的句子'],
  ['少{すこ}しずつ上手{じょうず}になる', '一點一點變厲害'],
  ['声{こえ}を出{だ}して読{よ}んでみて', '出聲唸唸看'],
  ['友達{ともだち}と一緒{いっしょ}に', '和朋友一起'],
  ['毎日{まいにち}続{つづ}けよう', '每天持續下去吧'],
  ['ゆっくりでも大丈夫{だいじょうぶ}', '慢慢來也沒關係'],
  ['最後{さいご}まで頑張{がんば}ろう', '努力到最後吧'],
];
const DEMO_LINES = () => DEMO_TEXT.map(([jp, zh], i) => ({
  start_sec: 20 + i * 6, end_sec: null,
  jp_ruby: jp, reading_status: 'confirmed', zh, zh_status: 'confirmed', note: null,
}));
