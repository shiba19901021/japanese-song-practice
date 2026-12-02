// 使用說明（#/help）與更新紀錄（#/changelog）：不用登入也能看

import { CHANGELOG } from '../changelog.js';
import { esc } from '../util.js';

const back = '<div class="actions"><a class="btn" href="#/">回歌曲列表</a></div>';

const HELP = [
  ['start', 'login', '開始使用', `
    <ol>
      <li>第一次打開網站會先到「設定」：貼上大狗柴給你的 <b>Client ID</b> 和<b>共用試算表的網址</b>，按儲存。</li>
      <li>用 Google 帳號登入。看到「這個應用程式未經驗證」是正常的，按「進階」→「前往」繼續。</li>
      <li>網站更新加了新欄位時，到「設定」按一次「建立工作表／補齊欄位」（已有的資料不會被動到）。</li>
    </ol>
    <p class="hint">網站主要在電腦上編輯；手機用來看歌詞、播歌、點歌就夠了。手機瀏覽器可以「加到主畫面」，像 App 一樣打開。</p>`],
  ['list', 'library_music', '歌曲列表', `
    <ul>
      <li>搜尋框可以找曲名、歌手、標籤；旁邊的兩個按鈕切換<b>卡片</b>或<b>清單</b>顯示。</li>
      <li>下面一排按鈕可以篩選：全部、<b>我的最愛</b>、<b>我新增的</b>、語言、自訂標籤；<b>歌手</b>用下拉選單選。</li>
      <li>歌曲上的<b>愛心</b>是加入我的最愛（每個帳號各自的）；旁邊的<b>清單圖示</b>是把歌加進播放清單。</li>
    </ul>`],
  ['add', 'add_circle', '新增歌曲', `
    <ol>
      <li>按「新增歌曲」，填曲名、歌手、YouTube 網址。整場演唱會的影片，用「從幾分幾秒開始／到幾分幾秒結束」框出這首歌。</li>
      <li>選<b>語言</b>：不是日文的歌不會出現振假名工具，中文歌不會出現翻譯工具。<b>標籤</b>可以自己取，用逗號分開。</li>
      <li>加歌詞，三種方式都在歌詞上方的工作列「加入歌詞」：
        <ul>
          <li><b>貼上歌詞</b>：一行一句整段貼上。</li>
          <li><b>從 LRCLIB 匯入</b>：用曲名和歌手搜尋，常常連時間碼都有。演唱會現場版時間大多對不上，建議勾「只匯入文字」再自己打點。</li>
          <li><b>新增一句</b>：一句一句手打。</li>
        </ul></li>
      <li>記得按右下角的<b>儲存</b>。</li>
    </ol>`],
  ['ruby', 'translate', '振假名和翻譯', `
    <ul>
      <li><b>自動標振假名</b>：只處理還沒確認過的句子。第一次要下載約 18 MB 的字典，等幾秒。</li>
      <li>自動標的讀音難免有錯，在「預覽」欄<b>直接點漢字</b>就能改讀音。也可以在日文欄直接寫：<code>漢字{かんじ}</code>；相鄰的詞用 <code>|</code> 隔開；要指定範圍用 <code>[今日]{きょう}</code>。按「振假名寫法」有完整說明。</li>
      <li>翻譯：按「① 用 Google 翻譯開啟」，複製翻譯結果，再按「② 貼上中文翻譯」貼回來，會照編號對應到每一句。</li>
      <li>自動產生的讀音和翻譯只是草稿；<b>你手動改過、確認過的不會被自動功能蓋掉</b>。</li>
      <li>每一句右邊的 <b>♪</b> 可以重複聽那一句，方便邊聽邊改。</li>
    </ul>`],
  ['time', 'timer', '對時間（打點、整體偏移）', `
    <ul>
      <li><b>打點</b>：在編輯頁按「打點」，播放影片，每句開始唱的時候按 <kbd>Enter</kbd> 記下時間並跳到下一句；打錯按 <kbd>Backspace</kbd> 回上一句重打；<kbd>空白鍵</kbd>播放／暫停。打完記得按「儲存時間軸」。</li>
      <li><b>整體偏移</b>：整首歌詞都早了或晚了一樣多時，用工作列的 −1／−0.1／+0.1／+1 秒一起移，也可以輸入自訂秒數。</li>
    </ul>`],
  ['play', 'play_circle', '播放畫面', `
    <ul>
      <li>鍵盤：<kbd>空白鍵</kbd> 播放／暫停、<kbd>←</kbd> 上一句、<kbd>→</kbd> 下一句、<kbd>↑</kbd> 重播這句、<kbd>↓</kbd> 回第一句。</li>
      <li>影片右邊的<b>下一首</b>直接換歌：有播放清單就照清單，沒有就隨機挑一首。</li>
      <li><b>單句循環</b>一直重複目前這句；<b>A 點／B 點</b>或「選兩句」可以重複一段。</li>
      <li>可以調<b>速度</b>、要不要顯示中文／日文／振假名／下一句、字體大小，也可以全螢幕。</li>
      <li>「播完」可以選隨機播下一首、停止、或這首從頭再播。</li>
      <li>有伴奏版的歌，可以在原曲和伴奏之間切換，會跳到同一句。</li>
    </ul>`],
  ['ktv', 'graphic_eq', '伴奏（KTV）版', `
    <ul>
      <li>在編輯頁右邊「版本」卡片貼上伴奏影片的 YouTube 網址，選這支影片是哪一種，按「建立伴奏版」。</li>
      <li><b>用原曲影片去人聲做的</b>：時間跟原曲一樣，時間碼直接沿用。<b>另一支長度不同的影片</b>：建好後再用整體偏移或打點對準。</li>
      <li>想自己做伴奏影片，按「自己做伴奏影片的教學」照步驟做。</li>
      <li>原曲和伴奏版各改各的，改其中一版不會影響另一版。</li>
    </ul>`],
  ['pl', 'queue_music', '播放清單', `
    <ul>
      <li>列表上方的「播放清單」可以建立好幾個清單，調整順序，照順序或隨機播。</li>
      <li>勾「<b>共用給大家</b>」，所有人都看得到、都能加歌和調順序；只有建立的人能刪除清單或取消共用。</li>
      <li>電腦在播清單時，用手機把歌加進同一個清單，電腦播完這首會接著播新加的歌，像 KTV 點歌一樣。</li>
    </ul>`],
  ['trash', 'delete', '垃圾桶', `
    <ul>
      <li>在編輯頁刪除的歌會先進右上角的<b>垃圾桶</b>，歌詞和時間碼都還在，可以還原，不會自動清掉。</li>
      <li>在垃圾桶按「永久刪除」才會真的從試算表移除，之後就救不回來了。</li>
    </ul>`],
  ['note', 'info', '注意事項', `
    <ul>
      <li>大家共用同一份試算表。兩個人同時改同一首歌時，後儲存的人會看到提示，可以選擇覆蓋對方的修改，或先不儲存、重新整理看最新內容。</li>
      <li>直接在試算表裡手改的內容，網站不會知道有人改過；手改前最好先確認沒有人正在網站上編輯那首歌，改完重新整理網頁。</li>
    </ul>`],
  ['admin', 'person_add', '新增使用者（網站管理員）', `
    <p class="hint">這兩個步驟只有網站管理員的帳號能做，其他人打開連結會顯示沒有權限。</p>
    <ol>
      <li><b>讓他能用 Google 登入</b>：到 <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener noreferrer">Google Cloud 的「目標對象」頁</a>，確認左上角是這個網站的專案，在「測試使用者」按「Add users」，加入朋友的 Gmail。沒加的人登入會出現「403 access_denied」。</li>
      <li><b>讓他能讀寫歌庫</b>：打開共用的 Google 試算表，按右上角「共用」，加入同一個 Gmail，權限選「編輯者」。</li>
      <li>把網站網址、Client ID 和試算表網址傳給他，第一次打開時貼到「設定」頁。</li>
    </ol>`],
];

export function renderHelp(root) {
  root.innerHTML = `
    <div class="info-page">
      <div class="page-head"><h2>使用說明</h2>${back}</div>
      <nav class="help-toc">${HELP.map(([id, icon, title]) => `<a class="chip" href="#/help" data-to="${id}"><span class="ms">${icon}</span>${title}</a>`).join('')}</nav>
      ${HELP.map(([id, icon, title, body]) => `
        <section class="card help-sec" id="help-${id}">
          <h3><span class="ms">${icon}</span>${title}</h3>
          ${body}
        </section>`).join('')}
    </div>`;
  root.querySelector('.help-toc').addEventListener('click', (e) => {
    const a = e.target.closest('[data-to]'); if (!a) return;
    e.preventDefault();
    root.querySelector('#help-' + a.dataset.to).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

export function renderChangelog(root) {
  root.innerHTML = `
    <div class="info-page">
      <div class="page-head"><h2>更新紀錄</h2>${back}</div>
      ${CHANGELOG.map((v) => `
        <section class="card log-entry">
          <h3><span class="ms">event</span>${esc(v.date)}</h3>
          <ul>${v.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        </section>`).join('')}
    </div>`;
}
