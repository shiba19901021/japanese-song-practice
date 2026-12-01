// 編輯畫面：歌曲資料、逐句文字、版本（原曲／伴奏）設定。打點在「打點」畫面。

import { splitTags, getSong, getLines, saveSong, deleteSong, getVersions, copyAsVersion, snapshot } from '../store.js';
import { parseVideoId, loadYouTubeApi, ERROR_TEXT } from '../youtube.js';
import { esc, parseTime, formatTime } from '../util.js';
import { parseRuby, serializeRuby, rubyToPlain } from '../ruby.js';
import { autoRuby } from '../furigana.js';
import { runWrite } from '../ui.js';
import { LANGS, langOf } from '../fields.js';
import { searchLyrics, parseSynced, parsePlain } from '../lrclib.js';

export function renderEdit(root, songId) {
  const song = songId ? getSong(songId) : null;
  if (songId && !song) { root.innerHTML = '<p class="empty">找不到這首歌。<a href="#/">回列表</a></p>'; return; }
  const original = songId ? getLines(songId) : [];
  const rows = original.map((l) => ({ ...l, _orig: l }));
  const versions = song ? getVersions(song) : [];
  const others = versions.filter((v) => v.song_id !== songId);
  // 開啟時各版本的修改時間，存檔時用來偵測別人是否改過
  let expect = song ? snapshot([songId]) : {};
  let dirty = false;
  let loopRange = null; // 邊聽邊改：正在重複播放的句子 { row, start, end }

  root.innerHTML = `
    <div class="page-head">
      <h2>${song ? '編輯歌曲' : '新增歌曲'} ${song?.version_label ? `<span class="tag">${esc(song.version_label)}</span>` : ''}</h2>
      <div class="actions">
        ${song ? `<a class="btn" href="#/tap/${esc(song.song_id)}"><span class="ms">touch_app</span>打點</a><a class="btn" href="#/play/${esc(song.song_id)}"><span class="ms">play_circle</span>到播放畫面</a>` : ''}
        <a class="btn" href="#/"><span class="ms">arrow_back</span>回列表</a>
      </div>
    </div>
    ${song && !song.youtube_url ? '<p class="notice">這是新複製的版本，請先填入這個版本的 YouTube 影片網址，再按儲存。</p>' : ''}
    ${song?.created_by ? `<p class="hint">新增者：${esc(song.created_by)}</p>` : ''}
    ${song?.updated_by ? `<p class="hint">最後修改：${esc(song.updated_by)}，${esc(new Date(song.updated_at).toLocaleString('zh-TW', { hour12: false }))}</p>` : ''}
    <div class="edit-top ${song ? '' : 'single'}">
    <form id="songForm" class="card form-grid" autocomplete="off">
      <h3 class="wide"><span class="ms">music_note</span>歌曲基本資訊</h3>
      <label>曲名<input name="title" required value="${esc(song?.title)}"></label>
      <label>歌手<input name="artist" value="${esc(song?.artist)}"></label>
      <label class="wide">YouTube 影片網址<input name="youtube_url" required value="${esc(song?.youtube_url)}" placeholder="https://youtu.be/…"></label>
      <label>從幾分幾秒開始<input name="clip_start_sec" value="${esc(formatTime(song?.clip_start_sec))}" placeholder="例如 0:15，空白＝影片開頭"></label>
      <label>到幾分幾秒結束<input name="clip_end_sec" value="${esc(formatTime(song?.clip_end_sec))}" placeholder="例如 5:38，空白＝影片結尾"></label>
      <p class="hint wide">整場演唱會的影片，用這兩格設定這首歌的範圍。時間可以寫「5:38」或「338」，也可以帶小數。</p>
      <label>語言<select name="lang">${LANGS.map(([k, n]) => `<option value="${k}" ${langOf(song) === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="wide">標籤<input name="tags" value="${esc(song?.tags)}" placeholder="例如：演唱會, 想練（用逗號分隔，可以留空）"></label>
      ${versions.length > 1 ? `<label>版本名稱<input name="version_label" value="${esc(song.version_label)}" placeholder="例如 原曲、伴奏"></label>` : ''}
    </form>


    ${song ? `
    <div class="card">
      <h3><span class="ms">layers</span>版本</h3>
      ${others.length ? `
        <p>這首歌還有：${others.map((o) => `<a href="#/edit/${esc(o.song_id)}">${esc(o.version_label || '未命名版本')}</a>`).join('、')}</p>
        <p class="hint">各版本的歌詞、讀音、翻譯和時間都各自獨立，改這一版不會影響其他版本。</p>
      ` : '<p class="hint">只有一個版本。需要伴奏（KTV）版時，在下面加入。</p>'}
      <div class="ktv-panel" id="ktvPanel">
        <h4><span class="ms">graphic_eq</span>製作伴奏（KTV）版</h4>
        <label>伴奏影片的 YouTube 網址 <input id="ktvUrl" placeholder="https://youtu.be/…"></label>
        <p class="hint">這支伴奏影片是哪一種？</p>
        <div class="choice-cards">
          <label class="choice-card">
            <input type="radio" name="ktvTimeline" value="same" checked>
            <span class="choice-title"><span class="ms">content_copy</span>用原曲影片去人聲做的</span>
            <span class="choice-desc">時間軸和原曲一樣。開始／結束時間和時間碼原樣複製，不用重新打點。</span>
            <button type="button" class="btn small" data-open="dlgKtvHelp"><span class="ms">school</span>自己做伴奏影片的教學</button>
          </label>
          <label class="choice-card">
            <input type="radio" name="ktvTimeline" value="other">
            <span class="choice-title"><span class="ms">movie</span>另一支長度不同的影片</span>
            <span class="choice-desc">例如現成的 KTV 影片。時間碼改成從歌曲開頭算起，建好後用「整體偏移」或「打點」對準。</span>
          </label>
        </div>
        <p class="hint">歌詞、讀音和翻譯會複製一份過去當起點，之後兩個版本各改各的。</p>
        <div class="row-tools">
          <button type="button" class="btn primary" id="ktvCreate">建立伴奏版</button>
          <span class="hint" id="ktvMsg"></span>
        </div>
      </div>
    </div>` : ''}
    </div>


    <div class="card lyrics-card ${langOf(song) === 'ja' ? '' : 'no-ruby'} ${langOf(song) === 'zh' ? 'no-tr' : ''}">
      <div class="lyrics-head">
        <h3><span class="ms">lyrics</span>歌詞（一句一列）</h3>
        <button type="button" class="btn small ruby-only" data-open="dlgHelp"><span class="ms">help</span>振假名寫法</button>
      </div>

      <div class="workbar ${song && parseVideoId(song.youtube_url) ? '' : 'no-video'}">
        ${song && parseVideoId(song.youtube_url) ? `
        <div class="wb-player">
          <div class="video-box"><div id="yt"></div><div class="video-msg" hidden></div></div>
          <div class="wb-player-controls">
            <button type="button" class="btn small" id="epPlay"><span class="ms">play_arrow</span>播放／暫停</button>
            <label class="check"><input type="checkbox" id="epLoop" checked> 重複這一句</label>
            <label>速度 <select id="epRate">
              <option value="0.5">0.5 倍</option><option value="0.75">0.75 倍</option><option value="1" selected>1 倍</option>
            </select></label>
            <div class="hint" id="epNow">按每句右邊的 ♪ 聽那一句。</div>
          </div>
        </div>` : ''}
        <div class="wb-tools">
          <div class="wb-group">
            <span class="wb-label">加入歌詞</span>
            <div class="wb-btns">
              <button type="button" class="btn" data-open="dlgJp"><span class="ms">content_paste</span>貼上歌詞</button>
              <button type="button" class="btn" data-open="dlgLrc"><span class="ms">cloud_download</span>從 LRCLIB 匯入</button>
              <button type="button" class="btn" id="addRow"><span class="ms">add</span>新增一句</button>
            </div>
          </div>
          <div class="wb-group ruby-only">
            <span class="wb-label">振假名</span>
            <div class="wb-btns">
              <button type="button" class="btn" id="autoRuby" title="只處理還沒確認的句子。第一次會下載約 18 MB 的字典，要等幾秒。"><span class="ms">auto_fix_high</span>自動標振假名</button>
            </div>
          </div>
          <div class="wb-group tr-only">
            <span class="wb-label">翻譯</span>
            <div class="wb-btns">
              <button type="button" class="btn" id="openGT" title="開新分頁，把整首歌詞（每行加編號）帶進 Google 翻譯"><span class="ms">translate</span>① 用 Google 翻譯開啟</button>
              <button type="button" class="btn" data-open="dlgZh"><span class="ms">content_paste_go</span>② 貼上中文翻譯</button>
            </div>
          </div>
          <div class="wb-group">
            <span class="wb-label" title="整首的時間都早了或晚了一樣多時用：全部句子一起往前或往後移">整體偏移</span>
            <div class="wb-btns shift-inline">
              <button type="button" class="btn small" data-shift="-1" title="全部提早 1 秒">−1</button>
              <button type="button" class="btn small" data-shift="-0.1" title="全部提早 0.1 秒">−0.1</button>
              <button type="button" class="btn small" data-shift="0.1" title="全部延後 0.1 秒">+0.1</button>
              <button type="button" class="btn small" data-shift="1" title="全部延後 1 秒">+1</button>
              <input id="shiftSec" placeholder="秒" title="自訂秒數，例如 -2.5，按 Enter 套用">
              <button type="button" class="btn small" id="shiftApply">套用</button>
              <span class="shift-total" id="shiftTotal"></span>
            </div>
          </div>
          <div class="wb-msg" id="autoMsg"><span class="ruby-only">預覽欄的漢字可以直接點來改讀音。</span></div>
        </div>
      </div>

      <table class="line-table">
        <thead><tr><th>#</th><th>開始時間</th><th><span class="ruby-only">日文（振假名格式）</span><span class="ruby-hide">歌詞</span></th><th class="ruby-only">預覽（點漢字改讀音）</th><th class="ruby-only">讀音</th><th>中文</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table>
      <button type="button" class="btn" id="addRowBottom"><span class="ms">add</span>新增一句</button>
    </div>

    <dialog class="modal wide" id="dlgLrc">
      <div class="modal-head"><h3><span class="ms">cloud_download</span>從 LRCLIB 搜尋與匯入歌詞</h3><button type="button" class="btn small" data-close><span class="ms">close</span></button></div>
      <p class="hint">用「歌曲基本資訊」裡的曲名和歌手搜尋。LRCLIB 的時間碼是對錄音室版本的：MV 通常只差幾秒，用「整體偏移」調；演唱會現場版大多對不上，建議只匯入文字，再用「打點」。</p>
      <div class="row-tools">
        <button type="button" class="btn primary" id="lrcSearch"><span class="ms">search</span>搜尋歌詞</button>
        <label class="check"><input type="checkbox" id="lrcTextOnly"> 只匯入文字（不要時間碼）</label>
      </div>
      <p class="hint" id="lrcMsg"></p>
      <div id="lrcResults"></div>
    </dialog>

    <dialog class="modal" id="dlgJp">
      <div class="modal-head"><h3><span class="ms">content_paste</span>貼上歌詞</h3><button type="button" class="btn small" data-close><span class="ms">close</span></button></div>
      <p class="hint">一行一句，會加在最後面。日文歌貼進來的句子標成「未標記」，之後可以按「自動標振假名」。</p>
      <textarea id="bulk" rows="12" placeholder="一行一句"></textarea>
      <div class="modal-foot"><button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" id="bulkAdd"><span class="ms">add</span>加入</button></div>
    </dialog>

    <dialog class="modal wide" id="dlgZh">
      <div class="modal-head"><h3><span class="ms">content_paste_go</span>貼上中文翻譯</h3><button type="button" class="btn small" data-close><span class="ms">close</span></button></div>
      <p class="hint">把 Google 翻譯的結果整段複製貼上。有編號就照編號對應；沒有編號就按行數對應，行數不同時會出現對照表讓你對齊。已確認的翻譯不會被覆蓋，句尾句號會自動拿掉。</p>
      <textarea id="zhBulk" rows="10" placeholder="例如：&#10;1. 今天是練習的日子&#10;2. 天空好藍"></textarea>
      <div class="modal-foot"><span class="hint" id="zhMsg"></span><button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" id="zhBulkApply"><span class="ms">done_all</span>對應到各句</button></div>
      <div id="zhAlign"></div>
    </dialog>


    <dialog class="modal wide" id="dlgKtvHelp">
      <div class="modal-head"><h3><span class="ms">school</span>自己做伴奏（KTV）影片</h3><button type="button" class="btn small" data-close><span class="ms">close</span></button></div>
      <ol class="howto-steps">
        <li><b>下載原曲</b>：貼上原曲的 YouTube 網址下載。三個網站差在下載的格式：
          <ul>
            <li><a href="https://amp4.cc/" target="_blank" rel="noopener noreferrer">amp4.cc</a>：MP4（有畫面的原影片）</li>
            <li><a href="https://amp3.cc/" target="_blank" rel="noopener noreferrer">amp3.cc</a>：MP3（只有聲音）</li>
            <li><a href="https://am4a.cc/" target="_blank" rel="noopener noreferrer">am4a.cc</a>：M4A（只有聲音）</li>
          </ul>
          去人聲的網站只收 MP3 或 M4A，所以<b>想要原影片的畫面，就 MP4 和 MP3 都下載</b>：MP3 拿去去人聲，MP4 用來當畫面。只要聲音配一張圖片的話，下載 MP3 就好。
          <span class="hint">要下載<b>整段</b>原影片，不要剪，伴奏的時間才會和原曲一樣。這類下載網站廣告多，只按真正的下載按鈕，不要安裝它推薦的任何程式。</span></li>
        <li><b>去人聲</b>：把 MP3（或 M4A）上傳到 <a href="https://myedit.online/tw/audio-editor/vocal-remover/edit" target="_blank" rel="noopener noreferrer">MyEdit 去人聲</a>（每天可以免費用一次），下載去掉人聲的 MP3。</li>
        <li><b>打開 Clipchamp</b>：Windows 11 內建，在「開始」選單搜尋「Clipchamp」；Mac 或其他電腦用瀏覽器開 <a href="https://app.clipchamp.com/" target="_blank" rel="noopener noreferrer">app.clipchamp.com</a>。第一次要登入 Microsoft 帳號。</li>
        <li><b>做成影片</b>：按「建立新影片」，把去人聲的 MP3 和一個畫面拖進去。畫面二選一：
          <ul>
            <li><b>原影片的 MP4（推薦）</b>：把第 1 步下載的 MP4 放到時間軸上，在它上面按右鍵把原本的聲音刪掉（或把音量調到 0），再把去人聲的 MP3 放到下面，兩個都從 0 秒開始。畫面和伴奏會完全對齊。</li>
            <li><b>一張圖片</b>（例如專輯封面）：放到時間軸上，把圖片右邊拉長到和 MP3 一樣長。</li>
          </ul></li>
        <li><b>匯出</b>：先播放幾段確認聲音和畫面對得上，再按右上角「匯出」，選 720p。</li>
        <li><b>上傳到 YouTube</b>：<a href="https://studio.youtube.com/" target="_blank" rel="noopener noreferrer">YouTube Studio</a> →「建立」→「上傳影片」。隱私設定<b>建議選「不公開」</b>：只有拿到網址的人看得到，不會被搜尋到，比較不會被有心人士檢舉。不要選「私人」（私人影片沒辦法放進網站）。</li>
        <li><b>回到這裡</b>：把 YouTube 網址貼到「伴奏影片的 YouTube 網址」，選「<b>用原曲影片去人聲做的</b>」，按「建立伴奏版」。</li>
      </ol>
      <p class="hint">上傳後如果 YouTube 顯示版權聲明、或影片不能嵌入，網站就播不了，只能換別的影片。</p>
      <div class="modal-foot"><button type="button" class="btn primary" data-close>知道了</button></div>
    </dialog>

    <dialog class="modal" id="dlgHelp">
      <div class="modal-head"><h3><span class="ms">help</span>振假名寫法</h3><button type="button" class="btn small" data-close><span class="ms">close</span></button></div>
      <ul class="help-list">
        <li><code>今日{きょう}は</code>：大括號的讀音套用到前面連續的漢字。</li>
        <li><code>東京|大学{だいがく}</code>：用 <code>|</code> 隔開，只標「大学」。</li>
        <li><code>[本気]{マジ}</code>：中括號指定要標讀音的範圍（可以包含假名）。</li>
        <li>也可以直接點「預覽」欄裡的漢字修改讀音，不用自己打括號。</li>
        <li>時間碼建議用「打點」畫面處理。</li>
      </ul>
      <div class="modal-foot"><button type="button" class="btn primary" data-close>知道了</button></div>
    </dialog>

    <div class="save-bar">
      ${song ? `<button type="button" class="btn danger" id="deleteBtn">${versions.length > 1 ? '把這個版本丟到垃圾桶' : '丟到垃圾桶'}</button>` : ''}
      <span class="spacer"></span>
      <span id="msg" class="hint"></span>
      <button class="btn primary" id="saveBtn"><span class="ms">save</span>儲存</button>
    </div>
  `;

  const msg = root.querySelector('#msg');
  const setDirty = () => { dirty = true; msg.textContent = '有未儲存的變更'; msg.classList.remove('error'); };
  root.querySelector('#songForm').addEventListener('input', setDirty);

  const tbody = root.querySelector('#rows');
  const draw = () => {
    tbody.innerHTML = rows.map((r, i) => `
      <tr data-i="${i}">
        <td class="num">${i + 1}</td>
        <td><input class="t" data-k="start_sec" value="${esc(r._timeText ?? formatTime(r.start_sec, 2))}" size="8"></td>
        <td><input class="jp" data-k="jp_ruby" value="${esc(r.jp_ruby)}"></td>
        <td class="preview ruby-only">${previewHtml(r.jp_ruby)}</td>
        <td class="status ruby-only">${statusHtml(r)}</td>
        <td class="zh-cell"><input class="zh" data-k="zh" value="${esc(r.zh)}">${zhStatusHtml(r)}</td>
        <td class="row-btns">
          ${song ? `<button type="button" class="btn small" data-act="listen" title="聽這一句" ${rowStart(r) == null ? 'disabled' : ''}>♪</button>` : ''}
          <button type="button" class="btn small" data-act="up" title="上移">↑</button>
          <button type="button" class="btn small" data-act="down" title="下移">↓</button>
          <button type="button" class="btn small" data-act="ins" title="在下面插入一句">＋</button>
          <button type="button" class="btn small danger" data-act="del" title="刪除這句">✕</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="7" class="empty">還沒有歌詞</td></tr>';
    if (loopRange) markListening();
  };
  draw();

  tbody.addEventListener('input', (e) => {
    const tr = e.target.closest('tr'); const k = e.target.dataset.k;
    if (!tr || !k) return;
    const r = rows[tr.dataset.i];
    if (k === 'start_sec') { r._timeText = e.target.value; e.target.classList.toggle('invalid', Number.isNaN(parseTime(e.target.value))); }
    else r[k] = e.target.value;
    if (k === 'zh') {
      r.zh_status = 'confirmed';
      tr.querySelector('.zh-status')?.remove();
    }
    if (k === 'jp_ruby') {
      // 有寫讀音（{ }）才算手動確認過；只打文字、沒有讀音的句子留給自動標記處理
      r.reading_status = hasReading(r.jp_ruby) ? 'confirmed' : null;
      tr.querySelector('.preview').innerHTML = previewHtml(r.jp_ruby);
      tr.querySelector('.status').innerHTML = statusHtml(r);
    }
    setDirty();
  });
  tbody.addEventListener('click', (e) => {
    const word = e.target.closest('[data-seg]');
    if (word) { editReading(Number(word.closest('tr').dataset.i), word); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'listen') { listen(Number(b.closest('tr').dataset.i)); return; }
    if (b.dataset.act === 'zhConfirm') { rows[b.closest('tr').dataset.i].zh_status = 'confirmed'; setDirty(); draw(); return; }
    if (b.dataset.act === 'confirm') { rows[b.closest('tr').dataset.i].reading_status = 'confirmed'; setDirty(); draw(); return; }
    const i = Number(b.closest('tr').dataset.i);
    if (b.dataset.act === 'del') rows.splice(i, 1);
    if (b.dataset.act === 'ins') rows.splice(i + 1, 0, newRow(''));
    if (b.dataset.act === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
    if (b.dataset.act === 'down' && i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]];
    setDirty(); draw();
  });
  // ---------- 語言：只有日文歌有振假名；中文歌不用翻譯 ----------
  const currentLang = () => String(new FormData(root.querySelector('#songForm')).get('lang') || 'ja');
  const applyLang = () => {
    const card = root.querySelector('.lyrics-card');
    card.classList.toggle('no-ruby', currentLang() !== 'ja');
    card.classList.toggle('no-tr', currentLang() === 'zh');
  };
  root.querySelector('select[name="lang"]').addEventListener('change', applyLang);

  // ---------- 工具列：彈出視窗 ----------
  const toolMsg = root.querySelector('#autoMsg');
  const openDlg = (id) => {
    const d = root.querySelector('#' + id);
    d.querySelectorAll('.modal-foot .hint').forEach((h) => { h.textContent = ''; }); // 清掉上次的訊息
    d.showModal();
    d.querySelector('textarea, input')?.focus();
  };
  const closeDlg = (id) => root.querySelector('#' + id)?.close();
  root.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openDlg(b.dataset.open)));
  root.querySelectorAll('dialog.modal').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) d.close();
      else if (e.target === d) d.close(); // 點視窗外面（背景）也關掉
    });
  });

  const addEmptyRow = () => {
    rows.push(newRow('')); setDirty(); draw();
    tbody.lastElementChild?.querySelector('input.jp')?.focus();
  };
  root.querySelector('#addRow').addEventListener('click', addEmptyRow);
  root.querySelector('#addRowBottom').addEventListener('click', addEmptyRow);
  root.querySelector('#bulkAdd').addEventListener('click', () => {
    const ta = root.querySelector('#bulk');
    const added = ta.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    added.forEach((s) => rows.push(newRow(s, null))); // 貼上的句子還沒標讀音，自動標記會處理
    ta.value = '';
    closeDlg('dlgJp');
    if (added.length) { setDirty(); draw(); toolMsg.textContent = `已加入 ${added.length} 句。可以接著按「自動標振假名」。`; }
  });

  // ---------- 邊聽邊改：播放某一句，可重複 ----------
  let player = null, ytReady = false, raf = 0, destroyed = false;
  if (root.querySelector('#yt')) {
    loadYouTubeApi().then((YT) => {
      if (destroyed) return;
      player = new YT.Player(root.querySelector('#yt'), {
        videoId: parseVideoId(song.youtube_url),
        playerVars: { start: Math.floor(song.clip_start_sec ?? 0), fs: 0, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => { ytReady = true; raf = requestAnimationFrame(tick); },
          onError: (e) => { const m = root.querySelector('.video-msg'); m.textContent = (ERROR_TEXT[e.data] || '影片無法播放') + `（錯誤代碼 ${e.data}）`; m.hidden = false; },
        },
      });
    });
    root.querySelector('#epPlay').addEventListener('click', () => {
      if (!ytReady) return;
      if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
    });
    root.querySelector('#epRate').addEventListener('change', (e) => { if (ytReady) player.setPlaybackRate(Number(e.target.value)); });
  }
  function tick() {
    if (destroyed) return;
    raf = requestAnimationFrame(tick);
    if (!loopRange || loopRange.end == null || !root.querySelector('#epLoop').checked) return;
    if (player.getCurrentTime() >= loopRange.end) player.seekTo(loopRange.start, true);
  }
  /** 這一句的播放範圍：從這句開始，到下一句（時間比它晚的）開始；最後一句到 end_sec 或歌曲結尾 */
  function rangeOf(i) {
    const start = rowStart(rows[i]);
    if (start == null) return null;
    let end = null;
    for (let j = i + 1; j < rows.length; j++) { const t = rowStart(rows[j]); if (t != null && t > start) { end = t; break; } }
    if (end == null) end = rows[i].end_sec ?? song.clip_end_sec ?? null;
    return { row: rows[i], start, end };
  }
  function listen(i) {
    if (!ytReady) return;
    loopRange = rangeOf(i);
    if (!loopRange) return;
    player.seekTo(loopRange.start, true);
    player.playVideo();
    markListening();
  }
  function markListening() {
    const i = loopRange ? rows.indexOf(loopRange.row) : -1;
    tbody.querySelectorAll('tr.listening').forEach((tr) => tr.classList.remove('listening'));
    if (i >= 0) tbody.children[i]?.classList.add('listening');
    const now = root.querySelector('#epNow');
    if (now) now.textContent = i >= 0 ? `正在聽：第 ${i + 1} 句` : '按每句右邊的 ♪ 開始聽那一句。';
  }

  // ---------- LRCLIB 搜尋匯入 ----------
  let lrclibId = song?.lrclib_id ?? null;
  let lrcList = [];
  const lrcMsg = root.querySelector('#lrcMsg');
  const lrcResults = root.querySelector('#lrcResults');
  /** 這首歌（影片片段）的長度；不知道就回傳 null */
  function clipLength() {
    const f = new FormData(root.querySelector('#songForm'));
    const cs = parseTime(f.get('clip_start_sec')) || 0;
    let ce = parseTime(f.get('clip_end_sec'));
    if ((ce == null || Number.isNaN(ce)) && ytReady) ce = player.getDuration() || null;
    return ce == null || Number.isNaN(ce) || ce <= cs ? null : ce - cs;
  }
  root.querySelector('#lrcSearch').addEventListener('click', async (e) => {
    const f = new FormData(root.querySelector('#songForm'));
    const title = String(f.get('title')).trim();
    const artist = String(f.get('artist')).trim();
    if (!title) { lrcMsg.textContent = '請先填曲名。'; return; }
    const btn = e.currentTarget;
    btn.disabled = true;
    lrcMsg.textContent = '搜尋中…';
    lrcResults.innerHTML = '';
    try {
      lrcList = await searchLyrics(title, artist);
      const len = clipLength();
      // 長度最接近的排前面；有時間碼的優先
      if (len != null) lrcList.sort((a, b) => Math.abs(a.duration - len) - Math.abs(b.duration - len) || !!b.syncedLyrics - !!a.syncedLyrics);
      lrcMsg.textContent = lrcList.length
        ? `找到 ${lrcList.length} 個版本。${len == null ? '（影片長度還不知道，填「到幾分幾秒結束」才能比較長度）' : ''}`
        : '找不到。可以改一下曲名或歌手再搜（例如英文名、拿掉括號），或是關掉這個視窗，改用「貼上歌詞」手動貼。';
      lrcResults.innerHTML = lrcList.length ? `<table class="align-table lrc-table">
        <thead><tr><th>曲名／歌手／專輯</th><th>長度</th><th>和影片相差</th><th>時間碼</th><th></th></tr></thead>
        <tbody>${lrcList.map((x, i) => {
          const diff = len == null ? null : Math.round(x.duration - len);
          return `<tr data-i="${i}">
            <td>${esc(x.trackName)}<div class="hint">${esc(x.artistName)}${x.albumName ? '／' + esc(x.albumName) : ''}</div>
              <details><summary class="hint">看前幾句</summary><div class="hint lrc-peek">${esc(parsePlain(x.plainLyrics || x.syncedLyrics.replace(/\[[^\]]*\]/g, '')).slice(0, 6).join('\n'))}</div></details></td>
            <td>${formatTime(x.duration, 0)}</td>
            <td>${diff == null ? '—' : diff === 0 ? '幾乎一樣' : `${diff > 0 ? '長' : '短'} ${Math.abs(diff)} 秒`}</td>
            <td>${x.syncedLyrics ? '有' : '<span class="hint">只有文字</span>'}</td>
            <td><button type="button" class="btn small" data-lrc="${i}">匯入</button></td>
          </tr>`;
        }).join('')}</tbody></table>` : '';
    } catch (err) {
      lrcMsg.textContent = err.message || String(err);
    } finally { btn.disabled = false; }
  });
  lrcResults.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lrc]'); if (!b) return;
    const x = lrcList[Number(b.dataset.lrc)];
    // 已確認過的內容不能被自動匯入蓋掉
    if (rows.some((r) => r.reading_status === 'confirmed' || r.zh_status === 'confirmed')) {
      alert('目前的歌詞裡有已確認的句子（讀音或翻譯），自動匯入不會覆蓋它們。\n要重新匯入，請先刪掉那些句子。');
      return;
    }
    if (rows.length && !confirm(`要用這個版本取代目前的 ${rows.length} 句歌詞嗎？`)) return;
    const textOnly = root.querySelector('#lrcTextOnly').checked;
    const cs = parseTime(new FormData(root.querySelector('#songForm')).get('clip_start_sec')) || 0;
    let imported;
    if (x.syncedLyrics && !textOnly) {
      imported = parseSynced(x.syncedLyrics).map((l) => ({ ...newRow(l.text, null), start_sec: Math.round((cs + l.t) * 100) / 100 }));
    } else {
      imported = parsePlain(x.plainLyrics || x.syncedLyrics.replace(/\[[^\]]*\]/g, '')).map((s) => newRow(s, null));
    }
    if (!imported.length) { lrcMsg.textContent = '這個版本沒有歌詞內容。'; return; }
    rows.splice(0, rows.length, ...imported);
    lrclibId = x.id;
    loopRange = null;
    setDirty(); draw();
    lrcResults.innerHTML = '';
    lrcMsg.textContent = '';
    closeDlg('dlgLrc');
    const timed = imported[0].start_sec != null;
    const ja = currentLang() === 'ja';
    toolMsg.textContent = `已匯入 ${imported.length} 句${timed ? '（含時間碼）' : '（只有文字，請到「打點」畫面打時間）'}。${ja ? '接著自動標振假名…' : ''}`;
    if (ja) root.querySelector('#autoRuby').click();
    root.querySelector('#rows').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  // ---------- 整體偏移（直接在工作列調，可以邊聽邊調） ----------
  let shiftTotal = 0;
  function shiftAll(d) {
    let n = 0;
    for (const r of rows) {
      const t = rowStart(r);
      if (t == null) continue;
      r.start_sec = Math.max(0, Math.round((t + d) * 100) / 100);
      delete r._timeText;
      if (r.end_sec != null) r.end_sec = Math.max(0, Math.round((r.end_sec + d) * 100) / 100);
      n++;
    }
    if (!n) { toolMsg.textContent = '還沒有任何句子有時間，不用偏移。'; return; }
    shiftTotal = Math.round((shiftTotal + d) * 100) / 100;
    setDirty();
    draw();
    // 正在重複聽某一句時，跳到偏移後的新位置，馬上聽得出有沒有對準
    if (loopRange) {
      const i = rows.indexOf(loopRange.row);
      loopRange = i >= 0 ? rangeOf(i) : null;
      if (loopRange && ytReady) player.seekTo(loopRange.start, true);
    }
    root.querySelector('#shiftTotal').textContent = shiftTotal ? `這次共${shiftTotal > 0 ? '延後' : '提早'} ${Math.abs(shiftTotal)} 秒` : '';
    toolMsg.textContent = `已把 ${n} 句的時間${d > 0 ? '往後延' : '往前提早'} ${Math.abs(d)} 秒。記得按「儲存」。`;
  }
  root.querySelectorAll('[data-shift]').forEach((b) => b.addEventListener('click', () => shiftAll(Number(b.dataset.shift))));
  const shiftInput = root.querySelector('#shiftSec');
  const applyCustomShift = () => {
    const d = Number(shiftInput.value.trim());
    if (!d || !Number.isFinite(d)) { toolMsg.textContent = '請輸入要加減的秒數，例如 1.5 或 -2。'; return; }
    shiftAll(d);
    shiftInput.value = '';
  };
  root.querySelector('#shiftApply').addEventListener('click', applyCustomShift);
  shiftInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyCustomShift(); } });

  // ---------- 翻譯 ----------
  root.querySelector('#openGT').addEventListener('click', () => {
    // 每行加編號：Google 翻譯比較不會把兩行併成一句，貼回來時也能照編號對應
    const text = rows.map((r, i) => `${i + 1}. ${rubyToPlain(r.jp_ruby).trim()}`).join('\n');
    if (!text.trim()) { toolMsg.textContent = '還沒有日文歌詞。'; return; }
    const sl = { ja: 'ja', ko: 'ko', en: 'en' }[currentLang()] || 'auto';
    window.open(`https://translate.google.com/?sl=${sl}&tl=zh-TW&op=translate&text=` + encodeURIComponent(text), '_blank', 'noopener');
  });

  let align = null; // 行數不一致時，使用者手動對齊中的翻譯行
  const zhMsg = root.querySelector('#zhMsg');
  const alignEl = root.querySelector('#zhAlign');
  root.querySelector('#zhBulkApply').addEventListener('click', () => {
    const pasted = root.querySelector('#zhBulk').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (!pasted.length) { zhMsg.textContent = '請先貼上翻譯。'; return; }
    if (!rows.length) { zhMsg.textContent = '還沒有日文歌詞。'; return; }
    // 有編號（用 Google 翻譯開啟時會加）：照編號對應，不靠行數
    const numbered = byNumber(pasted, rows.length);
    if (numbered) {
      const missing = numbered.map((t, i) => (t ? null : i + 1)).filter(Boolean);
      applyZh(numbered);
      if (missing.length) toolMsg.textContent += ` 第 ${missing.join('、')} 句沒有對應到翻譯，請手動補上。`;
      return;
    }
    if (pasted.length === rows.length) { applyZh(pasted); return; }
    align = pasted;
    zhMsg.textContent = '';
    drawAlign();
  });
  function drawAlign() {
    if (!align) { alignEl.innerHTML = ''; return; }
    const n = Math.max(rows.length, align.length);
    const diff = align.length - rows.length;
    alignEl.innerHTML = `
      <p class="notice">日文有 ${rows.length} 句，翻譯有 ${align.length} 行，${diff > 0 ? `多了 ${diff} 行` : `少了 ${-diff} 行`}。請對照左右兩邊，用「空一行」或「刪掉這行」把翻譯對齊，再按「套用」。一行裡擠了兩句翻譯時，先在下一行按「空一行」，再直接修改文字把它拆開。</p>
      <table class="align-table">
        <thead><tr><th>#</th><th>日文</th><th>翻譯</th><th></th></tr></thead>
        <tbody>${Array.from({ length: n }, (_, k) => {
          const r = rows[k];
          const t = align[k];
          const locked = r && r.zh_status === 'confirmed';
          return `<tr class="${!r ? 'extra' : ''} ${locked ? 'locked' : ''}" data-k="${k}">
            <td class="num">${k + 1}</td>
            <td>${r ? esc(rubyToPlain(r.jp_ruby)) : '<span class="hint">（沒有對應的日文）</span>'}</td>
            <td>${t === undefined ? '' : `<input class="al-input" value="${esc(t)}" placeholder="（空白）">`}${locked ? `<div class="hint">已確認，不會覆蓋：${esc(r.zh)}</div>` : ''}</td>
            <td class="row-btns">${t === undefined ? '' : `
              <button type="button" class="btn small" data-al="blank" title="在這裡插入空行，這行和下面的翻譯往下移一句">空一行</button>
              <button type="button" class="btn small danger" data-al="del" title="刪掉這行翻譯，下面的往上移">刪掉這行</button>`}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      <button type="button" class="btn primary" id="alignApply">套用</button>
      <button type="button" class="btn" id="alignCancel">取消</button>
      ${align.length > rows.length ? `<span class="hint">最後多出來的 ${align.length - rows.length} 行不會用到。</span>` : ''}`;
  }
  alignEl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !align) return;
    if (b.id === 'alignCancel') { align = null; drawAlign(); zhMsg.textContent = '沒有套用。'; return; }
    if (b.id === 'alignApply') { applyZh(align); return; }
    const k = Number(b.closest('tr').dataset.k);
    if (b.dataset.al === 'blank') align.splice(k, 0, '');
    if (b.dataset.al === 'del') align.splice(k, 1);
    drawAlign();
  });
  alignEl.addEventListener('input', (e) => {
    if (!align || !e.target.matches('.al-input')) return;
    align[Number(e.target.closest('tr').dataset.k)] = e.target.value;
  });
  /** 依序把翻譯放進各句；跳過已確認的句子和空白行 */
  function applyZh(list) {
    let done = 0, kept = 0;
    rows.forEach((r, i) => {
      // Google 翻譯常在句尾加句號，歌詞不需要，自動拿掉（問號、驚嘆號保留）
      const t = (list[i] || '').trim().replace(/[。．.]+$/u, '').trim();
      if (!t) return;
      if (r.zh_status === 'confirmed' && (r.zh || '').trim()) { kept++; return; }
      r.zh = t; r.zh_status = 'auto'; done++;
    });
    align = null; drawAlign();
    root.querySelector('#zhBulk').value = '';
    if (done) setDirty();
    draw();
    zhMsg.textContent = `已填入 ${done} 句翻譯${kept ? `，${kept} 句已確認的沒有覆蓋` : ''}。記得按「儲存」。`;
    toolMsg.textContent = zhMsg.textContent;
    closeDlg('dlgZh');
  }

  // ---------- 振假名 ----------
  /** 點預覽裡的漢字詞：修改（或新增）讀音 */
  function editReading(i, el) {
    const r = rows[i];
    const segs = parseRuby(r.jp_ruby);
    const seg = segs[Number(el.dataset.seg)];
    if (!seg) return;
    const a = el.dataset.a != null ? Number(el.dataset.a) : 0;
    const b = el.dataset.b != null ? Number(el.dataset.b) : seg.text.length;
    const word = seg.text.slice(a, b);
    const ans = prompt(`「${word}」的讀音（清空＝不標讀音）`, seg.reading && el.dataset.a == null ? seg.reading : '');
    if (ans === null) return;
    const reading = ans.trim();
    let next;
    if (el.dataset.a == null) next = [{ text: seg.text, ...(reading ? { reading } : {}) }];
    else next = [{ text: seg.text.slice(0, a) }, { text: word, ...(reading ? { reading } : {}) }, { text: seg.text.slice(b) }];
    segs.splice(Number(el.dataset.seg), 1, ...next);
    r.jp_ruby = serializeRuby(segs);
    r.reading_status = 'confirmed';
    setDirty(); draw();
  }

  root.querySelector('#autoRuby').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const amsg = root.querySelector('#autoMsg');
    // 已確認但一個讀音都沒有、又有漢字的句子（以前手打的），也一起處理：沒有手動讀音可以被蓋掉
    const todo = rows.filter((r) => (r.jp_ruby || '').trim() && (r.reading_status !== 'confirmed' || (!hasReading(r.jp_ruby) && HAS_KANJI.test(r.jp_ruby))));
    const skipped = rows.filter((r) => r.reading_status === 'confirmed' && !todo.includes(r)).length;
    if (!todo.length) { amsg.textContent = `沒有要處理的句子（${skipped} 句已確認，不會被改動）。`; return; }
    btn.disabled = true;
    amsg.classList.remove('error');
    amsg.textContent = '載入字典中…（第一次約 18 MB）';
    try {
      let done = 0, failed = 0;
      for (const r of todo) {
        const out = await autoRuby(r.jp_ruby);
        if (out == null) { failed++; continue; }
        if (r.reading_status === 'confirmed' && hasReading(r.jp_ruby)) continue; // 等待期間被手動改過，就不動
        r.jp_ruby = out;
        r.reading_status = 'auto';
        done++;
      }
      if (done) setDirty();
      draw();
      amsg.textContent = `已自動標記 ${done} 句${skipped ? `，跳過 ${skipped} 句已確認的` : ''}${failed ? `，${failed} 句含有 { } [ ] | 符號沒辦法自動標` : ''}。記得按「儲存」。`;
    } catch (err) {
      amsg.textContent = err.message || String(err);
      amsg.classList.add('error');
    } finally { btn.disabled = false; }
  });

  // ---------- 儲存 ----------
  function collect() {
    const f = new FormData(root.querySelector('#songForm'));
    const title = String(f.get('title')).trim();
    const url = String(f.get('youtube_url')).trim();
    const cs = parseTime(f.get('clip_start_sec'));
    const ce = parseTime(f.get('clip_end_sec'));
    const errors = [];
    if (!title) errors.push('請填曲名');
    if (!parseVideoId(url)) errors.push('看不懂這個 YouTube 網址');
    if (Number.isNaN(cs) || Number.isNaN(ce)) errors.push('開始或結束時間格式不對');
    if (cs != null && ce != null && ce <= cs) errors.push('結束時間要比開始時間晚');
    const lines = rows.map((r, i) => {
      const t = r._timeText !== undefined ? parseTime(r._timeText) : r.start_sec;
      if (Number.isNaN(t)) errors.push(`第 ${i + 1} 句的時間格式不對`);
      const before = r._orig;
      const jp = (r.jp_ruby || '').trim();
      const zh = (r.zh || '').trim();
      return {
        start_sec: Number.isNaN(t) ? null : t,
        end_sec: r.end_sec ?? null,
        jp_ruby: jp,
        // 使用者在這裡改過的欄位就算 confirmed；沒改的保留原本狀態
        reading_status: jp ? (r.reading_status ?? null) : null,
        zh: zh || null,
        zh_status: zh ? (r.zh_status ?? 'confirmed') : null,
        note: r.note ?? null,
      };
    });
    const songData = {
      ...(song || {}), title, artist: String(f.get('artist')).trim() || null,
      youtube_url: url, clip_start_sec: cs, clip_end_sec: ce,
      lrclib_id: lrclibId,
      tags: splitTags(f.get('tags')).join(', ') || null,
      lang: String(f.get('lang') || 'ja'),
    };
    if (f.has('version_label')) songData.version_label = String(f.get('version_label')).trim() || null;
    return { errors, songData, lines };
  }

  /** 存檔；成功回傳存好的歌，失敗或取消回傳 null */
  async function doSave(btn) {
    const { errors, songData, lines } = collect();
    if (errors.length) { msg.textContent = errors.join('；'); msg.classList.add('error'); return null; }
    const saved = await runWrite(btn, msg, (force) => saveSong(songData, lines, { expect, force }));
    if (!saved) return null;
    dirty = false;
    return saved;
  }

  root.querySelector('#saveBtn').addEventListener('click', async (e) => {
    const saved = await doSave(e.currentTarget);
    if (saved) location.hash = '#/play/' + saved.song_id;
  });

  // ---------- 版本 ----------
  root.querySelector('#ktvCreate')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const kmsg = root.querySelector('#ktvMsg');
    const url = root.querySelector('#ktvUrl').value.trim();
    if (!parseVideoId(url)) { kmsg.textContent = '看不懂這個 YouTube 網址'; kmsg.classList.add('error'); return; }
    if (parseVideoId(url) === parseVideoId(song.youtube_url)) { kmsg.textContent = '這是原曲的影片，請貼伴奏影片的網址'; kmsg.classList.add('error'); return; }
    kmsg.classList.remove('error');
    if (dirty) {
      if (!confirm('要先儲存目前的修改，再建立伴奏版嗎？')) return;
      if (!(await doSave(btn))) return;
    }
    const copy = await runWrite(btn, kmsg, (force) => copyAsVersion(songId, '伴奏', { expect: snapshot([songId]), force, youtubeUrl: url, sameTimeline: root.querySelector('input[name="ktvTimeline"]:checked').value === 'same' }), { busyText: '建立中…' });
    if (copy) location.hash = '#/play/' + copy.song_id;
  });
  root.querySelector('#deleteBtn')?.addEventListener('click', async (e) => {
    const name = song.version_label ? `「${song.title}」的${song.version_label}版` : `「${song.title}」`;
    if (!confirm(`要把${name}丟到垃圾桶嗎？
之後可以在「垃圾桶」還原。`)) return;
    const ok = await runWrite(e.currentTarget, msg, (force) => deleteSong(songId, { expect: snapshot([songId]), force }), { busyText: '刪除中…' });
    if (ok) { dirty = false; location.hash = '#/'; }
  });

  const onUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onUnload);
  const cleanup = () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    try { player && player.destroy(); } catch { /* 忽略 */ }
    window.removeEventListener('beforeunload', onUnload);
  };
  cleanup.isDirty = () => dirty;
  return cleanup;
}

const HAN_RUN = /[\p{Script=Han}々〆ヶ]+/gu;

/** 預覽：有讀音的詞、沒讀音的連續漢字都可以點 */
function previewHtml(src) {
  return parseRuby(src).map((p, i) => {
    if (p.reading) return `<ruby class="pick" data-seg="${i}">${esc(p.text)}<rt>${esc(p.reading)}</rt></ruby>`;
    let html = '', last = 0;
    for (const m of p.text.matchAll(HAN_RUN)) {
      html += esc(p.text.slice(last, m.index));
      html += `<span class="pick" data-seg="${i}" data-a="${m.index}" data-b="${m.index + m[0].length}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    return html + esc(p.text.slice(last));
  }).join('');
}

