import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseRoute,
  resolveDirection,
  goBackOrHome,
  navigateTo,
  pushModalHistory,
  popModalHistory,
  isCurrentHistoryEntry,
} from '../src/utils/router.js';

function createMockNav(entries: Array<{ url: string; key: string }>, currentIndex: number) {
  const navEntries: NavigationHistoryEntry[] = entries.map(
    (e, index) =>
      ({
        url: e.url,
        key: e.key,
        id: `id-${index}`,
        index,
        sameDocument: true,
        getState: () => undefined,
      }) as unknown as NavigationHistoryEntry,
  );
  const back = vi.fn();
  const navigate = vi.fn((url: string, opts?: { history?: string }) => {
    const nextEntry = {
      url,
      key: `key-${navEntries.length}`,
      id: `id-${navEntries.length}`,
      index: opts?.history === 'replace' ? currentIndex : navEntries.length,
      sameDocument: true,
      getState: () => undefined,
    } as unknown as NavigationHistoryEntry;
    if (opts?.history === 'replace') {
      navEntries[currentIndex] = nextEntry;
    } else {
      navEntries.push(nextEntry);
      currentIndex = navEntries.length - 1;
    }
    return {
      committed: Promise.resolve(nextEntry),
      finished: Promise.resolve(nextEntry),
    };
  });

  const nav = {
    get currentEntry() {
      return navEntries[currentIndex] ?? null;
    },
    get canGoBack() {
      return currentIndex > 0;
    },
    get canGoForward() {
      return currentIndex < navEntries.length - 1;
    },
    entries: () => navEntries,
    navigate,
    back,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as Navigation;

  return { nav, back, navigate };
}

describe('parseRoute', () => {
  it('maps hash paths and queries to known routes', () => {
    expect(parseRoute('')).toBe('home');
    expect(parseRoute('#/')).toBe('home');
    expect(parseRoute('#/edit')).toBe('edit');
    expect(parseRoute('#/edit?id=evt-1')).toBe('edit');
    expect(parseRoute('#/settings')).toBe('settings');
    expect(parseRoute('#/share-image?id=evt-2')).toBe('share-image');
    expect(parseRoute('#/unknown')).toBe('home');
  });
});

describe('resolveDirection', () => {
  it('returns none when staying on the same route', () => {
    expect(resolveDirection('home', 'home', 'push', 0, 1)).toBe('none');
    expect(resolveDirection('edit', 'edit', 'traverse', 2, 1)).toBe('none');
  });

  it('uses entry index order for traverse navigations', () => {
    expect(resolveDirection('edit', 'home', 'traverse', 1, 0)).toBe('back');
    expect(resolveDirection('home', 'edit', 'traverse', 0, 1)).toBe('forward');
    expect(resolveDirection('settings', 'edit', 'traverse', 2, 1)).toBe('back');
  });

  it('falls back to route depth for push and replace navigations', () => {
    expect(resolveDirection('home', 'edit', 'push')).toBe('forward');
    expect(resolveDirection('home', 'settings', 'push')).toBe('forward');
    expect(resolveDirection('edit', 'home', 'replace')).toBe('back');
    expect(resolveDirection('share-image', 'home', 'push')).toBe('back');
    expect(resolveDirection('edit', 'share-image', 'push')).toBe('forward');
  });
});

describe('Navigation API helpers', () => {
  const origWindow = (globalThis as Record<string, unknown>).window;
  const origLocation = (globalThis as Record<string, unknown>).location;

  afterEach(() => {
    if (origWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = origWindow;
    if (origLocation === undefined) delete (globalThis as Record<string, unknown>).location;
    else (globalThis as Record<string, unknown>).location = origLocation;
    vi.restoreAllMocks();
  });

  it('goBackOrHome calls navigation.back() when previous entry is home', () => {
    const { nav, back, navigate } = createMockNav(
      [
        { url: 'https://aevum.kkn.moe/#/', key: 'k0' },
        { url: 'https://aevum.kkn.moe/#/edit', key: 'k1' },
      ],
      1,
    );
    (globalThis as Record<string, unknown>).window = { navigation: nav };

    goBackOrHome();
    expect(back).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('goBackOrHome(true) replaces current entry instead of going back', () => {
    const { nav, back, navigate } = createMockNav(
      [
        { url: 'https://aevum.kkn.moe/#/', key: 'k0' },
        { url: 'https://aevum.kkn.moe/#/edit', key: 'k1' },
      ],
      1,
    );
    (globalThis as Record<string, unknown>).window = { navigation: nav };

    goBackOrHome(true);
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('#/', { history: 'replace' });
  });

  it('navigateTo uses navigation.navigate with replace option', () => {
    const { nav, navigate } = createMockNav([{ url: 'https://aevum.kkn.moe/#/', key: 'k0' }], 0);
    (globalThis as Record<string, unknown>).window = { navigation: nav };

    navigateTo('#/edit?id=1', { replace: true });
    expect(navigate).toHaveBeenCalledWith('#/edit?id=1', { history: 'replace' });
  });

  it('pushes and pops modal history entry cleanly', () => {
    const { nav, back } = createMockNav([{ url: 'https://aevum.kkn.moe/#/', key: 'k0' }], 0);
    (globalThis as Record<string, unknown>).window = { navigation: nav };
    (globalThis as Record<string, unknown>).location = { href: 'https://aevum.kkn.moe/#/' };

    const key = pushModalHistory('event-detail', { eventId: 'evt-1' });
    expect(key).toBe('key-1');
    expect(isCurrentHistoryEntry(key)).toBe(true);
    expect(popModalHistory(key)).toBe(true);
    expect(back).toHaveBeenCalledWith({ info: { modal: true } });
  });
});
