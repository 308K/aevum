import { expect, it } from 'vitest';
import { calendarRows, firstDayOfWeek } from '../src/utils/calendar-grid.js';

it('展开和滑动模式按同一周起始日对齐，月初月末空位可填入邻月日期', () => {
  const cells = (month: number, count: number) => Array.from({ length: count }, (_, i) => ({
    dayKey: String(i + 1), dayDisplay: String(i + 1), greg: new Date(2026, month, i + 1),
  }));
  const jan = cells(0, 31);
  const monday = firstDayOfWeek('en-US', 'monday');
  const expanded = calendarRows(jan, monday);
  const sliding = calendarRows(jan, monday, cells(-1, 31), cells(1, 28));
  expect(sliding.every(row => row.length === 7)).toBe(true);
  expect(expanded[0].slice(0, 3)).toEqual([null, null, null]);
  expect(sliding[0][2]).toMatchObject({ muted: true, cell: { dayKey: '31' } });
  expect(sliding[0][3]).toEqual(expanded[0][3]);
  expect(sliding.at(-1)?.[6]).toMatchObject({ muted: true, cell: { dayKey: '1' } });
  expect(expanded.at(-1)?.[6]).toBeNull();
  expect(calendarRows([], monday)).toEqual([]);
});
