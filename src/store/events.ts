/**
 * 事件数据存储（localStorage 持久化 + 订阅通知）
 * 纯前端方案：所有数据仅保存在用户本机浏览器
 * 写入失败（配额溢出）时回滚内存并广播错误，保证内存/磁盘/UI 一致
 */
import type { AevumEvent, CalendarId, Granularity, Recurrence } from '../types.js';
import { migrateCalendarId } from '../types.js';
import { CALENDAR_IDS } from '../utils/calendar.js';
import { effectiveEvent, parseBoundary, sanitizeDateRanges } from '../utils/time-calc.js';
import { isValidGregorianISODate, isValidHM, isValidTimestamp } from '../utils/schema.js';
import { normalizeEventTags } from './tags.js';
import { getSettings } from './settings.js';
import { safePersist } from '../utils/storage.js';
import { sanitizeBgImage } from '../utils/bg-image.js';

const STORAGE_KEY = 'aevum.events.v1';

const GRANULARITIES: Granularity[] = ['day', 'dhms', 'ymd', 'ywd', 'wd'];
const RECURRENCES: Recurrence[] = ['none', 'weekly', 'monthly', 'yearly'];

type Listener = (events: AevumEvent[]) => void;
/** 导入旧格式 {label,color} 标签时由调用方决定 id，避免解析阶段提前写入标签库 */
export type LegacyTagIdFactory = (label: string, color: string) => string;

/**
 * 将未知事件数据清洗为合法 AevumEvent。
 * localStorage 与备份 JSON 共用此入口；非法事件返回 null，由调用方丢弃。
 */
export function sanitizeEventRecord(
  raw: unknown,
  legacyTagId?: LegacyTagIdFactory
): AevumEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name || !isValidGregorianISODate(r.date)) return null;

  const ranges = sanitizeDateRanges(r.ranges);
  const migratedCal = migrateCalendarId(String(r.calendar ?? ''));
  const calendar: CalendarId = CALENDAR_IDS.includes(migratedCal) ? migratedCal : 'gregory';
  const granularity = GRANULARITIES.includes(r.granularity as Granularity)
    ? (r.granularity as Granularity)
    : 'day';
  const recurrence = RECURRENCES.includes(r.recurrence as Recurrence)
    ? (r.recurrence as Recurrence)
    : 'none';

  return {
    id: typeof r.id === 'string' && r.id
      ? r.id
      : `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: name.slice(0, 80),
    date: ranges?.[0]?.start ?? r.date,
    ranges,
    time: ranges ? undefined : (isValidHM(r.time) ? r.time : undefined),
    calendar,
    recurrence: ranges ? 'none' : recurrence,
    granularity: ranges ? 'day' : granularity,
    tags: normalizeEventTags(r.tags, legacyTagId).slice(0, 8),
    pinned: r.pinned === true,
    bgImage: sanitizeBgImage(r.bgImage),
    createdAt: isValidTimestamp(r.createdAt) ? r.createdAt : Date.now(),
  };
}

let events: AevumEvent[] = load();
const listeners = new Set<Listener>();

function load(): AevumEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((e) => sanitizeEventRecord(e))
          .filter((e): e is AevumEvent => e !== null);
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
