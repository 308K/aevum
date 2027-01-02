/**
 * 应用外壳：Top App Bar + 哈希路由 + FAB + Snackbar
 * 主题与语言由入口初始化，外壳订阅实际生效的模式
 */
import { LitElement, html, css, type PropertyValues } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import '@material/web/fab/fab.js';
import '@material/web/button/filled-button.js';
import '@material/web/iconbutton/icon-button.js';
import { getSettings, updateSettings } from './store/settings.js';
import { onThemeChange, resolveDark } from './theme.js';
import { onLocaleChange, t } from './i18n.js';
import { icon } from './icons.js';
import { isInstallable, onInstallAvailable, promptInstall } from './install.js';
import { applyUpdate, getUpdateState, onUpdateState } from './update.js';
import { toast, toastError } from './components/app-snackbar.js';
import {
  hasOpenOverlayInPath,
  resolveEscapeAction,
  isOverlayOpenGlobally,
} from './utils/keyboard.js';
import { STORAGE_ERROR_EVENT } from './utils/storage.js';
import {
  getNavigation,
  goBackOrHome,
  navigateTo,
  parseRoute,
  resolveDirection,
  startTypedViewTransition,
  type Route,
} from './utils/router.js';

/* 首屏页面立即加载（主页是初始视图） */
import './pages/home-page.js';
import './components/app-snackbar.js';

/* 非首屏页面按路由懒加载；加载状态独立跟踪，失败后可重试 */
type PageLoadStatus = 'loading' | 'ready' | 'error';
const _pageLoaders: Record<Exclude<Route, 'home'>, () => Promise<unknown>> = {
  edit: () => import('./pages/edit-page.js'),
  settings: () => import('./pages/settings-page.js'),
  'share-image': () => import('./pages/share-image-page.js'),
};
const _pageStatus = new Map<Exclude<Route, 'home'>, PageLoadStatus>();
const _pagePromises = new Map<Exclude<Route, 'home'>, Promise<void>>();

