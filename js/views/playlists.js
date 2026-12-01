// 播放清單：#/playlists（我的清單）、#/playlist/<id>（編輯一個清單）
// 清單存在試算表的 playlists 工作表。自己的清單只有自己看得到；勾「共用」後大家都看得到、都能加歌。

import { listPlaylists, getPlaylist, savePlaylist, deletePlaylist, listSongGroups, splitTags } from '../store.js';
import { startQueue } from '../queue.js';
import { runWrite } from '../ui.js';
import { parseVideoId } from '../youtube.js';
import { esc, who } from '../util.js';

const groupMap = () => new Map(listSongGroups().map((g) => [g.main.song_id, g]));
const thumbOf = (g) => { const v = parseVideoId(g?.main.youtube_url); return v ? `https://i.ytimg.com/vi/${v}/mqdefault.jpg` : ''; };

// ---------- 我的清單 ----------
function cardsHtml(lists, gm) {
  return `<ul class="pl-grid">${lists.map((p) => {
    const covers = p.ids.slice(0, 4).map((id) => thumbOf(gm.get(id))).filter(Boolean);
    return `
    <li class="pl-card" data-id="${esc(p.playlist_id)}">
      <a class="pl-cover n${covers.length}" href="#/playlist/${esc(p.playlist_id)}">${covers.map((c) => `<img src="${esc(c)}" alt="" loading="lazy">`).join('') || '<span class="ms">queue_music</span>'}</a>
      <div class="pl-body">
        <a class="song-title" href="#/playlist/${esc(p.playlist_id)}">${esc(p.name)}</a>
        <div class="song-artist">${p.ids.length} 首歌${p.shared ? ' · <span class="tag mint"><span class="ms">group</span>共用</span>' : ''}${p.mine ? '' : ` · ${esc(who(p.owner))} 建立`}</div>
        <div class="actions">
          <button class="btn small primary" data-play="order" ${p.ids.length ? '' : 'disabled'}><span class="ms">play_arrow</span>依序播放</button>
          <button class="btn small" data-play="random" ${p.ids.length ? '' : 'disabled'}><span class="ms">shuffle</span>隨機播放</button>
        </div>
      </div>
    </li>`;
  }).join('')}</ul>`;
}

export function renderPlaylists(root) {
  const lists = listPlaylists();
  const mine = lists.filter((p) => p.mine);
  const others = lists.filter((p) => !p.mine);
  const gm = groupMap();
  root.innerHTML = `<div class="pl-page">
    <div class="page-head">
      <h2 class="big">播放清單</h2>
      <div class="actions">
        <button class="btn primary" id="newPl"><span class="ms">playlist_add</span>新增清單</button>
        <a class="btn" href="#/"><span class="ms">arrow_back</span>回歌曲列表</a>
      </div>
    </div>
    <p class="hint">清單跟著 Google 帳號，換電腦、手機都看得到。自己的清單只有自己看得到；在清單裡勾「共用給大家」，大家就都看得到、都能加歌。<span id="plMsg"></span></p>
    <h3 class="section-title"><span class="ms">person</span>我的清單</h3>
    ${mine.length ? cardsHtml(mine, gm) : '<p class="empty">還沒有自己的清單。按「新增清單」建立，或在歌曲列表按歌曲上的 <span class="ms">playlist_add</span> 加入。</p>'}
    ${others.length ? `<h3 class="section-title"><span class="ms">group</span>大家共用的清單</h3>${cardsHtml(others, gm)}` : ''}
  </div>`;
  const msg = root.querySelector('#plMsg');
  root.querySelector('#newPl').addEventListener('click', async (e) => {
    const name = prompt('新清單的名稱', '我的清單');
    if (name === null) return;
    const pl = await runWrite(e.currentTarget, msg, () => savePlaylist({ name, ids: [] }), { busyText: '建立中…' });
    if (pl) location.hash = '#/playlist/' + pl.playlist_id;
  });
  root.querySelector('.pl-page').addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]'); if (!b) return;
    const p = getPlaylist(b.closest('[data-id]').dataset.id);
    if (p) startQueue(p.ids, { name: p.name, playlistId: p.playlist_id, random: b.dataset.play === 'random' });
  });
}

