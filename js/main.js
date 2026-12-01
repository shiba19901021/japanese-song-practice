// 進入點：啟動流程（設定 → 登入 → 讀取試算表）＋簡易的網址 # 路由
//   #/            歌曲列表
//   #/new         新增歌曲
//   #/edit/<id>   編輯歌曲
//   #/tap/<id>    打點編輯器
//   #/play/<id>   播放畫面
//   #/playlists   播放清單
//   #/playlist/<id> 編輯一個播放清單
//   #/trash       垃圾桶
//   #/settings    設定
//   #/help        使用說明
//   #/changelog   更新紀錄

import { renderList } from './views/list.js';
import { renderEdit } from './views/edit.js';
import { renderTap } from './views/tap.js';
import { renderPlayer } from './views/player.js';
import { renderSettings, renderLogin } from './views/settings.js';
import { renderTrash } from './views/trash.js';
import { renderPlaylists, renderPlaylist } from './views/playlists.js';
import { renderHelp, renderChangelog } from './views/info.js';
import { getClientId, hasValidToken, currentEmail, preloadGis } from './auth.js';
import { getSpreadsheetId } from './sheets.js';
import { loadAll, isLoaded } from './store.js';
import { esc } from './util.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');
let cleanup = null;
let currentHash = location.hash;
let reverting = false;

preloadGis();
// 第 1～2 步原型存在瀏覽器裡的假資料已經用不到，清掉
try { localStorage.removeItem('jsp.localdb.v1'); } catch { /* 忽略 */ }

function drawNav() {
  nav.innerHTML = `${hasValidToken() && currentEmail() ? `<span class="who"><span class="ms">alternate_email</span>${esc(currentEmail())}</span>` : ''}`
    + '<a class="icon" href="#/help" title="使用說明" aria-label="使用說明"><span class="ms">help</span></a>'
    + '<a class="icon" href="#/changelog" title="更新紀錄" aria-label="更新紀錄"><span class="ms">history</span></a>'
    + `${isLoaded() ? '<a class="icon" href="#/trash" title="垃圾桶" aria-label="垃圾桶"><span class="ms">delete</span></a>' : ''}`
    + '<a class="icon" href="#/settings" title="設定" aria-label="設定"><span class="ms">settings</span></a>';
}

/** 確保可以使用資料；不行時畫出對應畫面並回傳 false */
async function ensureReady() {
  if (isLoaded()) return true;
  if (!getClientId() || !getSpreadsheetId()) { renderSettings(app, { onDone: restart }); return false; }
  if (!hasValidToken()) { renderLogin(app, { onDone: boot }); return false; }
  app.innerHTML = '<p class="empty">讀取歌庫中…</p>';
  try {
    await loadAll();
    return true;
  } catch (e) {
    console.error(e);
    if (e.code === 'needs-setup' || e.code === 'not-found' || e.code === 'no-sheet' || e.code === 'forbidden') {
      renderSettings(app, { problem: e, onDone: restart });
    } else {
      app.innerHTML = `<div class="card"><p class="hint error">${esc(e.message || String(e))}</p><button class="btn" id="retry">再試一次</button></div>`;
      app.querySelector('#retry').addEventListener('click', boot);
    }
    return false;
  }
}

async function route() {
  if (reverting) { reverting = false; return; }
  // 有未儲存的變更時，先確認
  if (cleanup?.isDirty?.() && !confirm('有未儲存的變更，確定要離開這個畫面嗎？')) {
    reverting = true;
    location.hash = currentHash;
    return;
  }
  currentHash = location.hash;
  if (cleanup) { cleanup(); cleanup = null; }
  drawNav();
  const [, view, id] = (location.hash.slice(1) || '/').split('/');
  window.scrollTo(0, 0);
  if (view === 'settings') { renderSettings(app, { onDone: restart }); return; }
  if (view === 'help') { renderHelp(app); return; }
  if (view === 'changelog') { renderChangelog(app); return; }
  if (!(await ensureReady())) { drawNav(); return; }
  drawNav();
  const sid = decodeURIComponent(id || '');
  if (view === 'new') cleanup = renderEdit(app, null);
  else if (view === 'edit') cleanup = renderEdit(app, sid);
  else if (view === 'tap') cleanup = renderTap(app, sid);
  else if (view === 'play') cleanup = renderPlayer(app, sid);
  else if (view === 'trash') cleanup = renderTrash(app);
  else if (view === 'playlists') cleanup = renderPlaylists(app);
  else if (view === 'playlist') cleanup = renderPlaylist(app, sid);
  else cleanup = renderList(app);
  if (typeof cleanup !== 'function') cleanup = null;
}

/** 登入完成或按「再試一次」：重新走一次路由 */
function boot() { route(); }
/** 改了設定：整頁重新載入，用新的設定讀資料（登入狀態會保留） */
function restart() { location.hash = '#/'; location.reload(); }

window.addEventListener('hashchange', route);
route();

// 點過 YouTube 影片後，鍵盤焦點會跑進影片裡，網站的快捷鍵就收不到。
// 偵測到焦點進入影片時，把它拉回網站（影片本身的點擊不受影響）。
window.addEventListener('blur', () => {
  setTimeout(() => {
    const a = document.activeElement;
    if (a && a.tagName === 'IFRAME') { a.blur(); window.focus(); }
  }, 0);
});

// 用滑鼠按過的按鈕不保留焦點，免得之後按空白鍵／Enter 又觸發同一個按鈕
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && e.detail > 0) b.blur();
});
