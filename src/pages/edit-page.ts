/**
 * 添加/编辑事件页
 * - 历法切换（公历/农历/伊斯兰历/希伯来历/波斯历/佛教历/日本和历）
 * - 历法感知的年/月/日选择（农历汉字显示 + 干支纪年）
 * - 仅日期 or 精确时间、展示粒度、彩色标签、置顶
 */
import { LitElement, html, css } from 'lit';
import { choiceStyles } from '../styles/choices.js';
import { sectionStyles } from '../styles/sections.js';
import '@material/web/button/filled-tonal-button.js';
import { keyed } from 'lit/directives/keyed.js';
import { customElement, query, state } from 'lit/decorators.js';
import '@material/web/button/filled-button.js';
import '@material/web/button/text-button.js';
import '@material/web/textfield/outlined-text-field.js';
import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';
import '@material/web/switch/switch.js';
import '@material/web/ripple/ripple.js';
import { CALENDAR_IDS, formatEventDate, formatEventHeadlineDate } from '../utils/calendar.js';
import { Temporal } from '../utils/temporal.js';
import type { CalendarId, DateRange, Granularity, Recurrence } from '../types.js';
import { addEvent, getEvent, updateEvent } from '../store/events.js';
import { getSettings } from '../store/settings.js';
import { getTags, addTag, onTagsChange, tagDisplay, type TagDef } from '../store/tags.js';
import { getLocale, onLocaleChange, t } from '../i18n.js';
import { fileToDownscaledDataURL } from '../utils/image-file.js';
import { isImeConfirmingEnter, markOverlayClosed, markOverlayOpen } from '../utils/keyboard.js';
import { goBackOrHome } from '../utils/router.js';
import { bgImageStyle, isSafeBgImage, sanitizeBgImage } from '../utils/bg-image.js';
import { normalizeDateRanges } from '../utils/time-calc.js';
import { icon } from '../icons.js';
import { toast, toastError } from '../components/app-snackbar.js';
import '../components/date-calendar.js';

/** 新建标签使用的默认颜色（可在设置页改色） */
const NEW_TAG_COLOR = '#5B5791';

const CAL_I18N_KEYS: Record<CalendarId, string> = {
  gregory: 'calGregory',
  chinese: 'calChinese',
  'islamic-umalqura': 'calIslamicUmalqura',
  'islamic-civil': 'calIslamicCivil',
  'islamic-tbla': 'calIslamicTbla',
  hebrew: 'calHebrew',
  persian: 'calPersian',
  buddhist: 'calBuddhist',
  japanese: 'calJapanese',
  roc: 'calRoc',
  indian: 'calIndian',
  ethiopic: 'calEthiopic',
  'ethiopic-amete-alem': 'calEthiopicAmeteAlem',
  coptic: 'calCoptic',
  dangi: 'calDangi',
  juche: 'calJuche',
};

const GRAN_I18N_KEYS: Record<Granularity, 'granDay' | 'granDhms' | 'granYmd' | 'granYwd' | 'granWd'> = {
  day: 'granDay',
  dhms: 'granDhms',
  ymd: 'granYmd',
  ywd: 'granYwd',
  wd: 'granWd',
};

const REC_I18N_KEYS: Record<Recurrence, 'fieldRecurNone' | 'recurWeekly' | 'recurMonthly' | 'recurYearly'> = {
  none: 'fieldRecurNone',
  weekly: 'recurWeekly',
  monthly: 'recurMonthly',
  yearly: 'recurYearly',
};

function toISO(d: Date): string {
  const pd = Temporal.PlainDate.from({
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  });
  return pd.toString();
}

