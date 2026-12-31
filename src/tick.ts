/** 全局时钟。无秒级订阅时仅在分钟边界唤醒，所有卡片共享一次逻辑日判断。 */
import { getSettings } from './store/settings.js';
import { logicalDaySerial, parseBoundary } from './utils/time-calc.js';
import { Temporal } from './utils/temporal.js';

type Listener = (now: number) => void;
type Cadence = 'second' | 'minute' | 'day';
const listeners = {
  second: new Set<Listener>(),
  minute: new Set<Listener>(),
  day: new Set<Listener>(),
};
let timer: ReturnType<typeof setTimeout> | undefined;
let lastMinute: number | undefined;
let lastDay: number | undefined;
let lastZone: string | undefined;

export function shouldTickOnSerial(prev: number | undefined, next: number): boolean {
  return prev === undefined || prev !== next;
}

function schedule() {
  clearTimeout(timer);
  timer = undefined;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (!listeners.second.size && !listeners.minute.size && !listeners.day.size) return;
  const step = listeners.second.size ? 1000 : 60_000;
  timer = setTimeout(() => tick(false), step - Date.now() % step + 16);
}

function tick(resumed: boolean) {
  const now = Date.now();
  const minute = Math.floor(now / 60_000);
  if (resumed || shouldTickOnSerial(lastMinute, minute)) {
    lastMinute = minute;
    if (listeners.day.size) {
      const day = logicalDaySerial(now, parseBoundary(getSettings().dayBoundary));
      const zone = Temporal.Now.timeZoneId();
      if (resumed || zone !== lastZone || shouldTickOnSerial(lastDay, day)) {
        lastDay = day;
        lastZone = zone;
        listeners.day.forEach(fn => fn(now));
      }
    }
    listeners.minute.forEach(fn => fn(now));
  }
  listeners.second.forEach(fn => fn(now));
  schedule();
}

/** 初值由组件渲染时读取。增删普通卡片不重启已对齐的定时器。 */
export function onTick(fn: Listener, cadence: Cadence = 'second'): () => void {
  const group = listeners[cadence];
  if (timer === undefined) lastMinute = Math.floor(Date.now() / 60_000);
  if (cadence === 'day' && !group.size) {
    lastDay = logicalDaySerial(Date.now(), parseBoundary(getSettings().dayBoundary));
    lastZone = Temporal.Now.timeZoneId();
  }
  group.add(fn);
  if (timer === undefined || (cadence === 'second' && group.size === 1)) schedule();
  return () => {
    if (group.delete(fn) && !group.size) schedule();
  };
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) schedule();
    else tick(true);
  });
}