@customElement('aevum-app')
export class AevumApp extends LitElement {
  static styles = css`
    :host {
      display: block;
      min-height: 100vh;
      text-autospace: normal;
    }
    .topbar {
      view-transition-name: app-topbar;
      position: sticky;
      top: 0;
      z-index: 10;
      padding: calc(10px + env(safe-area-inset-top, 0px)) 16px 10px;
      background: color-mix(in oklch, var(--md-sys-color-surface) 82%, transparent);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
    }
    .topbar-inner {
      max-width: var(--app-max-width, 720px);
      margin: 0 auto;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .topbar .title {
      flex: 1;
      min-width: 0;
    }
    .topbar h1 {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 600;
      color: var(--md-sys-color-on-surface);
      letter-spacing: 0.02em;
    }
    .topbar .subtitle {
      font-size: 0.72rem;
      color: var(--md-sys-color-on-surface-variant);
      margin-top: 1px;
    }
    .topbar md-icon-button {
      color: var(--md-sys-color-on-surface-variant);
      border-radius: 50%;
    }
    /* 键盘聚焦时显示高对比度聚焦环（焦点落在组件内部 button 上，需 :has 匹配） */
    .topbar md-icon-button:has(:focus-visible) {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 2px;
    }
    .fab md-fab:has(:focus-visible) {
      outline: 2px solid var(--md-sys-color-primary);
      outline-offset: 3px;
    }
    .update-banner md-icon-button:has(:focus-visible),
    .update-banner md-filled-button:has(:focus-visible) {
      outline: 2px solid var(--md-sys-color-tertiary);
      outline-offset: 2px;
    }
    .install-banner {
      display: flex;
      align-items: center;
      gap: 14px;
      margin: 4px 0 12px;
      padding: 16px 20px;
      border-radius: var(--md-sys-shape-corner-extra-large);
      background: var(--md-sys-color-primary-container);
    }
    .install-banner .install-icon {
      flex: none;
      display: inline-flex;
      color: var(--md-sys-color-on-primary-container);
    }
    .install-banner .install-text {
      flex: 1;
      min-width: 0;
    }
    .install-banner .install-title {
      font-size: 0.95rem;
      font-weight: 600;
      color: var(--md-sys-color-on-primary-container);
    }
    .install-banner .install-sub {
      font-size: 0.78rem;
      line-height: 1.45;
      color: var(--md-sys-color-on-primary-container);
      opacity: 0.85;
      margin-top: 2px;
    }
    .install-banner .install-btn {
      flex: none;
    }
    .install-banner .install-close {
      flex: none;
      color: var(--md-sys-color-on-primary-container);
    }
    /* 更新提示横幅：使用 tertiary 容器色与安装横幅区分 */
    .update-banner {
      display: flex;
      align-items: center;
      gap: 14px;
      margin: 4px 0 12px;
      padding: 16px 20px;
      border-radius: var(--md-sys-shape-corner-extra-large);
      background: var(--md-sys-color-tertiary-container);
    }
    .update-banner .update-icon {
      flex: none;
      display: inline-flex;
      color: var(--md-sys-color-on-tertiary-container);
    }
    .update-banner .update-text {
      flex: 1;
      min-width: 0;
    }
    .update-banner .update-title {
      font-size: 0.95rem;
      font-weight: 600;
      color: var(--md-sys-color-on-tertiary-container);
    }
    .update-banner .update-sub {
      font-size: 0.78rem;
      line-height: 1.45;
      color: var(--md-sys-color-on-tertiary-container);
      opacity: 0.85;
      margin-top: 2px;
    }
    .update-banner .update-btn {
      flex: none;
      --md-filled-button-container-color: var(--md-sys-color-tertiary);
      --md-filled-button-label-text-color: var(--md-sys-color-on-tertiary);
    }
    .update-banner .update-close {
      flex: none;
      color: var(--md-sys-color-on-tertiary-container);
    }
    @media (max-width: 480px) {
      .install-banner,
      .update-banner {
        flex-wrap: wrap;
      }
      .install-banner .install-btn,
      .update-banner .update-btn {
        margin-left: auto;
      }
    }
    main {
      max-width: var(--app-max-width, 720px);
      margin: 0 auto;
      padding: 12px 16px 120px;
    }
    .fab {
      view-transition-name: app-fab;
      position: fixed;
      right: max(20px, calc(50vw - var(--app-max-width, 720px) / 2 + 20px));
      bottom: var(--app-fab-bottom, 24px);
      z-index: 20;
      --md-fab-container-width: 60px;
      --md-fab-container-height: 60px;
      --md-fab-container-shape: var(--md-sys-shape-corner-large-increased, 20px);
      --md-fab-primary-container-color: var(--md-sys-color-primary);
      --md-fab-primary-icon-color: var(--md-sys-color-on-primary);
      --md-fab-primary-hover-icon-color: var(--md-sys-color-on-primary);
      --md-fab-primary-focus-icon-color: var(--md-sys-color-on-primary);
      --md-fab-primary-pressed-icon-color: var(--md-sys-color-on-primary);
      --md-fab-primary-hover-state-layer-color: var(--md-sys-color-on-primary);
      --md-fab-primary-pressed-state-layer-color: var(--md-sys-color-on-primary);
    }
    @media (prefers-reduced-motion: no-preference) {
      .fab {
        transition: transform var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter));
      }
      .fab:active {
        transform: scale(0.94);
      }
    }
    .fab .fab-icon {
      display: inline-flex;
    }
    .page {
      view-transition-name: app-page;
    }
    @supports not (view-transition-name: none) {
      .page {
        animation: fade-in 0.22s ease;
      }
    }
    @keyframes fade-in {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .page {
        animation: none;
      }
    }
    .page-loading {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 48px;
      color: var(--md-sys-color-on-surface-variant);
      font-size: 0.9rem;
    }
    .route-error {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 72px 24px;
      text-align: center;
      color: var(--md-sys-color-on-surface-variant);
    }
    .route-error .error-icon {
      color: var(--md-sys-color-error);
    }
    .route-error .error-title {
      font-size: 1rem;
      font-weight: 600;
      color: var(--md-sys-color-on-surface);
    }
    .route-error .error-hint {
      font-size: 0.85rem;
      margin-bottom: 8px;
    }
  `;

  @state() private route: Route = 'home';
  @state() private themeMode: 'light' | 'dark' = 'light';
  @state() private installAvailable = isInstallable();
  @state() private installDismissed = false;
  @state() private updateStatus = getUpdateState().status;
  @state() private updateDismissed = false;
  @state() private routeLoading: Route | null = null;
  @state() private routeError: Route | null = null;

  private unsubTheme?: () => void;
  private unsubLocale?: () => void;
  private unsubInstall?: () => void;
  private unsubUpdate?: () => void;

