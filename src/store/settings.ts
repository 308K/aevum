/**
 * 全局设置存储（localStorage 持久化 + 订阅通知）
 */
import { DEFAULT_SETTINGS, type AevumSettings } from '../types.js';
import { sanitizeSettings } from '../utils/schema.js';
import { safePersist } from '../utils/storage.js';

const STORAGE_KEY = 'aevum.settings.v1';

/** 预设主题色（快捷取色板，与 UI 共享，保证单一来源） */
export const PRESET_SEED_COLORS = [
  '#6750A4', '#006A6A', '#8E4956', '#4C662B',
  '#3B608F', '#9A4522', '#5B5791', '#7D5260',
];

type Listener = (settings: AevumSettings) => void;

let settings: AevumSettings = load();
const listeners = new Set<Listener>();

function load(): AevumSettings {
  const navLocale = (navigator.language || 'zh-CN');
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const merged = sanitizeSettings(JSON.parse(raw), navLocale);
      // 迁移：当前活动色若既非预设、也不在自定义列表中，收进自定义列表避免「孤儿色」
      const active = merged.seedColor.toLowerCase();
      const inPreset = PRESET_SEED_COLORS.map((c) => c.toLowerCase()).includes(active);
      const inCustom = merged.customThemes.some((c) => c.color.toLowerCase() === active);
      if (!inPreset && !inCustom) {
        merged.customThemes = [
          { id: `theme_${Date.now().toString(36)}`, name: '', color: merged.seedColor },
          ...merged.customThemes,
        ];
      }
      return merged;
    }
  } catch {
    /* 忽略损坏数据，回退默认 */
  }
  return sanitizeSettings(undefined, navLocale);
}

function persist(): boolean {
  return safePersist(STORAGE_KEY, JSON.stringify(settings));
}

export function getSettings(): AevumSettings {
  return settings;
}

export function updateSettings(patch: Partial<AevumSettings>): boolean {
  const before = settings;
  settings = { ...settings, ...patch };
  if (!persist()) {
    settings = before;
    return false;
  }
  listeners.forEach((fn) => fn(settings));
  return true;
}

export function onSettingsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 仅供测试：重置内存缓存使其重新从 localStorage 加载 */
export function __resetForTesting(): void {
  settings = load();
}
