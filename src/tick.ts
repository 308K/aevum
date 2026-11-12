/**
 * 全局秒级时钟：对齐到下一秒边界的 setTimeout 循环，
 * 避免 setInterval 漂移与跳秒，JS 线程阻塞后自动重新对齐。
 *
 * - 页面隐藏时暂停，重新可见时补一次刷新（省电、避免后台无谓重渲染）
 * - 订阅可传 serialOf：仅当逻辑日串行变化时才回调（非秒级粒度无需每秒重算）
 */
type Listener = (now: number) => void;
type TickOptions = { serialOf?: (now: number) => number };

const listeners = new Map<Listener, TickOptions>();
const serials = new Map<Listener, number>();
let timer: ReturnType<typeof setTimeout> | null = null;
let paused = typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** 纯函数：串行变化时是否需要触发回调（首次订阅必定触发） */
export function shouldTickOnSerial(prev: number | undefined, next: number): boolean {
  return prev === undefined || prev !== next;
}

function loop() {
  if (paused) return;
  const now = Date.now();
  listeners.forEach((opts, fn) => {
    if (!opts.serialOf) {
      fn(now);
      return;
    }
    const next = opts.serialOf(now);
    if (shouldTickOnSerial(serials.get(fn), next)) {
      serials.set(fn, next);
      fn(now);
    }
  });
  // 对齐下一秒边界（+16ms 容差，避免过早触发）
  const delay = 1000 - (now % 1000) + 16;
  timer = setTimeout(loop, delay);
}

export function onTick(fn: Listener, options: TickOptions = {}): () => void {
  listeners.set(fn, options);
  if (paused) {
    // 后台订阅也要拿到初值，但不启动定时器
    fn(Date.now());
  } else if (!timer) {
    loop();
  }
  return () => {
    listeners.delete(fn);
    serials.delete(fn);
    if (listeners.size === 0 && timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      paused = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    } else {
      paused = false;
      if (listeners.size > 0 && !timer) loop();
    }
  });
}
