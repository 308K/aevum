import { applySwipeResistance, resolveSwipeAxis, resolveSwipePage } from '../utils/swipe.js';

interface SwipeHost {
  width(): number;
  drag(offset: number | null): void;
  canTurn(direction: -1 | 1): boolean;
  turn(direction: -1 | 1, width: number): void;
  reset(): void;
}

/** 跟踪主指针，纵向手势留给浏览器。组件负责面板切换和动画。 */
export class CalendarSwipe {
  private start?: { id: number; x: number; y: number; time: number; width: number };
  private horizontal = false;
  private suppressUntil = 0;

  constructor(private host: SwipeHost) {}

  readonly onPointerDown = (e: PointerEvent) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.horizontal = false;
    this.start = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, width: this.host.width() };
  };

  readonly onPointerMove = (e: PointerEvent) => {
    const start = this.start;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    if (!this.horizontal) {
      const axis = resolveSwipeAxis(dx, e.clientY - start.y);
      if (axis === 'vertical') this.start = undefined;
      if (axis !== 'horizontal') return;
      this.horizontal = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    e.preventDefault();
    this.host.drag(applySwipeResistance(dx, start.width));
  };

  readonly onPointerUp = (e: PointerEvent) => {
    const start = this.start;
    if (!start || start.id !== e.pointerId) return;
    this.start = undefined;
    if (!this.horizontal) return;
    this.host.drag(null);
    const dir = resolveSwipePage(e.clientX - start.x, e.timeStamp - start.time);
    if (!dir || !this.host.canTurn(dir)) return this.host.reset();
    this.suppressUntil = e.timeStamp + 400;
    this.host.turn(dir, start.width);
  };

  readonly onPointerCancel = (e: PointerEvent) => {
    if (this.start?.id !== e.pointerId) return;
    this.start = undefined;
    if (this.horizontal) {
      this.host.drag(null);
      this.host.reset();
    }
  };

  /** 在日格的冒泡处理器之前拦截翻页产生的尾随点击。 */
  readonly captureClick = {
    capture: true,
    handleEvent: (e: Event) => {
      if (performance.now() > this.suppressUntil) return;
      this.suppressUntil = 0;
      e.stopPropagation();
      e.preventDefault();
    },
  };
}
