// 振假名格式 jp_ruby 的解析
//
// 規則：
//   今日{きょう}は      → 大括號裡的讀音套用到它前面「連續的漢字」（々 〆 ヶ 也算漢字）
//   東京|大学{だいがく}  → 用 | 把不標讀音的詞和要標的詞隔開（| 本身不顯示）
//   [本気]{マジ}         → 中括號明確指定要標讀音的範圍（可含假名、英文）
//   沒有大括號的字就不標讀音。

import { esc } from './util.js';

const TOKEN = /\[([^\]\n]+)\]\{([^}\n]*)\}|([\p{Script=Han}々〆ヶ]+)\{([^}\n]*)\}|\|/gu;

/** 解析成片段陣列：{ text, reading? } */
export function parseRuby(src) {
  const out = [];
  const s = String(src ?? '');
  let last = 0;
  for (const m of s.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    if (m[0] === '|') { /* 分隔符號，不輸出 */ }
    else {
      const base = m[1] ?? m[3];
      const reading = (m[2] ?? m[4]).trim();
      out.push(reading ? { text: base, reading } : { text: base });
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** 轉成可放進頁面的 HTML（含 <ruby>） */
export function rubyToHtml(src) {
  return parseRuby(src)
    .map((p) => (p.reading ? `<ruby>${esc(p.text)}<rt>${esc(p.reading)}</rt></ruby>` : esc(p.text)))
    .join('');
}

const HAN_ONLY = /^[\p{Script=Han}々〆ヶ]+$/u;
const ENDS_HAN = /[\p{Script=Han}々〆ヶ]$/u;

/** parseRuby 的反向：片段陣列 → jp_ruby 文字（再解析會得到同樣的片段） */
export function serializeRuby(segs) {
  let out = '';
  let prevPlainHan = false; // 上一段是「沒標讀音、以漢字結尾」的文字
  for (const p of segs) {
    if (!p.text) continue;
    if (p.reading) {
      if (HAN_ONLY.test(p.text)) out += (prevPlainHan ? '|' : '') + p.text + '{' + p.reading + '}';
      else out += '[' + p.text + ']{' + p.reading + '}';
      prevPlainHan = false;
    } else {
      out += p.text;
      prevPlainHan = ENDS_HAN.test(p.text);
    }
  }
  return out;
}

/** 去掉振假名標記的純日文 */
export function rubyToPlain(src) {
  return parseRuby(src).map((p) => p.text).join('');
}
