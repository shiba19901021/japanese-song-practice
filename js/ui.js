// 寫入試算表時的共用流程：按鈕停用、顯示進度、處理編輯衝突與錯誤

import { ConflictError } from './store.js';

/**
 * fn(force) 是實際的寫入動作。成功回傳 fn 的結果；取消或失敗回傳 null。
 */
export async function runWrite(btn, msgEl, fn, { busyText = '儲存中…' } = {}) {
  const buttons = btn ? [btn] : [];
  buttons.forEach((b) => { b.disabled = true; });
  const show = (text, isError = false) => {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.classList.toggle('error', isError);
  };
  show(busyText);
  try {
    const r = await fn(false);
    show('');
    return r ?? true;
  } catch (e) {
    if (e instanceof ConflictError) {
      const s = e.song;
      const when = s.updated_at ? new Date(s.updated_at).toLocaleString('zh-TW', { hour12: false }) : '';
      const text = e.deleted
        ? '這首歌在你開啟之後已經被刪除了。\n\n按「確定」用你的內容重新建立；按「取消」不儲存。'
        : `「${s.title || '這首歌'}」在你開啟之後，被 ${s.updated_by || '另一位使用者'}${when ? ` 在 ${when} ` : ' '}修改過。\n\n` +
          '按「確定」用你的版本覆蓋對方的修改；\n按「取消」不儲存（你可以先把修改複製起來，再重新整理頁面看最新內容）。';
      if (confirm(text)) {
        try { const r = await fn(true); show(''); return r ?? true; }
        catch (e2) { show(e2.message || String(e2), true); return null; }
      }
      show('沒有儲存。重新整理頁面可以看到最新內容。', true);
      return null;
    }
    console.error(e);
    show(e.message || String(e), true);
    return null;
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}