@customElement('edit-page')
export class EditPage extends LitElement {
  static styles = css`
    :host {
      display: block;
      text-autospace: normal;
    }
    ${sectionStyles}
    form {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    md-outlined-text-field,
    md-outlined-select {
      width: 100%;
    }
    .field-stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .switch-row md-switch {
      flex: none;
    }
    .switch-row .label {
      font-size: 1rem;
      color: var(--md-sys-color-on-surface);
    }
    .switch-row .hint {
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--md-sys-color-on-surface-variant);
      margin-top: 2px;
    }
    .field-heading {
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--md-sys-color-on-surface-variant);
      margin-bottom: 10px;
    }
    .date-field {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      min-height: 56px;
      box-sizing: border-box;
      padding: 16px 52px 12px 16px;
      border: 1px solid var(--md-sys-color-outline);
      border-radius: var(--md-sys-shape-corner-medium);
      background: transparent;
      color: var(--md-sys-color-on-surface);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .date-field:hover {
      border-color: var(--md-sys-color-on-surface);
    }
    .date-field:focus-visible {
      border-color: var(--md-sys-color-primary);
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 1px;
    }
    .date-field-label {
      position: absolute;
      top: -8px;
      left: 12px;
      padding: 0 4px;
      background: var(--md-sys-color-surface-container-high);
      color: var(--md-sys-color-on-surface-variant);
      font-size: 0.75rem;
      line-height: 16px;
    }
    .date-field:focus-visible .date-field-label {
      color: var(--md-sys-color-primary);
    }
    .date-field-value {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 1rem;
      line-height: 24px;
    }
    .date-field-icon {
      position: absolute;
      right: 16px;
      display: inline-flex;
      color: var(--md-sys-color-on-surface-variant);
    }
    .date-dialog {
      width: 360px;
      max-width: calc(100vw - 32px);
      max-height: calc(100dvh - 32px);
      box-sizing: border-box;
      padding: 0;
      border: 0;
      border-radius: var(--md-sys-shape-corner-extra-large);
      overflow: auto;
      background: var(--md-sys-color-surface-container-high);
      color: var(--md-sys-color-on-surface);
      box-shadow:
        0 3px 6px color-mix(in oklch, var(--md-sys-color-shadow) 18%, transparent),
        0 12px 24px color-mix(in oklch, var(--md-sys-color-shadow) 20%, transparent);
    }
    .date-dialog:modal {
      overscroll-behavior: contain;
    }
    .date-dialog::backdrop {
      overflow: hidden;
      overscroll-behavior: contain;
      background: color-mix(in oklch, var(--md-sys-color-scrim) 32%, transparent);
    }
    .date-dialog.expanded[open] {
      display: flex;
      flex-direction: column;
      width: 400px;
      max-width: calc(100vw - 32px);
      height: min(86dvh, 760px);
      max-height: calc(100dvh - 32px);
      overflow: hidden;
    }
    .date-dialog.expanded date-calendar {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .date-picker-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      flex: none;
      height: 56px;
      box-sizing: border-box;
      padding: 8px 12px 0;
    }
    .date-picker-topbar-end {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .date-picker-topbar md-text-button {
      --md-text-button-label-text-color: var(--md-sys-color-primary);
    }
    .date-picker-icon-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      flex: none;
      padding: 0;
      border: none;
      border-radius: 50%;
      background: transparent;
      color: var(--md-sys-color-on-surface-variant);
      cursor: pointer;
      overflow: hidden;
      --md-ripple-hover-color: currentColor;
      --md-ripple-pressed-color: currentColor;
    }
    .date-picker-icon-btn:focus-visible {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
    }
    .date-picker-header {
      display: flex;
      flex-direction: column;
      flex: none;
      height: 128px;
      box-sizing: border-box;
      padding: 16px 24px 12px;
    }
    .date-picker-header.expanded {
      height: auto;
      padding: 4px 24px 14px;
      gap: 8px;
    }
    .date-picker-supporting {
      color: var(--md-sys-color-on-surface-variant);
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 20px;
    }
    .date-picker-headline-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 36px;
    }
    .date-picker-headline {
      flex: 1;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      color: var(--md-sys-color-on-surface);
      font-size: 2rem;
      font-weight: 400;
      line-height: 40px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .date-picker-header.expanded .date-picker-headline {
      font-size: 1.5rem;
      line-height: 32px;
    }
    .date-picker-headline.range {
      font-size: 1.75rem;
    }
    .date-picker-header.expanded .date-picker-headline.range {
      font-size: 1.375rem;
    }
    .date-picker-divider {
      height: 1px;
      background: var(--md-sys-color-outline-variant);
    }
    .date-picker-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      height: 60px;
      box-sizing: border-box;
      padding: 8px 12px 12px;
    }
    .date-picker-actions md-text-button {
      --md-text-button-label-text-color: var(--md-sys-color-primary);
    }
    @media (max-width: 600px) {
      .date-dialog.expanded[open] {
        width: 100vw;
        max-width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
        margin: 0;
        border-radius: var(--md-sys-shape-corner-none);
      }
    }
    @media (max-width: 380px) {
      .date-dialog:not(.expanded) {
        max-width: calc(100vw - 24px);
      }
      .date-picker-header {
        padding-left: 20px;
        padding-right: 20px;
      }
      .date-picker-headline {
        font-size: 1.75rem;
      }
    }
    .tag-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      --choice-background: var(--md-sys-color-surface-container-low);
    }
    ${choiceStyles}
    .tag-toggle {
      padding: 0 12px;
      max-width: 100%;
    }
    .custom-tag-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 10px;
      align-items: center;
      margin-top: 12px;
    }
    .add-tag-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      border: none;
      border-radius: var(--md-sys-shape-corner-large);
      cursor: pointer;
      color: var(--md-sys-color-on-primary);
      background: var(--md-sys-color-primary);
      overflow: hidden;
      --md-ripple-hover-color: currentColor;
      --md-ripple-pressed-color: currentColor;
    }
    .add-tag-btn:focus-visible {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: no-preference) {
      .add-tag-btn {
        transition: border-radius var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter));
      }
      .add-tag-btn:active {
        border-radius: var(--md-sys-shape-corner-medium);
      }
    }
    .actions-bar {
      position: sticky;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
      z-index: 5;
      display: flex;
      justify-content: center;
      margin-top: 16px;
      pointer-events: none;
    }
    .actions-pill {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: var(--md-sys-shape-corner-full);
      background: color-mix(in oklch, var(--md-sys-color-surface-container-highest) 92%, transparent);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: 0 4px 16px color-mix(in oklch, var(--md-sys-color-shadow) 18%, transparent);
    }
    .bg-row {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .bg-thumb {
      width: min(34%, 132px);
      height: 76px;
      border-radius: var(--md-sys-shape-corner-large);
      background-size: cover;
      background-position: center;
      flex: none;
    }
    .bg-thumb.empty {
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--md-sys-color-on-surface-variant);
      background: var(--md-sys-color-surface-container-low);
    }
    .bg-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .hidden-input {
      display: none;
    }
    .hint-text {
      font-size: 0.78rem;
      line-height: 1.5;
      color: var(--md-sys-color-on-surface-variant);
      margin-top: 8px;
    }
    .range-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 3px;
      border-radius: var(--md-sys-shape-corner-large-increased, 20px);
      margin-top: 10px;
    }
    .range-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-radius: var(--md-sys-shape-corner-small);
      background: var(--md-sys-color-surface-container-low);
    }
    .range-item:first-child {
      border-top-left-radius: inherit;
      border-top-right-radius: inherit;
    }
    .range-item:last-child {
      border-bottom-left-radius: inherit;
      border-bottom-right-radius: inherit;
    }
    .range-item.editing {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: -2px;
    }
    .range-dates {
      flex: 1;
      min-width: 0;
      color: var(--md-sys-color-on-surface);
      font-size: 0.85rem;
      line-height: 1.5;
    }
    .range-action {
      position: relative;
      flex: none;
      border: 0;
      border-radius: 50%;
      width: 36px;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--md-sys-color-on-surface-variant);
      background: transparent;
      cursor: pointer;
      overflow: hidden;
      --md-ripple-hover-color: currentColor;
      --md-ripple-pressed-color: currentColor;
    }
    .range-action:focus-visible {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
    }
    .range-add-wrap {
      margin-top: 8px;
    }
    /* 拖拽放置区：包裹缩略图 + 按钮的区域，拖拽时高亮 */
    .bg-drop-zone {
      border-radius: var(--md-sys-shape-corner-large);
      padding: 10px;
      margin: -10px;
      transition:
        background var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
        outline-color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease);
      outline: 2px solid transparent;
      outline-offset: 2px;
    }
    .bg-drop-zone.drag-over {
      background: color-mix(in oklch, var(--md-sys-color-primary-container) 40%, transparent);
      outline-color: var(--md-sys-color-primary);
    }
  `;

