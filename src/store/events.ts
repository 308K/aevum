/**
 * 事件数据存储（localStorage 持久化 + 订阅通知）
 * 纯前端方案：所有数据仅保存在用户本机浏览器
 * 写入失败（配额溢出）时回滚内存并广播错误，保证内存/磁盘/UI 一致
 */
import type { AevumEvent, CalendarId, Granularity, Recurrence } from '../types.js';
import { migrateCalendarId } from '../types.js';
import { CALENDAR_IDS } from '../utils/calendar.js';
import { effectiveEvent, logicalDate, parseBoundary, sanitizeDateRanges, targetTimestamp } from '../utils/time-calc.js';
import { isValidGregorianISODate, isValidHM, isValidTimestamp } from '../utils/schema.js';
import { normalizeEventTags } from './tags.js';
import { getSettings } from './settings.js';
import { getReadyTemporal, Temporal } from '../utils/temporal.js';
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

// 模块加载早于Temporal兼容包，首次读取延迟到启动引导完成后。
let events: AevumEvent[] | undefined;
const listeners = new Set<Listener>();

function load(): AevumEvent[] {
  // 读取或解析整体失败时向上传播，禁止拿空列表覆盖尚未成功读取的存档。
  // 兼容包未就绪时先失败，不能把异常当成单条数据损坏。
  getReadyTemporal();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid events data');
  const result: AevumEvent[] = [];
  for (const item of parsed) {
    try {
      const event = sanitizeEventRecord(item);
      if (event) result.push(event);
    } catch {
      // 单条异常记录不能阻止其他事件恢复。
    }
  }
  return result;
}

/** 先落盘再更新内存并通知，不产生「内存已改、磁盘未存」的假象 */
function commit(next: AevumEvent[]): boolean {
  getEvents();
  if (!safePersist(STORAGE_KEY, JSON.stringify(next))) return false;
  events = next;
  listeners.forEach((fn) => fn(next));
  return true;
}

export function getEvents(): AevumEvent[] {
  return events ??= load();
}

export function getEvent(id: string): AevumEvent | undefined {
  return getEvents().find((e) => e.id === id);
}

/** 写入失败时返回 null，调用方据此避免显示「保存成功」 */
export function addEvent(ev: Omit<AevumEvent, 'id' | 'createdAt'>): AevumEvent | null {
  const item: AevumEvent = {
    ...ev,
    id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  return commit([...getEvents(), item]) ? item : null;
}

export function updateEvent(id: string, patch: Partial<Omit<AevumEvent, 'id'>>): boolean {
  const events = getEvents();
  const idx = events.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  return commit(events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
}

export function deleteEvent(id: string): boolean {
  const events = getEvents();
  const before = events.length;
  const next = events.filter((e) => e.id !== id);
  if (next.length === before) return false;
  return commit(next);
}

/** 从所有事件中移除某个标签 id（删除标签时调用，保持数据一致） */
export function removeTagIdFromAllEvents(id: string): void {
  let changed = false;
  const next = getEvents().map((e) => {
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

// Store更新事件时会替换对象。用原始事件作键，避免丢失月末、闰月等循环锚点。
const occurrences = new WeakMap<AevumEvent, {
  value: AevumEvent;
  from: number;
  through: number;
  settings: ReturnType<typeof getSettings>;
  zone: string;
}>();

/** 排序、卡片、详情和分享共用同一次推算。时钟回拨、设置变化或切换时区会重新计算。 */
export function occurrenceFor(event: AevumEvent, now: number): AevumEvent {
  if (event.ranges?.length || !event.recurrence || event.recurrence === 'none') return event;
  const settings = getSettings();
  const zone = Temporal.Now.timeZoneId();
  const cached = occurrences.get(event);
  if (cached && cached.zone === zone && cached.from <= now && now <= cached.through &&
      cached.settings.dayBoundary === settings.dayBoundary &&
      cached.settings.dayOverflow === settings.dayOverflow &&
      cached.settings.leapMonthStrategy === settings.leapMonthStrategy) {
    return cached.value;
  }

  const boundary = parseBoundary(settings.dayBoundary);
  const value = effectiveEvent(event, now, boundary, settings);
  const through = event.time
    ? targetTimestamp(value, boundary)
    : targetTimestamp({ date: logicalDate(now, boundary).add({ days: 1 }).toString() }, boundary) - 1;
  occurrences.set(event, { value, from: now, through, settings, zone });
  return value;
}

/** 置顶优先，每条记录只计算一次排序键，保留原始事件供编辑和下次循环使用。 */
export function sortedEvents(list: readonly AevumEvent[], now = Date.now()): AevumEvent[] {
  return list.map(event => {
    const { date, time } = occurrenceFor(event, now);
    return { event, key: date + (time ?? '00:00') };
  }).sort((a, b) => {
    if (a.event.pinned !== b.event.pinned) return a.event.pinned ? -1 : 1;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  }).map(({ event }) => event);
}
