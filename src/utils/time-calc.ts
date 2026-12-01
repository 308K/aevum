/**
 * 时间计算引擎 —— 基于 TC39 Temporal API（原生或 @js-temporal/polyfill）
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
 * - 逻辑日序号仍基于时间戳运算（因自定义日界限需要时间戳级精度）
 */
import { Temporal, getTemporalForCalendar } from './temporal.js';
import { temporalCalId } from './calendar.js';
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
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    return Temporal.PlainDate.from(value).toString() === value;
  } catch {
    return false;
  }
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

/** 本地日期 → ISO(yyyy-mm-dd) */
function isoOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 公历 Date → Temporal.PlainDate（本地零点） */
function toPlainDate(d: Date): Temporal.PlainDate {
  return Temporal.PlainDate.from({
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  });
}

/** Temporal.PlainDate → 公历 Date（本地零点） */
function fromDate(pd: Temporal.PlainDate): Date {
  return new Date(pd.year, pd.month - 1, pd.day);
}

/** 事件历法下的 Temporal.PlainDate → 公历 ISO（yyyy-mm-dd） */
function isoFromCalDate(pd: Temporal.PlainDate): string {
  const g = pd.withCalendar('gregory');
  return isoOf(new Date(g.year, g.month - 1, g.day));
}

/**
 * 候选日期的「比较基准」：
 * - 精确时间事件 → 目标时间戳（与 nowTs 比较）
 * - 仅日期事件 → 目标逻辑日序号（与 now 的逻辑日序号比较，兼容日界限）
 */
