/**
 * 时间计算引擎 —— 基于 TC39 Temporal API（原生或 temporal-polyfill）
 * - 自定义日界限（Custom Day Boundary）：
 *   · 界限 ≤ 12:00（如 02:00）：到达界限后才进入 T 日，之前仍算 T-1 日（晚睡人群）
 *   · 界限 > 12:00（如 18:00）：到达界限后提前进入 T+1 日（特定习俗/业务前置场景）
 * - 兼容「仅日期」与「精确时间」事件的差值计算
 * - 多粒度分解：仅天数 / 日时分秒 / 年月日 / 年周日 / 周日
 *
 * Temporal 替换说明：
 * - 日期算术（加减天/月/年）改用 Temporal.PlainDate.add/subtract（DST 安全）
 * - 日期差值分解改用 Temporal.PlainDate.until（日历感知的年/月/日分解）
 * - 时间戳与公历日期的互转改用 Temporal.PlainDateTime / Temporal.Instant
 * - 逻辑日序号按公历日期计算，不受时区偏移和夏令时影响
 */
import { Temporal, getTemporalForCalendar } from './temporal.js';
import { temporalCalId } from './calendar.js';
import { isValidGregorianISODate } from './schema.js';
import type { AevumEvent, CalendarId, DateRange, EventStatus, Granularity, DayOverflow, LeapMonthStrategy } from '../types.js';

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * 循环事件策略选项（从全局设置传入）。
 * - dayOverflow：目标日不存在时的溢出处理（所有历法通用）
 * - leapMonthStrategy：含闰月的历法中，锚定在闰月的年循环事件策略
 */
export interface RecurrenceStrategy {
  dayOverflow: DayOverflow;
  leapMonthStrategy: LeapMonthStrategy;
}

/**
 * 应用 day overflow 策略：当目标日（anchorDay）超出该历法月的天数时，按策略返回调整后的 PlainDate。
 * - 'rfc5545'：返回 null（表示跳过该月/年）
 * - 'lastDay'：返回该月最后一天
 * - 'nextMonth'：返回次月1日
 *
 * 此函数适用于所有历法（公历/农历/伊斯兰历/希伯来历/波斯历/佛教历/日本和历）。
 * 通过 Temporal.PlainDate 的 daysInMonth / with / add 在历法上下文中操作，
 * 不依赖公历算术。
 */
function applyDayOverflow(
  calMonthPd: Temporal.PlainDate,
  anchorDay: number,
  strategy: DayOverflow
): Temporal.PlainDate | null {
  const maxDay = calMonthPd.daysInMonth;
  if (anchorDay <= maxDay) {
    return calMonthPd.with({ day: anchorDay });
  }
  switch (strategy) {
    case 'rfc5545':
      return null;
    case 'lastDay':
      return calMonthPd.with({ day: maxDay });
    case 'nextMonth':
      return calMonthPd.add({ months: 1 }).with({ day: 1 });
  }
}

/**
 * 检查 monthCode 是否为闰月（农历/希伯来历等）。
 * 闰月的 monthCode 形如 'M06L'（含 'L' 后缀）。
 */
function isLeapMonthCode(monthCode: string): boolean {
  return monthCode.endsWith('L');
}

/**
 * 从闰月 monthCode 提取对应的平月 monthCode（去掉 'L' 后缀）。
 * 如 'M06L' → 'M06'。
 */
function nonLeapMonthCode(monthCode: string): string {
  return monthCode.endsWith('L') ? monthCode.slice(0, -1) : monthCode;
}

export interface DiffParts {
  years?: number;
  months?: number;
  weeks?: number;
  days?: number;
  hours?: number;
  minutes?: number;
  seconds?: number;
  totalDays: number;
}

