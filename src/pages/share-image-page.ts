/**
 * 保存为图片页：选择事件后自定义主题色、亮/暗背景、卡片覆盖（不透明/半透明/高斯模糊），
 * 实时预览并导出 PNG。对设置了卡片背景图的事件，背景图保持原色、不压暗。
 */
import { LitElement, html, css } from 'lit';
import { customElement, state, query } from 'lit/decorators.js';
import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';
import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/slider/slider.js';
import '@material/web/switch/switch.js';
import type { MdOutlinedSelect } from '@material/web/select/outlined-select.js';
import type { AevumEvent, WeekdayDisplay } from '../types.js';
import { getEvents, getEvent, onEventsChange, sortedEvents } from '../store/events.js';
import { getSettings, updateSettings, PRESET_SEED_COLORS } from '../store/settings.js';
import { onLocaleChange, t } from '../i18n.js';
import { icon } from '../icons.js';
import { resolveDark } from '../theme.js';
import { drawShareImage, saveEventShareImage, copyEventShareImageToClipboard, getBgSeedColor, type CardStyle, W, H } from '../utils/share-image.js';
import { toast, toastError } from '../components/app-snackbar.js';
import '../components/color-picker.js';

@customElement('share-image-page')
export class ShareImagePage extends LitElement {
  static styles = css`
    :host {
      display: block;
      text-autospace: normal;
    }
    .group {
      margin-bottom: 8px;
    }
    .group-title {
      font-size: 0.8rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: var(--md-sys-color-primary);
      padding: 14px 4px 10px;
    }
    .card {
      background: color-mix(in oklch, var(--md-sys-color-surface-container) 82%, transparent);
      border: 1px solid color-mix(in oklch, var(--md-sys-color-outline-variant) 50%, transparent);
      border-radius: var(--md-sys-shape-corner-medium);
      padding: 6px 20px;
    }
    .item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 0;
    }
    .item + .item {
      border-top: 1px solid color-mix(in oklch, var(--md-sys-color-outline-variant) 45%, transparent);
    }
    .item .label {
      font-size: 0.95rem;
      color: var(--md-sys-color-on-surface);
      flex: none;
    }
    .control {
      flex: 1;
      min-width: 0;
      display: flex;
      justify-content: flex-end;
    }
    .control md-outlined-select {
      width: 100%;
      max-width: 260px;
    }
    .control md-slider {
      width: 100%;
      max-width: 280px;
    }
    .intensity-label {
      font-size: 0.9rem;
      color: var(--md-sys-color-on-surface-variant);
      flex: none;
    }
    .color-row {
      display: flex;
      align-items: center;
      gap: 12px;
      justify-content: flex-end;
      flex-wrap: wrap;
    }
    /* 从背景图取色开启时，手动主题色降显并禁用交互 */
    .color-row.dimmed {
      opacity: 0.45;
      pointer-events: none;
    }
    .auto-theme-row {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    /* 「从背景图取色」提取到的种子色色点（hidden 时仅占位，避免开关位移） */
    .seed-dot {
      flex: none;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 1px solid color-mix(in oklch, var(--md-sys-color-outline-variant) 70%, transparent);
      box-shadow: 0 1px 4px color-mix(in oklch, var(--md-sys-color-shadow) 25%, transparent);
      transition: background 0.2s ease;
    }
    .seed-dot.hidden {
      visibility: hidden;
      box-shadow: none;
    }
    .color-dot {
      flex: none;
      width: 40px;
      height: 40px;
    }
    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: flex-end;
    }
    .swatch {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 2px solid transparent;
      cursor: pointer;
      padding: 0;
      background: var(--swatch-color);
      transition: transform 0.15s ease;
    }
    .swatch:hover {
      transform: scale(1.08);
    }
    .swatch[selected] {
      border-color: var(--md-sys-color-on-surface);
      box-shadow: 0 0 0 3px color-mix(in oklch, var(--swatch-color) 45%, transparent);
    }
    /* 亮/暗分段切换（M3 风格） */
    .seg {
      display: inline-flex;
      padding: 4px;
      gap: 4px;
      background: var(--md-sys-color-surface-container);
      border-radius: var(--md-sys-shape-corner-full);
    }
    .seg-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      border: none;
      border-radius: var(--md-sys-shape-corner-full);
      background: transparent;
      color: var(--md-sys-color-on-surface-variant);
      font: inherit;
      font-size: 0.9rem;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .seg-btn.on {
      background: var(--md-sys-color-primary-container);
      color: var(--md-sys-color-on-primary-container);
    }
    .seg-btn:focus-visible {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .seg-btn,
      .swatch {
        transition: none;
      }
    }
    @media (max-width: 480px) {
      .item {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
      }
      .item .label {
        flex: none;
      }
      .control,
      .color-row {
        justify-content: flex-start;
      }
      .control md-outlined-select {
        max-width: none;
      }
    }
    /* 预览 */
    .preview-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      padding: 4px 0 8px;
    }
    .preview {
      width: 100%;
      display: flex;
      justify-content: center;
      padding: 16px;
      border-radius: var(--md-sys-shape-corner-extra-large);
      background: var(--md-sys-color-surface-container);
      transition: background 0.2s ease;
    }
    .preview.dark {
      background: color-mix(in oklch, var(--md-sys-color-surface-container-lowest, #000) 70%, #000);
    }
    .preview-canvas {
      width: 100%;
      max-width: 360px;
      height: auto;
      border-radius: var(--md-sys-shape-corner-medium);
      box-shadow: 0 12px 40px color-mix(in oklch, var(--md-sys-color-shadow) 35%, transparent);
      display: block;
    }
    .hint {
      font-size: 0.85rem;
      color: var(--md-sys-color-on-surface-variant);
      text-align: center;
      padding: 40px 16px;
    }
    .save-bar {
      position: sticky;
      bottom: 12px;
      display: flex;
      justify-content: center;
      padding: 10px 0 16px;
    }
    .save-bar md-filled-button {
      min-width: 220px;
    }
    .save-bar[disabled] {
      opacity: 0.5;
      pointer-events: none;
    }
    .save-bar .bar-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
    }
  `;

