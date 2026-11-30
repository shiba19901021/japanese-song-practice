// 試算表的欄位（順序就是建立工作表時的欄位順序）

export const SONG_FIELDS = ['song_id', 'title', 'artist', 'youtube_url', 'clip_start_sec', 'clip_end_sec', 'lrclib_id',
  'updated_at', 'updated_by', 'group_id', 'version_label', 'sync_text', 'deleted_at', 'deleted_by', 'tags'];

// 最愛：一列＝某個帳號把某首歌加入最愛（另開一張表，按愛心不會動到歌曲本身，也不會觸發編輯衝突）
export const FAV_FIELDS = ['email', 'song_id', 'added_at'];

export const LINE_FIELDS = ['song_id', 'line_no', 'start_sec', 'end_sec', 'jp_ruby', 'reading_status', 'zh', 'zh_status', 'note'];
