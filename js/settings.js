// 個人設定：存在各自瀏覽器的 localStorage，不寫進共用試算表

const KEY = 'jsp.settings.v1';

export const DEFAULTS = {
  showZh: true,        // 顯示中文翻譯
  showJp: true,        // 顯示日文
  showFurigana: true,  // 顯示振假名
  showNext: true,      // 顯示下一句預覽
  nextStyle: 'dim',    // 下一句樣式：dim（淡一點）／same（同樣清楚）
  leadSec: 0.3,        // 提前顯示秒數（0～1.0）
  fontScale: 1,        // 歌詞字體大小倍率
  endAction: 'next',   // 播完一首（沒有播放清單時）：next（隨機下一首）／stop（停止）／restart（從頭再播）
  endActionV: 2,       // 設定版本：舊設定的「停止」改成新的預設「隨機下一首」，只做一次
};

let cache = null;

export function getSettings() {
  if (!cache) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 用預設值 */ }
    cache = { ...DEFAULTS, ...saved };
    if (saved.endActionV !== 2) { cache.endAction = 'next'; cache.endActionV = 2; }
  }
  return cache;
}

export function setSetting(key, value) {
  getSettings()[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* 存不了就只在這次有效 */ }
}
