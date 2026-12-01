// 資料存取：資料存在共用的 Google 試算表，網站開啟時整份讀進記憶體。
// 讀取用同步函式（從記憶體拿）；寫入是非同步的，每次寫入流程：
//   1. 重新讀一次最新資料
//   2. 檢查編輯衝突（這首歌在你開啟後是否被別人改過）
//   3. 用一個批次請求寫入（全部成功或全部不動）
//   4. 再讀一次，確認寫入結果並更新記憶體

import { readAll, writeChanges, editRows } from './sheets.js';
import { currentEmail } from './auth.js';
import { SONG_FIELDS, LINE_FIELDS } from './fields.js';
import { uid } from './util.js';

export { SONG_FIELDS, LINE_FIELDS };

let db = null; // { title, songs, lines }

export class ConflictError extends Error {
  constructor(song, deleted = false) {
    super('conflict');
    this.song = song; this.deleted = deleted;
  }
}

export const isLoaded = () => !!db;
export const sheetTitle = () => db?.title || '';

export async function loadAll() {
  const fresh = await readAll();
  db = fresh;
  return db;
}

function blankSong() { return Object.fromEntries(SONG_FIELDS.map((f) => [f, null])); }
function blankLine() { return Object.fromEntries(LINE_FIELDS.map((f) => [f, null])); }
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));

