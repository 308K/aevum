import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  localStorage.clear();
});

it('没有原生Temporal时，首次加载保留多段事件与其他有效记录', async () => {
  vi.stubGlobal('Temporal', undefined);
  const key = 'aevum.events.v1';
  const base = { name: 'a', date: '2026-01-01' };
  const ranges = [{ start: base.date, end: '2026-01-03' }, { start: '2026-02-01' }];
  localStorage.setItem(key, JSON.stringify([
    { ...base, id: 'a' }, { ...base, calendar: { toString: null } }, { ...base, id: 'b', ranges },
  ]));
  const store = await import('../src/store/events.js');
  const { ensureTemporalReady } = await import('../src/utils/temporal.js');
  expect(() => store.getEvents()).toThrow('Temporal is not ready');
  await ensureTemporalReady();
  expect(store.getEvents().map(e => e.id)).toEqual(['a', 'b']);
  expect(store.getEvent('b')?.ranges).toEqual(ranges);
  expect(store.updateEvent('a', { pinned: true })).toBe(true);
  expect(JSON.parse(localStorage.getItem(key)!)[1].ranges).toEqual(ranges);
});

it('事件存档整体无法解析时禁止写入，读取恢复后可重试', async () => {
  const key = 'aevum.events.v1';
  localStorage.setItem(key, '[{');
  const { ensureTemporalReady } = await import('../src/utils/temporal.js');
  await ensureTemporalReady();
  const store = await import('../src/store/events.js');
  expect(() => store.replaceAllEvents([])).toThrow();
  expect(localStorage.getItem(key)).toBe('[{');
  localStorage.setItem(key, '[]');
  expect(store.getEvents()).toEqual([]);
});
