/**
 * 事件详情弹窗（Material 3 Dialog）：大字号倒计时 + 信息 + 编辑/删除
 * 删除操作带 M3 确认 Dialog 防误触
 */
import { LitElement, html, css } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import type { MdDialog } from '@material/web/dialog/dialog.js';
import '@material/web/dialog/dialog.js';
import '@material/web/button/text-button.js';
import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/iconbutton/icon-button.js';
import type { AevumEvent, CalendarId, DateRange, Recurrence } from '../types.js';
import { getEvent, deleteEvent, occurrenceFor } from '../store/events.js';
import { formatEventDateTime, weekdaySuffix } from '../utils/calendar.js';
import { computeDiff, parseBoundary } from '../utils/time-calc.js';
import { onTick } from '../tick.js';
import { getSettings } from '../store/settings.js';
import { resolveEventTags, tagDisplay } from '../store/tags.js';
import { getLocale, t, formatGregorian, formatNumber } from '../i18n.js';
import { icon } from '../icons.js';
import { toast, toastError } from './app-snackbar.js';
import { bgImageStyle, isSafeBgImage } from '../utils/bg-image.js';
import { markOverlayOpen, markOverlayClosed } from '../utils/keyboard.js';
import {
  getNavigation,
  isCurrentHistoryEntry,
  navigateTo,
  popModalHistory,
  pushModalHistory,
} from '../utils/router.js';
import './time-display.js';

