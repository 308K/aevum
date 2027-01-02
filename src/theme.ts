/**
 * 主题系统
 * - 基于 @material/material-color-utilities 的 DynamicScheme + MaterialDynamicColors
 *   从种子色动态生成完整现代 Material 3（含 Expressive 变体）色阶
 * - 亮色/暗色模式（跟随系统 / 手动）与配色风格（标准 / 鲜明 / 表现力）
 * - OKLCH 色彩空间渐变背景，避免 RGB 渐变「灰色死区」
 */
import {
  Hct,
  MaterialDynamicColors,
  SchemeExpressive,
  SchemeTonalSpot,
  SchemeVibrant,
  argbFromHex,
  hexFromArgb,
  type DynamicColor,
  type DynamicScheme,
} from '@material/material-color-utilities';
import type { AevumSettings, ColorSchemeStyle, ThemeMode } from './types.js';
import { applyAppIcon } from './utils/app-icon.js';

type Listener = (dark: boolean) => void;

const media =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
const listeners = new Set<Listener>();

/** 最近一次应用的设置（系统主题变化时按此重放） */
let lastSettings: AevumSettings | null = null;

/** 需要映射到 CSS 变量的 MaterialDynamicColors 令牌 */
const DYNAMIC_COLOR_TOKENS = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'primaryFixed', 'primaryFixedDim', 'onPrimaryFixed', 'onPrimaryFixedVariant',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'secondaryFixed', 'secondaryFixedDim', 'onSecondaryFixed', 'onSecondaryFixedVariant',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'tertiaryFixed', 'tertiaryFixedDim', 'onTertiaryFixed', 'onTertiaryFixedVariant',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'background', 'onBackground', 'surface', 'onSurface',
  'surfaceDim', 'surfaceBright',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'surfaceContainerHighest',
  'surfaceVariant', 'onSurfaceVariant', 'outline', 'outlineVariant',
  'shadow', 'scrim', 'inverseSurface', 'inverseOnSurface', 'inversePrimary',
  'surfaceTint',
] as const;

const DYNAMIC_COLORS = MaterialDynamicColors as unknown as Record<string, DynamicColor>;

function camelToKebab(s: string): string {
  return s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

/** 按配色风格构建现代 M3 DynamicScheme（contrastLevel=0） */
export function buildDynamicScheme(
  seed: string,
  dark: boolean,
  style: ColorSchemeStyle = 'tonalSpot'
): DynamicScheme {
  const source = Hct.fromInt(argbFromHex(seed));
  if (style === 'vibrant') return new SchemeVibrant(source, dark, 0);
  if (style === 'expressive') return new SchemeExpressive(source, dark, 0);
  return new SchemeTonalSpot(source, dark, 0);
}

export function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'light') return false;
  if (mode === 'dark') return true;
  return Boolean(media?.matches);
}

/** 应用主题：生成并注入 --md-sys-color-* 变量，返回实际生效的模式 */
export function applyTheme(s: AevumSettings): 'light' | 'dark' {
  lastSettings = s;
  const dark = resolveDark(s.themeMode);
  const style = s.colorScheme ?? 'tonalSpot';
  const scheme = buildDynamicScheme(s.seedColor, dark, style);
  const root = document.documentElement;
  const body = document.body;

  for (const token of DYNAMIC_COLOR_TOKENS) {
    const dc = DYNAMIC_COLORS[token];
    if (dc) {
      root.style.setProperty(`--md-sys-color-${camelToKebab(token)}`, hexFromArgb(dc.getArgb(scheme)));
    }
  }

  // 亮暗标记（供自定义组件样式使用）
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.colorScheme = dark ? 'dark' : 'light';

  // OKLCH 渐变背景（避免灰色死区，过渡平滑鲜艳）
  body.classList.toggle('gradient-bg', s.gradientBg);

  // 同步浏览器 UI 主题色
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', hexFromArgb(MaterialDynamicColors.surface.getArgb(scheme)));

  // 按当前主题色与风格自动生成并更新应用图标（favicon）
  applyAppIcon(s.seedColor, dark, style);

  listeners.forEach((fn) => fn(dark));
  return dark ? 'dark' : 'light';
}

export function onThemeChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * 给定种子色、亮暗与配色风格，返回完整 M3 配色映射（kebab 命名的 --md-sys-color-* 键）。
 * 供离屏渲染（分享图）等需要「独立派生一套配色」的场景使用，不依赖当前页面 DOM 主题。
 */
export function getSchemeColors(
  seed: string,
  dark: boolean,
  style: ColorSchemeStyle = 'tonalSpot'
): Record<string, string> {
  const scheme = buildDynamicScheme(seed, dark, style);
  const map: Record<string, string> = {};
  for (const token of DYNAMIC_COLOR_TOKENS) {
    const dc = DYNAMIC_COLORS[token];
    if (dc) map[camelToKebab(token)] = hexFromArgb(dc.getArgb(scheme));
  }
  return map;
}

/* 系统亮暗变化时，若当前为跟随系统则自动重放主题 */
media?.addEventListener('change', () => {
  if (lastSettings && lastSettings.themeMode === 'system') {
    applyTheme(lastSettings);
  }
});
