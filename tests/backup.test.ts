import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { ensureTemporalReady } from '../src/utils/temporal.js';
import { importBackup, parseBackupForImport } from '../src/utils/backup.js';
import { getEvents, __resetForTesting as resetEvents } from '../src/store/events.js';
import { getSettings, __resetForTesting as resetSettings } from '../src/store/settings.js';
import { getTags, __resetForTesting as resetTags } from '../src/store/tags.js';
import { DEFAULT_SETTINGS } from '../src/types.js';

beforeAll(async () => {
  await ensureTemporalReady();
});

beforeEach(() => {
  localStorage.clear();
  resetSettings();
  resetEvents();
  resetTags();
});

function jsonFile(data: unknown): File {
  return new File([JSON.stringify(data)], 'backup.json', { type: 'application/json' });
}

const ev = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  date: '2026-03-05',
  calendar: 'gregory',
  granularity: 'day',
  tags: [],
  pinned: false,
  createdAt: 1_700_000_000_000,
  ...extra,
});

describe('导入：循环规则 recurrence', () => {
  it('保留所有合法 recurrence 值', async () => {
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [
          ev('e_yearly', { recurrence: 'yearly' }),
          ev('e_monthly', { recurrence: 'monthly' }),
          ev('e_weekly', { recurrence: 'weekly' }),
          ev('e_explicit_none', { recurrence: 'none' }),
          ev('e_missing'),
          ev('e_bogus', { recurrence: 'daily' }),
        ],
        tags: [],
      }),
    );
    const byId = (id: string) => getEvents().find((e) => e.id === id);
    expect(getEvents().length).toBe(6);
    expect(byId('e_yearly')?.recurrence).toBe('yearly');
    expect(byId('e_monthly')?.recurrence).toBe('monthly');
    expect(byId('e_weekly')?.recurrence).toBe('weekly');
    expect(byId('e_explicit_none')?.recurrence).toBe('none');
    expect(byId('e_missing')?.recurrence).toBe('none');
    expect(byId('e_bogus')?.recurrence).toBe('none');
  });
});

describe('导入：旧备份兼容', () => {
  it('旧备份循环仍保留且设置已应用', async () => {
    const tagsBefore = getTags().length;
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [ev('e_old', { recurrence: 'weekly' })],
        settings: { dayBoundary: '04:00', gradientBg: true },
      }),
    );
    expect(getEvents()[0]?.recurrence).toBe('weekly');
    expect(getSettings().dayBoundary).toBe('04:00');
    expect(getSettings().gradientBg).toBe(true);
    expect(getTags().length).toBe(tagsBefore);
  });
});

describe('导入：多段正数日日期区间', () => {
  it('保留并规范化合法区间，强制仅天数且不循环', async () => {
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [
          ev('e_ranges', {
            ranges: [
              { start: '2026-03-10', end: '2026-03-01' },
              { start: '2026-03-03', end: '2026-03-04' },
            ],
            time: '09:00',
            recurrence: 'monthly',
            granularity: 'ymd',
          }),
        ],
        tags: [],
      }),
    );
    const imported = getEvents()[0];
    expect(imported?.ranges).toEqual([{ start: '2026-03-01', end: '2026-03-10' }]);
    expect(imported?.date).toBe('2026-03-01');
    expect(imported?.time).toBeUndefined();
    expect(imported?.recurrence).toBe('none');
    expect(imported?.granularity).toBe('day');
  });

  it('非法区间被丢弃后恢复普通单日事件', async () => {
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [ev('e_bad_ranges', { ranges: [{ start: 'bad', end: '2026-03-01' }] })],
        tags: [],
      }),
    );
    const imported = getEvents()[0];
    expect(imported?.ranges).toBeUndefined();
    expect(imported?.date).toBe('2026-03-05');
  });
});

describe('导入：设置字段类型校验', () => {
  it('customThemes=null 被拒绝', async () => {
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [ev('e_x')],
        settings: { customThemes: null, dayBoundary: 123, defaultGranularity: 'ymd' },
      }),
    );
    expect(Array.isArray(getSettings().customThemes)).toBe(true);
  });
  it('dayBoundary 类型不符被拒绝', async () => {
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [ev('e_x2')],
        settings: { dayBoundary: 123 },
      }),
    );
    expect(getSettings().dayBoundary).toBe('00:00');
  });
  it('合法设置仍被接受', async () => {
    await importBackup(
      jsonFile({
        app: 'aevum',
        version: 1,
        events: [ev('e_x3')],
        settings: { defaultGranularity: 'ymd' },
      }),
    );
    expect(getSettings().defaultGranularity).toBe('ymd');
  });
});

