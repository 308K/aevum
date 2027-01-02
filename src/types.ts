/** 全局共享类型定义 */

/** 支持的历法 */
export type CalendarId =
  | 'gregory'
  | 'chinese'
  | 'islamic-umalqura'
  | 'islamic-civil'
  | 'islamic-tbla'
  | 'hebrew'
  | 'persian'
  | 'buddhist'
  | 'japanese'
  | 'roc'
  | 'indian'
  | 'ethiopic'
  | 'ethiopic-amete-alem'
  | 'coptic'
  | 'dangi'
  | 'juche';

/** 旧版 CalendarId → 当前 CalendarId 的迁移映射（用于 localStorage 旧数据兼容） */
const DEPRECATED_CAL: Record<string, CalendarId> = {
  islamic: 'islamic-umalqura',
  // 'islamic-rgsa'（沙特观月）在原生 Temporal 中不被支持（RangeError），
  // polyfill 亦无其数据，事实上不可用，故不再对外提供并迁移至 umalqura。
  // CLDR 中 rgsa 与 umalqura 共用同一份 Umm al-Qura 数据，语义等价。
  'islamic-rgsa': 'islamic-umalqura',
};

/** 将旧版 CalendarId 迁移为当前 CalendarId（无变化则原样返回） */
export function migrateCalendarId(cal: string): CalendarId {
  return DEPRECATED_CAL[cal] ?? (cal as CalendarId);
}

/** 时间展示粒度 */
export type Granularity =
  | 'day'   // 仅天数
  | 'dhms'  // 日 时 分 秒
  | 'ymd'   // 年 月 日
  | 'ywd'   // 年 周 日
  | 'wd';   // 周 日

/** 循环规则 */
export type Recurrence =
  | 'none'    // 不循环
  | 'weekly'  // 每周（同一星期几）
  | 'monthly' // 每月（同日）
  | 'yearly'; // 每年（同月同日）

/** 事件状态 */
export type EventStatus = 'future' | 'past' | 'today';

/** 全局标签定义（设置页统一管理，事件以 id 引用） */
export interface TagDef {
  id: string;
  /** 显示名；内置预设可存 i18n key（如 'tagLife'），运行时由 t() 解析 */
  label: string;
  color: string; // hex
  /** 是否为内置预设（仅用于区分，可重命名/改色/删除） */
  preset?: boolean;
}

/** 日期段（公历 ISO：yyyy-mm-dd，首尾日均计入；end 缺省表示「至今」持续正数累计） */
export interface DateRange {
  start: string;
  /** 结束日；缺省表示开放区间「至今」，像普通正数日一样向后持续累加 */
  end?: string;
}

/** 倒数日事件 */
export interface AevumEvent {
  id: string;
  name: string;
  /** 目标日期（公历 ISO：yyyy-mm-dd）；多段正数日取首个区间的开始日 */
  date: string;
  /** 多段正数日：多个互不重叠、按开始日排序的闭区间；缺省保持单日事件行为 */
  ranges?: DateRange[];
  /** 精确时间（HH:MM），缺省表示仅日期 */
  time?: string;
  /** 录入时使用的历法（用于展示） */
  calendar: CalendarId;
  /** 循环规则：不循环/每周/每月/每年（缺省视为不循环，兼容旧数据） */
  recurrence?: Recurrence;
  granularity: Granularity;
  /** 引用的标签 id 列表（对应全局标签库） */
  tags: string[];
  pinned: boolean;
  /** 事件卡片背景图（dataURL，事件级） */
  bgImage?: string;
  createdAt: number;
}

/** 主题模式 */
export type ThemeMode = 'system' | 'light' | 'dark';

/** 动态配色风格（Material 3 DynamicScheme 变体） */
export type ColorSchemeStyle = 'tonalSpot' | 'vibrant' | 'expressive';

/** 自定义主题色（用户保存的种子色库，可添加/删除/重命名） */
export interface CustomTheme {
  id: string;
  /** 显示名（可空，缺省显示颜色值） */
  name: string;
  /** 主题种子颜色 hex */
  color: string;
}

/** 语言偏好 */
export type LocalePref = 'system' | 'zh-CN' | 'en-US';

/** 日历周起始日（目标日期选择器）；'locale' 表示跟随语言/地区习惯 */
export type WeekStart = 'locale' | 'sunday' | 'monday' | 'saturday';

/** 星期显示模式：关闭 / 短（周四 / Thu）/ 长（星期四 / Thursday） */
export type WeekdayDisplay = 'off' | 'short' | 'long';

