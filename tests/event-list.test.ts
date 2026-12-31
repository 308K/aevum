import { afterEach, beforeAll, expect, it } from 'vitest';
import { ensureTemporalReady } from '../src/utils/temporal.js';
import { occurrenceFor, sortedEvents } from '../src/store/events.js';
import { __resetForTesting, updateSettings } from '../src/store/settings.js';
import type { AevumEvent } from '../src/types.js';

beforeAll(ensureTemporalReady);
afterEach(() => {
  localStorage.clear();
  __resetForTesting();
});

const monthly: AevumEvent = {
  id: 'a', name: 'A', date: '2025-01-31', recurrence: 'monthly',
  calendar: 'gregory', granularity: 'day', pinned: false, createdAt: 0, tags: [],
};

it('排序保留原始事件，按置顶和下次发生日排序，同日未设时间视作零点', () => {
  const noon = { ...monthly, id: 'b', time: '12:00' };
  const pinned = { ...monthly, id: 'c', pinned: true };
  const once = { ...monthly, id: 'd', recurrence: 'none' as const, date: '2026-02-01' };
  const list = [noon, monthly, pinned, once];
  const sorted = sortedEvents(list, +new Date(2026, 0, 31, 13));
  expect(sorted).toEqual([pinned, monthly, once, noon]);
  expect(list[0]).toBe(noon);
  expect(sorted[1]).toBe(monthly);
});

it('按日界限、循环策略与原始事件对象更新缓存，月末锚点不漂移', () => {
  updateSettings({ dayOverflow: 'lastDay', dayBoundary: '04:00' });
  const now = +new Date(2026, 2, 1, 3, 59);
  const feb = occurrenceFor(monthly, now);
  expect(feb.date).toBe('2026-02-28');
  expect(occurrenceFor(monthly, now + 1)).toBe(feb);
  expect(occurrenceFor(monthly, now + 60_000).date).toBe('2026-03-31');
  expect(occurrenceFor(monthly, now).date).toBe(feb.date);
  updateSettings({ dayOverflow: 'rfc5545' });
  expect(occurrenceFor(monthly, now).date).toBe('2026-03-31');
  expect(occurrenceFor({ ...monthly, date: '2025-01-15' }, now).date).toBe('2026-03-15');
});

it('带时间的循环在目标时刻后立即失效，首页次序随之变化', () => {
  const timed = { ...monthly, time: '10:00' };
  const other = { ...monthly, recurrence: 'none' as const, date: '2026-02-01' };
  const at = +new Date(2026, 0, 31, 10);
  expect(sortedEvents([other, timed], at - 1)[0]).toBe(timed);
  expect(sortedEvents([other, timed], at)[0]).toBe(timed);
  expect(sortedEvents([other, timed], at + 1)[0]).toBe(other);
});
