import { beforeAll, expect, it } from 'vitest';
import { ensureTemporalReady, Temporal } from '../src/utils/temporal.js';
import { computeDiff, logicalDaySerial, nextOccurrenceDate, targetTimestamp } from '../src/utils/time-calc.js';
import type { AevumEvent } from '../src/types.js';

beforeAll(ensureTemporalReady);

const event: AevumEvent = {
  id: 'a', name: 'A', date: '2026-01-02', calendar: 'gregory',
  granularity: 'day', tags: [], pinned: false, createdAt: 0,
};

it('仅日期事件从本地日界限开始，精确时间不受日界限偏移', () => {
  const noon = +new Date(2026, 0, 1, 12);
  expect(targetTimestamp(event, 0)).toBe(+new Date(2026, 0, 2));
  expect(targetTimestamp(event, 120)).toBe(+new Date(2026, 0, 2, 2));
  expect(targetTimestamp(event, 1080)).toBe(+new Date(2026, 0, 1, 18));
  expect(targetTimestamp({ ...event, time: '13:15' }, 120)).toBe(+new Date(2026, 0, 2, 13, 15));
  expect(computeDiff(event, noon, 0, 'dhms').segments[1].value).toBe(12);
});

it.each(['weekly', 'monthly', 'yearly'] as const)('%s按逻辑日选择当前周期', recurrence => {
  const ev = { ...event, date: '2025-12-31', recurrence };
  const before = +new Date(2026, 0, 1, 1, 59);
  expect(nextOccurrenceDate(ev, before, 120)).toBe(ev.date);
  expect(nextOccurrenceDate(ev, before + 60_000, 120)).not.toBe(ev.date);
  expect(nextOccurrenceDate({ ...ev, time: '23:30' }, before, 120)).not.toBe(ev.date);
});

it('提前跨日后仍按本地日期计算带时间的循环', () => {
  const now = +new Date(2026, 0, 2, 19);
  const weekly = { ...event, recurrence: 'weekly' as const };
  expect(nextOccurrenceDate(weekly, now, 1080)).toBe('2026-01-09');
  expect(nextOccurrenceDate({ ...weekly, time: '20:00' }, now, 1080)).toBe(event.date);
});

it('夏令时切换不改变本地04:00日界限和日历天数', () => {
  for (const [month, day] of [[3, 8], [11, 1]]) {
    const start = +new Date(2026, month - 1, day, 4);
    const prev = +new Date(2026, month - 1, day - 1, 4);
    const date = Temporal.PlainDate.from({ year: 2026, month, day }).toString();
    const ev = { ...event, date };
    expect(targetTimestamp(ev, 240)).toBe(start);
    expect(logicalDaySerial(start, 240) - logicalDaySerial(start - 1, 240)).toBe(1);
    expect(computeDiff(ev, prev, 240, 'ymd').segments).toEqual([{ unit: 'day', value: 1 }]);
    expect(computeDiff(ev, prev, 240, 'ywd').segments.at(-1)?.value).toBe(1);
    if (Temporal.Now.timeZoneId() === 'America/New_York') {
      expect((start - prev) / 3_600_000).toBe(month === 3 ? 23 : 25);
    }
  }
});

it('顺延至月初的事件在日界限前后保持一致，精确时间到期后才滚动', () => {
  const ev = { ...event, date: '2026-01-31', recurrence: 'monthly' as const };
  const strategy = { dayOverflow: 'nextMonth' as const, leapMonthStrategy: 'nonLeap' as const };
  const at = +new Date(2026, 2, 1, 4);
  expect(nextOccurrenceDate(ev, at - 1, 240, strategy)).toBe('2026-03-01');
  expect(nextOccurrenceDate(ev, at, 240, strategy)).toBe('2026-03-01');
  expect(nextOccurrenceDate({ ...ev, time: '04:00' }, at + 1, 240, strategy)).toBe('2026-03-31');
});