const CAL_I18N_KEYS: Record<string, string> = {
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

const GRAN_I18N_KEYS = {
  day: 'granDay',
  dhms: 'granDhms',
  ymd: 'granYmd',
  ywd: 'granYwd',
  wd: 'granWd',
} as const;

const REC_I18N_KEYS: Record<Recurrence, 'fieldRecurNone' | 'recurWeekly' | 'recurMonthly' | 'recurYearly'> = {
  none: 'fieldRecurNone',
  weekly: 'recurWeekly',
  monthly: 'recurMonthly',
  yearly: 'recurYearly',
};

@customElement('event-detail')
export class EventDetail extends LitElement {
  static styles = css`
    md-dialog {
      --md-dialog-container-color: var(--md-sys-color-surface-container-high);
      min-width: min(420px, 92vw);
    }
    .hero {
      position: relative;
      text-align: center;
      padding: 8px 0 16px;
      border-radius: var(--md-sys-shape-corner-medium);
      overflow: hidden;
    }
    .hero.has-bg {
      padding: 24px 16px 20px;
    }
    .hero-bg,
    .hero-scrim {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .hero-bg {
      background-size: cover;
      background-position: center;
    }
    .hero-scrim {
      background: color-mix(in oklch, var(--md-sys-color-surface-container-high) 84%, transparent);
    }
    .hero-inner {
      position: relative;
    }
    .hero .name {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin: 0 0 4px;
      font-size: 1.25rem;
      font-weight: 600;
      color: var(--md-sys-color-on-surface);
    }
    .hero .pin {
      display: inline-flex;
      color: var(--md-sys-color-primary);
    }
    .hero .date {
      color: var(--md-sys-color-on-surface-variant);
      font-size: 0.9rem;
      margin-bottom: 16px;
    }
    .hero time-display {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .tags {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 14px;
    }
    .tag {
      padding: 3px 10px;
      border-radius: var(--md-sys-shape-corner-small);
      font-size: 0.75rem;
      font-weight: 500;
      color: var(--tag-fg);
      background: var(--tag-bg);
    }
    .meta {
      margin-top: 16px;
      border-top: 1px solid var(--md-sys-color-outline-variant);
      padding-top: 12px;
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 6px 16px;
      font-size: 0.82rem;
    }
    .meta dt {
      color: var(--md-sys-color-on-surface-variant);
    }
    .meta dd {
      margin: 0;
      color: var(--md-sys-color-on-surface);
    }
    .range-list {
      margin-top: 4px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      color: var(--md-sys-color-on-surface-variant);
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .btn-icon {
      display: inline-flex;
      align-items: center;
    }
    .danger-btn {
      --md-filled-button-container-color: var(--md-sys-color-error);
      --md-filled-button-label-text-color: var(--md-sys-color-on-error);
      --md-filled-button-hover-label-text-color: var(--md-sys-color-on-error);
      --md-filled-button-focus-label-text-color: var(--md-sys-color-on-error);
      --md-filled-button-pressed-label-text-color: var(--md-sys-color-on-error);
      --md-filled-button-hover-state-layer-color: var(--md-sys-color-on-error);
      --md-filled-button-pressed-state-layer-color: var(--md-sys-color-on-error);
    }
    .danger-text-btn {
      --md-text-button-label-text-color: var(--md-sys-color-error);
      --md-text-button-hover-label-text-color: var(--md-sys-color-error);
      --md-text-button-focus-label-text-color: var(--md-sys-color-error);
      --md-text-button-pressed-label-text-color: var(--md-sys-color-error);
      --md-text-button-icon-color: var(--md-sys-color-error);
      --md-text-button-hover-icon-color: var(--md-sys-color-error);
      --md-text-button-focus-icon-color: var(--md-sys-color-error);
      --md-text-button-pressed-icon-color: var(--md-sys-color-error);
      --md-text-button-hover-state-layer-color: var(--md-sys-color-error);
      --md-text-button-pressed-state-layer-color: var(--md-sys-color-error);
    }
    /* 头部标题 + 右上角关闭叉号（置于 content 槽内，避免关闭按钮混入弹窗可访问名称） */
    .dialog-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
    }
    .dialog-title {
      margin: 0;
      font-size: 1.35rem;
      font-weight: 500;
      color: var(--md-sys-color-on-surface);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
      /* 程序化聚焦（autofocus）不显示焦点环 */
      outline: none;
    }
    .head-close {
      flex: none;
      color: var(--md-sys-color-on-surface-variant);
    }
    /* 窄屏：操作按钮换行并占满整行，避免挤在一排 */
    @media (max-width: 480px) {
      .actions > * {
        flex: 1 1 40%;
        min-width: 0;
      }
    }
  `;

  @query('#detailDialog') private detailDialog!: MdDialog;
  @query('#confirmDialog') private confirmDialog!: MdDialog;

  @state() private eventId: string | null = null;

  /** 打开弹窗时的触发元素，关闭后恢复焦点（WCAG 2.4.3） */
  private restoreFocusTo: HTMLElement | null = null;
  /** 正在从详情弹窗切换到删除确认弹窗（交替显示，避免 M3 弹窗叠层） */
  private pendingConfirm = false;
  /** 删除确认弹窗是否已执行删除（否则关闭后恢复详情弹窗） */
  private confirmedDelete = false;
  /** Navigation API 为本弹窗推入的历史条目 key，用于支持移动端返回手势关闭 */
  private modalEntryKey: string | null = null;
  /** 标记由移动端/浏览器返回手势触发关闭，避免确认弹窗关闭时再回弹详情弹窗 */
  private closingByHistoryBack = false;

  /** 监听浏览器/移动端返回手势：离开本弹窗历史条目时自动关闭弹窗 */
  private onNavBack = (e: NavigateEvent) => {
    if (!this.modalEntryKey) return;
    const nav = getNavigation();
    if (nav?.currentEntry?.key !== this.modalEntryKey) return;
    if (e.destination.key === this.modalEntryKey) return;
    this.modalEntryKey = null;
    this.closingByHistoryBack = true;
    this.pendingConfirm = false;
    this.confirmedDelete = false;
    this.confirmDialog?.close('nav-back');
    this.detailDialog?.close('nav-back');
  };

  private bindNavBack() {
    getNavigation()?.addEventListener('navigate', this.onNavBack);
  }

  private unbindNavBack() {
    getNavigation()?.removeEventListener('navigate', this.onNavBack);
  }

  private unsubClock?: () => void;

  open(id: string) {
    this.eventId = id;
    this.unsubClock?.();
    this.unsubClock = onTick(() => this.requestUpdate(), this.ev?.time ? 'minute' : 'day');
    this.pendingConfirm = false;
    this.confirmedDelete = false;
    this.closingByHistoryBack = false;
    const active = document.activeElement;
    this.restoreFocusTo = active instanceof HTMLElement ? active : null;
    // 标记宿主，供应用级 Esc 通过 composedPath 识别（即使焦点不在弹窗内）
    this.setAttribute('overlay-open', '');
    markOverlayOpen();
    this.modalEntryKey = pushModalHistory('event-detail', { eventId: id });
    if (this.modalEntryKey) this.bindNavBack();
    this.detailDialog.show();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.unsubClock?.();
    // 弹窗打开时路由可能直接卸载本组件；显式关闭并清理全局标记，避免 Esc 状态泄漏
    this.unbindNavBack();
    this.modalEntryKey = null;
    this.pendingConfirm = false;
    this.confirmedDelete = false;
    this.closingByHistoryBack = false;
    this.detailDialog?.close('route-leave');
    this.confirmDialog?.close('route-leave');
    if (this.hasAttribute('overlay-open')) {
      this.removeAttribute('overlay-open');
      markOverlayClosed();
    }
  }

  private get ev(): AevumEvent | undefined {
    return this.eventId ? getEvent(this.eventId) : undefined;
  }

  private close() {
    this.detailDialog.close();
  }

  private finishOverlay() {
    this.unsubClock?.();
    this.eventId = null;
    this.unbindNavBack();
    const key = this.modalEntryKey;
    this.modalEntryKey = null;
    this.closingByHistoryBack = false;
    if (this.hasAttribute('overlay-open')) {
      this.removeAttribute('overlay-open');
      markOverlayClosed();
    }
    popModalHistory(key);
    this.restoreFocusTo?.focus();
    this.restoreFocusTo = null;
  }

  /** 弹窗关闭动画结束后（含 Esc / 遮罩点击）：若切换到删除确认则接力打开，否则归还焦点 */
  private onDialogClosed() {
    if (!this.isConnected) return;
    if (this.pendingConfirm) {
      this.pendingConfirm = false;
      this.confirmDialog.show();
      return;
    }
    this.finishOverlay();
  }

  /** 删除确认弹窗关闭后：确认删除或返回手势触发则结束弹层，取消/Esc/点击遮罩则恢复详情弹窗 */
  private onConfirmClosed() {
    if (!this.isConnected) return;
    if (this.confirmedDelete || this.closingByHistoryBack) {
      this.confirmedDelete = false;
      this.finishOverlay();
      return;
    }
    this.detailDialog.show();
  }

  /** 离开弹窗直接跳往子页时复用弹窗历史条目，避免先 back 再 push 的竞态与多余历史栈 */
  private consumeModalEntryForReplace(): boolean {
    const canReplace = isCurrentHistoryEntry(this.modalEntryKey);
    this.unbindNavBack();
    this.modalEntryKey = null;
    return canReplace;
  }

  private onEdit() {
    const id = this.eventId;
    const replace = this.consumeModalEntryForReplace();
    this.close();
    if (id) navigateTo(`#/edit?id=${encodeURIComponent(id)}`, { replace });
  }

  private onDeleteRequest() {
    this.pendingConfirm = true;
    this.confirmedDelete = false;
    this.detailDialog.close('confirm-delete');
  }

  private onShareImage() {
    const id = this.eventId;
    if (!id) return;
    const replace = this.consumeModalEntryForReplace();
    this.close();
    // 路由到专用的「保存为图片」页面，预选当前事件以便自定义主题/背景/卡片覆盖
    navigateTo(`#/share-image?id=${encodeURIComponent(id)}`, { replace });
  }

  private onDeleteConfirm() {
    this.confirmedDelete = true;
    if (this.eventId) {
      const ok = deleteEvent(this.eventId);
      if (!ok) toastError(t('toastStorageFull'));
      else toast(t('toastDeleted'));
    }
    this.confirmDialog.close('confirmed');
  }

  private formatRange(range: DateRange, calendar: CalendarId, locale: string): string {
    const endText = range.end ? formatEventDateTime(range.end, undefined, calendar, locale) : t('rangeOngoing');
    return `${formatEventDateTime(range.start, undefined, calendar, locale)} → ${endText}`;
  }

  render() {
    const ev = this.ev;
    const locale = getLocale();
    const s = getSettings();
    const now = Date.now();
    const eff = ev ? occurrenceFor(ev, now) : undefined;
    const recurring = ev?.recurrence && ev.recurrence !== 'none';
    const rangeDiff = ev?.ranges?.length
      ? computeDiff(ev, now, parseBoundary(s.dayBoundary), 'day')
      : undefined;
    const rangeElapsedDays = rangeDiff?.kind === 'range' ? (rangeDiff.segments[0]?.value ?? 0) : 0;
    const dateLine = ev && eff
      ? ev.ranges?.length
        ? ev.ranges.length > 1
          ? `${this.formatRange(ev.ranges[0], ev.calendar, locale)} ${t('rangeMore', { count: ev.ranges.length - 1 })}`
          : this.formatRange(ev.ranges[0], ev.calendar, locale)
        : [
            formatEventDateTime(eff.date, eff.time, eff.calendar, locale),
            weekdaySuffix(eff.date, locale, getSettings().weekdayDisplay),
          ]
            .filter(Boolean)
            .join(' ')
      : '';
    return html`
      <md-dialog id="detailDialog" aria-label=${ev ? ev.name : ''} @closed=${this.onDialogClosed}>
        <div slot="content">
          <div class="dialog-head">
            <h2 class="dialog-title" tabindex="-1" autofocus>${ev ? ev.name : ''}</h2>
            <md-icon-button class="head-close" @click=${this.close} aria-label=${t('actionClose')}>
              ${icon('close', 20)}
            </md-icon-button>
          </div>
          ${ev && eff
            ? html`
                <div class="hero ${isSafeBgImage(ev.bgImage) ? 'has-bg' : ''}">
                  ${isSafeBgImage(ev.bgImage)
                    ? html`<div class="hero-bg" style=${bgImageStyle(ev.bgImage)}></div>
                        <div class="hero-scrim"></div>`
                    : null}
                  <div class="hero-inner">
                    <div class="date">
                      ${dateLine}
                    </div>
                    <time-display large .event=${ev}></time-display>
                    ${resolveEventTags(ev).length
                      ? html`<div class="tags">
                          ${resolveEventTags(ev).map(
                            (tag) => html`<span
                              class="tag"
                              style="--tag-bg: color-mix(in oklch, ${tag.color} 22%, var(--md-sys-color-surface-container)); --tag-fg: color-mix(in oklch, ${tag.color} 72%, var(--md-sys-color-on-surface));"
                              >${tagDisplay(tag)}</span
                            >`
                          )}
                        </div>`
                      : null}
                  </div>
                </div>
                <dl class="meta">
                  <dt>${t('detailCalendar')}</dt>
                  <dd>${t(CAL_I18N_KEYS[ev.calendar] as never)}</dd>
                  <dt>${t('detailGranularity')}</dt>
                  <dd>${t(GRAN_I18N_KEYS[ev.granularity])}</dd>
                  ${recurring
                    ? html`<dt>${t('detailRecurrence')}</dt>
                        <dd>${t(REC_I18N_KEYS[ev.recurrence!])}</dd>`
                    : null}
                  ${ev.ranges?.length && rangeDiff
                    ? html`<dt>${t('detailDateRanges')}</dt>
                        <dd>
                          <div>${t('detailRangeCount', { count: formatNumber(ev.ranges.length) })} · ${t('detailRangeDays', { days: formatNumber(rangeElapsedDays) })}</div>
                          <div class="range-list">
                            ${ev.ranges.map(
                              (range) => html`<div>${this.formatRange(range, ev.calendar, locale)}</div>`
                            )}
                          </div>
                        </dd>`
                    : null}
                  <dt>${t('detailCreatedAt')}</dt>
                  <dd>${formatGregorian(new Date(ev.createdAt), true)}</dd>
                </dl>
              `
            : null}
        </div>
        <div slot="actions" class="actions">
          <md-text-button class="danger-text-btn" @click=${this.onDeleteRequest}>
            <span class="btn-icon" slot="icon">${icon('delete', 18)}</span>${t('actionDelete')}
          </md-text-button>
          <md-outlined-button @click=${this.onShareImage}>
            <span class="btn-icon" slot="icon">${icon('share', 18)}</span>${t('actionShareImage')}
          </md-outlined-button>
          <md-outlined-button @click=${this.onEdit}>
            <span class="btn-icon" slot="icon">${icon('edit', 18)}</span>${t('actionEdit')}
          </md-outlined-button>
        </div>
      </md-dialog>

      <md-dialog id="confirmDialog" @closed=${this.onConfirmClosed}>
        <div slot="headline">${t('deleteConfirmTitle')}</div>
        <div slot="content">${ev ? t('deleteConfirmBody', { name: ev.name }) : ''}</div>
        <div slot="actions">
          <md-text-button autofocus @click=${() => this.confirmDialog.close()}>${t('actionCancel')}</md-text-button>
          <md-filled-button class="danger-btn" @click=${this.onDeleteConfirm}>${t('actionConfirmDelete')}</md-filled-button>
        </div>
      </md-dialog>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'event-detail': EventDetail;
  }
}
