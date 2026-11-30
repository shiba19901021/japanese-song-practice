// LRCLIB 歌詞搜尋（https://lrclib.net，免金鑰，瀏覽器可以直接呼叫）
// 時間碼是對錄音室版本的；演唱會現場版通常對不上，要用打點修。

const API = 'https://lrclib.net/api/search';

/** 搜尋。有歌手就用曲名＋歌手，沒有就只用曲名 */
export async function searchLyrics(title, artist) {
  const q = new URLSearchParams();
  q.set('track_name', title);
  if (artist) q.set('artist_name', artist);
  let r;
  try { r = await fetch(API + '?' + q.toString()); }
  catch { throw new Error('連不上 LRCLIB，請檢查網路後再試一次。'); }
  if (!r.ok) throw new Error(`LRCLIB 回應錯誤（${r.status}），請稍後再試。`);
  const list = await r.json();
  return (Array.isArray(list) ? list : []).filter((x) => !x.instrumental && (x.syncedLyrics || x.plainLyrics));
}

const STAMP = /\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]/g;

/** 有時間碼的歌詞 → [{ t: 秒, text }]，依時間排序，略過沒有文字的行 */
export function parseSynced(lrc) {
  const out = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)];
    if (!stamps.length) continue;
    const text = raw.replace(STAMP, '').trim();
    if (!text) continue; // 只有時間碼的行通常是間奏
    for (const m of stamps) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** 純文字歌詞 → 一行一句，略過空行 */
export function parsePlain(text) {
  return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}
