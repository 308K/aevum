/**
 * 主页：事件列表（排序：置顶优先 → 日期升序）+ 空状态
 */
import { LitElement, html, css } from 'lit';
import { customElement, state, query } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { onTick } from '../tick.js';
import { onSettingsChange } from '../store/settings.js';
import type { AevumEvent } from '../types.js';
import { getEvents, onEventsChange, sortedEvents } from '../store/events.js';
import { getTags, onTagsChange, tagDisplay } from '../store/tags.js';
import { onLocaleChange, t } from '../i18n.js';
import { icon } from '../icons.js';
import '../components/event-card.js';
import '../components/event-detail.js';
import type { EventDetail } from '../components/event-detail.js';

/** 跨导航保持的筛选状态（首页卸载后仍记住所选标签；空串表示「全部」） */
let sessionTagFilter = '';

@customElement('home-page')
export class HomePage extends LitElement {
  static styles = css`
    :host {
      display: block;
      text-autospace: normal;
    }
    .filterbar {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding: 2px 2px 12px;
      scrollbar-width: none;
    }
    /* 标准属性已支持时不再叠加 WebKit 伪元素，避免两套规则互相冲突 */
    @supports not (scrollbar-width: none) {
      .filterbar::-webkit-scrollbar {
        display: none;
      }
    }
    /* 仅对第 5 张之后的卡片延迟渲染；必须配 contain-intrinsic-size，否则滚动条跳动。
       渐进增强：不支持 content-visibility 的浏览器按原样渲染全部卡片。 */
    @supports (content-visibility: auto) {
      .list > event-card:nth-child(n + 5) {
        content-visibility: auto;
        contain-intrinsic-size: auto none auto 140px;
      }
    }
    .fchip {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 14px;
      border-radius: var(--md-sys-shape-corner-small);
      border: 1px solid var(--md-sys-color-outline-variant);
      background: color-mix(in oklch, var(--md-sys-color-surface-container) 70%, transparent);
      color: var(--md-sys-color-on-surface);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .fchip::before {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--chip-color, var(--md-sys-color-outline));
    }
    .fchip.on {
      background: color-mix(in oklch, var(--chip-color, var(--md-sys-color-primary)) 22%, var(--md-sys-color-surface-container));
      border-color: color-mix(in oklch, var(--chip-color, var(--md-sys-color-primary)) 60%, transparent);
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 96px 24px;
      color: var(--md-sys-color-on-surface-variant);
    }
    .empty .art {
      width: 96px;
      height: 96px;
      border-radius: var(--md-sys-shape-corner-extra-large);
      display: flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in oklch, var(--md-sys-color-primary-container) 60%, transparent);
      color: var(--md-sys-color-on-primary-container);
      margin-bottom: 20px;
    }
    .empty .title {
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--md-sys-color-on-surface);
      margin-bottom: 6px;
    }
    .empty .hint {
      font-size: 0.85rem;
    }
  `;

  @state() private events: AevumEvent[] = [];
  /** 单选筛选：当前选中的标签 id，空串表示未筛选（全部） */
  @state() private filterId: string = sessionTagFilter;

  @query('event-detail') private detail!: EventDetail;

  private unsubEvents?: () => void;
  private unsubLocale?: () => void;
  private unsubClock?: () => void;
  private unsubSettings?: () => void;
  private unsubTags?: () => void;

  connectedCallback() {
    super.connectedCallback();
    this.setEvents(getEvents());
    this.unsubEvents = onEventsChange(list => this.setEvents(list));
    this.unsubSettings = onSettingsChange(() => this.requestUpdate());
    this.unsubLocale = onLocaleChange(() => this.requestUpdate());
    this.unsubTags = onTagsChange(() => this.requestUpdate());
  }

  private setEvents(list: AevumEvent[]) {
    this.events = list;
    this.unsubClock?.();
    // 循环日期变化时同步调整排序。精确时间可能在日内进入下一周期。
    const recurring = list.filter(e => e.recurrence && e.recurrence !== 'none');
    if (recurring.length) {
      this.unsubClock = onTick(() => this.requestUpdate(), recurring.some(e => e.time) ? 'minute' : 'day');
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.unsubEvents?.();
    this.unsubClock?.();
    this.unsubSettings?.();
    this.unsubLocale?.();
    this.unsubTags?.();
  }

  private onCardOpen(e: CustomEvent<{ id: string }>) {
    this.detail.open(e.detail.id);
  }

  private toggleFilter(id: string) {
    // 单选：再次点击同一项则取消，否则切换为该项
    this.filterId = this.filterId === id ? '' : id;
    sessionTagFilter = this.filterId;
  }

  private clearFilter() {
    this.filterId = '';
    sessionTagFilter = '';
  }

  render() {
    const tags = getTags();
    // 单选筛选：仅保留仍存在于标签库的 id，避免已删标签导致列表意外为空
    const activeFilter = tags.some((tg) => tg.id === this.filterId) ? this.filterId : '';
    const visible = sortedEvents(activeFilter
      ? this.events.filter(e => e.tags.includes(activeFilter))
      : this.events);
    const hasTags = tags.length > 0;
    const filtering = activeFilter !== '';

    return html`
      ${hasTags
        ? html`<div class="filterbar">
            <button
              class="fchip ${filtering ? '' : 'on'}"
              aria-pressed=${filtering ? 'false' : 'true'}
              @click=${this.clearFilter}
            >${t('filterAll')}</button>
            ${tags.map(
              (tg) => html`<button
                class="fchip ${activeFilter === tg.id ? 'on' : ''}"
                style="--chip-color: ${tg.color}"
                aria-pressed=${activeFilter === tg.id ? 'true' : 'false'}
                @click=${() => this.toggleFilter(tg.id)}
              >${tagDisplay(tg)}</button>`
            )}
          </div>`
        : null}
      ${visible.length === 0
        ? html`
            <div class="empty">
              <div class="art">${icon(filtering ? 'tag' : 'event', 44)}</div>
              <div class="title">${filtering ? t('filterEmpty') : t('emptyTitle')}</div>
              <div class="hint">${filtering ? '' : t('emptyHint')}</div>
            </div>
          `
        : html`
            <div class="list" @card-open=${this.onCardOpen}>
              ${repeat(visible, ev => ev.id, ev => html`<event-card .event=${ev}></event-card>`)}
            </div>
          `}
      <event-detail></event-detail>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'home-page': HomePage;
  }
}
