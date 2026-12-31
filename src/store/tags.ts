/**
 * 全局标签（分类）库：设置页统一管理，事件以 id 引用
 * 支持新增 / 删除 / 重命名 / 改色，并负责旧数据的标签迁移
 * 写入失败（配额溢出）时回滚内存并广播错误
 */
import type { AevumEvent, TagDef } from '../types.js';
import { PRESET_TAGS } from '../types.js';
import { t } from '../i18n.js';
import type { LocaleDict } from '../locales/zh-CN.js';
import { safePersist } from '../utils/storage.js';
import { isValidHexColor, sanitizeTagDefs } from '../utils/schema.js';

export type { TagDef } from '../types.js';

const STORAGE_KEY = 'aevum.tags.v1';

type Listener = (tags: TagDef[]) => void;

function load(): TagDef[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return sanitizeTagDefs(parsed);
    }
  } catch {
    /* 忽略损坏数据 */
  }
  // 首次运行：用内置预设作为初始标签库
  return PRESET_TAGS.map((p) => ({
    id: `preset_${p.key}`,
    label: p.key,
    color: p.color,
    preset: true,
  }));
}

let tags: TagDef[] = load();
const listeners = new Set<Listener>();

function persist(): boolean {
  return safePersist(STORAGE_KEY, JSON.stringify(tags));
}

/** 先落盘再通知；失败则回滚内存 */
function commit(next: TagDef[]): boolean {
  const before = tags;
  tags = next;
  if (!persist()) {
    tags = before;
    return false;
  }
  listeners.forEach((fn) => fn(tags));
  return true;
}

// 浏览器可能禁止读取存储，交由入口统一显示可恢复的启动错误。
try {
  if (localStorage.getItem(STORAGE_KEY) === null) persist();
} catch {
  // 读取失败时不要用预设值覆盖用户标签。
}

export function getTags(): TagDef[] {
  return tags;
}

export function getTag(id: string): TagDef | undefined {
  return tags.find((tg) => tg.id === id);
}

function newId(): string {
  return `tag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function addTag(label: string, color: string): TagDef {
  const def: TagDef = { id: newId(), label: label.trim().slice(0, 24), color };
  commit([...tags, def]);
  return def;
}

export function updateTag(id: string, patch: { label?: string; color?: string }): void {
  let changed = false;
  const next = tags.map((tg) => {
    if (tg.id !== id) return tg;
    changed = true;
    return {
      ...tg,
      ...patch,
      label: patch.label !== undefined ? patch.label.trim().slice(0, 24) : tg.label,
    };
  });
  if (changed) commit(next);
}

export function deleteTag(id: string): void {
  const before = tags.length;
  const next = tags.filter((tg) => tg.id !== id);
  if (next.length !== before) commit(next);
}

/** 整体替换（用于备份导入）；返回是否已成功落盘 */
export function replaceTags(list: TagDef[]): boolean {
  return commit([...list]);
}

export function onTagsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 仅供测试：重置内存缓存使其重新从 localStorage 加载 */
export function __resetForTesting(): void {
  tags = load();
}

/** 显示名：内置标签存 i18n key，统一用 t() 解析；普通字符串原样返回 */
export function tagDisplay(tag: TagDef): string {
  return t(tag.label as keyof LocaleDict);
}

/** 把事件携带的标签（旧格式对象 / 新格式 id）归一化为 id 列表。
 *  legacyTagId 由备份解析器提供，可在不产生 store 写入的情况下为旧格式分配最终 id；
 *  缺省用于 localStorage 加载，同名旧标签会即时合并进当前标签库。 */
export function normalizeEventTags(rawTags: unknown, legacyTagId?: (label: string, color: string) => string): string[] {
  if (!Array.isArray(rawTags)) return [];
  const out: string[] = [];
  for (const item of rawTags) {
    let id: string | undefined;
    if (typeof item === 'string') {
      // 新格式：直接作为 id 保留（不存在的 id 在展示时丢弃）
      id = item;
    } else if (item && typeof item === 'object' && typeof (item as { label?: unknown }).label === 'string') {
      // 旧格式：{label,color}；非法颜色回退默认色，避免把外部字符串拼进 style
      const color = isValidHexColor((item as { color?: unknown }).color)
        ? ((item as { color: string }).color)
        : '#5B5791';
      const label = String((item as { label: string }).label);
      id = legacyTagId ? legacyTagId(label, color) : ensureTag(label, color);
    }
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function normLabel(s: string): string {
  return s.trim().toLowerCase();
}

/** 按显示名匹配已有标签（含预设的翻译名），否则新建 */
function ensureTag(label: string, color: string): string {
  const n = normLabel(label);
  const existing = tags.find((tg) => normLabel(tg.label) === n || normLabel(t(tg.label as keyof LocaleDict)) === n);
  if (existing) return existing.id;
  return addTag(label, color).id;
}

/** 把事件引用的标签 id 解析为标签定义（丢弃已删除的 id） */
export function resolveEventTags(ev: AevumEvent): TagDef[] {
  if (!ev.tags || ev.tags.length === 0) return [];
  const out: TagDef[] = [];
  for (const id of ev.tags) {
    const tg = getTag(id);
    if (tg) out.push(tg);
  }
  return out;
}