// ---------- 編輯一個清單 ----------
export function renderPlaylist(root, id) {
  const pl = getPlaylist(id);
  if (!pl) { root.innerHTML = '<p class="empty">找不到這個清單。<a href="#/playlists">回播放清單</a></p>'; return; }
  const gm = groupMap();
  let ids = [...pl.ids];
  let name = pl.name;
  let shared = pl.shared;
  let expect = pl.updated_at ?? null; // 開啟時的修改時間：共用清單被別人改過時會提醒
  let dirty = false;
  let q = '';

  root.innerHTML = `
    <div class="page-head">
      <h2><span class="ms">queue_music</span> <input id="plName" class="pl-name" value="${esc(name)}"></h2>
      <div class="actions">
        <button class="btn primary" data-play="order"><span class="ms">play_arrow</span>依序播放</button>
        <button class="btn" data-play="random"><span class="ms">shuffle</span>隨機播放</button>
        <a class="btn" href="#/playlists"><span class="ms">arrow_back</span>回播放清單</a>
      </div>
    </div>
    <div class="card pl-share">
      ${pl.mine
        ? `<label class="check"><input type="checkbox" id="plShared" ${shared ? 'checked' : ''}> <span><b>共用給大家</b>：所有能開這個歌庫的人都看得到這個清單，也都能加歌、調順序（只有你能刪除或取消共用）。</span></label>`
        : `<span class="ms">group</span> 這是 <b>${esc(who(pl.owner))}</b> 建立的共用清單，你也可以加歌、調順序。`}
      ${pl.updated_by ? `<span class="hint">最後修改：${esc(who(pl.updated_by))}</span>` : ''}
    </div>
    <div class="pl-edit">
      <div class="card">
        <h3><span class="ms">format_list_numbered</span>清單裡的歌 <span class="hint" id="plCount"></span></h3>
        <ol class="pl-songs" id="plSongs"></ol>
      </div>
      <div class="card">
        <h3><span class="ms">add_circle</span>加入歌曲</h3>
        <label class="search"><span class="ms">search</span><input id="plSearch" type="search" placeholder="搜尋曲名、歌手或標籤"></label>
        <ul class="pl-pick" id="plPick"></ul>
      </div>
    </div>
    <div class="save-bar">
      ${pl.mine ? '<button type="button" class="btn danger" id="plDelete"><span class="ms">delete</span>刪除這個清單</button>' : ''}
      <span class="spacer"></span>
      <span id="plMsg" class="hint"></span>
      <button class="btn primary" id="plSave"><span class="ms">save</span>儲存</button>
    </div>
  `;
  const msg = root.querySelector('#plMsg');
  const setDirty = () => { dirty = true; msg.textContent = '有未儲存的變更'; msg.classList.remove('error'); };
  const songRow = (g) => `${esc(g.main.title || '（未命名）')} <span class="song-artist">${esc(g.main.artist || '')}</span>`;

  function draw() {
    root.querySelector('#plCount').textContent = `${ids.length} 首`;
    root.querySelector('#plSongs').innerHTML = ids.map((sid, i) => {
      const g = gm.get(sid);
      return `<li data-i="${i}">
        <span class="num">${i + 1}</span>
        ${thumbOf(g) ? `<img src="${esc(thumbOf(g))}" alt="" loading="lazy">` : '<span class="ms">music_note</span>'}
        <span class="pl-song">${g ? songRow(g) : '（這首歌已經被刪除）'}</span>
        <span class="row-btns">
          <button class="btn small" data-act="up" title="上移">↑</button>
          <button class="btn small" data-act="down" title="下移">↓</button>
          <button class="btn small danger" data-act="del" title="從清單拿掉">✕</button>
        </span>
      </li>`;
    }).join('') || '<li class="empty">還沒有歌。從右邊加入。</li>';
    const ql = q.trim().toLowerCase();
    const pick = listSongGroups().filter((g) => !ids.includes(g.main.song_id))
      .filter((g) => !ql || [g.main.title, g.main.artist, ...splitTags(g.versions.map((v) => v.tags).join(','))].some((x) => String(x || '').toLowerCase().includes(ql)));
    root.querySelector('#plPick').innerHTML = pick.map((g) => `<li>
        <span class="pl-song">${songRow(g)}</span>
        <button class="btn small" data-add="${esc(g.main.song_id)}"><span class="ms">add</span>加入</button>
      </li>`).join('') || '<li class="empty">沒有可以加入的歌了。</li>';
  }
  draw();

  root.querySelector('#plName').addEventListener('input', (e) => { name = e.target.value; setDirty(); });
  root.querySelector('#plShared')?.addEventListener('change', (e) => { shared = e.target.checked; setDirty(); });
  root.querySelector('#plSearch').addEventListener('input', (e) => { q = e.target.value; draw(); });
  root.querySelector('#plPick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    ids.push(b.dataset.add); setDirty(); draw();
  });
  root.querySelector('#plSongs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = Number(b.closest('li').dataset.i);
    if (b.dataset.act === 'del') ids.splice(i, 1);
    if (b.dataset.act === 'up' && i > 0) [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
    if (b.dataset.act === 'down' && i < ids.length - 1) [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]];
    setDirty(); draw();
  });
  async function save(btn) {
    const ok = await runWrite(btn, msg, (force) => savePlaylist({ playlist_id: id, name, shared, ids: ids.filter((x) => gm.has(x)) }, { expect, force }));
    if (ok) { dirty = false; expect = ok.updated_at ?? null; msg.textContent = '已儲存'; }
    return ok;
  }
  root.querySelector('#plSave').addEventListener('click', (e) => save(e.currentTarget));
  root.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', async () => {
    if (dirty && !(await save(b))) return;
    startQueue(ids.filter((x) => gm.has(x)), { name, playlistId: id, random: b.dataset.play === 'random' });
  }));
  root.querySelector('#plDelete')?.addEventListener('click', async (e) => {
    if (!confirm(`確定要刪除清單「${name}」嗎？（歌曲本身不會被刪掉）`)) return;
    const ok = await runWrite(e.currentTarget, msg, () => deletePlaylist(id), { busyText: '刪除中…' });
    if (ok) { dirty = false; location.hash = '#/playlists'; }
  });

  const onUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onUnload);
  const cleanup = () => window.removeEventListener('beforeunload', onUnload);
  cleanup.isDirty = () => dirty;
  return cleanup;
}