export interface DiffResult {
  status: EventStatus;
  segments: { unit: 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second'; value: number }[];
  totalDays: number;
  /** 多段正数日：today 状态表示正在某个区间内累计，不应被展示层改写为固定 0 天 */
  kind?: 'range';
}

/** 严格校验公历 ISO 日期（拒绝不存在的日期与非补零格式） */
export function isValidISODate(value: unknown): value is string {
  return isValidGregorianISODate(value);
}

/**
  * 规范化日期段：反向区间自动交换，按开始日排序，并合并重叠或相邻段。
  * 相邻段合并后仍表示同一段连续累计时间，同时保证不重复计数。
  */
export function normalizeDateRanges(input: readonly DateRange[]): DateRange[] {
  const sorted = input
    .filter((r) => isValidISODate(r?.start) && (r.end === undefined || isValidISODate(r.end)))
    .map((r): DateRange => {
      if (r.end === undefined) return { start: r.start };
      return r.start <= r.end ? { start: r.start, end: r.end } : { start: r.end, end: r.start };
    })
    .sort((a, b) => {
      const s = a.start.localeCompare(b.start);
      if (s !== 0) return s;
      if (a.end === b.end) return 0;
      if (a.end === undefined) return 1;
      if (b.end === undefined) return -1;
      return a.end.localeCompare(b.end);
    });
  const out: DateRange[] = [];
  for (const range of sorted) {
    const prev = out[out.length - 1];
    if (!prev) {
      out.push(range);
      continue;
    }
    // 前一段已是「至今」开放区间，后续任意区间均已被覆盖
    if (prev.end === undefined) continue;
    const prevEndExclusive = Temporal.PlainDate.from(prev.end).add({ days: 1 }).toString();
    if (range.start <= prevEndExclusive) {
      if (range.end === undefined) {
        delete prev.end;
      } else if (range.end > prev.end) {
        prev.end = range.end;
      }
    } else {
      out.push(range);
    }
  }
  return out;
}

/** 从未知备份数据清洗日期段；无有效段时返回 undefined，让事件回退为单日行为 */
export function sanitizeDateRanges(raw: unknown): DateRange[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const candidates = raw.slice(0, 64).flatMap((item): DateRange[] => {
    if (!item || typeof item !== 'object') return [];
    const r = item as Record<string, unknown>;
    if (!isValidISODate(r.start)) return [];
    if (r.end === undefined || r.end === null || r.end === '') return [{ start: r.start }];
    return isValidISODate(r.end) ? [{ start: r.start, end: r.end }] : [];
  });
  const normalized = normalizeDateRanges(candidates);
  return normalized.length ? normalized : undefined;
}

/** 本地钟表时间按Temporal的compatible规则处理夏令时缺口和重复时段。 */
function atMinute(date: Temporal.PlainDate, minute: number, timeZone: string): number {
  return date.toZonedDateTime({
    timeZone,
    plainTime: { hour: Math.floor(minute / 60), minute: minute % 60 },
  }).epochMilliseconds;
}

export function logicalDate(ts: number, boundaryMin: number): Temporal.PlainDate {
  const timeZone = Temporal.Now.timeZoneId();
  const date = Temporal.Instant.fromEpochMilliseconds(ts).toZonedDateTimeISO(timeZone).toPlainDate();
  if (!boundaryMin) return date;
  const before = ts < atMinute(date, boundaryMin, timeZone);
  if (boundaryMin <= 720) return before ? date.subtract({ days: 1 }) : date;
  return before ? date : date.add({ days: 1 });
}

function daySerial(date: Temporal.PlainDate): number {
  return Temporal.PlainDate.from('1970-01-01').until(date).days;
}

/**
 * 计算循环事件的「下一个发生日期」ISO。
 * - 'none' / 未设置 → 返回原基准日期
 * - 否则按 weekly/monthly/yearly 规则，找到 first occurrence ≥ 当前时刻（含今天）的日期
 *
 * 使用 Temporal.PlainDate 做日期算术（DST 安全、日历感知）。
 * monthly/yearly 在「事件录入历法」（event.calendar）下推进：
 * - monthly：每个历法月同日（目标日超出该月天数时按 dayOverflow 策略处理，所有历法通用）
 * - yearly：每个历法年同月同日（目标月在该年不存在——如农历闰月——则按 leapMonthStrategy 策略处理）
 * weekly 与历法无关（星期是公历属性），始终按公历星期几推进。
 *
 * @param strategy 循环策略（dayOverflow + leapMonthStrategy），从全局设置传入
 */
export function nextOccurrenceDate(
  event: AevumEvent,
  nowTs: number,
  boundaryMin: number,
  strategy: RecurrenceStrategy = { dayOverflow: 'lastDay', leapMonthStrategy: 'nonLeap' }
): string {
  const r = event.recurrence;
  if (event.ranges?.length || !r || r === 'none') return event.date;

  const time = event.time;
  const nowPd = logicalDate(nowTs, time ? 0 : boundaryMin);
  const today = nowPd.toString();
  const eligible = (iso: string) => time
    ? targetTimestamp({ date: iso, time }, boundaryMin) >= nowTs
    : iso >= today;

  if (r === 'weekly') {
    const anchor = Temporal.PlainDate.from(event.date);
    const off = (anchor.dayOfWeek - nowPd.dayOfWeek + 7) % 7;
    const cand = nowPd.add({ days: off });
    const iso = cand.toString();
    return eligible(iso) ? iso : cand.add({ days: 7 }).toString();
  } else if (r === 'monthly' || r === 'yearly') {
    // 在事件历法下推进。用 getTemporalForCalendar 取得该历法的实现
    // （Firefox 等原生禁用 islamic-umalqura 时自动回退 polyfill），
    // 构造与转换均用同一实现，避免原生/ polyfill 混用。
    const calId = temporalCalId(event.calendar);
    const T = getTemporalForCalendar(calId);
    const anchorCal = T.PlainDate.from(event.date).withCalendar(calId);
    const anchorDay = anchorCal.day;
    const anchorMonthCode = anchorCal.monthCode;
    const nowCal = T.PlainDate.from(today).withCalendar(calId);

    // 判断锚定是否在闰月（农历闰月 monthCode 含 'L' 后缀）
    const anchorIsLeap = isLeapMonthCode(anchorMonthCode);

    if (r === 'monthly') {
      // 月初仍可能是上个月顺延的发生日。只看本月会让当天的事件提前跳到月末。
      if (strategy.dayOverflow === 'nextMonth' && nowCal.day === 1 &&
          anchorDay > nowCal.subtract({ months: 1 }).daysInMonth && eligible(today)) {
        return today;
      }
      // 从当前历法月起逐月推进：用 applyDayOverflow 统一处理目标日不存在的情况。
      // - 'rfc5545'：跳过该月（不产生候选）
      // - 'lastDay'：收敛到月末
      // - 'nextMonth'：顺延至次月1日
      // 所有历法通用（公历/农历/伊斯兰历/希伯来历/波斯历/佛教历/日本和历）。
      let cand = nowCal;
      for (let i = 0; i < 13; i++) {
        const adjusted = applyDayOverflow(cand, anchorDay, strategy.dayOverflow);
        if (adjusted) {
          const iso = adjusted.withCalendar('iso8601').toString();
          if (eligible(iso)) return iso;
        }
        cand = cand.add({ months: 1 });
      }
    } else {
      // yearly：逐年推进，按monthCode定位锚定月，避免逐月枚举。
      //
      // 闰月策略（锚定在闰月时，适用于农历/希伯来历等含闰月的历法）：
      // - 'nonLeap'：以对应平月为准（去掉 monthCode 的 'L' 后缀匹配）
      // - 'strictLeap'：严格匹配闰月 monthCode（该年无此闰月则跳过）
      // - 'both'：平月和闰月都匹配（平月先于闰月）
      //
      // 日不存在策略（所有历法通用，如公历2月29日、农历三十、伊斯兰历三十等）：
      // - dayOverflow 决定行为（跳过/月末/次月1日）
      const targetMonthCodes: string[] = [];
      if (anchorIsLeap) {
        switch (strategy.leapMonthStrategy) {
          case 'nonLeap':
            targetMonthCodes.push(nonLeapMonthCode(anchorMonthCode));
            break;
          case 'strictLeap':
            targetMonthCodes.push(anchorMonthCode);
            break;
          case 'both':
            targetMonthCodes.push(nonLeapMonthCode(anchorMonthCode));
            targetMonthCodes.push(anchorMonthCode);
            break;
        }
      } else {
        targetMonthCodes.push(anchorMonthCode);
      }

      let cand = nowCal;
      for (let i = 0; i < 24; i++) {
        for (const monthCode of targetMonthCodes) {
          let found: Temporal.PlainDate;
          try {
            found = cand.with({ monthCode, day: 1 }, { overflow: 'reject' });
          } catch (error) {
            if (error instanceof RangeError && isLeapMonthCode(monthCode)) continue;
            throw error;
          }
          if (found.monthCode !== monthCode) continue;
          // 日不存在场景（所有历法通用）：用 applyDayOverflow 统一处理
          const adjusted = applyDayOverflow(found, anchorDay, strategy.dayOverflow);
          if (adjusted) {
            const iso = adjusted.withCalendar('iso8601').toString();
            if (eligible(iso)) return iso;
          }
        }
        cand = cand.add({ years: 1 });
      }
    }
  }
  return event.date;
}

/**
 * 返回用于「展示与倒数」的等效事件：循环事件将日期滚动到下一次发生。
 * 非循环事件原样返回（同引用，无额外分配）。
 */
export function effectiveEvent(
  event: AevumEvent,
  nowTs: number,
  boundaryMin: number,
  strategy?: RecurrenceStrategy
): AevumEvent {
  const r = event.recurrence;
  if (event.ranges?.length || !r || r === 'none') return event;
  const iso = nextOccurrenceDate(event, nowTs, boundaryMin, strategy);
  if (iso === event.date) return event;
  return { ...event, date: iso };
}

/** 解析 "HH:MM" 为分钟数 */
export function parseBoundary(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** 以1970-01-01为零点的逻辑日序号，仅用于比较和计算天数。 */
export function logicalDaySerial(ts: number, boundaryMin: number): number {
  return daySerial(logicalDate(ts, boundaryMin));
}

/** 仅日期事件从本地逻辑日开始，晚于中午的界限对应前一天。 */
export function targetTimestamp(event: Pick<AevumEvent, 'date' | 'time'>, boundaryMin: number): number {
  const date = Temporal.PlainDate.from(event.date);
  const start = !event.time && boundaryMin > 720 ? date.subtract({ days: 1 }) : date;
  return atMinute(start, event.time ? parseBoundary(event.time) : boundaryMin, Temporal.Now.timeZoneId());
}

function pushSeg(
  segs: DiffResult['segments'],
  unit: DiffResult['segments'][number]['unit'],
  value: number
) {
  if (value > 0 || segs.length > 0 || unit === 'day' || unit === 'second') segs.push({ unit, value });
}

/** 核心：计算事件与当前时间的差值（多粒度） */
export function computeDiff(
  event: AevumEvent,
  nowTs: number,
  boundaryMin: number,
  granularity: Granularity
): DiffResult {
  if (event.ranges?.length) {
    const ranges = normalizeDateRanges(event.ranges);
    const firstStart = ranges[0]?.start;
    if (firstStart) {
      const serialOf = (iso: string) => daySerial(Temporal.PlainDate.from(iso));
      const nowSerial = logicalDaySerial(nowTs, boundaryMin);
      // 首个区间尚未开始时仍是普通倒数；进入首个区间后才开始累计。
      if (nowSerial >= serialOf(firstStart)) {
        let elapsed = 0;
        let active = false;
        for (const range of ranges) {
          const start = serialOf(range.start);
          if (range.end === undefined) {
            if (nowSerial >= start) {
              active = true;
              elapsed += nowSerial - start;
            }
          } else {
            const endExclusive = serialOf(range.end) + 1;
            if (nowSerial >= start && nowSerial < endExclusive) active = true;
            elapsed += Math.max(0, Math.min(nowSerial, endExclusive) - start);
          }
        }
        return {
          status: active ? 'today' : 'past',
          segments: [{ unit: 'day', value: elapsed }],
          totalDays: -elapsed,
          kind: 'range',
        };
      }
    }
  }

  const hasTime = Boolean(event.time);
  const target = hasTime || granularity === 'dhms' ? targetTimestamp(event, boundaryMin) : 0;

  // —— 状态与天数基准 ——
  let dayDiff: number;
  let status: EventStatus;
  if (hasTime) {
    const ms = target - nowTs;
    dayDiff = Math.trunc(ms / DAY_MS);
    status = Math.abs(ms) < 1000 ? 'today' : ms > 0 ? 'future' : 'past';
  } else {
    dayDiff = logicalDate(nowTs, boundaryMin).until(event.date).days;
    status = dayDiff > 0 ? 'future' : dayDiff < 0 ? 'past' : 'today';
  }

  const absDays = Math.abs(dayDiff);
  const segments: DiffResult['segments'] = [];

  switch (granularity) {
    case 'day': {
      segments.push({ unit: 'day', value: absDays });
      break;
    }
    case 'dhms': {
      let ms = Math.abs(target - nowTs);
      const days = Math.floor(ms / DAY_MS);
      ms -= days * DAY_MS;
      const hours = Math.floor(ms / 3_600_000);
      ms -= hours * 3_600_000;
      const minutes = Math.floor(ms / MIN_MS);
      ms -= minutes * MIN_MS;
      const seconds = Math.floor(ms / 1000);
      pushSeg(segments, 'day', days);
      segments.push({ unit: 'hour', value: hours });
      segments.push({ unit: 'minute', value: minutes });
      segments.push({ unit: 'second', value: seconds });
      break;
    }
    case 'ymd':
    case 'ywd': {
      const today = logicalDate(nowTs, boundaryMin);
      const end = hasTime ? logicalDate(target, boundaryMin) : Temporal.PlainDate.from(event.date);
      const [from, to] = Temporal.PlainDate.compare(today, end) <= 0 ? [today, end] : [end, today];
      const { years, months, days } = from.until(to, { largestUnit: 'year' });
      if (granularity === 'ymd') {
        if (years > 0) segments.push({ unit: 'year', value: years });
        if (months > 0 || years > 0) segments.push({ unit: 'month', value: months });
        segments.push({ unit: 'day', value: days });
      } else {
        // 年（日历整年）+ 剩余天数按周分解
        const rest = from.add({ years }).until(to).days;
        const weeks = Math.floor(rest / 7);
        const remDays = rest % 7;
        if (years > 0) segments.push({ unit: 'year', value: years });
        segments.push({ unit: 'week', value: weeks });
        segments.push({ unit: 'day', value: remDays });
      }
      break;
    }
    case 'wd': {
      const weeks = Math.floor(absDays / 7);
      const remDays = absDays % 7;
      segments.push({ unit: 'week', value: weeks });
      segments.push({ unit: 'day', value: remDays });
      break;
    }
  }

  return { status, segments, totalDays: dayDiff };
}