  @query('#dateDialog') private dateDialog!: HTMLDialogElement;
  @state() private draftDate = '';
  @state() private draftRangeStart = '';
  @state() private draftRangeEnd = '';
  @state() private pickerSession = 0;
  @state() private pickerExpanded = false;
  @state() private addingRange = false;
  @state() private editId: string | null = null;
  @state() private name = '';
  @state() private calendar: CalendarId = getSettings().defaultCalendar;
  @state() private gregDate: Date = new Date();
  @state() private rangeMode = false;
  @state() private ranges: DateRange[] = [];
  @state() private rangeStart = '';
  @state() private rangeEnd = '';
  @state() private editingRange = -1;
  @state() private hasTime = false;
  @state() private timeValue = '09:00';
  @state() private granularity: Granularity = getSettings().defaultGranularity;
  @state() private recurrence: Recurrence = 'none';
  /** 选中的标签 id 列表（对应全局标签库） */
  @state() private tags: string[] = [];
  @state() private pinned = false;
  @state() private bgImage: string | undefined = undefined;
  @state() private dragOverBg = false;
  @state() private newTagName = '';
  @state() private nameError = '';

  private unsubLocale?: () => void;
  private unsubTags?: () => void;
  private boundPaste!: (e: ClipboardEvent) => void;

