// 共用小工具

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 「1:23.4」「83.4」「1:02:03」→ 秒數；空白回傳 null；格式錯誤回傳 NaN */
export function parseTime(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  if (!/^\d+(:\d{1,2})*(\.\d+)?$/.test(s)) return NaN;
  return s.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

/** 秒數 → 「1:23.4」；null → 空字串 */
export function formatTime(sec, digits = 1) {
  if (sec == null || Number.isNaN(sec)) return '';
  const neg = sec < 0;
  let v = Math.abs(sec);
  const h = Math.floor(v / 3600); v -= h * 3600;
  const m = Math.floor(v / 60); v -= m * 60;
  let ss = v.toFixed(digits);
  if (Number(ss) >= 60) { ss = (0).toFixed(digits); }
  if (v < 10) ss = '0' + ss;
  return (neg ? '-' : '') + (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + ss;
}

export function uid(prefix = 's') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

/** 顯示用的帳號名稱：信箱 @ 前面那段 */
export function who(email) {
  const s = String(email || '').trim();
  return s ? s.split('@')[0] : '';
}
