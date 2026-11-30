// YouTube IFrame API 的載入與網址解析

let apiPromise = null;

export function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev && prev(); resolve(window.YT); };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    });
  }
  return apiPromise;
}

/** 從各種 YouTube 網址取出影片 ID；取不到回傳 null */
export function parseVideoId(url) {
  const s = String(url ?? '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (u.hostname.endsWith('youtube.com') || u.hostname.endsWith('youtube-nocookie.com')) {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/\/(embed|shorts|live|v)\/([\w-]{11})/);
      if (m) return m[2];
    }
  } catch { /* 不是網址 */ }
  return null;
}

export const ERROR_TEXT = {
  2: '影片網址格式不對',
  5: '瀏覽器無法播放這支影片',
  100: '影片不存在或已被設為私人',
  101: '上傳者不允許這支影片嵌入其他網站',
  150: '上傳者不允許這支影片嵌入其他網站',
  153: '影片載入時缺少來源資訊',
};