  /**
   * 应用级 Esc 分级返回（冒泡阶段，让组件/浏览器先处理该键）：
   * 1. 事件已被组件处理（md-select 菜单等会 preventDefault）→ 放行
   * 2. composedPath 中存在打开的弹层 → 放行（原生 <dialog>/popover 自带取消流程）
   * 3. 焦点在文本输入类元素 → 仅失焦，不改路由（避免误退页面丢表单）
   * 4. 非主页路由 → 返回主页
   *
   * 注意：弹层可能位于任意 shadow root 内，querySelector 无法穿透；
   * 必须用 composedPath 检查，否则设置页的确认弹窗按 Esc 会误退回首页。
   */
  private onGlobalKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    const target = e.target as HTMLElement | null;
    const composed: HTMLElement | null =
      target instanceof HTMLElement && target.shadowRoot
        ? (target.shadowRoot.activeElement as HTMLElement | null) ?? target
        : target;
    const tag = composed?.tagName?.toLowerCase();
    const action = resolveEscapeAction({
      defaultPrevented: e.defaultPrevented,
      overlayOpen: hasOpenOverlayInPath(e.composedPath?.() ?? []) || isOverlayOpenGlobally(),
      isTextField:
        tag === 'input' || tag === 'textarea' || tag === 'select' || composed?.isContentEditable === true,
      isHome: this.route === 'home',
    });
    if (action === 'blur') {
      e.preventDefault();
      composed?.blur();
    } else if (action === 'goHome') {
      e.preventDefault();
      this.goHome();
    }
  };

  connectedCallback() {
    super.connectedCallback();
    this.themeMode = resolveDark(getSettings().themeMode) ? 'dark' : 'light';
    this.unsubTheme = onThemeChange(dark => { this.themeMode = dark ? 'dark' : 'light'; });
    this.unsubLocale = onLocaleChange(() => this.requestUpdate());
    this.unsubInstall = onInstallAvailable(() => {
      this.installAvailable = isInstallable();
      this.requestUpdate();
    });
    this.unsubUpdate = onUpdateState((next) => {
      this.updateStatus = next.status;
    });
    const nav = getNavigation();
    if (nav) {
      nav.addEventListener('navigate', this.onNavigate);
    } else {
      window.addEventListener('hashchange', this.onHashChange);
    }
    // 冒泡阶段：组件/浏览器先处理 Esc，本层只兜底「无人处理」的情况
    window.addEventListener('keydown', this.onGlobalKeydown);
    window.addEventListener(STORAGE_ERROR_EVENT, this.onStorageError);
    this.syncRouteFromHash(location.hash);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.unsubTheme?.();
    this.unsubLocale?.();
    this.unsubInstall?.();
    this.unsubUpdate?.();
    const nav = getNavigation();
    if (nav) {
      nav.removeEventListener('navigate', this.onNavigate);
    } else {
      window.removeEventListener('hashchange', this.onHashChange);
    }
    window.removeEventListener('keydown', this.onGlobalKeydown);
    window.removeEventListener(STORAGE_ERROR_EVENT, this.onStorageError);
  }

  /** 写入配额溢出：store 已回滚内存，这里统一告知用户 */
  private onStorageError = () => {
    toastError(t('toastStorageFull'));
  };

  /** 路由/语言变化后同步浏览器标题，让历史记录与读屏能区分页面 */
  protected updated(changed: PropertyValues) {
    super.updated(changed);
    document.title =
      this.route === 'home'
        ? t('titleHome')
        : t('titlePage', { page: this.pageTitle, app: t('appName') });
  }

  private syncRouteFromHash(hash: string) {
    this.route = parseRoute(hash);
    if (this.route === 'home') {
      this.routeLoading = null;
      this.routeError = null;
    } else {
      const status = _pageStatus.get(this.route);
      this.routeLoading = status === 'loading' ? this.route : null;
      this.routeError = status === 'error' ? this.route : null;
      void this.loadRoutePage(this.route);
    }
    // 路由切换时重建编辑页（保证表单按 id 重新初始化）
    this.requestUpdate();
  }

  private onHashChange = () => {
    this.syncRouteFromHash(location.hash);
  };

  /**
   * Navigation API 拦截器：
   * - 同路由且为弹层历史条目（info.modal）时静默拦截，不触发页面转场或重绘
   * - 跨路由时先预热懒加载 chunk，再按方向启动 Material 3 Shared X-Axis View Transition
   * - 系统边缘侧滑自带动画（hasUAVisualTransition）或用户偏好减弱动效时跳过自定义转场
   */
  private onNavigate = (e: NavigateEvent) => {
    if (!e.canIntercept || e.downloadRequest !== null || e.formData !== null) return;
    let nextUrl: URL;
    try {
      nextUrl = new URL(e.destination.url);
    } catch {
      return;
    }
    if (
      nextUrl.origin !== location.origin ||
      nextUrl.pathname !== location.pathname ||
      nextUrl.search !== location.search
    ) {
      return;
    }

    const prevRoute = this.route;
    const nextRoute = parseRoute(nextUrl.hash);
    const info = e.info as { modal?: boolean } | null | undefined;

    // 弹层同页历史条目（如 event-detail 打开/关闭）：静默提交，避免触发页面重渲染或转场
    if (prevRoute === nextRoute && (info?.modal || nextUrl.hash === location.hash)) {
      e.intercept();
      return;
    }

    const nav = getNavigation();
    const dir = resolveDirection(
      prevRoute,
      nextRoute,
      e.navigationType,
      nav?.currentEntry?.index,
      e.destination.index,
    );

    e.intercept({
      handler: async () => {
        if (nextRoute !== 'home') {
          await this.loadRoutePage(nextRoute);
        }
        if (e.signal.aborted) return;

        const commit = async () => {
          this.syncRouteFromHash(nextUrl.hash);
          await this.updateComplete;
        };

        const reduced =
          typeof matchMedia === 'function' &&
          matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (e.hasUAVisualTransition || reduced || dir === 'none') {
          await commit();
          return;
        }

        const vt = startTypedViewTransition(commit, [dir]);
        if (vt) {
          try {
            await vt.updateCallbackDone;
          } catch {
            // 连续快速跳转导致前一次转场被中断时静默忽略
          }
        } else {
          await commit();
        }
      },
    });
  };

  /** 懒加载非首屏页面组件；成功前不标记 ready，失败保留可重试状态 */
  private loadRoutePage(route: Exclude<Route, 'home'>): Promise<void> {
    const status = _pageStatus.get(route);
    if (status === 'ready') return Promise.resolve();
    const inflight = _pagePromises.get(route);
    if (inflight) return inflight;
    const loader = _pageLoaders[route];
    if (!loader) return Promise.resolve();
    _pageStatus.set(route, 'loading');
    if (this.route === route) this.routeLoading = route;
    const p = loader()
      .then(() => {
        _pageStatus.set(route, 'ready');
        if (this.route === route) {
          this.routeLoading = null;
          this.routeError = null;
        }
        this.requestUpdate();
      })
      .catch((err) => {
        console.error('[Aevum] Route chunk failed to load:', err);
        _pageStatus.set(route, 'error');
        if (this.route === route) {
          this.routeLoading = null;
          this.routeError = route;
        }
        this.requestUpdate();
      })
      .finally(() => {
        _pagePromises.delete(route);
      });
    _pagePromises.set(route, p);
    return p;
  }

  private retryRouteLoad() {
    // 动态模块首次加载失败后，浏览器会缓存同 URL 的 rejected module；
    // 再次 import() 不会重新发请求，刷新当前 hash 路由才能可靠重取 chunk。
    location.reload();
  }

  private goHome() {
    goBackOrHome();
  }

  private goSettings() {
    navigateTo('#/settings');
  }

  private goShareImage() {
    navigateTo('#/share-image');
  }

  private goEdit() {
    navigateTo('#/edit');
  }

  private toggleTheme() {
    // 手动切换亮/暗：基于当前生效模式取反，并脱离“跟随系统”
    const next = this.themeMode === 'dark' ? 'light' : 'dark';
    updateSettings({ themeMode: next });
  }

  private async onInstallClick() {
    const outcome = await promptInstall();
    if (outcome === 'installed') toast(t('toastInstalled'));
    else if (outcome === 'dismissed') toast(t('toastInstallCancelled'));
    else toast(t('installManualHint'));
  }

  private onApplyUpdate() {
    toast(t('toastUpdating'));
    void applyUpdate();
  }

  private get pageTitle(): string {
    if (this.route === 'settings') return t('pageSettingsTitle');
    if (this.route === 'share-image') return t('pageShareImageTitle');
    if (this.route === 'edit') {
      const params = new URLSearchParams(location.hash.split('?')[1] ?? '');
      return params.get('id') ? t('pageEditTitleEdit') : t('pageEditTitleNew');
    }
    return t('appName');
  }

  private renderRouteContent() {
    if (this.route === 'home') return html`<home-page></home-page>`;
    const route = this.route;
    const status = _pageStatus.get(route);
    if (status === 'ready') {
      if (route === 'edit') return html`<edit-page></edit-page>`;
      if (route === 'settings') return html`<settings-page></settings-page>`;
      return html`<share-image-page></share-image-page>`;
    }
    if (status !== 'error') {
      return html`<div class="page-loading" role="status">${t('routeLoading')}</div>`;
    }
    return html`<div class="route-error" role="alert">
      <span class="error-icon">${icon('systemUpdate', 32)}</span>
      <div class="error-title">${t('routeLoadFailed')}</div>
      <div class="error-hint">${t('routeLoadFailedHint')}</div>
      <md-filled-button @click=${this.retryRouteLoad}>
        <span slot="icon" style="display:inline-flex">${icon('refresh', 18)}</span>${t('actionRetry')}
      </md-filled-button>
    </div>`;
  }

  render() {
    const isHome = this.route === 'home';
    return html`
      <header class="topbar">
        <div class="topbar-inner">
          ${!isHome
            ? html`<md-icon-button @click=${this.goHome} aria-label=${t('actionBack')}>${icon('back')}</md-icon-button>`
            : null}
          <div class="title">
            <h1>${this.pageTitle}</h1>
            ${isHome ? html`<div class="subtitle">${t('appSubtitle')}</div>` : null}
          </div>
          <md-icon-button @click=${this.toggleTheme} aria-label=${t('settingsThemeMode')}>
            ${icon(this.themeMode === 'dark' ? 'lightMode' : 'darkMode')}
          </md-icon-button>
          ${isHome
            ? html`<md-icon-button @click=${this.goShareImage} aria-label=${t('navShareImage')}>${icon('image')}</md-icon-button>`
            : null}
          ${isHome
            ? html`<md-icon-button @click=${this.goSettings} aria-label=${t('navSettings')}>${icon('settings')}</md-icon-button>`
            : null}
        </div>
      </header>

      <main>
        ${this.updateStatus === 'available' && !this.updateDismissed
          ? html`<div class="update-banner" role="region" aria-label=${t('updateBannerTitle')}>
              <span class="update-icon">${icon('systemUpdate', 24)}</span>
              <div class="update-text">
                <div class="update-title">${t('updateBannerTitle')}</div>
                <div class="update-sub">${t('updateBannerHint')}</div>
              </div>
              <md-filled-button class="update-btn" @click=${this.onApplyUpdate}>
                <span slot="icon" style="display:inline-flex">${icon('refresh', 18)}</span>${t('updateNow')}
              </md-filled-button>
              <md-icon-button
                class="update-close"
                @click=${() => (this.updateDismissed = true)}
                aria-label=${t('actionLater')}
              >
                ${icon('close', 20)}
              </md-icon-button>
            </div>`
          : null}
        ${this.route === 'home' && this.installAvailable && !this.installDismissed
          ? html`<div class="install-banner" role="region" aria-label=${t('installToHome')}>
              <span class="install-icon">${icon('download', 24)}</span>
              <div class="install-text">
                <div class="install-title">${t('installToHome')}</div>
                <div class="install-sub">${t('installHint')}</div>
              </div>
              <md-filled-button class="install-btn" @click=${this.onInstallClick}>
                <span slot="icon" style="display:inline-flex">${icon('download', 18)}</span>${t('installNow')}
              </md-filled-button>
              <md-icon-button class="install-close" @click=${() => (this.installDismissed = true)} aria-label=${t('actionClose')}>
                ${icon('close', 20)}
              </md-icon-button>
            </div>`
          : null}
        <div class="page" key=${this.route + location.hash}>
          ${this.renderRouteContent()}
        </div>
      </main>

      ${isHome
        ? html`<md-fab class="fab" variant="primary" aria-label=${t('actionAdd')} @click=${this.goEdit}>
            <span class="fab-icon" slot="icon">${icon('add')}</span>
          </md-fab>`
        : null}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'aevum-app': AevumApp;
  }
}
