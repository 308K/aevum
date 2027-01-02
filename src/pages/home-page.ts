/**
 * 主页：事件列表（排序：置顶优先 → 日期升序）+ 空状态
 */
import { LitElement, html, svg, css } from 'lit';
import { customElement, state, query } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import '@material/web/button/filled-tonal-button.js';
import { choiceStyles } from '../styles/choices.js';
import { onTick } from '../tick.js';
import { onSettingsChange } from '../store/settings.js';
import type { AevumEvent } from '../types.js';
import { getEvents, onEventsChange, sortedEvents } from '../store/events.js';
import { getTags, onTagsChange, tagDisplay } from '../store/tags.js';
import { onLocaleChange, t } from '../i18n.js';
import { icon } from '../icons.js';
import { navigateTo } from '../utils/router.js';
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
      gap: 3px;
      overflow-x: auto;
      padding: 4px 4px 16px;
      margin-inline: -4px;
      scroll-padding-inline: 4px;
      white-space: nowrap;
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
        contain-intrinsic-size: auto none auto 104px;
      }
    }
    ${choiceStyles}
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
      position: relative;
      width: 112px;
      height: 112px;
      display: grid;
      place-items: center;
      color: var(--md-sys-color-on-primary-container);
      margin-bottom: 20px;
    }
    .empty .art-shape {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      fill: var(--md-sys-color-primary-container);
    }
    .empty .art-icon {
      position: relative;
      display: inline-flex;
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
    .empty .empty-cta {
      margin-top: 20px;
    }
    .empty .btn-icon {
      display: inline-flex;
      align-items: center;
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
        ? html`<div class="filterbar connected">
            <button
              class="fchip choice"
              aria-pressed=${!filtering}
              @click=${this.clearFilter}
            ><md-ripple></md-ripple>${icon(filtering ? 'all' : 'check', 18)}${t('filterAll')}</button>
            ${tags.map(
              (tg) => html`<button
                class="fchip choice"
                aria-pressed=${activeFilter === tg.id}
                @click=${() => this.toggleFilter(tg.id)}
              >
                <md-ripple></md-ripple>
                ${activeFilter === tg.id ? icon('check', 18) : html`<span class="dot" style="--chip-color: ${tg.color}"></span>`}
                ${tagDisplay(tg)}
              </button>`
            )}
          </div>`
        : null}
      ${visible.length === 0
        ? html`
            <div class="empty">
              <div class="art">
                ${svg`<svg class="art-shape" viewBox="0 0 100 100" aria-hidden="true">
                  <path d="M50 6 C64 6 70 16 77 23 C84 30 94 36 94 50 C94 64 84 70 77 77 C70 84 64 94 50 94 C36 94 30 84 23 77 C16 70 6 64 6 50 C6 36 16 30 23 23 C30 16 36 6 50 6 Z"></path>
                </svg>`}
                <span class="art-icon">${icon(filtering ? 'tag' : 'event', 42)}</span>
              </div>
              <div class="title">${filtering ? t('filterEmpty') : t('emptyTitle')}</div>
              ${filtering ? null : html`<div class="hint">${t('emptyHint')}</div>`}
              ${filtering
                ? html`<md-filled-tonal-button class="empty-cta" @click=${this.clearFilter}>
                    <span class="btn-icon" slot="icon">${icon('all', 18)}</span>${t('actionShowAll')}
                  </md-filled-tonal-button>`
                : html`<md-filled-tonal-button class="empty-cta" @click=${() => navigateTo('#/edit')}>
                    <span class="btn-icon" slot="icon">${icon('add', 18)}</span>${t('actionAdd')}
                  </md-filled-tonal-button>`}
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
