import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ensureTemporalReady } from '../src/utils/temporal.js';
import { onTick } from '../src/tick.js';
import { updateSettings } from '../src/store/settings.js';

beforeAll(ensureTemporalReady);
afterEach(() => vi.useRealTimers());

it('跨日只发一次通知，秒级订阅移除后退回分钟唤醒', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 1, 3, 59, 58));
  updateSettings({ dayBoundary: '04:00' });
  const day = vi.fn();
  const minute = vi.fn();
  const second = vi.fn();
  const offDay = onTick(day, 'day');
  const offMinute = onTick(minute, 'minute');
  const offSecond = onTick(second);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(2100);
  expect(day).toHaveBeenCalledTimes(1);
  expect(minute).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
  offSecond();
  vi.advanceTimersToNextTimer();
  expect(minute).toHaveBeenCalledTimes(2);
  expect(day).toHaveBeenCalledTimes(1);
  offMinute();
  offDay();
  expect(vi.getTimerCount()).toBe(0);
});
