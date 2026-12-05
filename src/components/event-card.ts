/**
 * 事件卡片（Material 3 Card）：名称、历法日期、标签、多粒度倒计时
 *
 * 无障碍：宿主即交互控件，role/aria-label 由 ElementInternals 提供（不再手工写 ARIA 属性），
 * 焦点落在宿主上，读屏名称随跨日刷新而更新。
 */
import { LitElement, html, css, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { AevumEvent, CalendarId, DateRange, Recurrence } from '../types.js';
import { formatEventDate, weekdaySuffix } from '../utils/calendar.js';
import { effectiveEvent, parseBoundary, computeDiff, logicalDaySerial } from '../utils/time-calc.js';
import { statusLabel } from '../utils/format.js';
import { getSettings } from '../store/settings.js';
import { resolveEventTags, tagDisplay } from '../store/tags.js';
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
      text-autospace: normal;
    }
    .card {
      position: relative;
      border-radius: var(--md-sys-shape-corner-medium);
      padding: 16px 20px;
      background: color-mix(in oklch, var(--md-sys-color-surface-container) 88%, transparent);
      border: 1px solid color-mix(in oklch, var(--md-sys-color-outline-variant) 55%, transparent);
      box-shadow: 0 1px 2px color-mix(in oklch, var(--md-sys-color-shadow) 10%, transparent);
      cursor: pointer;
      transition:
        transform 0.18s ease,
        box-shadow 0.18s ease,
        background 0.18s ease;
      overflow: hidden;
    }
    .card:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 14px color-mix(in oklch, var(--md-sys-color-shadow) 16%, transparent);
      background: color-mix(in oklch, var(--md-sys-color-surface-container-high) 92%, transparent);
    }
    .card:active {
      transform: translateY(0);
    }
    /* 焦点在宿主上，描边画在内部卡片上 */
    :host(:focus-visible) .card {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .card {
        transition: box-shadow 0.18s ease, background 0.18s ease;
      }
      .card:hover,
      .card:active {
        transform: none;
      }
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
      background: color-mix(in oklch, var(--md-sys-color-surface-container) 82%, transparent);
    }
    .card .inner {
      position: relative;
    }
    .top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .name {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 4px;
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--md-sys-color-on-surface);
      word-break: break-word;
    }
    .pin {
      flex: none;
      display: inline-flex;
      color: var(--md-sys-color-primary);
    }
    .date {
      font-size: 0.82rem;
      color: var(--md-sys-color-on-surface-variant);
      margin-bottom: 10px;
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .date .recur {
      display: inline-flex;
      color: var(--md-sys-color-primary);
      flex: none;
    }
    .bottom {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 10px;
      border-radius: var(--md-sys-shape-corner-small);
      font-size: 0.72rem;
      font-weight: 500;
      line-height: 1.4;
      color: var(--tag-fg, var(--md-sys-color-on-surface));
      background: var(--tag-bg, var(--md-sys-color-secondary-container));
    }
    .tag .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      opacity: 0.75;
    }
    time-display {
      flex: none;
      text-align: right;
    }
  `;

  @property({ attribute: false }) event!: AevumEvent;

  private internals?: A11yInternals;
  private ariaName = '';
  private unsubLocale?: () => void;
  private unsubDay?: () => void;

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
    // 跨逻辑日重渲染：卡片读屏名称里的天数/「今天」状态不能停留在昨天
    this.unsubDay = onTick(() => this.requestUpdate(), {
      serialOf: (now) => logicalDaySerial(now, parseBoundary(getSettings().dayBoundary)),
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('click', this.onActivate);
    this.removeEventListener('keydown', this.onActivate);
    this.unsubLocale?.();
    this.unsubDay?.();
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

  private tagStyle(color: string): string {
    // 标签色 → 柔和容器色 + 深色文字（OKLCH 混合，亮暗皆宜）
    return `--tag-bg: color-mix(in oklch, ${color} 22%, var(--md-sys-color-surface-container)); --tag-fg: color-mix(in oklch, ${color} 72%, var(--md-sys-color-on-surface));`;
  }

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
  private accessibleName(dateLine: string): string {
    const s = getSettings();
    const eff = effectiveEvent(this.event, Date.now(), parseBoundary(s.dayBoundary), {
      dayOverflow: s.dayOverflow,
      leapMonthStrategy: s.leapMonthStrategy,
    });
    // 天数摘要固定用「仅天数」粒度，跨粒度设置保持一致的读屏体验
    const diff = computeDiff(eff, Date.now(), parseBoundary(s.dayBoundary), 'day');
    const days = formatNumber(diff.segments[0]?.value ?? 0);
    if (diff.status === 'today' && diff.kind !== 'range') {
      return t('ariaCardToday', { name: this.event.name, date: dateLine });
    }
    return t('ariaCardSummary', { name: this.event.name, date: dateLine, status: statusLabel(diff), days });
  }

  render() {
    const s = getSettings();
    const ev = effectiveEvent(this.event, Date.now(), parseBoundary(s.dayBoundary), {
      dayOverflow: s.dayOverflow,
      leapMonthStrategy: s.leapMonthStrategy,
    });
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
    this.ariaName = this.accessibleName(dateLine);
    return html`
      <div class="card">
        ${isSafeBgImage(ev.bgImage)
          ? html`<div class="bg" style=${bgImageStyle(ev.bgImage)}></div>
              <div class="scrim"></div>`
          : null}
        <div class="inner">
          <div class="top">
            <div>
              <h3 class="name">
                ${ev.pinned ? html`<span class="pin">${icon('pin', 16)}</span>` : null}${ev.name}
              </h3>
              <div class="date">
                ${recurring ? html`<span class="recur" title=${t(REC_I18N_KEYS[ev.recurrence!])}>${icon('repeat', 14)}</span>` : null}
                ${dateLine}
              </div>
            </div>
          </div>
          <div class="bottom">
            <div class="tags">
              ${resolveEventTags(ev).map(
                (tag) => html`<span class="tag" style=${this.tagStyle(tag.color)}><span class="dot"></span>${tagDisplay(tag)}</span>`
              )}
            </div>
            <time-display .event=${ev}></time-display>
          </div>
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