  connectedCallback() {
    super.connectedCallback();
    this.unsubLocale = onLocaleChange(() => this.requestUpdate());
    this.unsubTags = onTagsChange(() => this.requestUpdate());
    this.boundPaste = (e: ClipboardEvent) => this.onPaste(e);
    window.addEventListener('paste', this.boundPaste);
    // 解析 ?id=
    const hash = location.hash;
    const q = hash.includes('?') ? new URLSearchParams(hash.slice(hash.indexOf('?') + 1)) : null;
    const id = q?.get('id');
    if (id) {
      const ev = getEvent(id);
      if (ev) {
        this.editId = id;
        this.name = ev.name;
        // 已移除的历法（如旧数据的 islamic-rgsa）回退为默认历法，
        // 否则 select 无匹配项会显示为空
        this.calendar = CALENDAR_IDS.includes(ev.calendar) ? ev.calendar : getSettings().defaultCalendar;
        const [y, m, d] = ev.date.split('-').map(Number);
        this.gregDate = new Date(y, m - 1, d);
        this.ranges = normalizeDateRanges(ev.ranges ?? []);
        this.rangeMode = this.ranges.length > 0;
        this.rangeStart = this.ranges[0]?.start ?? '';
        this.rangeEnd = this.ranges[0] ? (this.ranges[0].end ?? this.todayISO()) : '';
        this.editingRange = this.ranges.length ? 0 : -1;
        this.hasTime = Boolean(ev.time);
        if (ev.time) this.timeValue = ev.time;
        this.granularity = ev.granularity;
        this.recurrence = ev.recurrence ?? 'none';
        this.tags = [...ev.tags];
        this.pinned = ev.pinned;
        this.bgImage = ev.bgImage;
        return;
      }
    }
    // 新建事件：重置为初始状态，避免复用元素时沿用上一次（可能陈旧的）数据
    this.editId = null;
    this.name = '';
    this.calendar = getSettings().defaultCalendar;
    this.gregDate = new Date();
    this.rangeMode = false;
    this.ranges = [];
    this.rangeStart = '';
    this.rangeEnd = '';
    this.editingRange = -1;
    this.hasTime = false;
    this.timeValue = '09:00';
    this.granularity = getSettings().defaultGranularity;
    this.recurrence = 'none';
    this.tags = [];
    this.pinned = false;
    this.bgImage = undefined;
    this.newTagName = '';
    this.nameError = '';
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.dateDialog?.close('route-leave');
    if (this.hasAttribute('overlay-open')) {
      this.removeAttribute('overlay-open');
      markOverlayClosed();
    }
    this.unsubLocale?.();
    this.unsubTags?.();
    window.removeEventListener('paste', this.boundPaste);
  }

  /* ---------- 历法日期选择联动 ---------- */

  private onCalendarChange(value: string) {
    this.calendar = value as CalendarId;
    // 新建事件：切换历法时把目标日期同步为「今日」（按新历法视角），不再沿用旧历法的日期
    if (!this.editId) this.gregDate = new Date();
    this.requestUpdate();
  }

