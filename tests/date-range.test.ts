import { describe, it, expect, beforeAll } from 'vitest';
import { ensureTemporalReady } from '../src/utils/temporal.js';
import {
  computeDiff,
  isValidISODate,
  logicalDaySerial,
  normalizeDateRanges,
  parseBoundary,
  sanitizeDateRanges,
} from '../src/utils/time-calc.js';
import type { AevumEvent } from '../src/types.js';

beforeAll(async () => {
  await ensureTemporalReady();
});

const localAt = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min, 0).getTime();

const rangeEvent = (ranges: { start: string; end?: string }[]): AevumEvent => ({
  id: 'e_range',
  name: 'range',
  date: ranges[0]?.start ?? '2026-01-01',
  ranges,
  calendar: 'gregory',
  granularity: 'day',
  tags: [],
  pinned: false,
  createdAt: 0,
});

describe('日期区间：校验与规范化', () => {
  it('严格校验真实存在的公历日期', () => {
    expect(isValidISODate('2026-02-28')).toBe(true);
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2026-2-28')).toBe(false);
    expect(isValidISODate(undefined)).toBe(false);
  });

  it('反向区间交换，重叠与相邻区间合并且不会重复计数', () => {
    expect(normalizeDateRanges([
      { start: '2026-03-10', end: '2026-03-01' },
      { start: '2026-03-03', end: '2026-03-05' },
      { start: '2026-03-06', end: '2026-03-07' },
    ])).toEqual([
      { start: '2026-03-01', end: '2026-03-10' },
    ]);
    expect(normalizeDateRanges([
      { start: '2026-03-01', end: '2026-03-03' },
      { start: '2026-03-05', end: '2026-03-07' },
    ])).toEqual([
      { start: '2026-03-01', end: '2026-03-03' },
      { start: '2026-03-05', end: '2026-03-07' },
    ]);
  });

  it('未知数据清洗失败时回退为 undefined', () => {
    expect(sanitizeDateRanges('bad')).toBeUndefined();
    expect(sanitizeDateRanges([])).toBeUndefined();
    expect(sanitizeDateRanges([{ start: 'bad', end: '2026-01-01' }])).toBeUndefined();
    expect(sanitizeDateRanges([{ start: '2026-03-05', end: '2026-03-01' }])).toEqual([
      { start: '2026-03-01', end: '2026-03-05' },
    ]);
    const many = Array.from({ length: 70 }, (_, i) => {
      const m = String(Math.floor(i / 10) + 1).padStart(2, '0');
      const d = String((i % 10) * 2 + 1).padStart(2, '0');
      return { start: `2026-${m}-${d}`, end: `2026-${m}-${d}` };
    });
    expect(sanitizeDateRanges(many)?.length).toBe(64);
  });
});

describe('日期区间：多段正数日累计', () => {
  const ranges = [
    { start: '2026-01-01', end: '2026-01-03' },
    { start: '2026-03-05', end: '2026-03-07' },
  ];

  it('开始日按累计第0天处理，结束日闭区间计入', () => {
    const ev = rangeEvent(ranges);
    const boundary = parseBoundary('00:00');
    expect(computeDiff(ev, localAt(2026, 1, 1), boundary, 'day')).toMatchObject({
      status: 'today',
      kind: 'range',
      segments: [{ unit: 'day', value: 0 }],
    });
    expect(computeDiff(ev, localAt(2026, 1, 2), boundary, 'day').segments[0]).toEqual({ unit: 'day', value: 1 });
    expect(computeDiff(ev, localAt(2026, 1, 3), boundary, 'day')).toMatchObject({ status: 'today' });
    expect(computeDiff(ev, localAt(2026, 1, 4), boundary, 'day')).toMatchObject({
      status: 'past',
      segments: [{ unit: 'day', value: 3 }],
    });
  });

  it('暂停期间累计值保持，新区间开始后继续累加', () => {
    const ev = rangeEvent(ranges);
    const boundary = parseBoundary('00:00');
    expect(computeDiff(ev, localAt(2026, 3, 4), boundary, 'day').segments[0]).toEqual({ unit: 'day', value: 3 });
    expect(computeDiff(ev, localAt(2026, 3, 6), boundary, 'day')).toMatchObject({ status: 'today' });
    expect(computeDiff(ev, localAt(2026, 3, 8), boundary, 'day')).toMatchObject({
      status: 'past',
      segments: [{ unit: 'day', value: 6 }],
    });
  });

  it('重叠区间合并后再计算，不重复累计', () => {
    const ev = rangeEvent([
      { start: '2026-01-01', end: '2026-01-03' },
      { start: '2026-01-03', end: '2026-01-05' },
    ]);
    expect(computeDiff(ev, localAt(2026, 1, 6), parseBoundary('00:00'), 'day')).toMatchObject({
      status: 'past',
      segments: [{ unit: 'day', value: 5 }],
    });
  });

  it('首个区间未开始时沿用普通倒数语义', () => {
    const ev = rangeEvent(ranges);
    const diff = computeDiff(ev, localAt(2025, 12, 20), parseBoundary('00:00'), 'day');
    expect(diff).toMatchObject({ status: 'future' });
    expect('kind' in diff).toBe(false);
    expect(diff.segments[0]).toEqual({ unit: 'day', value: 12 });
  });

  it('自定义日界限会推迟或提前累计日的翻转', () => {
    const ev = rangeEvent([{ start: '2026-01-01', end: '2026-01-10' }]);
    const boundary = parseBoundary('02:00');
    expect(computeDiff(ev, localAt(2026, 1, 2, 1, 30), boundary, 'day')).toMatchObject({ status: 'today' });
    expect(computeDiff(ev, localAt(2026, 1, 2, 2), boundary, 'day')).toMatchObject({
      status: 'today',
      segments: [{ unit: 'day', value: 1 }],
    });
    expect(logicalDaySerial(localAt(2026, 1, 2, 1, 30), boundary))
      .toBe(logicalDaySerial(localAt(2026, 1, 1), boundary));
  });

  it('末段为开放区间（至今）时按普通正数日持续向后累加', () => {
    const ev = rangeEvent([
      { start: '2026-01-01', end: '2026-01-03' },
      { start: '2026-03-05' },
    ]);
    const boundary = parseBoundary('00:00');
    expect(computeDiff(ev, localAt(2026, 3, 5), boundary, 'day')).toMatchObject({
      status: 'today',
      kind: 'range',
      segments: [{ unit: 'day', value: 3 }],
    });
    expect(computeDiff(ev, localAt(2026, 3, 10), boundary, 'day')).toMatchObject({
      status: 'today',
      kind: 'range',
      segments: [{ unit: 'day', value: 8 }],
    });
    expect(normalizeDateRanges([
      { start: '2026-03-01', end: '2026-03-04' },
      { start: '2026-03-05' },
      { start: '2026-03-10', end: '2026-03-12' },
    ])).toEqual([{ start: '2026-03-01' }]);
  });
});
