// 自動標振假名（kuroshiro + kuromoji，在瀏覽器裡執行）
//
// 字典約 18 MB，只有第一次按「自動標振假名」時才下載，播放畫面完全不會載入。
// 結果只當初稿：呼叫的地方要負責跳過已確認（confirmed）的句子。

import { parseRuby, rubyToPlain, serializeRuby } from './ruby.js';

const BASE = new URL('../vendor/', import.meta.url).href;
let ready = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('載入失敗：' + src));
    document.head.appendChild(s);
  });
}

/** 載入程式和字典（只做一次） */
export function loadFurigana() {
  if (!ready) {
    ready = (async () => {
      await loadScript(BASE + 'kuroshiro/kuroshiro.min.js');
      await loadScript(BASE + 'kuroshiro/kuroshiro-analyzer-kuromoji.min.js');
      const Kuroshiro = window.Kuroshiro.default || window.Kuroshiro;
      const Analyzer = window.KuromojiAnalyzer.default || window.KuromojiAnalyzer;
      const k = new Kuroshiro();
      // kuromoji 會用 path.join 接檔名，完整網址的「//」會被吃掉，所以用相對於網頁的路徑
      await k.init(new Analyzer({ dictPath: new URL('kuromoji-dict/', BASE).pathname }));
      return k;
    })().catch((e) => { ready = null; throw new Error('振假名字典載入失敗，請檢查網路後再試一次。（' + (e.message || e) + '）'); });
  }
  return ready;
}

const KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}ー・]+$/u;

/** 把一句日文自動標上振假名，回傳 jp_ruby 格式。原本的標記會先拿掉。 */
export async function autoRuby(jpRuby) {
  const k = await loadFurigana();
  const plain = rubyToPlain(jpRuby);
  if (!plain.trim()) return plain;
  // 原文裡如果剛好有 { } [ ] |，會和標記格式衝突，這種句子不自動標
  if (/[{}[\]|]/.test(plain)) return null;
  const out = await k.convert(plain, { mode: 'okurigana', to: 'hiragana', delimiter_start: '{', delimiter_end: '}' });
  // 字典不認得的字可能會回傳非假名的「讀音」，這種就不標
  const segs = parseRuby(out).map((p) => (p.reading && !KANA.test(p.reading) ? { text: p.text } : p));
  const result = serializeRuby(segs);
  // 安全檢查：去掉標記後必須和原文一模一樣，否則不採用
  return rubyToPlain(result) === plain ? result : null;
}
