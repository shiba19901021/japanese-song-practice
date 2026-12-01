// 設定頁（不用登入也能開）：Client ID、試算表網址、帳號、建立工作表

import { getClientId, setClientId, clientIdFromConfig, currentEmail, signOut, signIn, hasValidToken } from '../auth.js';
import { getSpreadsheetId, setSpreadsheetId, parseSpreadsheetId, setupSheets } from '../sheets.js';
import { esc } from '../util.js';

/** problem：從啟動流程帶過來的錯誤（例如缺工作表） */
export function renderSettings(root, { problem, onDone } = {}) {
  const sid = getSpreadsheetId();
  root.innerHTML = `
    <div class="page-head"><h2>設定</h2>${sid && getClientId() ? '<div class="actions"><a class="btn" href="#/">回歌曲列表</a></div>' : ''}</div>
    ${problem ? `<p class="notice">${esc(problem.message || problem)}</p>` : ''}
    <form class="card form-grid" id="setForm" autocomplete="off">
      ${clientIdFromConfig() ? '' : `
      <label class="wide">Google OAuth Client ID
        <input name="clientId" value="${esc(getClientId())}" placeholder="xxxxxxxx.apps.googleusercontent.com">
      </label>`}
      <label class="wide">共用試算表的網址
        <input name="sheet" value="${sid ? esc('https://docs.google.com/spreadsheets/d/' + sid + '/edit') : ''}" placeholder="https://docs.google.com/spreadsheets/d/…">
      </label>
      <p class="hint wide">這些設定只存在這台電腦的瀏覽器裡，不會上傳。兩個人各自輸入一次同一份試算表的網址。</p>
      <div class="wide"><button class="btn primary" id="saveSet">儲存設定</button> <span class="hint" id="setMsg"></span></div>
    </form>

    <div class="card">
      <h3><span class="ms">account_circle</span>帳號</h3>
      <p>${hasValidToken() ? `已登入：${esc(currentEmail() || '（拿不到信箱）')}` : '尚未登入'}</p>
      ${hasValidToken() ? '<button class="btn" id="logout">登出</button>' : ''}
    </div>

    <div class="card">
      <h3><span class="ms">table_chart</span>試算表的工作表</h3>
      <p class="hint">試算表需要 <code>songs</code>、<code>lines</code>、<code>favorites</code>、<code>playlists</code> 四張工作表，第一列是欄位名稱。新的空白試算表可以按下面的按鈕自動建立；已有資料的不會被動到，只會補上缺少的欄位。</p>
      <button class="btn" id="setup">建立工作表／補齊欄位</button> <span class="hint" id="setupMsg"></span>
    </div>
  `;

  const setMsg = root.querySelector('#setMsg');
  root.querySelector('#saveSet').addEventListener('click', (e) => {
    e.preventDefault();
    const f = new FormData(root.querySelector('#setForm'));
    if (f.has('clientId')) {
      const cid = String(f.get('clientId')).trim();
      if (!/\.apps\.googleusercontent\.com$/.test(cid)) { setMsg.textContent = 'Client ID 應該以 .apps.googleusercontent.com 結尾'; setMsg.classList.add('error'); return; }
      setClientId(cid);
    }
    const id = parseSpreadsheetId(f.get('sheet'));
    if (!id) { setMsg.textContent = '看不懂這個試算表網址'; setMsg.classList.add('error'); return; }
    setSpreadsheetId(id);
    setMsg.classList.remove('error');
    setMsg.textContent = '已儲存';
    onDone && onDone();
  });

  root.querySelector('#logout')?.addEventListener('click', () => { signOut(); location.hash = '#/'; location.reload(); });

  root.querySelector('#setup').addEventListener('click', async (e) => {
    const msg = root.querySelector('#setupMsg');
    const btn = e.currentTarget;
    if (!getSpreadsheetId()) { msg.textContent = '請先儲存試算表網址'; return; }
    btn.disabled = true;
    try {
      if (!hasValidToken()) { msg.textContent = '請在跳出的視窗登入…'; await signIn(); }
      msg.textContent = '處理中…';
      await setupSheets();
      msg.textContent = '完成！';
      onDone && onDone();
    } catch (err) {
      msg.textContent = err.message || String(err);
    } finally { btn.disabled = false; }
  });
}

/** 登入畫面 */
export function renderLogin(root, { onDone } = {}) {
  root.innerHTML = `
    <div class="login card">
      <div class="logo"><span class="ms">music_note</span></div>
      <h2>唱歌學語言</h2>
      <p>請用 Google 帳號登入。只有被分享歌庫試算表的帳號看得到內容。</p>
      <p><button class="btn primary big" id="login"><span class="ms">login</span>用 Google 登入</button></p>
      <p class="hint" id="loginMsg"></p>
      <p class="hint">第一次登入時，Google 會顯示「這個應用程式未經 Google 驗證」，這是正常的：點「繼續」，並勾選允許存取試算表。</p>
      <p><a href="#/settings">設定</a></p>
    </div>
  `;
  root.querySelector('#login').addEventListener('click', () => {
    const msg = root.querySelector('#loginMsg');
    msg.textContent = '';
    signIn().then(() => onDone && onDone()).catch((e) => { msg.textContent = e.message; });
  });
}