/** 表格裡這句目前的開始時間（含還沒存的修改） */
function rowStart(r) {
  const t = r._timeText !== undefined ? parseTime(r._timeText) : r.start_sec;
  return t == null || Number.isNaN(t) ? null : t;
}

// 行首或空白後面的「12.」「12．」「12、」「12)」之類的編號
const NUM_MARK = /(?:^|\s)(\d{1,3})\s*[.．。、)）]\s*/g;

/**
 * 貼上的翻譯如果大多有編號，照編號拆開對應到各句，回傳長度為 n 的陣列（沒對應到的是空字串）。
 * 沒有編號就回傳 null（改用按行對應）。一行裡有好幾個編號會拆開；沒編號的行接到上一個編號後面。
 */
function byNumber(lines, n) {
  const startsWithNum = lines.filter((l) => /^\d{1,3}\s*[.．。、)）]/.test(l)).length;
  if (startsWithNum < Math.max(2, lines.length / 2)) return null;
  const out = Array(n).fill('');
  let cur = -1;
  for (const line of lines) {
    const marks = [...line.matchAll(NUM_MARK)];
    let last = 0;
    if (!marks.length || marks[0].index > 0) {
      // 開頭沒有編號：接到上一個編號
      const head = line.slice(0, marks.length ? marks[0].index : line.length).trim();
      if (cur >= 0 && cur < n && head) out[cur] = (out[cur] + ' ' + head).trim();
    }
    marks.forEach((m, j) => {
      cur = Number(m[1]) - 1;
      last = m.index + m[0].length;
      const end = j + 1 < marks.length ? marks[j + 1].index : line.length;
      const text = line.slice(last, end).trim();
      if (cur >= 0 && cur < n && text) out[cur] = out[cur] ? out[cur] + ' ' + text : text;
    });
  }
  return out;
}

function zhStatusHtml(r) {
  if (r.zh_status !== 'auto' || !(r.zh || '').trim()) return '';
  return '<span class="zh-status"><span class="tag auto">自動翻譯</span> <button type="button" class="btn small" data-act="zhConfirm" title="翻譯沒問題，標成已確認">確認</button></span>';
}

const HAS_KANJI = /[\p{Script=Han}々〆ヶ]/u;
/** 句子裡有沒有手寫的讀音 */
function hasReading(jp) { return /\{[^}]*\}/.test(jp || ''); }

function statusHtml(r) {
  if (!(r.jp_ruby || '').trim()) return '';
  if (r.reading_status === 'confirmed') return '<span class="tag">已確認</span>';
  if (r.reading_status === 'auto') return '<span class="tag auto">自動</span> <button type="button" class="btn small" data-act="confirm" title="讀音沒問題，標成已確認">確認</button>';
  return '<span class="tag muted">未標記</span>';
}

function newRow(jp, status = 'confirmed') {
  return { start_sec: null, end_sec: null, jp_ruby: jp, reading_status: status, zh: '', zh_status: null, note: null, _orig: null };
}