describe('导入：裸数组备份', () => {
  it('裸数组导入成功且循环保留', async () => {
    await importBackup(jsonFile([ev('e_bare', { recurrence: 'monthly' })]));
    expect(getEvents().length).toBe(1);
    expect(getEvents()[0]?.recurrence).toBe('monthly');
  });
});

describe('导入：严格字段与事务回滚', () => {
  afterEach(() => vi.restoreAllMocks());

  it('拒绝不存在的日期，并清洗非法时间与 createdAt', async () => {
    await importBackup(
      jsonFile([
        ev('bad-date', { date: '2026-02-31' }),
        ev('bad-time', { time: '99:99' }),
        ev('bad-created', { createdAt: Number.POSITIVE_INFINITY }),
      ]),
    );
    expect(getEvents().map((e) => e.id)).toEqual(['bad-time', 'bad-created']);
    expect(getEvents().find((e) => e.id === 'bad-time')?.time).toBeUndefined();
    expect(Number.isFinite(getEvents().find((e) => e.id === 'bad-created')?.createdAt)).toBe(true);
  });

  it('非法主题色回退默认值，导入不再半途失败', async () => {
    await importBackup(
      jsonFile({
        events: [ev('e_color')],
        settings: {
          seedColor: 'not-a-color',
          dayBoundary: '99:99',
          defaultGranularity: 'bogus',
          customThemes: [{ id: 'ok', name: 'Valid', color: '#123456' }, { id: 'bad', color: 'red' }],
        },
      }),
    );
    expect(getEvents().length).toBe(1);
    expect(getSettings().seedColor.toLowerCase()).toBe(DEFAULT_SETTINGS.seedColor.toLowerCase());
    expect(getSettings().dayBoundary).toBe(DEFAULT_SETTINGS.dayBoundary);
    expect(getSettings().defaultGranularity).toBe(DEFAULT_SETTINGS.defaultGranularity);
    expect(getSettings().customThemes).toEqual([{ id: 'ok', name: 'Valid', color: '#123456' }]);
  });

  it('localStorage 中的损坏设置启动时逐项回退', () => {
    localStorage.setItem('aevum.settings.v1', JSON.stringify({
      seedColor: 'not-a-color',
      dayBoundary: '25:99',
      defaultCalendar: 'bogus-calendar',
      customThemes: [{ id: 'valid', name: 'Keep', color: '#abcdef' }, { id: 'bad', color: 'red' }],
    }));
    resetSettings();
    expect(getSettings().seedColor.toLowerCase()).toBe(DEFAULT_SETTINGS.seedColor.toLowerCase());
    expect(getSettings().dayBoundary).toBe(DEFAULT_SETTINGS.dayBoundary);
    expect(getSettings().defaultCalendar).toBe(DEFAULT_SETTINGS.defaultCalendar);
    expect(getSettings().customThemes).toEqual([{ id: 'valid', name: 'Keep', color: '#abcdef' }]);
  });

  it('localStorage 中的损坏事件读取时被丢弃', () => {
    localStorage.setItem('aevum.events.v1', JSON.stringify([
      ev('stored-bad-date', { date: '2026-02-31' }),
      ev('stored-good', { time: '24:00', createdAt: -1 }),
    ]));
    resetEvents();
    expect(getEvents().map((e) => e.id)).toEqual(['stored-good']);
    expect(getEvents()[0].time).toBeUndefined();
    expect(Number.isFinite(getEvents()[0].createdAt)).toBe(true);
  });

  it('旧格式事件标签只解析，不提前写入标签库；确认应用后才合并', async () => {
    const tagsBefore = getTags().length;
    const preview = await parseBackupForImport(
      jsonFile([ev('e_legacy_tag', { tags: [{ label: '导入标签', color: '#123456' }] })]),
    );
    expect(preview.eventCount).toBe(1);
    expect(getTags().length).toBe(tagsBefore);
    expect(getEvents().length).toBe(0);

    await importBackup(
      jsonFile([ev('e_legacy_tag', { tags: [{ label: '导入标签', color: '#123456' }] })]),
    );
    const tag = getTags().find((tg) => tg.label === '导入标签');
    expect(tag).toBeDefined();
    expect(getEvents()[0]?.tags).toEqual([tag?.id]);
  });

  it('写入失败时恢复导入前的事件与标签', async () => {
    await importBackup(jsonFile([ev('old_event')]));
    const originalSetItem = localStorage.setItem.bind(localStorage);
    let writeCount = 0;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      writeCount += 1;
      // 让事务中的“替换事件”阶段失败，验证前面的标签替换会被回滚
      if (writeCount === 2) throw new Error('QuotaExceededError');
      return originalSetItem(key, value);
    });

    await expect(
      importBackup(jsonFile([ev('new_event')])),
    ).rejects.toThrow('storage-full');
    expect(getEvents().map((e) => e.id)).toEqual(['old_event']);
    expect(getTags().length).toBeGreaterThan(0);
  });
});
