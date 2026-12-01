// 連續播放：播放清單的佇列（存在這個分頁的 sessionStorage，關掉分頁就結束）
//   { name, playlistId, ids: [主要版本的歌曲編號…], pos }
// 沒有清單時，播完一首可以隨機接下一首（播放畫面的「播到結束時間後」設定）。

import { listSongGroups, versionFor, mainIdOf, loadAll, getPlaylist } from './store.js';
import { hasValidToken } from './auth.js';

const KEY = 'jsp.queue.v1';
// 下一首開始時自動播放（換歌時設定，播放畫面讀到就清掉）
let autoplayNext = false;

export function getQueue() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; }
}
function saveQueue(q) {
  try { if (q) sessionStorage.setItem(KEY, JSON.stringify(q)); else sessionStorage.removeItem(KEY); } catch { /* 忽略 */ }
}
export function clearQueue() { saveQueue(null); }

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** 開始播一個清單：ids 是主要版本的歌曲編號 */
export function startQueue(ids, { name = '播放清單', playlistId = null, random = false, label = null } = {}) {
  const list = (random ? shuffle(ids) : ids).filter((id) => versionFor(id));
  if (!list.length) return false;
  saveQueue({ name, playlistId, ids: list, pos: 0, random });
  goTo(list[0], label, true);
  return true;
}

/** 這首歌是不是佇列裡「目前這首」；是的話回傳佇列 */
export function queueFor(songId) {
  const q = getQueue();
  if (!q) return null;
  const main = mainIdOf(songId);
  if (q.ids[q.pos] === main) return q;
  // 使用者自己點到清單裡的別首歌：跟著移過去
  const i = q.ids.indexOf(main);
  if (i >= 0) { q.pos = i; saveQueue(q); return q; }
  return null;
}

/**
 * 重新讀一次試算表，把清單的最新內容併進佇列（例如用手機加了歌：「電腦唱歌、手機點歌」）。
 *   依序：照清單最新的順序，從目前這首接下去。
 *   隨機：還沒播的維持原本的隨機順序，新加的歌排在最後面；被拿掉的歌就不播。
 * 讀不到（網路斷了）就照原本的佇列繼續。
 */
export async function refreshQueue() {
  const q = getQueue();
  if (!q?.playlistId) return q;
  // 登入過期時不去讀（會卡在「請重新登入」等你按），照原本的佇列繼續播
  if (!hasValidToken()) return q;
  try { await loadAll(); } catch { return q; }
  const pl = getPlaylist(q.playlistId);
  if (!pl) return q; // 清單被刪了：照原本的播完
  const cur = q.ids[q.pos];
  if (!q.random) {
    const i = pl.ids.indexOf(cur);
    if (i >= 0) { q.ids = pl.ids; q.pos = i; }
    else q.ids = [...q.ids.slice(0, q.pos + 1), ...pl.ids.filter((id) => !q.ids.slice(0, q.pos + 1).includes(id))];
  } else {
    const played = q.ids.slice(0, q.pos + 1);
    const rest = q.ids.slice(q.pos + 1).filter((id) => pl.ids.includes(id));
    const added = shuffle(pl.ids.filter((id) => !played.includes(id) && !rest.includes(id)));
    q.ids = [...played, ...rest, ...added];
  }
  q.name = pl.name;
  saveQueue(q);
  return q;
}

/** 佇列往前／往後一首。label：目前播的版本名稱（伴奏就接伴奏）。回傳是否有下一首 */
export function stepQueue(dir, label) {
  const q = getQueue();
  if (!q) return false;
  const pos = q.pos + dir;
  if (pos < 0 || pos >= q.ids.length) return false;
  q.pos = pos;
  saveQueue(q);
  goTo(q.ids[pos], label, true);
  return true;
}

/** 沒有清單時：隨機挑另一首歌接著播 */
export function playRandomNext(currentSongId, label) {
  const cur = mainIdOf(currentSongId);
  const pool = listSongGroups().map((g) => g.main.song_id).filter((id) => id !== cur);
  if (!pool.length) return false;
  goTo(pool[Math.floor(Math.random() * pool.length)], label, true);
  return true;
}

function goTo(mainId, label, autoplay) {
  const v = versionFor(mainId, label);
  if (!v) return;
  autoplayNext = autoplay;
  const target = '#/play/' + v.song_id;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange')); // 同一首歌也要重新載入
  else location.hash = target;
}

/** 播放畫面載入時呼叫：要不要自動開始播（只會回傳一次 true） */
export function takeAutoplay() {
  const a = autoplayNext;
  autoplayNext = false;
  return a;
}