function candidateMoment(iso: string, time: string | undefined, boundaryMin: number): number {
  const ts = targetTimestamp({ date: iso, time } as AevumEvent, boundaryMin);
  if (time) return ts;
  return logicalDaySerial(ts, boundaryMin);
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
  const refMoment = time ? nowTs : logicalDaySerial(nowTs, boundaryMin);
  const [ay, am, ad] = event.date.split('-').map(Number);
  const anchor = Temporal.PlainDate.from({ year: ay, month: am, day: ad });
  const now = new Date(nowTs);
  const nowPd = toPlainDate(now);

  if (r === 'weekly') {
    // Temporal dayOfWeek: 1=Mon..7=Sun，需转为 0=Sun..6=Sat 以兼容旧逻辑
    const anchorWD = anchor.dayOfWeek % 7;
    const nowWD = nowPd.dayOfWeek % 7;
    let cand = nowPd;
    const off = (anchorWD - nowWD + 7) % 7;
    cand = cand.add({ days: off });
    for (let i = 0; i < 4; i++) {
      const iso = isoOf(fromDate(cand));
      if (candidateMoment(iso, time, boundaryMin) >= refMoment) return iso;
      cand = cand.add({ days: 7 });
    }
  } else if (r === 'monthly' || r === 'yearly') {
    // 在事件历法下推进。用 getTemporalForCalendar 取得该历法的实现
    // （Firefox 等原生禁用 islamic-umalqura 时自动回退 polyfill），
    // 构造与转换均用同一实现，避免原生/ polyfill 混用。
    const calId = temporalCalId(event.calendar);
    const T = getTemporalForCalendar(calId);
    const anchorCal = T.PlainDate.from({ year: ay, month: am, day: ad }).withCalendar(calId);
    const anchorDay = anchorCal.day;
    const anchorMonthCode = anchorCal.monthCode;
    const nowCal = T.PlainDate.from({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
    }).withCalendar(calId);

    // 判断锚定是否在闰月（农历闰月 monthCode 含 'L' 后缀）
    const anchorIsLeap = isLeapMonthCode(anchorMonthCode);

    if (r === 'monthly') {
      // 从当前历法月起逐月推进：用 applyDayOverflow 统一处理目标日不存在的情况。
      // - 'rfc5545'：跳过该月（不产生候选）
      // - 'lastDay'：收敛到月末
      // - 'nextMonth'：顺延至次月1日
      // 所有历法通用（公历/农历/伊斯兰历/希伯来历/波斯历/佛教历/日本和历）。
      let cand = nowCal;
      for (let i = 0; i < 13; i++) {
        const adjusted = applyDayOverflow(cand, anchorDay, strategy.dayOverflow);
        if (adjusted) {
          const iso = isoFromCalDate(adjusted);
          if (candidateMoment(iso, time, boundaryMin) >= refMoment) return iso;
        }
        cand = cand.add({ months: 1 });
      }
    } else {
      // yearly：逐年推进，在年内枚举月份查找 anchor 月。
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
        let yearStart = cand;
        while (yearStart.month !== 1) yearStart = yearStart.subtract({ months: 1 });
        yearStart = yearStart.with({ day: 1 });

        // 收集该年所有匹配月份的候选
        const candidates: Temporal.PlainDate[] = [];
        let pd = yearStart;
        for (let m = 0; m < yearStart.monthsInYear; m++) {
          if (targetMonthCodes.includes(pd.monthCode)) {
            candidates.push(pd);
          }
          pd = pd.add({ months: 1 });
        }

        for (const found of candidates) {
          // 日不存在场景（所有历法通用）：用 applyDayOverflow 统一处理
          const adjusted = applyDayOverflow(found, anchorDay, strategy.dayOverflow);
          if (adjusted) {
            const iso = isoFromCalDate(adjusted);
            if (candidateMoment(iso, time, boundaryMin) >= refMoment) return iso;
          }
        }
        cand = yearStart.add({ years: 1 });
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

/**
 * 逻辑日序号：将时间戳按自定义日界限折算为「逻辑日期」的天序号。
 * b ≤ 720：逻辑日 = (ts - b) 的本地日期
 * b > 720：逻辑日 = (ts + (1440 - b)) 的本地日期
 */
export function logicalDaySerial(ts: number, boundaryMin: number): number {
  const shift = boundaryMin <= 720 ? -boundaryMin : 1440 - boundaryMin;
  const d = new Date(ts + shift * MIN_MS);
  const localMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round(localMidnight / DAY_MS);
}

/** 事件目标时刻（时间戳）。仅日期事件取目标逻辑日的起始真实时刻。 */
export function targetTimestamp(event: AevumEvent, boundaryMin: number): number {
  const [y, m, d] = event.date.split('-').map(Number);
  if (event.time) {
    const [hh, mm] = event.time.split(':').map(Number);
    return new Date(y, m - 1, d, hh || 0, mm || 0, 0).getTime();
  }
  // 仅日期：目标逻辑日的真实起始时刻（按界限对齐）
  const serial = logicalDaySerial(new Date(y, m - 1, d).getTime(), 0);
  const b = boundaryMin <= 720 ? boundaryMin : boundaryMin - 1440;
  return serial * DAY_MS + b * MIN_MS;
}

/**
 * 按日历分解两个日期为 年/月/日（start → end，假定 end ≥ start）
 * 使用 Temporal.PlainDate.until() 做日历感知的差值分解。
 */
function decomposeYMD(startTs: number, endTs: number): { years: number; months: number; days: number } {
  const sDate = new Date(startTs);
  const eDate = new Date(endTs);
  const s = toPlainDate(sDate);
  const e = toPlainDate(eDate);
  const [from, to] = startTs <= endTs ? [s, e] : [e, s];
  const diff = from.until(to, { largestUnit: 'year', smallestUnit: 'day' });
  return { years: diff.years, months: diff.months, days: diff.days };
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
      const serialOf = (iso: string) => {
        const [y, m, d] = iso.split('-').map(Number);
        return logicalDaySerial(new Date(y, m - 1, d).getTime(), 0);
      };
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
  const target = targetTimestamp(event, boundaryMin);

  // —— 状态与天数基准 ——
  let dayDiff: number;
  let status: EventStatus;
  if (hasTime) {
    const ms = target - nowTs;
    dayDiff = Math.trunc(ms / DAY_MS);
    status = Math.abs(ms) < 1000 ? 'today' : ms > 0 ? 'future' : 'past';
  } else {
    dayDiff = logicalDaySerial(target, boundaryMin) - logicalDaySerial(nowTs, boundaryMin);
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
      const nowSerialTs = logicalDaySerial(nowTs, boundaryMin) * DAY_MS;
      const targetSerialTs = logicalDaySerial(target, boundaryMin) * DAY_MS;
      const [from, to] = nowSerialTs <= targetSerialTs ? [nowSerialTs, targetSerialTs] : [targetSerialTs, nowSerialTs];
      const { years, months, days } = decomposeYMD(from, to);
      if (granularity === 'ymd') {
        if (years > 0) segments.push({ unit: 'year', value: years });
        if (months > 0 || years > 0) segments.push({ unit: 'month', value: months });
        segments.push({ unit: 'day', value: days });
      } else {
        // 年（日历整年）+ 剩余天数按周分解
        const fromPd = toPlainDate(new Date(from));
        const afterYears = fromPd.add({ years });
        const rest = Math.max(0, Math.round((to - fromDate(afterYears).getTime()) / DAY_MS));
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
