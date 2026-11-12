/**
 * 键盘事件相关的纯函数（无 DOM 依赖，便于 Vitest 回归）。
 * - IME：中文/日文/韩文输入法用 Enter 确认候选词，自定义提交前必须排除。
 * - Escape：跨 shadow root 的弹层检测与分级处置。
 */

/** 是否为输入法确认候选词的 Enter（含 Safari 事件顺序问题所需的 229 兜底） */
export function isImeConfirmingEnter(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return e.isComposing === true || e.keyCode === 229;
}

interface PathNode {
  tagName?: string;
  open?: boolean;
  hasAttribute?: (name: string) => boolean;
  getAttribute?: (name: string) => string | null;
}

/**
 * composedPath 中是否存在正在显示的弹层。
 * querySelector 不穿透 shadow root，而 composedPath 天然包含事件跨越的所有宿主；
 * 这里同时检查原生 <dialog>、md-dialog[open]、[role=dialog]
 * 以及组件自行标记 [overlay-open] 的宿主（焦点在触发按钮上时也能命中）。
 */
export function hasOpenOverlayInPath(path: readonly unknown[]): boolean {
  return path.some((node) => {
    const el = node as PathNode;
    if (!el || typeof el !== 'object') return false;
    const tag = typeof el.tagName === 'string' ? el.tagName.toLowerCase() : '';
    if (tag === 'dialog') return true;
    if (tag === 'md-dialog') return el.hasAttribute?.('open') === true || el.open === true;
    if (el.hasAttribute?.('overlay-open') === true) return true;
    return el.getAttribute?.('role') === 'dialog';
  });
}

export type EscapeAction = 'delegate' | 'blur' | 'goHome' | 'none';

/* ---------- 全局弹层标记（跨 shadow root，与事件路径无关） ---------- */

let overlayDepth = 0;
const OVERLAY_ATTR = 'data-overlay-open';

/**
 * 打开任意弹层时调用。顶层弹层（popover/top-layer dialog）可能把焦点留在 body，
 * 此时 composedPath 里不含弹层节点，必须用 document 上的标记才能可靠识别。
 */
export function markOverlayOpen(): void {
  overlayDepth += 1;
  if (typeof document !== 'undefined' && document.body) {
    document.body.setAttribute(OVERLAY_ATTR, String(overlayDepth));
  }
}

export function markOverlayClosed(): void {
  overlayDepth = Math.max(0, overlayDepth - 1);
  if (typeof document === 'undefined' || !document.body) return;
  if (overlayDepth === 0) document.body.removeAttribute(OVERLAY_ATTR);
  else document.body.setAttribute(OVERLAY_ATTR, String(overlayDepth));
}

/** 嵌套弹层用引用计数，避免内层关闭后外层 Esc 失效 */
export function isOverlayOpenGlobally(): boolean {
  return (
    overlayDepth > 0 ||
    (typeof document !== 'undefined' && document.body?.hasAttribute(OVERLAY_ATTR) === true)
  );
}

/** 应用级 Escape 的分级处置（在冒泡阶段调用，组件已先行处理过该键） */
export function resolveEscapeAction(input: {
  defaultPrevented: boolean;
  overlayOpen: boolean;
  isTextField: boolean;
  isHome: boolean;
}): EscapeAction {
  if (input.defaultPrevented || input.overlayOpen) return 'delegate';
  if (input.isTextField) return 'blur';
  if (!input.isHome) return 'goHome';
  return 'none';
}