// ---------- 讀取（從記憶體） ----------
/** 歌曲列表（不含垃圾桶裡的） */
export function listSongs() {
  return (db?.songs || []).filter((s) => !s.deleted_at).map(strip).sort((a, b) => String(a.title).localeCompare(String(b.title), 'ja'));
}
export function getSong(id) {
  const s = db?.songs.find((x) => x.song_id === id);
  return s ? strip(s) : null;
}
export function getLines(id) {
  return (db?.lines || []).filter((l) => l.song_id === id).map(strip)
    .sort((a, b) => (Number(a.line_no) || 0) - (Number(b.line_no) || 0));
}
export function getVersions(song) {
  if (!song?.group_id) return song ? [song] : [];
  return listSongs().filter((s) => s.group_id === song.group_id).sort(versionOrder);
}
function versionOrder(a, b) {
  const rank = (s) => (s.version_label === '原曲' ? 0 : 1);
  return rank(a) - rank(b) || String(a.version_label).localeCompare(String(b.version_label));
}
/** 垃圾桶：被刪除的歌，最近刪的在前面 */
export function listTrash() {
  return (db?.songs || []).filter((s) => s.deleted_at).map(strip)
    .sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));
}
/** 歌曲列表用：同一個 group_id 併成一筆 */
export function listSongGroups() {
  const groups = new Map();
  for (const s of listSongs()) {
    const key = s.group_id || s.song_id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  return [...groups.values()].map((vs) => { vs.sort(versionOrder); return { main: vs[0], versions: vs }; })
    .sort((a, b) => String(a.main.title).localeCompare(String(b.main.title), 'ja'));
}

// ---------- 標籤、最愛 ----------
/** 標籤文字（逗號分隔）→ 陣列 */
export function splitTags(text) {
  return [...new Set(String(text || '').split(/[,，、]/).map((t) => t.trim()).filter(Boolean))];
}
/** 目前登入的人有沒有把這些歌（同一首歌的各版本）加入最愛 */
export function isFavorite(songIds) {
  const me = (currentEmail() || '').toLowerCase();
  return (db?.favorites || []).some((f) => String(f.email).toLowerCase() === me && songIds.includes(f.song_id));
}
/**
 * 加入／移除最愛。songIds：同一首歌的各版本（移除時全部拿掉），加入時記在 songIds[0]。
 * 直接重讀最新資料再改，不做編輯衝突檢查（最愛是每個人自己的）。
 */
export async function setFavorite(songIds, on) {
  const me = currentEmail();
  if (!me) throw new Error('拿不到登入的帳號，請重新登入。');
  const fresh = await readAll();
  const mine = fresh.favorites.filter((f) => String(f.email).toLowerCase() === me.toLowerCase() && songIds.includes(f.song_id));
  if (on && !mine.length) await editRows(fresh, 'favorites', { append: [{ email: me, song_id: songIds[0], added_at: new Date().toISOString() }] });
  if (!on && mine.length) await editRows(fresh, 'favorites', { deleteRows: mine.map((f) => f._row) });
  db = await readAll();
}

// ---------- 播放清單（自己的＋大家共用的） ----------
const isMine = (row) => String(row.owner || '').toLowerCase() === (currentEmail() || '').toLowerCase();
const idsOf = (text) => String(text || '').split(',').map((x) => x.trim()).filter(Boolean);
/** 同一首歌（group）的主要版本編號；找不到（歌被刪了）回傳 null */
export function mainIdOf(songId) {
  const g = listSongGroups().find(({ versions }) => versions.some((v) => v.song_id === songId));
  return g ? g.main.song_id : null;
}
/** 從這首歌的各版本中，挑和 label 一樣的版本（例如「伴奏」）；沒有就用主要版本 */
export function versionFor(mainId, label) {
  const g = listSongGroups().find(({ main }) => main.song_id === mainId);
  if (!g) return null;
  return (label && g.versions.find((v) => v.version_label === label)) || g.main;
}
const isShared = (row) => String(row.shared || '') === '1';
/** 看得到的清單：自己的＋大家共用的。mine：是不是自己建立的 */
export function listPlaylists() {
  return (db?.playlists || []).filter((p) => isMine(p) || isShared(p))
    .map((p) => ({ ...strip(p), mine: isMine(p), shared: isShared(p), ids: idsOf(p.song_ids).map((id) => mainIdOf(id) || id).filter((id) => mainIdOf(id)) }))
    .sort((a, b) => (b.mine - a.mine) || String(a.name).localeCompare(String(b.name), 'zh-Hant'));
}
export function getPlaylist(id) { return listPlaylists().find((p) => p.playlist_id === id) || null; }

function plRow(base, patch) {
  return { ...strip(base), ...patch, updated_at: new Date().toISOString(), updated_by: currentEmail() };
}
async function writePlaylist(fresh, row) {
  const old = fresh.playlists.filter((p) => p.playlist_id === row.playlist_id);
  await editRows(fresh, 'playlists', { append: [row], deleteRows: old.map((p) => p._row) });
  db = await readAll();
  return getPlaylist(row.playlist_id);
}
/**
 * 新增或整個更新一個清單：{ playlist_id?, name, ids, shared? }。
 * expect：開啟時的 updated_at；共用清單被別人改過時會問要不要覆蓋（force=true 直接覆蓋）。
 * 只有建立的人可以改「共用」。
 */
export async function savePlaylist(pl, { expect, force = false } = {}) {
  const me = currentEmail();
  if (!me) throw new Error('拿不到登入的帳號，請重新登入。');
  const fresh = await readAll();
  const cur = pl.playlist_id ? fresh.playlists.find((p) => p.playlist_id === pl.playlist_id) : null;
  if (cur && !force && expect !== undefined && (cur.updated_at ?? null) !== (expect ?? null)) {
    throw new ConflictError({ title: cur.name, updated_at: cur.updated_at, updated_by: cur.updated_by });
  }
  const canShare = !cur || isMine(cur);
  const row = plRow(cur || { playlist_id: uid('p'), owner: me }, {
    name: String(pl.name || '').trim() || '未命名清單',
    song_ids: [...new Set(pl.ids)].join(','),
    shared: canShare ? (pl.shared ? '1' : null) : cur.shared,
  });
  return writePlaylist(fresh, row);
}
/** 把一首歌加進／拿出清單：用最新的資料改，不會蓋掉別人剛加的歌 */
export async function setInPlaylist(playlistId, songId, on) {
  const fresh = await readAll();
  const cur = fresh.playlists.find((p) => p.playlist_id === playlistId);
  if (!cur) throw new Error('找不到這個清單，可能已經被刪除了。');
  const ids = idsOf(cur.song_ids).filter((x) => x !== songId);
  if (on) ids.push(songId);
  return writePlaylist(fresh, plRow(cur, { song_ids: ids.join(',') }));
}
/** 只有建立的人可以刪除 */
export async function deletePlaylist(id) {
  const fresh = await readAll();
  const old = fresh.playlists.filter((p) => p.playlist_id === id && isMine(p));
  if (!old.length) throw new Error('只有建立這個清單的人可以刪除。');
  await editRows(fresh, 'playlists', { deleteRows: old.map((p) => p._row) });
  db = await readAll();
}

/** 記下這些歌目前的 updated_at，存檔時用來偵測衝突 */
export function snapshot(songIds) {
  return Object.fromEntries(songIds.map((id) => [id, getSong(id)?.updated_at ?? null]));
}

// ---------- 寫入 ----------
/**
 * expect：{ song_id: 開啟時的 updated_at }。force=true 時略過衝突檢查。
 * build(fresh)：根據最新資料產生要寫入的內容 { upsertSongs, deleteSongIds, linesBySong }
 */
async function commit(expect, force, build) {
  const fresh = await readAll();
  if (!force) {
    for (const [id, ts] of Object.entries(expect || {})) {
      const s = fresh.songs.find((x) => x.song_id === id);
      if (!s) { if (ts) throw new ConflictError({ song_id: id }, true); continue; }
      if ((s.updated_at ?? null) !== (ts ?? null)) throw new ConflictError(strip(s));
    }
  }
  const changes = build(fresh);
  const now = new Date().toISOString();
  const who = currentEmail();
  changes.upsertSongs = (changes.upsertSongs || []).map((s) => ({ ...blankSong(), ...strip(s), updated_at: now, updated_by: who }));
  for (const [id, lines] of Object.entries(changes.linesBySong || {})) {
    changes.linesBySong[id] = lines.map((l, i) => ({ ...blankLine(), ...strip(l), song_id: id, line_no: i + 1 }));
  }
  await writeChanges(fresh, changes);
  db = await readAll();
  // 確認寫入結果：每首被改寫的歌，句數要對
  for (const [id, lines] of Object.entries(changes.linesBySong || {})) {
    const n = db.lines.filter((l) => l.song_id === id).length;
    if (n !== lines.length) throw new Error(`存檔後檢查不一致（${n}／${lines.length} 句），請重新整理頁面確認資料。`);
  }
  return changes;
}

const linesOf = (fresh, id) => fresh.lines.filter((l) => l.song_id === id).sort((a, b) => a.line_no - b.line_no);

/**
 * 存一首歌和它的所有句子。
 * 各版本（原曲、伴奏）完全獨立：改這一版不會動到其他版本。
 */
export async function saveSong(song, lines, { expect = {}, force = false } = {}) {
  const s = { ...blankSong(), ...song };
  if (!s.song_id) { s.song_id = uid('s'); s.created_by = currentEmail(); } // 記下是誰新增的
  await commit(expect, force, () => ({ upsertSongs: [s], linesBySong: { [s.song_id]: lines } }));
  return getSong(s.song_id);
}

/** 只存時間碼（打點編輯器用）：times[i] 對應第 i+1 句 */
export async function saveTimes(songId, times, { expect = {}, force = false } = {}) {
  await commit(expect, force, (fresh) => {
    const song = fresh.songs.find((x) => x.song_id === songId);
    const lines = linesOf(fresh, songId).map((l, i) => (times[i] ? { ...l, start_sec: times[i].start_sec, end_sec: times[i].end_sec } : l));
    return { upsertSongs: [song], linesBySong: { [songId]: lines } };
  });
}

/**
 * 丟到垃圾桶：只在歌曲列記下刪除時間和刪除的人，歌詞和時間碼都留著。
 * 版本欄位（group_id 等）不動，還原時會自動併回原本那首歌。
 */
export async function deleteSong(songId, { expect = {}, force = false } = {}) {
  await commit(expect, force, (fresh) => {
    const song = fresh.songs.find((x) => x.song_id === songId);
    if (!song) return {};
    return { upsertSongs: [{ ...song, deleted_at: new Date().toISOString(), deleted_by: currentEmail() }] };
  });
}

/** 從垃圾桶還原 */
export async function restoreSong(songId, { expect = {}, force = false } = {}) {
  await commit(expect, force, (fresh) => {
    const song = fresh.songs.find((x) => x.song_id === songId);
    if (!song) return {};
    return { upsertSongs: [{ ...song, deleted_at: null, deleted_by: null }] };
  });
}

/** 永久刪除（從試算表移除這首歌和它所有的句子），只能刪垃圾桶裡的歌 */
export async function purgeSong(songId, { expect = {}, force = false } = {}) {
  await commit(expect, force, (fresh) => {
    const song = fresh.songs.find((x) => x.song_id === songId);
    if (!song) return {};
    if (!song.deleted_at) throw new Error('這首歌已經被還原了，沒有永久刪除。');
    return { deleteSongIds: [songId] };
  });
}

/**
 * 把一首歌複製成新版本（例如伴奏），回傳新歌。複製之後兩個版本各自獨立。
 *   sameTimeline=true：伴奏影片是用原曲影片去人聲做的，開始／結束時間和時間碼原樣複製。
 *   sameTimeline=false：另一支長度不同的影片。開始／結束時間清空（整支影片），
 *     時間碼換算成「從這首歌開頭算起」，之後用整體偏移或打點對準。
 */
export async function copyAsVersion(songId, label = '伴奏', { expect = {}, force = false, youtubeUrl = null, sameTimeline = true } = {}) {
  const newId = uid('s');
  await commit(expect, force, (fresh) => {
    const src = { ...fresh.songs.find((x) => x.song_id === songId) };
    if (!src.group_id) { src.group_id = uid('g'); src.version_label = src.version_label || '原曲'; }
    const copy = { ...src, song_id: newId, version_label: label, youtube_url: youtubeUrl, sync_text: null, created_by: currentEmail() };
    let lines = linesOf(fresh, songId).map(strip);
    if (!sameTimeline) {
      const base = Number(src.clip_start_sec) || 0;
      const rel = (t) => (t == null ? null : Math.max(0, Math.round((t - base) * 100) / 100));
      copy.clip_start_sec = null; copy.clip_end_sec = null;
      lines = lines.map((l) => ({ ...l, start_sec: rel(l.start_sec), end_sec: rel(l.end_sec) }));
    }
    return { upsertSongs: [src, copy], linesBySong: { [newId]: lines } };
  });
  return getSong(newId);
}
