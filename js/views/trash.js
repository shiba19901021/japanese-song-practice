// 垃圾桶：被刪除的歌，可以還原或永久刪除

import { listTrash, restoreSong, purgeSong, snapshot } from '../store.js';
import { runWrite } from '../ui.js';
import { esc } from '../util.js';

export function renderTrash(root) {
  const songs = listTrash();
  const when = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false });
  root.innerHTML = `
    <div class="page-head">
      <h2>垃圾桶</h2>
      <div class="actions"><a class="btn" href="#/">回歌曲列表</a></div>
    </div>
    <p class="hint">刪除的歌會先放在這裡，歌詞和時間碼都還在，可以還原。放多久都不會自動清掉。<span id="trashMsg"></span></p>
    ${songs.length ? `<ul class="song-list">${songs.map((s) => `
      <li class="row" data-id="${esc(s.song_id)}">
        <span class="song-main">
          <span class="song-title">${esc(s.title || '（未命名）')}</span>
          ${s.version_label ? `<span class="tag">${esc(s.version_label)}</span>` : ''}
          <span class="song-artist">${esc(s.artist || '')}</span>
          <span class="hint">${esc(s.deleted_by || '')} 刪除於 ${esc(when(s.deleted_at))}</span>
        </span>
        <button class="btn small" data-act="restore">還原</button>
        <button class="btn small danger" data-act="purge">永久刪除</button>
      </li>`).join('')}</ul>`
    : '<p class="empty">垃圾桶是空的。</p>'}
  `;

  const msg = root.querySelector('#trashMsg');
  root.querySelector('.song-list')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('li').dataset.id;
    const s = songs.find((x) => x.song_id === id);
    const name = `「${s.title}」${s.version_label ? `的${s.version_label}版` : ''}`;
    if (b.dataset.act === 'restore') {
      const ok = await runWrite(b, msg, (force) => restoreSong(id, { expect: snapshot([id]), force }), { busyText: '還原中…' });
      if (ok) renderTrash(root);
    } else {
      if (!confirm(`確定要永久刪除${name}嗎？\n歌詞、振假名、翻譯和時間碼會從試算表移除，網站上沒辦法再還原。`)) return;
      const ok = await runWrite(b, msg, (force) => purgeSong(id, { expect: snapshot([id]), force }), { busyText: '刪除中…' });
      if (ok) renderTrash(root);
    }
  });
}
