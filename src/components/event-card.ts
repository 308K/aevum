/**
 * 事件卡片（Material 3 Card）：名称、历法日期、标签、多粒度倒计时
 *
 * 无障碍：宿主即交互控件，role/aria-label 由 ElementInternals 提供（不再手工写 ARIA 属性），
 * 焦点落在宿主上，读屏名称随跨日刷新而更新。
 */
import { LitElement, html, css, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import '@material/web/ripple/ripple.js';
import type { AevumEvent, CalendarId, DateRange, Recurrence } from '../types.js';
import { formatEventDate, weekdaySuffix } from '../utils/calendar.js';
import { occurrenceFor } from '../store/events.js';
import { parseBoundary, computeDiff, type DiffResult } from '../utils/time-calc.js';
import { statusLabel } from '../utils/format.js';
import { getSettings, onSettingsChange } from '../store/settings.js';
import { eventTagStyles, renderEventTags } from './event-tags.js';
import { getLocale, onLocaleChange, t, formatNumber } from '../i18n.js';
import { icon } from '../icons.js';
import { onTick } from '../tick.js';
import { bgImageStyle, isSafeBgImage } from '../utils/bg-image.js';
import './time-display.js';

const REC_I18N_KEYS: Record<Recurrence, 'fieldRecurNone' | 'recurWeekly' | 'recurMonthly' | 'recurYearly'> = {
  none: 'fieldRecurNone',
  weekly: 'recurWeekly',
  monthly: 'recurMonthly',
  yearly: 'recurYearly',
};

type A11yInternals = ElementInternals & { role?: string | null; ariaLabel?: string | null };

@customElement('event-card')
export class EventCard extends LitElement {
  static styles = css`
    :host {
      display: block;
      container-type: inline-size;
      text-autospace: normal;
    }
    .card {
      position: relative;
      border-radius: var(--md-sys-shape-corner-extra-large);
      padding: 22px 24px;
      background: var(--md-sys-color-surface-container-high);
      cursor: pointer;
      overflow: hidden;
    }
    .card.today {
      background: color-mix(in oklch, var(--md-sys-color-primary-container) 36%, var(--md-sys-color-surface-container-high));
    }
    :host(:focus-visible) {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
      border-radius: var(--md-sys-shape-corner-extra-large);
    }
    .card .bg,
    .card .scrim {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .card .bg {
      background-size: cover;
      background-position: center;
    }
    .card .scrim {
      /* 压暗/提亮纱罩，亮暗模式下均保证文字可读 */
      background: color-mix(in oklch, var(--md-sys-color-surface-container-high) 82%, transparent);
    }
    .inner {
      position: relative;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px 20px;
    }
    .summary {
      flex: 1 1 11rem;
      display: flex;
      align-items: center;
      gap: 16px;
      overflow-wrap: anywhere;
      min-width: 0;
    }
    .symbol {
      display: grid;
      place-items: center;
      flex: none;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: var(--md-sys-color-primary-container);
      color: var(--md-sys-color-on-primary-container);
    }
    .symbol.today {
      border-radius: var(--md-sys-shape-corner-large);
      background: var(--md-sys-color-primary);
      color: var(--md-sys-color-on-primary);
    }
    .symbol.past {
      background: var(--md-sys-color-tertiary-container);
      color: var(--md-sys-color-on-tertiary-container);
    }
    @media (prefers-reduced-motion: no-preference) {
      .card {
        transition: border-radius var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter));
      }
      .symbol {
        transition: border-radius var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter));
      }
      .card:active {
        border-radius: var(--md-sys-shape-corner-large);
      }
      .card:active .symbol {
        border-radius: var(--md-sys-shape-corner-medium);
      }
    }
    .name {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 4px;
      font-size: 1.125rem;
      line-height: 1.4;
      font-weight: 600;
      color: var(--md-sys-color-on-surface);
    }
    .pin {
      flex: none;
      display: inline-flex;
      color: var(--md-sys-color-primary);
    }
    .date {
      font-size: 0.875rem;
      line-height: 1.45;
      word-break: keep-all;
      color: var(--md-sys-color-on-surface-variant);
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .date .recur {
      display: inline-flex;
      color: var(--md-sys-color-primary);
      flex: none;
    }
    ${eventTagStyles}
    time-display {
      display: flex;
      align-items: baseline;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 2px 8px;
      margin-inline-start: auto;
      max-width: 100%;
      text-align: end;
    }
    @container (width < 30rem) {
      .card {
        padding: 18px 16px;
      }
      .inner {
        gap: 12px;
      }
      .summary {
        flex-basis: 11rem;
        gap: 10px;
      }
      .symbol {
        width: 40px;
        height: 40px;
      }
      time-display {
        display: block;
      }
      /* 秒数在一位和两位间切换时，固定整组计时在下一行 */
      time-display.seconds {
        display: flex;
        flex-basis: 100%;
      }
    }
    @container (width < 20.5rem) {
      .summary {
        flex-basis: 9rem;
      }
      .symbol {
        display: none;
      }
    }
  `;

  @property({ attribute: false }) event!: AevumEvent;

  private internals?: A11yInternals;
  private ariaName = '';
  private unsubLocale?: () => void;
  private unsubSettings?: () => void;
  private unsubClock?: () => void;

  connectedCallback() {
    super.connectedCallback();
    // ElementInternals 让组件自带默认语义，消费者仍可用 light DOM 属性覆盖
    this.internals ??= this.attachInternals?.() as A11yInternals | undefined;
    if (this.internals && 'role' in this.internals) this.internals.role = 'button';
    else this.setAttribute('role', 'button');
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this.addEventListener('click', this.onActivate);
    this.addEventListener('keydown', this.onActivate);
    this.unsubLocale = onLocaleChange(() => this.requestUpdate());
    this.unsubSettings = onSettingsChange(() => this.requestUpdate());
    if (this.hasUpdated) this.bindClock();
  }

  private bindClock() {
    this.unsubClock?.();
    this.unsubClock = onTick(() => this.requestUpdate(), this.event.time ? 'minute' : 'day');
  }

  protected willUpdate(changed: PropertyValues) {
    if (changed.has('event') && this.isConnected) this.bindClock();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('click', this.onActivate);
    this.removeEventListener('keydown', this.onActivate);
    this.unsubLocale?.();
    this.unsubSettings?.();
    this.unsubClock?.();
  }

  protected updated(changed: PropertyValues) {
    super.updated(changed);
    if (this.internals && 'ariaLabel' in this.internals) this.internals.ariaLabel = this.ariaName;
    else this.setAttribute('aria-label', this.ariaName);
  }

  private onActivate = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    this.dispatchEvent(
      new CustomEvent('card-open', { detail: { id: this.event.id }, bubbles: true, composed: true })
    );
  };

  private formatRanges(ranges: DateRange[], calendar: CalendarId): string {
    const locale = getLocale();
    const first = ranges[0];
    const endText = first.end ? formatEventDate(first.end, calendar, locale) : t('rangeOngoing');
    const text = `${formatEventDate(first.start, calendar, locale)} → ${endText}`;
    return ranges.length > 1 ? `${text} ${t('rangeMore', { count: ranges.length - 1 })}` : text;
  }

  /**
   * 合成完整的可访问名称：名称 + 目标日期 + 状态与天数。
   * role=button 的 aria-label 会屏蔽全部子节点内容，
   * 必须拼装完整描述，否则读屏用户无法获知倒数天数（WCAG 4.1.2）。
   */
  private accessibleName(dateLine: string, diff: DiffResult): string {
    const days = formatNumber(diff.segments[0]?.value ?? 0);
    if (diff.status === 'today' && diff.kind !== 'range') {
      return t('ariaCardToday', { name: this.event.name, date: dateLine });
    }
    return t('ariaCardSummary', { name: this.event.name, date: dateLine, status: statusLabel(diff), days });
  }

  render() {
    const now = Date.now();
    const ev = occurrenceFor(this.event, now);
    const recurring = ev.recurrence && ev.recurrence !== 'none';
    const dateLine = ev.ranges?.length
      ? this.formatRanges(ev.ranges, ev.calendar)
      : [
          formatEventDate(ev.date, ev.calendar, getLocale()),
          weekdaySuffix(ev.date, getLocale(), getSettings().weekdayDisplay),
          ev.time,
        ]
          .filter(Boolean)
          .join(' ');
    const diff = computeDiff(ev, now, parseBoundary(getSettings().dayBoundary), 'day');
    const isToday = diff.status === 'today' && diff.kind !== 'range';
    this.ariaName = this.accessibleName(dateLine, diff);
    return html`
      <div class="card ${isToday ? 'today' : ''}">
        ${isSafeBgImage(ev.bgImage)
          ? html`<div class="bg" style=${bgImageStyle(ev.bgImage)}></div>
              <div class="scrim"></div>`
          : null}
        <md-ripple></md-ripple>
        <div class="inner">
          <div class="summary">
            <span class="symbol ${diff.status}">${icon(diff.status === 'past' ? 'history' : 'event')}</span>
            <div>
              <h3 class="name">
                ${ev.pinned ? html`<span class="pin">${icon('pin', 16)}</span>` : null}${ev.name}
              </h3>
              <div class="date">
                ${recurring ? html`<span class="recur" title=${t(REC_I18N_KEYS[ev.recurrence!])}>${icon('repeat', 14)}</span>` : null}
                ${dateLine}
              </div>
              ${renderEventTags(ev)}
            </div>
          </div>
          <time-display class=${ev.granularity === 'dhms' ? 'seconds' : ''} .event=${this.event}></time-display>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'event-card': EventCard;
  }
}
