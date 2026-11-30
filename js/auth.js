// Google 登入（Google Identity Services 的權杖模式，純前端，不需要伺服器）
//
// - 權杖大約 1 小時過期，過期後一定要使用者按一下按鈕才能換新的（Google 的規定）。
//   這裡的做法：需要權杖但已過期時，畫面上方跳出「重新登入」提示，按下後繼續原本的動作。
// - 權杖暫存在 sessionStorage：同一個分頁重新整理不用再登入，關掉分頁就清掉。

import { CLIENT_ID } from './config.js';

const SCOPES = 'https://www.googleapis.com/auth/spreadsheets openid email';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TOKEN_KEY = 'jsp.token.v1';
const CLIENT_KEY = 'jsp.clientId';
const EMAIL_KEY = 'jsp.lastEmail';

export class AuthError extends Error {}

export function getClientId() {
  if (CLIENT_ID) return CLIENT_ID;
  try { return localStorage.getItem(CLIENT_KEY) || ''; } catch { return ''; }
}
export function setClientId(v) { try { localStorage.setItem(CLIENT_KEY, v.trim()); } catch { /* 忽略 */ } }
export const clientIdFromConfig = () => !!CLIENT_ID;

let saved = null;
try { saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY)); } catch { /* 沒有就算了 */ }

export function currentEmail() { return saved?.email || null; }
export function hasValidToken() { return !!saved && saved.exp - Date.now() > 60_000; }

// ---------- 載入 Google 的程式庫 ----------
let gisPromise = null;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gisPromise = null; reject(new Error('無法載入 Google 登入程式，請檢查網路')); };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}
// 先載入，讓按下登入按鈕時可以立刻開視窗（不然瀏覽器可能擋彈出視窗）
export function preloadGis() { return loadGis().catch(() => {}); }

/**
 * 開 Google 登入視窗。必須在按鈕的 click 事件裡「直接」呼叫。
 * 回傳 Promise，成功時 resolve 使用者信箱。
 */
export function signIn() {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) { reject(new Error('Google 登入程式還沒載入完成，請再按一次')); loadGis(); return; }
    const clientId = getClientId();
    if (!clientId) { reject(new Error('還沒設定 Client ID')); return; }
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      login_hint: localStorage.getItem(EMAIL_KEY) || undefined,
      callback: async (resp) => {
        if (resp.error) { reject(new Error('登入失敗：' + resp.error)); return; }
        if (!google.accounts.oauth2.hasGrantedAllScopes(resp, SHEETS_SCOPE)) {
          reject(new Error('沒有取得試算表的權限。登入時請勾選「查看、編輯、建立及刪除您的 Google 試算表」。'));
          return;
        }
        let email = null;
        try {
          const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + resp.access_token } });
          if (r.ok) email = (await r.json()).email || null;
        } catch { /* 拿不到信箱也能用 */ }
        saved = { token: resp.access_token, exp: Date.now() + Number(resp.expires_in || 3599) * 1000, email };
        try {
          sessionStorage.setItem(TOKEN_KEY, JSON.stringify(saved));
          if (email) localStorage.setItem(EMAIL_KEY, email);
        } catch { /* 忽略 */ }
        hideBanner();
        resolve(email);
      },
      error_callback: (err) => {
        reject(new Error(err?.type === 'popup_closed' ? '登入視窗被關掉了' :
          err?.type === 'popup_failed_to_open' ? '登入視窗被瀏覽器擋住了，請允許這個網站開彈出視窗' : '登入失敗'));
      },
    });
    client.requestAccessToken();
  });
}

export function signOut() {
  saved = null;
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* 忽略 */ }
}

/** 權杖被 Google 拒絕（例如過期或被撤銷）時呼叫 */
export function invalidateToken() { signOut(); }

/**
 * 取得有效權杖；過期就跳出「重新登入」提示，等使用者按下並登入成功後才回傳。
 */
export async function getToken() {
  if (hasValidToken()) return saved.token;
  await waitForRelogin();
  return saved.token;
}

// ---------- 重新登入提示 ----------
let waiters = [];
function waitForRelogin() {
  return new Promise((resolve, reject) => { waiters.push({ resolve, reject }); showBanner(); });
}
function showBanner() {
  let el = document.getElementById('authBanner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'authBanner';
    el.className = 'auth-banner';
    el.innerHTML = '<span>Google 登入已過期（約每小時一次），按右邊的按鈕繼續。你的修改不會遺失。</span>' +
      '<button class="btn primary" type="button">重新登入</button><span class="err"></span>';
    document.body.appendChild(el);
    el.querySelector('button').addEventListener('click', () => {
      el.querySelector('.err').textContent = '';
      signIn().then(() => {
        const w = waiters; waiters = [];
        w.forEach((x) => x.resolve());
      }).catch((e) => { el.querySelector('.err').textContent = e.message; });
    });
  }
  loadGis();
  el.hidden = false;
}
function hideBanner() { const el = document.getElementById('authBanner'); if (el) el.hidden = true; }
