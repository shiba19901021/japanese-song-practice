// 試算表的欄位（順序就是建立工作表時的欄位順序）

export const SONG_FIELDS = ['song_id', 'title', 'artist', 'youtube_url', 'clip_start_sec', 'clip_end_sec', 'lrclib_id',
  'updated_at', 'updated_by', 'group_id', 'version_label', 'sync_text', 'deleted_at', 'deleted_by', 'tags', 'lang', 'created_by'];

// 歌曲語言（空白＝日文）。只有日文歌會用到振假名。
export const LANGS = [['ja', '日文'], ['zh', '中文'], ['nan', '台語'], ['ko', '韓文'], ['en', '英文'], ['other', '其他']];
export const langOf = (song) => (LANGS.some(([k]) => k === song?.lang) ? song.lang : 'ja');
export const langName = (code) => (LANGS.find(([k]) => k === code) || LANGS[0])[1];

// 最愛：一列＝某個帳號把某首歌加入最愛（另開一張表，按愛心不會動到歌曲本身，也不會觸發編輯衝突）
export const FAV_FIELDS = ['email', 'song_id', 'added_at'];

// 播放清單：owner 是建立的人；shared='1' 時大家都看得到、都能加歌。
// song_ids 是依順序、用逗號分隔的歌曲編號（同一首歌的主要版本）
export const PLAYLIST_FIELDS = ['playlist_id', 'owner', 'name', 'song_ids', 'updated_at', 'shared', 'updated_by'];

export const LINE_FIELDS = ['song_id', 'line_no', 'start_sec', 'end_sec', 'jp_ruby', 'reading_status', 'zh', 'zh_status', 'note'];
