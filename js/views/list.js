// 歌曲列表（同一個 group_id 的版本併成一首顯示）

import { listSongGroups, saveSong, loadAll, sheetTitle } from '../store.js';
import { runWrite } from '../ui.js';
import { esc, formatTime } from '../util.js';

export function renderList(root) {
  const groups = listSongGroups();
  root.innerHTML = `
    <div class="page-head">
      <h2>歌曲列表</h2>
      <div class="actions">
        <a class="btn primary" href="#/new">＋ 新增歌曲</a>
        <button class="btn" id="reload" title="重新讀取試算表，看另一個人新增或修改的內容">重新整理</button>
        <button class="btn" id="addDemo">加入示範歌曲（假歌詞）</button>
      </div>
    </div>
    <p class="hint">歌庫：${esc(sheetTitle())}　<span id="listMsg"></span></p>
    ${groups.length ? `<ul class="song-list">${groups.map(({ main: s, versions }) => `
      <li>
        <a class="song-main" href="#/play/${esc(s.song_id)}">
          <span class="song-title">${esc(s.title || '（未命名）')}</span>
          <span class="song-artist">${esc(s.artist || '')}</span>
          <span class="song-clip">${s.clip_start_sec != null || s.clip_end_sec != null
            ? `${formatTime(s.clip_start_sec ?? 0, 0)} – ${s.clip_end_sec != null ? formatTime(s.clip_end_sec, 0) : '結尾'}` : ''}</span>
          ${versions.length > 1 ? `<span class="tags">${versions.map((v) => `<span class="tag">${esc(v.version_label || '未命名版本')}</span>`).join('')}</span>` : ''}
        </a>
        ${versions.map((v) => `<a class="btn small" href="#/edit/${esc(v.song_id)}">編輯${versions.length > 1 ? esc(v.version_label || '') : ''}</a>`).join('')}
      </li>`).join('')}</ul>`
    : '<p class="empty">還沒有歌曲。按「新增歌曲」或「加入示範歌曲」開始。</p>'}
  `;

  const listMsg = root.querySelector('#listMsg');
  root.querySelector('#addDemo').addEventListener('click', async (e) => {
    const s = await runWrite(e.currentTarget, listMsg, () => saveSong(DEMO_SONG, DEMO_LINES()), { busyText: '加入中…' });
    if (s) location.hash = '#/play/' + s.song_id;
  });
  root.querySelector('#reload').addEventListener('click', async (e) => {
    const ok = await runWrite(e.currentTarget, listMsg, () => loadAll(), { busyText: '讀取中…' });
    if (ok) renderList(root);
  });
}

// 示範歌曲：影片用 CONNECT WITH 3.11 的第一首時段，歌詞全是自編的假句子
const DEMO_SONG = {
  title: '示範歌曲（假歌詞）',
  artist: '測試',
  youtube_url: 'https://youtu.be/7p6nC78cwpg',
  clip_start_sec: 15,
  clip_end_sec: 338,
};
const DEMO_TEXT = [
  ['今日{きょう}は練習{れんしゅう}の日{ひ}', '今天是練習的日子'],
  ['空{そら}が青{あお}くてきれいだね', '天空好藍好漂亮呢'],
  ['[本気]{マジ}で歌{うた}おう', '認真來唱吧'],
  ['東京|大学{だいがく}の前{まえ}で', '在東京大學前面'],
  ['明日{あした}もまた会{あ}いましょう', '明天也再見面吧'],
  ['これは自分{じぶん}で作{つく}った文{ぶん}', '這是自己編的句子'],
  ['少{すこ}しずつ上手{じょうず}になる', '一點一點變厲害'],
  ['声{こえ}を出{だ}して読{よ}んでみて', '出聲唸唸看'],
  ['友達{ともだち}と一緒{いっしょ}に', '和朋友一起'],
  ['毎日{まいにち}続{つづ}けよう', '每天持續下去吧'],
  ['ゆっくりでも大丈夫{だいじょうぶ}', '慢慢來也沒關係'],
  ['最後{さいご}まで頑張{がんば}ろう', '努力到最後吧'],
];
const DEMO_LINES = () => DEMO_TEXT.map(([jp, zh], i) => ({
  start_sec: 20 + i * 6, end_sec: null,
  jp_ruby: jp, reading_status: 'confirmed', zh, zh_status: 'confirmed', note: null,
}));
