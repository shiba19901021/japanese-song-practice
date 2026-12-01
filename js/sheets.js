// Google 試算表讀寫（Sheets API v4）
//
// 試算表要有兩張工作表：songs、lines，第一列是欄位名稱。
// 欄位用「名稱」對應，所以在試算表裡調整欄位順序沒關係；多出來的欄位會保留。

import { getToken, invalidateToken } from './auth.js';
import { SONG_FIELDS, LINE_FIELDS, FAV_FIELDS, PLAYLIST_FIELDS } from './fields.js';

const API = 'https://sheets.googleapis.com/v4/spreadsheets/';
const SHEET_KEY = 'jsp.spreadsheetId';
export const SHEETS = { songs: SONG_FIELDS, lines: LINE_FIELDS, favorites: FAV_FIELDS, playlists: PLAYLIST_FIELDS };
const NAMES = Object.keys(SHEETS);

export class SheetError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

// ---------- 試算表編號（存在各自的瀏覽器） ----------
export function getSpreadsheetId() { try { return localStorage.getItem(SHEET_KEY) || ''; } catch { return ''; } }
export function setSpreadsheetId(id) { try { localStorage.setItem(SHEET_KEY, id); } catch { /* 忽略 */ } }
/** 接受完整網址或編號 */
export function parseSpreadsheetId(text) {
  const s = String(text || '').trim();
  const m = s.match(/\/spreadsheets\/d\/([\w-]{20,})/);
  if (m) return m[1];
  return /^[\w-]{20,}$/.test(s) ? s : null;
}

