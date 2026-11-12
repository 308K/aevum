import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isImeConfirmingEnter,
  hasOpenOverlayInPath,
  resolveEscapeAction,
  markOverlayOpen,
  markOverlayClosed,
  isOverlayOpenGlobally,
} from '../src/utils/keyboard.js';
import { isSafeBgImage, sanitizeBgImage, bgImageStyle } from '../src/utils/bg-image.js';
import { safePersist } from '../src/utils/storage.js';
import { shouldTickOnSerial } from '../src/tick.js';

describe('IME-safe enter', () => {
  it('recognizes composition and the Safari 229 fallback', () => {
    expect(isImeConfirmingEnter({ isComposing: true })).toBe(true);
    expect(isImeConfirmingEnter({ keyCode: 229 })).toBe(true);
    expect(isImeConfirmingEnter({ isComposing: false, keyCode: 13 })).toBe(false);
  });
});

describe('Escape overlay detection across shadow roots', () => {
  it('only treats an md-dialog with open as an overlay', () => {
    const open = { tagName: 'MD-DIALOG', hasAttribute: (n: string) => n === 'open' };
    const closed = { tagName: 'md-dialog', hasAttribute: () => false };
    expect(hasOpenOverlayInPath([open])).toBe(true);
    expect(hasOpenOverlayInPath([closed])).toBe(false);
  });

  it('recognizes native dialog, role=dialog and overlay-open hosts', () => {
    expect(hasOpenOverlayInPath([{ tagName: 'DIALOG' }])).toBe(true);
    expect(
      hasOpenOverlayInPath([{ getAttribute: (n: string) => (n === 'role' ? 'dialog' : null) }])
    ).toBe(true);
    expect(hasOpenOverlayInPath([{ hasAttribute: (n: string) => n === 'overlay-open' }])).toBe(true);
    expect(hasOpenOverlayInPath([{}])).toBe(false);
    expect(hasOpenOverlayInPath([])).toBe(false);
  });
});

describe('Escape action ladder', () => {
  it('delegates when handled by a component or when an overlay is open', () => {
    expect(
      resolveEscapeAction({ defaultPrevented: true, overlayOpen: false, isTextField: false, isHome: false })
    ).toBe('delegate');
    expect(
      resolveEscapeAction({ defaultPrevented: false, overlayOpen: true, isTextField: false, isHome: false })
    ).toBe('delegate');
  });

  it('blurs text fields and only navigates home from subpages', () => {
    expect(
      resolveEscapeAction({ defaultPrevented: false, overlayOpen: false, isTextField: true, isHome: false })
    ).toBe('blur');
    expect(
      resolveEscapeAction({ defaultPrevented: false, overlayOpen: false, isTextField: false, isHome: false })
    ).toBe('goHome');
    expect(
      resolveEscapeAction({ defaultPrevented: false, overlayOpen: false, isTextField: false, isHome: true })
    ).toBe('none');
  });
});

describe('background image whitelist', () => {
  const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const injection = "data:image/png;base64,AAAA');background:url(https://example.invalid/x);--a:('";

  it('accepts only base64 bitmap data URLs', () => {
    expect(isSafeBgImage(jpeg)).toBe(true);
    expect(isSafeBgImage('data:image/png;base64,AAAA')).toBe(true);
    expect(isSafeBgImage('data:image/svg+xml,<svg/>')).toBe(false);
    expect(isSafeBgImage('https://example.invalid/a.png')).toBe(false);
    expect(isSafeBgImage(undefined)).toBe(false);
  });

  it('rejects CSS injection payloads end to end', () => {
    expect(isSafeBgImage(injection)).toBe(false);
    expect(sanitizeBgImage(injection)).toBeUndefined();
    expect(bgImageStyle(injection)).toBe('');
    expect(bgImageStyle(jpeg)).toBe(`background-image:url("${jpeg}")`);
    expect(bgImageStyle(jpeg)).not.toContain('example.invalid');
    expect(bgImageStyle(jpeg)).not.toContain("');");
  });
});

describe('quota-safe persistence', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns false when localStorage refuses the write', () => {
    const spy = vi
      .spyOn(globalThis.localStorage, 'setItem')
      .mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(safePersist('aevum.test.v1', 'value')).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('returns true on a successful write', () => {
    expect(safePersist('aevum.test.v1', 'value')).toBe(true);
    expect(globalThis.localStorage.getItem('aevum.test.v1')).toBe('value');
  });
});

describe('tick serial throttling', () => {
  it('fires on the first tick and only when the logical day changes', () => {
    expect(shouldTickOnSerial(undefined, 7)).toBe(true);
    expect(shouldTickOnSerial(7, 7)).toBe(false);
    expect(shouldTickOnSerial(7, 8)).toBe(true);
  });
});

describe('global overlay marker', () => {
  it('tracks nested overlays and returns to closed', () => {
    expect(isOverlayOpenGlobally()).toBe(false);
    markOverlayOpen();
    markOverlayOpen();
    expect(isOverlayOpenGlobally()).toBe(true);
    markOverlayClosed();
    expect(isOverlayOpenGlobally()).toBe(true);
    markOverlayClosed();
    expect(isOverlayOpenGlobally()).toBe(false);
    markOverlayClosed();
    expect(isOverlayOpenGlobally()).toBe(false);
  });
});
