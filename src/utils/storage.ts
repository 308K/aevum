/**
 * localStorage 写入的统一入口。
 * 配额溢出时返回 false 并广播错误事件，由调用方回滚内存状态、
 * 由应用外壳提示用户，避免「内存已改、磁盘未存、UI 静默」的不一致状态。
 */
export const STORAGE_ERROR_EVENT = 'aevum:storage-error';

export function safePersist(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STORAGE_ERROR_EVENT, { detail: { key } }));
    }
    return false;
  }
}
