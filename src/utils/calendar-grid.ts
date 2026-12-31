import type { CalDayCell } from './calendar.js';
import type { WeekStart } from '../types.js';

/** 历法年/月键对 */
export type YearMonth = { yearKey: string; monthKey: string };

/** 单个面板（一个月）的渲染数据 */
export interface PanelData extends YearMonth {
  /** 该月全部日格 */
  cells: CalDayCell[];
  /** 按 7 列切分后的行；null 为空白占位 */
  rows: ({ cell: CalDayCell; muted: boolean } | null)[][];
  /** 本地化的年月标题 */
  label: string;
  /** 是否为当前视图月（决定 tabindex / aria / inert） */
  isCurrent: boolean;
  /** 该面板内应获 tabindex=0 的日格 ISO；邻月面板恒为 ''（全部 -1） */
  focusKey: string;
}

/** 取某 locale 的每周首日列索引（0=周日 … 6=周六）
 *  优先用 Intl weekInfo；override 为固定选择（'sunday'/'monday'/'saturday'）时直接采用；
 *  override 为 'locale' 或省略时回退到语言惯例。 */
export function firstDayOfWeek(locale: string, override?: WeekStart): number {
  if (override && override !== 'locale') {
    switch (override) {
      case 'sunday': return 0;
      case 'monday': return 1;
      case 'saturday': return 6;
    }
  }
  try {
    const li = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const wi = li.getWeekInfo?.() ?? li.weekInfo;
    if (wi && typeof wi.firstDay === 'number') return wi.firstDay === 7 ? 0 : wi.firstDay;
  } catch {
    /* 忽略，按下方惯例回退 */
  }
  return locale.startsWith('zh') ? 1 : 0;
}

/** 展开模式与滑动模式共用七列网格。缺少相邻月份时用空格补齐。 */
export function calendarRows(
  cells: CalDayCell[],
  firstDay: number,
  prev: CalDayCell[] = [],
  next: CalDayCell[] = []
): PanelData['rows'] {
  if (!cells.length) return [];
  const leading = (cells[0].greg.getDay() - firstDay + 7) % 7;
  const count = Math.ceil((leading + cells.length) / 7) * 7;
  const rows: PanelData['rows'] = [];
  for (let i = 0; i < count; i++) {
    if (i % 7 === 0) rows.push([]);
    const index = i - leading;
    const cell = index < 0 ? prev.at(index) : index < cells.length ? cells[index] : next[index - cells.length];
    rows[rows.length - 1].push(cell ? { cell, muted: index < 0 || index >= cells.length } : null);
  }
  return rows;
}
