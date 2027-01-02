/**
 * 多粒度时间展示器：按事件粒度分级刷新
 * - dhms：秒级
 * - 精确时间按分钟刷新，纯日期按逻辑日刷新
 */
import { LitElement, html, css, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { AevumEvent } from '../types.js';
import { computeDiff, parseBoundary } from '../utils/time-calc.js';
import { occurrenceFor } from '../store/events.js';
import { formatSegments, statusLabel } from '../utils/format.js';
import { getSettings, onSettingsChange } from '../store/settings.js';
import { onLocaleChange, t } from '../i18n.js';
import { onTick } from '../tick.js';

@customElement('time-display')
export class TimeDisplay extends LitElement {
  static styles = css`
    :host {
      display: block;
      text-autospace: normal;
    }
    .status {
      font-size: 0.85rem;
      color: var(--md-sys-color-on-surface-variant);
      margin-bottom: 2px;
    }
    .status.today {
      color: var(--md-sys-color-primary);
      font-weight: 600;
    }
    .segments {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 4px 8px;
    }
    .seg .value {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      font-size: 1.6rem;
      line-height: 1.1;
      color: var(--md-sys-color-primary);
    }
    .seg.past .value {
      color: var(--md-sys-color-tertiary);
    }
    .seg .unit {
      font-size: 0.8rem;
      color: var(--md-sys-color-on-surface-variant);
      margin-left: 1px;
    }
    :host(:not([large])) .segments {
      justify-content: flex-end;
    }
    .seg {
      white-space: nowrap;
    }
    :host([large]) .segments {
      justify-content: center;
      max-width: 100%;
    }
    :host(:not([large])) .seg:only-child .value {
      font-size: clamp(2rem, 6cqi, 2.5rem);
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1;
    }
    :host(:not([large])) .seg:only-child .unit {
      font-size: 0.9375rem;
      margin-inline-start: 3px;
    }
    :host([large]) .seg .value {
      font-size: clamp(2.4rem, 9vw, 3.6rem);
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.05;
    }
    :host([large]) .seg .unit {
      font-size: 1rem;
    }
    :host([large]) .status {
      font-size: 1rem;
    }
  `;

  @property({ attribute: false }) event!: AevumEvent;

  private unsubTick?: () => void;
  private unsubSettings?: () => void;
  private unsubLocale?: () => void;

  connectedCallback() {
    super.connectedCallback();
    this.unsubSettings = onSettingsChange(() => this.requestUpdate());
    this.unsubLocale = onLocaleChange(() => this.requestUpdate());
    if (this.hasUpdated) {
      this.bindClock();
      this.requestUpdate();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.unsubTick?.();
    this.unsubSettings?.();
    this.unsubLocale?.();
  }

  protected willUpdate(changed: PropertyValues) {
    if (changed.has('event') && this.isConnected) this.bindClock();
  }

  private bindClock() {
    this.unsubTick?.();
    if (!this.event) return;
    const cadence = this.event.granularity === 'dhms' ? 'second' : this.event.time ? 'minute' : 'day';
    this.unsubTick = onTick(() => this.requestUpdate(), cadence);
  }

  render() {
    if (!this.event) return null;
    const now = Date.now();
    const eff = occurrenceFor(this.event, now);
    const diff = computeDiff(eff, now, parseBoundary(getSettings().dayBoundary), eff.granularity);
    const segs = formatSegments(diff);
    const statusClass = diff.status === 'today' ? 'status today' : 'status';
    const segClass = diff.status === 'past' ? 'seg past' : 'seg';

    if (diff.status === 'today' && diff.kind !== 'range') {
      return html`
        <div class=${statusClass}>${t('statusToday')}</div>
        <div class="segments">
          <span class="seg"><span class="value">0</span><span class="unit">${t('unitDay')}</span></span>
        </div>
      `;
    }

    return html`
      <div class=${statusClass}>${statusLabel(diff)}</div>
      <div class="segments">
        ${segs.map(
          (s) => html`<span class=${segClass}><span class="value">${s.value}</span><span class="unit">${s.unit}</span></span>`
        )}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'time-display': TimeDisplay;
  }
}