  private onDatePicked(iso: string) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (m) {
      this.gregDate = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      this.requestUpdate();
    }
  }

  private dateFieldValue(): string {
    const locale = getLocale();
    if (!this.rangeMode) return formatEventDate(toISO(this.gregDate), this.calendar, locale);
    if (!this.rangeStart) return t('calSelectDateRange');
    const start = formatEventDate(this.rangeStart, this.calendar, locale);
    const end = this.rangeEnd ? formatEventDate(this.rangeEnd, this.calendar, locale) : '…';
    return `${start} → ${end}`;
  }

  private headlineDate(iso: string, withWeekday = true): string {
    return formatEventHeadlineDate(iso, this.calendar, getLocale(), withWeekday);
  }

  private pickerHeadline(): string {
    if (!this.rangeMode) return this.headlineDate(this.draftDate || toISO(this.gregDate));
    if (!this.draftRangeStart) return t('calSelectDateRange');
    const start = this.headlineDate(this.draftRangeStart, false);
    const end = this.draftRangeEnd ? this.headlineDate(this.draftRangeEnd, false) : '…';
    return `${start} – ${end}`;
  }

  private async openDatePicker(draft?: { start: string; end: string }) {
    if (this.dateDialog.open) return;
    this.pickerSession += 1;
    this.pickerExpanded = false;
    this.draftDate = toISO(this.gregDate);
    this.draftRangeStart = draft ? draft.start : this.rangeStart;
    this.draftRangeEnd = draft ? draft.end : this.rangeEnd;
    this.addingRange = Boolean(draft);
    await this.updateComplete;
    this.dateDialog.showModal();
    this.setAttribute('overlay-open', '');
    markOverlayOpen();
  }

  private closeDatePicker() {
    this.addingRange = false;
    this.dateDialog.close();
  }

  private confirmDatePicker() {
    if (this.rangeMode) {
      if (!this.draftRangeStart || !this.draftRangeEnd) return;
      if (this.addingRange) this.editingRange = -1;
      this.onRangePicked({ start: this.draftRangeStart, end: this.draftRangeEnd });
    } else if (this.draftDate) {
      this.onDatePicked(this.draftDate);
    }
    this.closeDatePicker();
  }

  private onDateDialogClosed() {
    this.pickerExpanded = false;
    if (!this.hasAttribute('overlay-open')) return;
    this.removeAttribute('overlay-open');
    markOverlayClosed();
  }

  private static readonly MAX_RANGES = 64;

  private todayISO(): string {
    return toISO(new Date());
  }

  private resetRangeDraft() {
    this.rangeStart = '';
    this.rangeEnd = '';
    this.editingRange = -1;
  }

  private onRangeModeChange(enabled: boolean) {
    this.rangeMode = enabled;
    if (enabled) {
      const today = this.todayISO();
      const rawIso = toISO(this.gregDate);
      const iso = rawIso > today ? today : rawIso;
      if (!this.ranges.length) {
        this.ranges = iso === today ? [{ start: iso }] : [{ start: iso, end: iso }];
      }
      this.rangeStart = this.ranges[0].start;
      this.rangeEnd = this.ranges[0].end ?? today;
      this.editingRange = 0;
      this.hasTime = false;
      this.recurrence = 'none';
      this.granularity = 'day';
    } else {
      const first = this.ranges[0]?.start;
      if (first) this.onDatePicked(first);
      this.resetRangeDraft();
    }
  }

  private onRangePicked(range: DateRange) {
    const today = this.todayISO();
    if (range.start > today) return;
    this.rangeStart = range.start;
    this.rangeEnd = range.end ?? '';
    if (!range.end) return;
    const clampedEnd = range.end > today ? today : range.end;
    // 结束日选到「今天」时视为开放区间（至今），后续按普通正数日持续向后累加
    const picked: DateRange = clampedEnd === today
      ? { start: range.start }
      : { start: range.start, end: clampedEnd };
    const [normalized] = normalizeDateRanges([picked]);
    if (!normalized) return;
    const next = this.editingRange >= 0
      ? this.ranges.map((r, i) => i === this.editingRange ? normalized : r)
      : [...this.ranges, normalized];
    const merged = normalizeDateRanges(next);
    if (merged.length > EditPage.MAX_RANGES) {
      toast(t('toastRangeLimit'));
      this.resetRangeDraft();
      return;
    }
    this.ranges = merged;
    const activeIndex = merged.findIndex(
      (r) => r.start <= normalized.start && (r.end === undefined || (normalized.end !== undefined && r.end >= normalized.end))
    );
    if (activeIndex >= 0) {
      this.editingRange = activeIndex;
      this.rangeStart = merged[activeIndex].start;
      this.rangeEnd = merged[activeIndex].end ?? today;
    } else {
      this.resetRangeDraft();
    }
  }

  private editRange(index: number) {
    const range = this.ranges[index];
    if (!range) return;
    this.rangeStart = range.start;
    this.rangeEnd = range.end ?? this.todayISO();
    this.editingRange = index;
    void this.openDatePicker();
  }

  private deleteRange(index: number) {
    this.ranges = this.ranges.filter((_, i) => i !== index);
    this.resetRangeDraft();
  }

  private formatRange(range: DateRange): string {
    const locale = getLocale();
    const endText = range.end ? formatEventDate(range.end, this.calendar, locale) : t('rangeOngoing');
    return `${formatEventDate(range.start, this.calendar, locale)} → ${endText}`;
  }

  /* ---------- 标签（引用全局标签库） ---------- */

  private toggleTag(id: string) {
    this.tags = this.tags.includes(id) ? this.tags.filter((t) => t !== id) : [...this.tags, id];
    this.requestUpdate();
  }

  private createTag() {
    const label = this.newTagName.trim();
    if (!label) return;
    const def = addTag(label, NEW_TAG_COLOR);
    if (!this.tags.includes(def.id)) this.tags = [...this.tags, def.id];
    this.newTagName = '';
    toast(t('toastTagCreated'));
  }

  /* ---------- 卡片背景图（事件级） ---------- */

  private triggerBgUpload() {
    this.shadowRoot?.querySelector<HTMLInputElement>('#bgFile')?.click();
  }

  private async onBgFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.applyBgFile(file);
  }

  /** 从剪贴板粘贴或拖拽得到的图片文件 → 压缩 → 设置背景图 */
  private async applyBgFile(file: File) {
    try {
      this.bgImage = await fileToDownscaledDataURL(file);
      toast(t('toastBgSet'));
    } catch (err) {
      toast(err instanceof Error && err.message === 'too-large' ? t('toastBgTooLarge') : t('toastBgNotImage'));
    }
  }

  private onBgClear() {
    this.bgImage = undefined;
    toast(t('toastBgCleared'));
  }

  /* ---------- 拖拽上传 & 剪贴板粘贴 ---------- */

  private onBgDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer?.types.includes('Files')) {
      e.dataTransfer.dropEffect = 'copy';
      this.dragOverBg = true;
    }
  }

  private onBgDragLeave() {
    this.dragOverBg = false;
  }

  private async onBgDrop(e: DragEvent) {
    e.preventDefault();
    this.dragOverBg = false;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    await this.applyBgFile(file);
  }

  private async onPaste(e: ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await this.applyBgFile(file);
          return;
        }
      }
    }
  }

  /** 点击「粘贴图片」按钮：尝试读取剪贴板中的图片 */
  private async onPasteButtonClick() {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        toast(t('toastPasteUnsupported'));
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const file = new File([blob], 'pasted.png', { type: imgType });
          await this.applyBgFile(file);
          return;
        }
      }
      toast(t('toastPasteNoImage'));
    } catch {
      toast(t('toastPasteUnsupported'));
    }
  }

  /* ---------- 循环预览 ---------- */

  private recurrenceSummary(): string {
    const r = this.recurrence;
    if (r === 'none') return '';
    const locale = getLocale();
    const pd = Temporal.PlainDate.from({
      year: this.gregDate.getFullYear(),
      month: this.gregDate.getMonth() + 1,
      day: this.gregDate.getDate(),
    });
    if (r === 'weekly') {
      // Temporal dayOfWeek: 1=Mon..7=Sun；转为 Date 以复用 Intl 格式化
      const wd = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(this.gregDate);
      return t('recurSummaryWeekly', { weekday: wd });
    }
    if (r === 'monthly') {
      return t('recurSummaryMonthly', { day: pd.day });
    }
    const md = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(this.gregDate);
    return t('recurSummaryYearly', { date: md });
  }

  /* ---------- 保存 ---------- */

  private onSubmit(e: Event) {
    e.preventDefault();
    const name = this.name.trim();
    if (!name) {
      this.nameError = t('fieldNameRequired');
      toast(t('toastNameEmpty'));
      return;
    }
    this.nameError = '';
    if (this.rangeMode && this.rangeStart && !this.rangeEnd) {
      toast(t('toastRangeIncomplete'));
      return;
    }
    const ranges = this.rangeMode ? normalizeDateRanges(this.ranges) : undefined;
    if (this.rangeMode && !ranges?.length) {
      toast(t('toastRangeRequired'));
      return;
    }
    if (this.rangeMode && ranges && ranges.length > EditPage.MAX_RANGES) {
      toast(t('toastRangeLimit'));
      return;
    }
    const payload = {
      name,
      date: ranges?.[0]?.start ?? toISO(this.gregDate),
      ranges,
      time: this.hasTime && !ranges ? this.timeValue : undefined,
      calendar: this.calendar,
      granularity: ranges ? 'day' as const : this.granularity,
      recurrence: ranges ? 'none' as const : this.recurrence,
      tags: this.tags,
      pinned: this.pinned,
      bgImage: sanitizeBgImage(this.bgImage),
    };
    const ok = this.editId
      ? updateEvent(this.editId, payload)
      : addEvent(payload) !== null;
    if (!ok) {
      toastError(t('toastStorageFull'));
      return;
    }
    toast(this.editId ? t('toastUpdated') : t('toastSaved'));
    goBackOrHome(true);
  }

  private fieldValue(e: Event): string {
    return (e.target as unknown as { value: string }).value;
  }

  private switchSelected(e: Event): boolean {
    return (e.target as unknown as { selected: boolean }).selected;
  }

  render() {
    return html`
      <form @submit=${this.onSubmit}>
        <div class="group">
          <h2 class="group-title">${t('editSectionBasic')}</h2>
          <div class="card">
            <div class="field-stack">
              <md-outlined-text-field
                label=${t('fieldName')}
                placeholder=${t('fieldNamePlaceholder')}
                .value=${this.name}
                @input=${(e: Event) => {
                  this.name = this.fieldValue(e);
                  if (this.nameError && this.name.trim()) this.nameError = '';
                }}
                ?error=${Boolean(this.nameError)}
                .errorText=${this.nameError}
                required
              ></md-outlined-text-field>
            </div>
            <div class="field-stack">
              <md-outlined-select
                label=${t('fieldCalendar')}
                .value=${this.calendar}
                @change=${(e: Event) => this.onCalendarChange(this.fieldValue(e))}
              >
                ${CALENDAR_IDS.map(
                  (cal) => html`<md-select-option value=${cal}>
                    <div slot="headline">${t(CAL_I18N_KEYS[cal] as never)}</div>
                  </md-select-option>`
                )}
              </md-outlined-select>
            </div>
          </div>
        </div>

        <div class="group">
          <h2 class="group-title">${t('editSectionTime')}</h2>
          <div class="card">
            <div class="switch-row">
              <div>
                <div class="label">${t('fieldRangeMode')}</div>
                <div class="hint">${t('fieldRangeModeHint')}</div>
              </div>
              <md-switch
                ?selected=${this.rangeMode}
                aria-label=${t('fieldRangeMode')}
                @change=${(e: Event) => this.onRangeModeChange(this.switchSelected(e))}
              ></md-switch>
            </div>

            <div>
              <button
                type="button"
                class="date-field"
                aria-haspopup="dialog"
                aria-controls="dateDialog"
                @click=${() => this.openDatePicker()}
              >
                <span class="date-field-label">${this.rangeMode ? t('fieldDateRanges') : t('fieldDate')}</span>
                <span class="date-field-value">${this.dateFieldValue()}</span>
                <span class="date-field-icon">${icon('event', 24)}</span>
              </button>
              ${this.rangeMode
                ? html`<div class="hint-text">${t('rangePickerHint')}</div>
                    ${this.ranges.length
                      ? html`<div class="range-list">
                          ${this.ranges.map((range, index) => html`
                            <div class="range-item ${index === this.editingRange ? 'editing' : ''}">
                              <div class="range-dates">${this.formatRange(range)}</div>
                              <button
                                type="button"
                                class="range-action"
                                aria-label=${t('actionEditRange', { index: index + 1 })}
                                @click=${() => this.editRange(index)}
                              ><md-ripple></md-ripple>${icon('edit', 18)}</button>
                              <button
                                type="button"
                                class="range-action"
                                aria-label=${t('actionDeleteRange', { index: index + 1 })}
                                @click=${() => this.deleteRange(index)}
                              ><md-ripple></md-ripple>${icon('delete', 18)}</button>
                            </div>
                          `)}
                        </div>`
                      : null}
                    <div class="range-add-wrap">
                      <md-filled-tonal-button type="button" @click=${() => {
                        void this.openDatePicker({ start: '', end: '' });
                      }}>
                        <span slot="icon" style="display:inline-flex">${icon('add', 18)}</span>${t('actionAddRange')}
                      </md-filled-tonal-button>
                    </div>`
                : null}
            </div>

            ${!this.rangeMode ? html`
              <div class="field-stack">
                <div class="switch-row">
                  <div>
                    <div class="label">${t('fieldPreciseTime')}</div>
                    <div class="hint">${t('fieldPreciseTimeHint')}</div>
                  </div>
                  <md-switch
                    ?selected=${this.hasTime}
                    aria-label=${t('fieldPreciseTime')}
                    @change=${(e: Event) => (this.hasTime = this.switchSelected(e))}
                  ></md-switch>
                </div>
                ${this.hasTime
                  ? html`<md-outlined-text-field
                      type="time"
                      label=${t('fieldPreciseTime')}
                      .value=${this.timeValue}
                      @input=${(e: Event) => (this.timeValue = this.fieldValue(e))}
                    ></md-outlined-text-field>`
                  : null}
              </div>

              <div class="field-stack">
                <md-outlined-select
                  label=${t('fieldGranularity')}
                  .value=${this.granularity}
                  @change=${(e: Event) => (this.granularity = this.fieldValue(e) as Granularity)}
                >
                  ${(Object.keys(GRAN_I18N_KEYS) as Granularity[]).map(
                    (g) => html`<md-select-option value=${g}>
                      <div slot="headline">${t(GRAN_I18N_KEYS[g])}</div>
                    </md-select-option>`
                  )}
                </md-outlined-select>
              </div>

              <div>
                <md-outlined-select
                  label=${t('fieldRecurrence')}
                  .value=${this.recurrence}
                  @change=${(e: Event) => (this.recurrence = this.fieldValue(e) as Recurrence)}
                >
                  ${(Object.keys(REC_I18N_KEYS) as Recurrence[]).map(
                    (r) => html`<md-select-option value=${r}>
                      <div slot="headline">${t(REC_I18N_KEYS[r])}</div>
                    </md-select-option>`
                  )}
                </md-outlined-select>
                ${this.recurrence !== 'none'
                  ? html`<div class="hint-text">${this.recurrenceSummary()}</div>`
                  : null}
              </div>
            ` : null}
          </div>
        </div>

        <div class="group">
          <h2 class="group-title">${t('editSectionStyle')}</h2>
          <div class="card">
            <div>
              <div class="field-heading">${t('fieldTags')}</div>
              <div class="tag-chips">
                ${getTags().map(
                  (tg: TagDef) => {
                    const on = this.tags.includes(tg.id);
                    return html`<button
                      type="button"
                      class="tag-toggle choice"
                      aria-pressed=${on}
                      @click=${() => this.toggleTag(tg.id)}
                    >
                      <md-ripple></md-ripple>
                      ${on ? icon('check', 18) : html`<span class="dot" style="--chip-color: ${tg.color}"></span>`}
                      ${tagDisplay(tg)}
                    </button>`;
                  }
                )}
              </div>
              ${getTags().length === 0
                ? html`<div class="hint-text">${t('tagEmptyHint')}</div>`
                : null}
              <div class="custom-tag-row">
                <md-outlined-text-field
                  label=${t('fieldCustomTag')}
                  placeholder=${t('fieldCustomTagPlaceholder')}
                  .value=${this.newTagName}
                  @input=${(e: Event) => (this.newTagName = this.fieldValue(e))}
                  @keydown=${(e: KeyboardEvent) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (isImeConfirmingEnter(e)) return;
                      this.createTag();
                    }
                  }}
                ></md-outlined-text-field>
                <button type="button" class="add-tag-btn" @click=${this.createTag} aria-label=${t('actionAddTag')}>
                  <md-ripple></md-ripple>${icon('add', 22)}
                </button>
              </div>
            </div>

            <div>
              <div class="field-heading">${t('settingsBgImage')}</div>
              <div
                class="bg-drop-zone ${this.dragOverBg ? 'drag-over' : ''}"
                @dragover=${this.onBgDragOver}
                @dragleave=${this.onBgDragLeave}
                @drop=${this.onBgDrop}
              >
                <div class="bg-row">
                  ${isSafeBgImage(this.bgImage)
                    ? html`<div class="bg-thumb" style=${bgImageStyle(this.bgImage)}></div>`
                    : html`<div class="bg-thumb empty">${icon('image', 28)}</div>`}
                  <div class="bg-actions">
                    <md-filled-tonal-button type="button" @click=${this.triggerBgUpload}>
                      <span slot="icon" style="display:inline-flex">${icon('upload', 18)}</span>${t('actionUpload')}
                    </md-filled-tonal-button>
                    <md-filled-tonal-button type="button" @click=${this.onPasteButtonClick}>
                      <span slot="icon" style="display:inline-flex">${icon('contentPaste', 18)}</span>${t('actionPaste')}
                    </md-filled-tonal-button>
                    ${isSafeBgImage(this.bgImage)
                      ? html`<md-text-button type="button" @click=${this.onBgClear}>${t('actionClear')}</md-text-button>`
                      : null}
                  </div>
                  <input id="bgFile" class="hidden-input" type="file" accept="image/*" @change=${this.onBgFile} />
                </div>
              </div>
              <div class="hint-text">${t('settingsBgImageDropHint')}</div>
            </div>

            <div class="switch-row">
              <div class="label">${t('fieldPinned')}</div>
              <md-switch
                ?selected=${this.pinned}
                aria-label=${t('fieldPinned')}
                @change=${(e: Event) => (this.pinned = this.switchSelected(e))}
              ></md-switch>
            </div>
          </div>
        </div>

        <div class="actions-bar">
          <div class="actions-pill">
            <md-text-button type="button" @click=${() => goBackOrHome()}>${t('actionCancel')}</md-text-button>
            <md-filled-button type="submit">
              <span slot="icon" style="display:inline-flex">${icon('check', 18)}</span>${t('actionSave')}
            </md-filled-button>
          </div>
        </div>
      </form>

      <dialog
        id="dateDialog"
        class="date-dialog ${this.pickerExpanded ? 'expanded' : ''}"
        aria-labelledby="datePickerTitle"
        closedby="any"
        @close=${this.onDateDialogClosed}
      >
        ${this.pickerExpanded
          ? html`
              <div class="date-picker-topbar">
                <button
                  type="button"
                  class="date-picker-icon-btn"
                  aria-label=${t('actionClose')}
                  title=${t('actionClose')}
                  @click=${this.closeDatePicker}
                ><md-ripple></md-ripple>${icon('close', 22)}</button>
                <div class="date-picker-topbar-end">
                  <button
                    type="button"
                    class="date-picker-icon-btn"
                    aria-label=${t('calCollapse')}
                    title=${t('calCollapse')}
                    @click=${() => { this.pickerExpanded = false; }}
                  ><md-ripple></md-ripple>${icon('closeFullscreen', 20)}</button>
                  <md-text-button
                    type="button"
                    ?disabled=${this.rangeMode && (!this.draftRangeStart || !this.draftRangeEnd)}
                    @click=${this.confirmDatePicker}
                  >${t('actionOK')}</md-text-button>
                </div>
              </div>
              <div class="date-picker-header expanded">
                <div class="date-picker-supporting">${this.rangeMode ? t('calSelectDateRange') : t('calSelectDate')}</div>
                <h2 class="date-picker-headline ${this.rangeMode ? 'range' : ''}" id="datePickerTitle">
                  ${this.pickerHeadline()}
                </h2>
              </div>
            `
          : html`
              <div class="date-picker-header">
                <div class="date-picker-supporting">${this.rangeMode ? t('calSelectDateRange') : t('calSelectDate')}</div>
                <div class="date-picker-headline-row">
                  <h2 class="date-picker-headline ${this.rangeMode ? 'range' : ''}" id="datePickerTitle">
                    ${this.pickerHeadline()}
                  </h2>
                  <button
                    type="button"
                    class="date-picker-icon-btn"
                    aria-label=${t('calExpand')}
                    title=${t('calExpand')}
                    @click=${() => { this.pickerExpanded = true; }}
                  ><md-ripple></md-ripple>${icon('openInFull', 20)}</button>
                </div>
              </div>
            `}
        <div class="date-picker-divider"></div>
        ${keyed(
          `${this.calendar}:${this.rangeMode}:${this.pickerSession}`,
          this.rangeMode
            ? html`<date-calendar
                .calendar=${this.calendar}
                .value=${this.draftRangeStart}
                .rangeMode=${true}
                .rangeEnd=${this.draftRangeEnd}
                .maxDate=${this.todayISO()}
                .expanded=${this.pickerExpanded}
                @range-change=${(e: CustomEvent<DateRange>) => {
                  this.draftRangeStart = e.detail.start;
                  this.draftRangeEnd = e.detail.end ?? '';
                }}
              ></date-calendar>`
            : html`<date-calendar
                .calendar=${this.calendar}
                .value=${this.draftDate}
                .expanded=${this.pickerExpanded}
                @date-change=${(e: CustomEvent<string>) => (this.draftDate = e.detail)}
              ></date-calendar>`
        )}
        ${this.pickerExpanded
          ? null
          : html`
              <div class="date-picker-actions">
                <md-text-button type="button" @click=${this.closeDatePicker}>${t('actionCancel')}</md-text-button>
                <md-text-button
                  type="button"
                  ?disabled=${this.rangeMode && (!this.draftRangeStart || !this.draftRangeEnd)}
                  @click=${this.confirmDatePicker}
                >${t('actionOK')}</md-text-button>
              </div>
            `}
      </dialog>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'edit-page': EditPage;
  }
}