  @state() private events: AevumEvent[] = getEvents();
  @state() private eventId = '';
  @state() private seedColor = getSettings().seedColor;
  @state() private dark = resolveDark(getSettings().themeMode);
  @state() private cardStyle: CardStyle = 'opaque';
  @state() private cardIntensity = 0.5;
  @state() private cardOpacity = 0.5;
  @state() private saving = false;
  @state() private copying = false;
  @state() private weekday: WeekdayDisplay = getSettings().shareWeekdayDisplay;
  /** 有背景图的事件默认开启「从背景图取色」（Material 动态取色派生主题） */
  @state() private autoTheme = true;
  /** 当前事件背景图提取到的种子色（无背景图或提取失败为 null） */
  @state() private dynSeed: string | null = null;

  @query('#preview') private previewCanvas!: HTMLCanvasElement;

  private unsubEvents?: () => void;
  private unsubLocale?: () => void;
  /** 预览绘制版本号：旧异步任务返回后不得覆盖较新的预览 */
  private previewVersion = 0;
  private previewFrame = 0;
  private dynSeedVersion = 0;

  connectedCallback() {
    super.connectedCallback();
    this.unsubEvents = onEventsChange((list) => (this.events = list));
    this.unsubLocale = onLocaleChange(() => this.requestUpdate());
    // 从 hash 的 ?id= 预选事件；否则默认选中第一个
    const params = new URLSearchParams(location.hash.split('?')[1] ?? '');
    const id = params.get('id');
    if (id && getEvent(id)) this.eventId = id;
    else if (!this.eventId && this.events.length > 0) {
      this.eventId = sortedEvents(this.events)[0].id;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.previewFrame) cancelAnimationFrame(this.previewFrame);
    this.unsubEvents?.();
    this.unsubLocale?.();
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has('eventId')) {
      void this.updateDynSeed();
    }
    if (
      changed.has('eventId') ||
      changed.has('seedColor') ||
      changed.has('dark') ||
      changed.has('cardStyle') ||
      changed.has('cardIntensity') ||
      changed.has('cardOpacity') ||
      changed.has('weekday') ||
      changed.has('autoTheme')
    ) {
      this.schedulePreview();
    }
  }

  /** 预览重绘按帧合并；每次状态变化递增版本，丢弃过期异步任务 */
  private schedulePreview() {
    const version = ++this.previewVersion;
    if (this.previewFrame) cancelAnimationFrame(this.previewFrame);
    this.previewFrame = requestAnimationFrame(() => {
      this.previewFrame = 0;
      void this.renderPreview(version);
    });
  }

  private get options() {
    return {
      themeColor: this.seedColor,
      dark: this.dark,
      cardStyle: this.cardStyle,
      cardIntensity: this.cardIntensity,
      cardOpacity: this.cardOpacity,
      darkenBg: false,
      weekday: this.weekday,
      dynamicTheme: this.autoTheme,
    };
  }

  private get selectedEvent(): AevumEvent | undefined {
    return this.eventId ? getEvent(this.eventId) : undefined;
  }

  private async renderPreview(version: number) {
    const canvas = this.previewCanvas;
    const ev = this.selectedEvent;
    if (!canvas || !ev) return;
    try {
      await drawShareImage(canvas, ev, this.options);
      // 等待图片/取色的旧任务后返回时，不得覆盖期间更新的预览
      if (version !== this.previewVersion) return;
    } catch {
      /* 环境不支持 canvas 时保留上一帧预览 */
    }
  }

  private onEventChange(e: Event) {
    this.eventId = (e.target as MdOutlinedSelect).value;
  }

  private onCardStyleChange(e: Event) {
    this.cardStyle = (e.target as MdOutlinedSelect).value as CardStyle;
  }

  private onIntensityChange(e: Event) {
    const el = e.target as HTMLElement & { value: number };
    this.cardIntensity = Math.max(0, Math.min(1, Number(el.value) / 100));
  }

  private onCoverOpacityChange(e: Event) {
    const el = e.target as HTMLElement & { value: number };
    this.cardOpacity = Math.max(0, Math.min(1, Number(el.value) / 100));
  }

  private onColorChange(e: CustomEvent<{ value: string }>) {
    this.seedColor = e.detail.value;
  }

  private onAutoThemeChange(e: Event) {
    this.autoTheme = (e.target as HTMLElement & { selected: boolean }).selected;
  }

  /** 切换事件时提取其背景图种子色（与绘制共用缓存），供开关旁的色点展示 */
  private async updateDynSeed() {
    const version = ++this.dynSeedVersion;
    const ev = this.selectedEvent;
    const src = ev?.bgImage;
    if (!src) {
      this.dynSeed = null;
      return;
    }
    const seed = await getBgSeedColor(src);
    // 用户可能已切换到另一事件；只有最新任务且事件未变时才更新色点
    if (version === this.dynSeedVersion && this.selectedEvent?.id === ev?.id) {
      this.dynSeed = seed;
    }
  }

  private onWeekdayChange(e: Event) {
    const v = (e.target as MdOutlinedSelect).value as WeekdayDisplay;
    this.weekday = v;
    // 持久化到全局设置，使其作为「分享图」独立的星期显示设置
    updateSettings({ shareWeekdayDisplay: v });
  }

  private onPreset(e: MouseEvent) {
    const c = (e.currentTarget as HTMLElement).getAttribute('data-c') || '';
    if (c) this.seedColor = c;
  }

  private async onSave() {
    const ev = this.selectedEvent;
    if (!ev || this.saving) return;
    this.saving = true;
    try {
      await saveEventShareImage(ev, this.options);
      toast(t('toastImageSaved'));
    } catch {
      toastError(t('toastImageSaveFailed'));
    } finally {
      this.saving = false;
    }
  }

  private async onCopy() {
    const ev = this.selectedEvent;
    if (!ev || this.copying) return;
    this.copying = true;
    try {
      await copyEventShareImageToClipboard(ev, this.options);
      toast(t('toastImageCopied'));
    } catch {
      toastError(t('toastImageCopyFailed'));
    } finally {
      this.copying = false;
    }
  }

  render() {
    const ev = this.selectedEvent;
    const sorted = sortedEvents(this.events);
    const colorDisabled = this.autoTheme && Boolean(ev?.bgImage);
    return html`
      ${this.events.length === 0
        ? html`<div class="hint">${t('shareImageNoEvents')}</div>`
        : html`
            <div class="group">
              <div class="group-title">${t('shareImageSectionEvent')}</div>
              <div class="card">
                <div class="item">
                  <div class="label">${t('shareImageEvent')}</div>
                  <div class="control">
                    <md-outlined-select .value=${this.eventId} @change=${this.onEventChange}>
                      ${sorted.map(
                        (e) => html`<md-select-option value=${e.id}
                          ><div slot="headline">${e.name}</div></md-select-option
                        >`
                      )}
                    </md-outlined-select>
                  </div>
                </div>
              </div>
            </div>

            <div class="group">
              <div class="group-title">${t('shareImageSectionStyle')}</div>
              <div class="card">
                <div class="item">
                  <div class="label">${t('shareImageThemeColor')}</div>
                  <div class="control">
                    <div
                      class="color-row ${colorDisabled ? 'dimmed' : ''}"
                      ?inert=${colorDisabled}
                    >
                      <div class="swatches">
                        ${PRESET_SEED_COLORS.map(
                          (c) => html`<button
                            class="swatch"
                            style="--swatch-color: ${c}"
                            ?selected=${this.seedColor.toLowerCase() === c.toLowerCase()}
                            data-c=${c}
                            aria-label=${c}
                            ?disabled=${colorDisabled}
                            @click=${this.onPreset}
                          ></button>`
                        )}
                      </div>
                      <color-picker
                        class="color-dot"
                        .value=${this.seedColor}
                        @color-change=${this.onColorChange}
                        aria-label=${t('shareImageThemeColor')}
                      ></color-picker>
                    </div>
                  </div>
                </div>

                ${ev?.bgImage
                  ? html`<div class="item">
                      <div class="label">${t('shareImageAutoTheme')}</div>
                      <div class="control">
                        <div class="auto-theme-row">
                          <md-switch
                            ?selected=${this.autoTheme}
                            @change=${this.onAutoThemeChange}
                            aria-label=${t('shareImageAutoTheme')}
                          ></md-switch>
                          ${(() => {
                            const showSeed = this.autoTheme && !!this.dynSeed;
                            return html`<span
                              class="seed-dot ${showSeed ? '' : 'hidden'}"
                              style="background: ${showSeed ? this.dynSeed! : 'transparent'}"
                              role="img"
                              title=${showSeed ? this.dynSeed! : ''}
                              aria-label=${showSeed ? this.dynSeed! : ''}
                              aria-hidden=${showSeed ? 'false' : 'true'}
                            ></span>`;
                          })()}
                        </div>
                      </div>
                    </div>`
                  : ''}

                <div class="item">
                  <div class="label">${t('shareImageBackgroundMode')}</div>
                  <div class="control">
                    <div class="seg" role="group" aria-label=${t('shareImageBackgroundMode')}>
                      <button
                        type="button"
                        class="seg-btn ${!this.dark ? 'on' : ''}"
                        aria-pressed=${!this.dark}
                        @click=${() => (this.dark = false)}
                      >
                        ${icon('lightMode', 18)}${t('shareImageBgLight')}
                      </button>
                      <button
                        type="button"
                        class="seg-btn ${this.dark ? 'on' : ''}"
                        aria-pressed=${this.dark}
                        @click=${() => (this.dark = true)}
                      >
                        ${icon('darkMode', 18)}${t('shareImageBgDark')}
                      </button>
                    </div>
                  </div>
                </div>

                <div class="item">
                  <div class="label">${t('shareImageCardStyle')}</div>
                  <div class="control">
                    <md-outlined-select .value=${this.cardStyle} @change=${this.onCardStyleChange}>
                      <md-select-option value="opaque"
                        ><div slot="headline">${t('shareImageCardOpaque')}</div></md-select-option
                      >
                      <md-select-option value="translucent"
                        ><div slot="headline">${t('shareImageCardTranslucent')}</div></md-select-option
                      >
                      <md-select-option value="blur"
                        ><div slot="headline">${t('shareImageCardBlur')}</div></md-select-option
                      >
                    </md-outlined-select>
                  </div>
                </div>

                <div class="item">
                  <div class="label">${t('shareImageWeekday')}</div>
                  <div class="control">
                    <md-outlined-select .value=${this.weekday} @change=${this.onWeekdayChange}>
                      <md-select-option value="off"
                        ><div slot="headline">${t('weekdayOff')}</div></md-select-option
                      >
                      <md-select-option value="short"
                        ><div slot="headline">${t('weekdayShort')}</div></md-select-option
                      >
                      <md-select-option value="long"
                        ><div slot="headline">${t('weekdayLong')}</div></md-select-option
                      >
                    </md-outlined-select>
                  </div>
                </div>

                ${this.cardStyle === 'translucent'
                  ? html`<div class="item">
                      <div class="intensity-label">${t('shareImageOpacity')}</div>
                      <div class="control">
                        <md-slider
                          min="0"
                          max="100"
                          step="1"
                          .value=${Math.round(this.cardIntensity * 100)}
                          @input=${this.onIntensityChange}
                          aria-label=${t('shareImageOpacity')}
                        ></md-slider>
                      </div>
                    </div>`
                  : ''}
                ${this.cardStyle === 'blur'
                  ? html`
                      <div class="item">
                        <div class="intensity-label">${t('shareImageBlurAmount')}</div>
                        <div class="control">
                          <md-slider
                            min="0"
                            max="100"
                            step="1"
                            .value=${Math.round(this.cardIntensity * 100)}
                            @input=${this.onIntensityChange}
                            aria-label=${t('shareImageBlurAmount')}
                          ></md-slider>
                        </div>
                      </div>
                      <div class="item">
                        <div class="intensity-label">${t('shareImageCoverOpacity')}</div>
                        <div class="control">
                          <md-slider
                            min="0"
                            max="100"
                            step="1"
                            .value=${Math.round(this.cardOpacity * 100)}
                            @input=${this.onCoverOpacityChange}
                            aria-label=${t('shareImageCoverOpacity')}
                          ></md-slider>
                        </div>
                      </div>
                    `
                  : ''}
              </div>
            </div>

            <div class="group">
              <div class="group-title">${t('shareImageSectionPreview')}</div>
              <div class="card">
                ${ev
                  ? html`<div class="preview-wrap">
                      <div class="preview ${this.dark ? 'dark' : 'light'}">
                        <canvas
                          id="preview"
                          class="preview-canvas"
                          width=${W}
                          height=${H}
                          aria-label=${t('shareImagePreview')}
                        ></canvas>
                      </div>
                    </div>`
                  : html`<div class="hint">${t('shareImageSelectEventHint')}</div>`}
              </div>
            </div>

            <div class="save-bar" ?disabled=${!ev || this.saving || this.copying}>
              <div class="bar-actions">
                <md-filled-button @click=${this.onSave} ?disabled=${!ev || this.saving}>
                  <span slot="icon" style="display:inline-flex">${icon('download', 18)}</span>
                  ${this.saving ? t('shareImageGenerating') : t('actionShareImage')}
                </md-filled-button>
                <md-outlined-button @click=${this.onCopy} ?disabled=${!ev || this.copying}>
                  <span slot="icon" style="display:inline-flex">${icon('contentCopy', 18)}</span>
                  ${t('actionCopyImage')}
                </md-outlined-button>
              </div>
            </div>
          `}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'share-image-page': ShareImagePage;
  }
}
