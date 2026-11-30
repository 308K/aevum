/**
 * 事件数据存储（localStorage 持久化 + 订阅通知）
 * 纯前端方案：所有数据仅保存在用户本机浏览器
 * 写入失败（配额溢出）时回滚内存并广播错误，保证内存/磁盘/UI 一致
 */
import type { AevumEvent } from '../types.js';
import { migrateCalendarId } from '../types.js';
import { effectiveEvent, parseBoundary, sanitizeDateRanges } from '../utils/time-calc.js';
import { normalizeEventTags } from './tags.js';
import { getSettings } from './settings.js';
import { safePersist } from '../utils/storage.js';
import { sanitizeBgImage } from '../utils/bg-image.js';

const STORAGE_KEY = 'aevum.events.v1';

type Listener = (events: AevumEvent[]) => void;

let events: AevumEvent[] = load();
const listeners = new Set<Listener>();

function load(): AevumEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // 迁移旧格式（标签为 {label,color} 对象）为标签 id 列表；
        // 同时迁移旧版历法 ID（如 'islamic' → 'islamic-umalqura'）
        return (parsed as AevumEvent[]).map((e) => {
          const ranges = sanitizeDateRanges(e.ranges);
          return {
            ...e,
            date: ranges?.[0]?.start ?? e.date,
            ranges,
            calendar: migrateCalendarId(String(e.calendar)),
            tags: normalizeEventTags((e as AevumEvent & { tags?: unknown }).tags),
            // 旧数据可能残留不合规的 data URL，加载时统一清洗，避免拼进 style 造成注入
            bgImage: sanitizeBgImage(e.bgImage),
          };
        });
      }
    }
  } catch {
    /* 忽略损坏数据 */
  }
  return [];
}

function persist(): boolean {
  return safePersist(STORAGE_KEY, JSON.stringify(events));
}

/** 先落盘再通知；失败则回滚内存，不产生「内存已改、磁盘未存」的假象 */
function commit(next: AevumEvent[]): boolean {
  const before = events;
  events = next;
  if (!persist()) {
    events = before;
    return false;
  }
  listeners.forEach((fn) => fn(events));
  return true;
}

export function getEvents(): AevumEvent[] {
  return events;
}

export function getEvent(id: string): AevumEvent | undefined {
  return events.find((e) => e.id === id);
}

/** 写入失败时返回 null，调用方据此避免显示「保存成功」 */
export function addEvent(ev: Omit<AevumEvent, 'id' | 'createdAt'>): AevumEvent | null {
  const item: AevumEvent = {
    ...ev,
    id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  return commit([...events, item]) ? item : null;
}

export function updateEvent(id: string, patch: Partial<Omit<AevumEvent, 'id'>>): boolean {
  const idx = events.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  return commit(events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
}

export function deleteEvent(id: string): boolean {
  const before = events.length;
  const next = events.filter((e) => e.id !== id);
  if (next.length === before) return false;
  return commit(next);
}

/** 从所有事件中移除某个标签 id（删除标签时调用，保持数据一致） */
export function removeTagIdFromAllEvents(id: string): void {
  let changed = false;
  const next = events.map((e) => {
    if (!e.tags.includes(id)) return e;
    changed = true;
    return { ...e, tags: e.tags.filter((t) => t !== id) };
  });
  if (changed) commit(next);
}

/** 整体替换（用于备份导入）；返回是否已成功落盘 */
export function replaceAllEvents(list: AevumEvent[]): boolean {
  return commit([...list]);
}

export function onEventsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 仅供测试：重置内存缓存使其重新从 localStorage 加载 */
export function __resetForTesting(): void {
  events = load();
}

/** 排序：置顶优先，其次按目标日期升序（未来近者在前）
 *  循环事件使用「下一次发生日期」参与排序，避免锚点（可能是过去）乱序 */
export function sortedEvents(list: AevumEvent[]): AevumEvent[] {
  const boundary = parseBoundary(getSettings().dayBoundary);
  const now = Date.now();
  const s = getSettings();
  const keyOf = (e: AevumEvent) => {
    const eff = effectiveEvent(e, now, boundary, {
      dayOverflow: s.dayOverflow,
      leapMonthStrategy: s.leapMonthStrategy,
    });
    return eff.date + (eff.time ?? 'T00:00');
  };
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return keyOf(a).localeCompare(keyOf(b));
  });
}
