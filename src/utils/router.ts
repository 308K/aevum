/**
 * 路由与导航工具：保留 #/ 哈希 URL，渐进增强 Navigation API + View Transitions API
 * - 支持 window.navigation 的浏览器（Baseline 2026）：拦截导航、精确判定前进/返回方向、清理返回栈、支持弹窗返回手势
 * - 旧浏览器：无缝回退到 hashchange + location.hash，零第三方依赖
 */

export type Route = 'home' | 'edit' | 'settings' | 'share-image';
export type NavDirection = 'forward' | 'back' | 'none';

/**
 * 轻量化 Navigation API 局部类型声明：
 * 兼容 TypeScript 5.7（lib.dom.d.ts 尚未内置），且不污染全局 Window/Document，
 * 升级至 TypeScript 6.0+ 后也不会与内置 lib.dom.d.ts 产生声明冲突。
 */
export interface NavHistoryEntry {
  readonly url: string | null;
  readonly key: string;
  readonly id: string;
  readonly index: number;
  readonly sameDocument: boolean;
  getState(): unknown;
}

export interface NavDestination {
  readonly url: string;
  readonly key: string;
  readonly id: string;
  readonly index: number;
  readonly sameDocument: boolean;
  getState(): unknown;
}

export interface NavInterceptOptions {
  handler?: () => Promise<void>;
  focusReset?: 'after-transition' | 'manual';
  scroll?: 'after-transition' | 'manual';
}

export interface NavEvent extends Event {
  readonly navigationType: 'push' | 'replace' | 'reload' | 'traverse';
  readonly destination: NavDestination;
  readonly canIntercept: boolean;
  readonly userInitiated: boolean;
  readonly hashChange: boolean;
  readonly signal: AbortSignal;
  readonly downloadRequest: string | null;
  readonly formData: FormData | null;
  readonly info: unknown;
  readonly hasUAVisualTransition?: boolean;
  intercept(options?: NavInterceptOptions): void;
}

export interface NavApi extends EventTarget {
  readonly currentEntry: NavHistoryEntry | null;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  entries(): NavHistoryEntry[];
  navigate(
    url: string,
    options?: { state?: unknown; info?: unknown; history?: 'auto' | 'push' | 'replace' },
  ): { committed: Promise<NavHistoryEntry>; finished: Promise<NavHistoryEntry> };
  back(options?: { info?: unknown }): {
    committed: Promise<NavHistoryEntry>;
    finished: Promise<NavHistoryEntry>;
  };
  addEventListener(
    type: 'navigate',
    listener: (ev: NavEvent) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: 'navigate',
    listener: (ev: NavEvent) => void,
    options?: boolean | EventListenerOptions,
  ): void;
}

export interface TypedViewTransition {
  readonly updateCallbackDone: Promise<void>;
  readonly ready: Promise<void>;
  readonly finished: Promise<void>;
}

const ROUTE_DEPTH: Record<Route, number> = {
  home: 0,
  edit: 1,
  settings: 1,
  'share-image': 1,
};

export function getNavigation(): NavApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { navigation?: NavApi }).navigation;
}

export function supportsTypedViewTransition(): boolean {
  if (typeof document === 'undefined' || typeof CSS === 'undefined') return false;
  return (
    typeof (document as Document & { startViewTransition?: unknown }).startViewTransition === 'function' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('selector(:active-view-transition-type(forward))')
  );
}

export function startTypedViewTransition(
  update: () => Promise<void> | void,
  types: string[],
): TypedViewTransition | null {
  if (!supportsTypedViewTransition()) return null;
  const doc = document as Document & {
    startViewTransition: (opts: {
      update: () => Promise<void> | void;
      types: string[];
    }) => TypedViewTransition;
  };
  return doc.startViewTransition({ update, types });
}

export function parseRoute(hash: string): Route {
  const path = (hash || '#/').split('?')[0];
  if (path.startsWith('#/edit')) return 'edit';
  if (path.startsWith('#/settings')) return 'settings';
  if (path.startsWith('#/share-image')) return 'share-image';
  return 'home';
}

export function resolveDirection(
  fromRoute: Route,
  toRoute: Route,
  navType?: string,
  fromIndex?: number,
  toIndex?: number,
): NavDirection {
  if (fromRoute === toRoute) return 'none';
  if (navType === 'traverse' && fromIndex != null && toIndex != null && fromIndex !== toIndex) {
    return toIndex < fromIndex ? 'back' : 'forward';
  }
  return ROUTE_DEPTH[toRoute] < ROUTE_DEPTH[fromRoute] ? 'back' : 'forward';
}

export function navigateTo(hash: string, opts?: { replace?: boolean }): void {
  const nav = getNavigation();
  if (nav) {
    nav.navigate(hash, { history: opts?.replace ? 'replace' : 'auto' });
    return;
  }
  if (opts?.replace) {
    location.replace(hash);
  } else {
    location.hash = hash;
  }
}

/**
 * 返回首页：
 * - replace 为 false 且上一条历史就是首页时，调用 navigation.back() 真返回，避免反复 push '#/' 污染返回栈
 * - 编辑保存后传 replace = true，直接用 '#/' 替换当前编辑页条目，避免侧滑再次回到已保存的表单
 */
export function goBackOrHome(replace = false): void {
  const nav = getNavigation();
  if (!nav) {
    if (replace) location.replace('#/');
    else location.hash = '#/';
    return;
  }
  if (!replace && nav.canGoBack) {
    const entries = nav.entries();
    const currentIndex = nav.currentEntry?.index ?? -1;
    const prev = currentIndex > 0 ? entries[currentIndex - 1] : undefined;
    if (prev?.url) {
      try {
        if (parseRoute(new URL(prev.url).hash) === 'home') {
          nav.back();
          return;
        }
      } catch {
        // 忽略非法 URL，回退到直接导航
      }
    }
  }
  nav.navigate('#/', { history: replace ? 'replace' : 'auto' });
}

/** 为弹层推入一条同 URL 历史条目，返回该条目 key；不支持 Navigation API 时返回 null */
export function pushModalHistory(modal: string, payload?: Record<string, unknown>): string | null {
  const nav = getNavigation();
  if (!nav) return null;
  nav.navigate(location.href, {
    history: 'push',
    state: { modal, ...payload },
    info: { modal: true },
  });
  return nav.currentEntry?.key ?? null;
}

/** 若当前历史条目仍为指定的弹层条目，则静默弹出；返回是否实际执行了弹出 */
export function popModalHistory(entryKey: string | null): boolean {
  if (!entryKey) return false;
  const nav = getNavigation();
  if (!nav || nav.currentEntry?.key !== entryKey || !nav.canGoBack) return false;
  nav.back({ info: { modal: true } });
  return true;
}

/** 判断指定弹层条目是否仍位于历史栈顶（用于直接 replace 跳转，避免先 back 再 push 的竞态） */
export function isCurrentHistoryEntry(entryKey: string | null): boolean {
  if (!entryKey) return false;
  const nav = getNavigation();
  return nav?.currentEntry?.key === entryKey;
}