// ---------- 低階呼叫 ----------
async function call(path, { method = 'GET', body } = {}, retried = false) {
  const id = getSpreadsheetId();
  if (!id) throw new SheetError('還沒設定試算表', 'no-sheet');
  const token = await getToken();
  let r;
  try {
    r = await fetch(API + encodeURIComponent(id) + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new SheetError('連不上 Google，請檢查網路', 'network');
  }
  if (r.status === 401 && !retried) { invalidateToken(); return call(path, { method, body }, true); }
  if (!r.ok) {
    let detail = '';
    try { detail = (await r.json()).error?.message || ''; } catch { /* 忽略 */ }
    if (r.status === 403) throw new SheetError('這個帳號沒有這份試算表的權限。請確認試算表有分享給你（編輯者）。', 'forbidden');
    if (r.status === 404) throw new SheetError('找不到這份試算表，請到「設定」檢查試算表網址。', 'not-found');
    throw new SheetError(`Google 試算表回應錯誤（${r.status}）${detail ? '：' + detail : ''}`, 'http');
  }
  return r.json();
}

// ---------- 讀取 ----------
/**
 * 讀取兩張工作表。回傳 { songs, lines, meta }
 * 每筆資料多一個 _row（在工作表中的列號，從 0 起算，0 是標題列）。
 */
export async function readAll() {
  const info = await call('?fields=properties.title,sheets.properties(sheetId,title)');
  const byTitle = Object.fromEntries(info.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  const missing = Object.keys(SHEETS).filter((t) => byTitle[t] == null);
  if (missing.length) throw new SheetError(`試算表裡缺少工作表：${missing.join('、')}`, 'needs-setup');

  const data = await call('/values:batchGet?' + NAMES.map((n) => 'ranges=' + n).join('&') + '&valueRenderOption=UNFORMATTED_VALUE');
  const out = { title: info.properties.title, meta: {} };
  NAMES.forEach((name, i) => {
    const t = parseTable(data.valueRanges[i].values || [], name);
    out[name] = t.rows;
    out.meta[name] = { sheetId: byTitle[name], header: t.header };
  });
  return out;
}

function parseTable(values, name) {
  const header = (values[0] || []).map((h) => String(h).trim());
  const missing = SHEETS[name].filter((f) => !header.includes(f));
  if (missing.length) throw new SheetError(`工作表 ${name} 的第一列缺少欄位：${missing.join('、')}`, 'needs-setup');
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const raw = values[r] || [];
    if (!raw.some((v) => v !== '' && v != null)) continue; // 空白列
    const obj = { _row: r, _raw: raw };
    header.forEach((h, c) => { if (h) obj[h] = clean(raw[c]); });
    rows.push(obj);
  }
  return { header, rows };
}
function clean(v) {
  if (v === '' || v === undefined) return null;
  return v;
}

// ---------- 建立工作表／補欄位 ----------
/** 缺工作表就建立，缺欄位就補在標題列最後面。不會動到已有的資料。 */
export async function setupSheets() {
  const info = await call('?fields=sheets.properties(sheetId,title)');
  const byTitle = Object.fromEntries(info.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  const add = Object.keys(SHEETS).filter((t) => byTitle[t] == null);
  if (add.length) {
    const res = await call(':batchUpdate', { method: 'POST', body: { requests: add.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) } });
    res.replies.forEach((rep, i) => { byTitle[add[i]] = rep.addSheet.properties.sheetId; });
  }
  const data = await call('/values:batchGet?' + NAMES.map((n) => `ranges=${n}!1:1`).join('&'));
  const requests = [];
  Object.keys(SHEETS).forEach((name, i) => {
    const header = (data.valueRanges[i].values?.[0] || []).map((h) => String(h).trim());
    const lastUsed = header.reduce((acc, h, idx) => (h ? idx + 1 : acc), 0);
    const need = SHEETS[name].filter((f) => !header.includes(f));
    if (!need.length) return;
    requests.push({
      updateCells: {
        start: { sheetId: byTitle[name], rowIndex: 0, columnIndex: lastUsed },
        rows: [{ values: need.map((f) => cell(f)) }],
        fields: 'userEnteredValue',
      },
    });
  });
  if (requests.length) await call(':batchUpdate', { method: 'POST', body: { requests } });
}

// ---------- 寫入 ----------
/** 在某張表加列、刪列（給「最愛」用；同一個 batchUpdate） */
export async function editRows(fresh, name, { append = [], deleteRows = [] }) {
  const m = fresh.meta[name];
  const requests = [];
  if (append.length) requests.push({ appendCells: { sheetId: m.sheetId, rows: append.map((o) => ({ values: rowCells(m.header, o) })), fields: 'userEnteredValue' } });
  for (const b of rowsToBlocks(deleteRows)) requests.push({ deleteDimension: { range: { sheetId: m.sheetId, dimension: 'ROWS', startIndex: b.start, endIndex: b.end } } });
  if (requests.length) await call(':batchUpdate', { method: 'POST', body: { requests } });
}

function cell(v) {
  if (v === null || v === undefined || v === '') return {};
  if (typeof v === 'number' && Number.isFinite(v)) return { userEnteredValue: { numberValue: v } };
  return { userEnteredValue: { stringValue: String(v) } }; // 一律當文字，不會被當成公式
}
function rowCells(header, obj, raw = []) {
  return header.map((h, c) => (h && h in obj && !h.startsWith('_') ? cell(obj[h]) : cell(raw[c] ?? null)));
}
function rowsToBlocks(rowNums) {
  // 把列號整理成連續區塊，由下往上刪，才不會影響上面的列號
  const sorted = [...new Set(rowNums)].sort((a, b) => b - a);
  const blocks = [];
  for (const r of sorted) {
    const last = blocks[blocks.length - 1];
    if (last && last.start === r + 1) last.start = r; else blocks.push({ start: r, end: r + 1 });
  }
  return blocks;
}

/**
 * 一次寫入（同一個 batchUpdate，要嘛全部成功、要嘛全部不動）：
 *   fresh：剛讀到的最新資料（readAll 的結果）
 *   upsertSongs：要新增或更新的歌曲
 *   deleteSongIds：要刪除的歌曲（連同它們的句子）
 *   linesBySong：{ song_id: [句子…] }，整首歌的句子換成這些
 */
export async function writeChanges(fresh, { upsertSongs = [], deleteSongIds = [], linesBySong = {} }) {
  const { songs: sm, lines: lm } = fresh.meta;
  const requests = [];

  // 1. 更新已存在的歌曲列（先做，這時列號還沒變）
  const newSongs = [];
  for (const s of upsertSongs) {
    const old = fresh.songs.find((x) => x.song_id === s.song_id);
    if (old) {
      requests.push({ updateCells: {
        start: { sheetId: sm.sheetId, rowIndex: old._row, columnIndex: 0 },
        rows: [{ values: rowCells(sm.header, s, old._raw) }], fields: 'userEnteredValue',
      } });
    } else newSongs.push(s);
  }

  // 2. 新增列（加在最後面）。先加再刪：加在下面不影響上面舊列的列號，
  //    也避免「刪光所有非凍結列」這種 Google 不允許的情況。
  if (newSongs.length) requests.push({ appendCells: { sheetId: sm.sheetId, rows: newSongs.map((s) => ({ values: rowCells(sm.header, s) })), fields: 'userEnteredValue' } });
  const newLines = Object.values(linesBySong).flat();
  if (newLines.length) requests.push({ appendCells: { sheetId: lm.sheetId, rows: newLines.map((l) => ({ values: rowCells(lm.header, l) })), fields: 'userEnteredValue' } });

  // 3. 刪除舊列（由下往上）
  const delSongRows = fresh.songs.filter((s) => deleteSongIds.includes(s.song_id)).map((s) => s._row);
  const replaced = new Set([...deleteSongIds, ...Object.keys(linesBySong)]);
  const delLineRows = fresh.lines.filter((l) => replaced.has(l.song_id)).map((l) => l._row);
  for (const b of rowsToBlocks(delSongRows)) requests.push({ deleteDimension: { range: { sheetId: sm.sheetId, dimension: 'ROWS', startIndex: b.start, endIndex: b.end } } });
  for (const b of rowsToBlocks(delLineRows)) requests.push({ deleteDimension: { range: { sheetId: lm.sheetId, dimension: 'ROWS', startIndex: b.start, endIndex: b.end } } });

  if (requests.length) await call(':batchUpdate', { method: 'POST', body: { requests } });
}