/**
 * 日不存在时的溢出处理策略（所有历法通用）。
 * 当循环事件的锚定日超出某月天数时（如公历2月29日、31日；农历三十；伊斯兰历三十等）：
 * - 'rfc5545'：严格跳过（RFC 5545 行为）
 * - 'lastDay'：视为当月最后一日
 * - 'nextMonth'：顺延至次月1日
 */
export type DayOverflow = 'rfc5545' | 'lastDay' | 'nextMonth';

/**
 * 农历/希伯来历等含闰月的历法中，锚定在闰月的年循环事件策略。
 * - 'nonLeap'：从正不从闰（以对应平月为准）
 * - 'strictLeap'：严格在闰月（该年无闰月则跳过）
 * - 'both'：平月和闰月都提醒
 */
export type LeapMonthStrategy = 'nonLeap' | 'strictLeap' | 'both';

/** 全局设置 */
export interface AevumSettings {
  locale: LocalePref;
  themeMode: ThemeMode;
  /** 动态配色风格（标准 / 鲜明 / 表现力） */
  colorScheme: ColorSchemeStyle;
  /** 当前生效的主题种子颜色 hex */
  seedColor: string;
  /** 用户保存的自定义主题色列表（可添加/删除/重命名） */
  customThemes: CustomTheme[];
  /** 是否启用 OKLCH 渐变背景 */
  gradientBg: boolean;
  /** 自定义日界限 HH:MM */
  dayBoundary: string;
  defaultCalendar: CalendarId;
  defaultGranularity: Granularity;
  /** 日历周起始日（目标日期选择器）；'locale' 表示跟随语言/地区习惯 */
  weekStart: WeekStart;
  /** 星期显示：关闭 / 短 / 长（影响首页卡片与事件详情，不影响分享图） */
  weekdayDisplay: WeekdayDisplay;
  /** 分享图页独立的星期显示设置（与全局 weekdayDisplay 解耦） */
  shareWeekdayDisplay: WeekdayDisplay;
  /** 日不存在时的溢出策略（所有历法通用） */
  dayOverflow: DayOverflow;
  /** 闰月循环事件策略（农历/希伯来历等） */
  leapMonthStrategy: LeapMonthStrategy;
}

export const DEFAULT_SETTINGS: AevumSettings = {
  locale: 'system',
  themeMode: 'system',
  colorScheme: 'tonalSpot',
  seedColor: '#6750A4',
  customThemes: [],
  gradientBg: false,
  dayBoundary: '00:00',
  defaultCalendar: 'gregory',
  defaultGranularity: 'day',
  weekStart: 'locale',
  weekdayDisplay: 'long',
  shareWeekdayDisplay: 'long',
  dayOverflow: 'lastDay',
  leapMonthStrategy: 'nonLeap',
};

/** 预设标签（颜色区分） */
export interface PresetTag {
  key: string;
  color: string;
}

export const PRESET_TAGS: PresetTag[] = [
  { key: 'tagLife', color: '#4C662B' },
  { key: 'tagWork', color: '#006A6A' },
  { key: 'tagBirthday', color: '#8E4956' },
  { key: 'tagAnniversary', color: '#7D5260' },
  { key: 'tagHoliday', color: '#6A5F00' },
  { key: 'tagStudy', color: '#3B608F' },
];

/**
 * 根据浏览器语言推断地区适用的 dayOverflow 默认策略。
 * - 中国大陆、中国台湾 → 'lastDay'（平年2月28日等）
 * - 英联邦国家、中国香港、中国澳门 → 'nextMonth'（顺延至次月1日）
 * - 其他 → 'rfc5545'（严格跳过）
 */
export function defaultDayOverflow(locale: string): DayOverflow {
  const l = locale.toLowerCase();
  // 中国大陆 zh-CN, zh-Hans, zh-SG, zh-#Hans
  // 中国台湾 zh-TW, zh-Hant
  if (l.startsWith('zh') && (l.includes('tw') || l.includes('hk') || l.includes('mo'))) {
    // 香港、澳门 → nextMonth
    if (l.includes('hk') || l.includes('mo')) return 'nextMonth';
    // 台湾 → lastDay
    return 'lastDay';
  }
  if (l.startsWith('zh')) return 'lastDay';
  // 英联邦国家（大致列表，主要识别 en-GB / en-AU / en-NZ / en-CA / en-IN / en-ZA / en-SG）
  if (l.startsWith('en') && (l.includes('gb') || l.includes('au') || l.includes('nz') || l.includes('ca') || l.includes('in') || l.includes('za') || l.includes('sg'))) {
    return 'nextMonth';
  }
  return 'rfc5545';
}

/**
 * 闰月策略默认值。无论地区都默认 'nonLeap'。
 */
export function defaultLeapMonthStrategy(_locale: string): LeapMonthStrategy {
  return 'nonLeap';
}
