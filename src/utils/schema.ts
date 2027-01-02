/**
 * 外部输入与持久化数据的统一 schema 校验。
 * - localStorage、备份 JSON 都被视为不可信输入：读取侧先做白名单清洗
 * - 日期校验采用严格的公历历法规则，避免 Date 把 2026-02-31 静默滚到 3 月
 * - 本模块只依赖纯数据，不读写 store，供 settings / tags / backup 共用
 */
import { CALENDAR_IDS } from './calendar.js';
import {
  DEFAULT_SETTINGS,
  defaultDayOverflow,
  defaultLeapMonthStrategy,
  migrateCalendarId,
  type AevumSettings,
  type CustomTheme,
  type TagDef,
} from '../types.js';

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
}

/** 严格校验 HH:MM（00:00–23:59） */
export function isValidHM(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 严格校验 yyyy-mm-dd 公历日期；拒绝 Date 会自动滚月的非法日期 */
export function isValidGregorianISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year < 1 || month < 1 || month > 12) return false;
  const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= days[month - 1];
}

/** Date 支持的时间戳范围；拒绝 NaN / Infinity / 负数 */
export function isValidTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 8.64e15;
}

function pickOne<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

function sanitizeCustomThemes(raw: unknown): CustomTheme[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomTheme[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 64)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue;
    if (typeof r.name !== 'string' || !isValidHexColor(r.color)) continue;
    seen.add(r.id);
    out.push({ id: r.id, name: r.name.slice(0, 24), color: r.color });
  }
  return out;
}

function initialSettings(navLocale: string): AevumSettings {
  return {
    ...DEFAULT_SETTINGS,
    dayOverflow: defaultDayOverflow(navLocale),
    leapMonthStrategy: defaultLeapMonthStrategy(navLocale),
  };
}

/** 将未知/损坏设置对象清洗为完整合法设置；非法字段逐项回退 */
export function sanitizeSettings(raw: unknown, navLocale = 'zh-CN'): AevumSettings {
  const fallback = initialSettings(navLocale);
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const out: AevumSettings = { ...fallback };

  const locale = pickOne(r.locale, ['system', 'zh-CN', 'en-US'] as const);
  if (locale) out.locale = locale;
  const themeMode = pickOne(r.themeMode, ['system', 'light', 'dark'] as const);
  if (themeMode) out.themeMode = themeMode;
  const colorScheme = pickOne(r.colorScheme, ['tonalSpot', 'vibrant', 'expressive'] as const);
  if (colorScheme) out.colorScheme = colorScheme;
  if (isValidHexColor(r.seedColor)) out.seedColor = r.seedColor;
  out.customThemes = sanitizeCustomThemes(r.customThemes);
  if (typeof r.gradientBg === 'boolean') out.gradientBg = r.gradientBg;
  if (isValidHM(r.dayBoundary)) out.dayBoundary = r.dayBoundary;

  const calendar = migrateCalendarId(String(r.defaultCalendar ?? ''));
  if (CALENDAR_IDS.includes(calendar)) out.defaultCalendar = calendar;
  const granularity = pickOne(r.defaultGranularity, ['day', 'dhms', 'ymd', 'ywd', 'wd'] as const);
  if (granularity) out.defaultGranularity = granularity;
  const weekStart = pickOne(r.weekStart, ['locale', 'sunday', 'monday', 'saturday'] as const);
  if (weekStart) out.weekStart = weekStart;
  const weekdayDisplay = pickOne(r.weekdayDisplay, ['off', 'short', 'long'] as const);
  if (weekdayDisplay) out.weekdayDisplay = weekdayDisplay;
  const shareWeekdayDisplay = pickOne(r.shareWeekdayDisplay, ['off', 'short', 'long'] as const);
  if (shareWeekdayDisplay) out.shareWeekdayDisplay = shareWeekdayDisplay;
  const dayOverflow = pickOne(r.dayOverflow, ['rfc5545', 'lastDay', 'nextMonth'] as const);
  if (dayOverflow) out.dayOverflow = dayOverflow;
  const leapMonthStrategy = pickOne(r.leapMonthStrategy, ['nonLeap', 'strictLeap', 'both'] as const);
  if (leapMonthStrategy) out.leapMonthStrategy = leapMonthStrategy;

  return out;
}

/** 清洗备份中的设置补丁；只保留原对象中显式存在且合法的键 */
export function sanitizeSettingsPatch(raw: unknown, navLocale = 'zh-CN'): Partial<AevumSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const full = sanitizeSettings(raw, navLocale);
  const patch: Partial<AevumSettings> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AevumSettings)[]) {
    if (key in r) Object.assign(patch, { [key]: full[key] });
  }
  return patch;
}

/** 清洗全局标签库；非法颜色 / id / label 的条目直接丢弃 */
export function sanitizeTagDefs(raw: unknown): TagDef[] {
  if (!Array.isArray(raw)) return [];
  const out: TagDef[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 128)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue;
    if (typeof r.label !== 'string' || !r.label.trim() || !isValidHexColor(r.color)) continue;
    seen.add(r.id);
    const tag: TagDef = {
      id: r.id,
      label: r.label.trim().slice(0, 24),
      color: r.color,
    };
    if (r.preset === true) tag.preset = true;
    out.push(tag);
  }
  return out;
}
