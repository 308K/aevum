/**
 * 数据备份：导入 / 导出
 * - 导出：全部事件（含事件级背景图）+ 设置为 JSON 文件下载
 * - 导入：先完整解析清洗，再由用户确认；提交时跨 store 快照，任一阶段失败完整回滚
 * - 背景图只接受 base64 位图 data URL，避免外部数据注入 CSS
 */
import type { AevumEvent, AevumSettings, TagDef } from '../types.js';
import { getEvents, replaceAllEvents, sanitizeEventRecord } from '../store/events.js';
import { getTags, replaceTags } from '../store/tags.js';
import { getSettings, updateSettings } from '../store/settings.js';
import { sanitizeSettingsPatch, sanitizeTagDefs } from './schema.js';
import { Temporal } from './temporal.js';

/** localStorage 常见配额约 5MB 字符，导入前留足余量做总大小预检 */
export const MAX_BACKUP_CHARS = 4_500_000;

/** 触发浏览器下载 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function todayStamp(): string {
  const now = Temporal.Now.plainDateISO();
  const p = (n: number | string) => String(n).padStart(2, '0');
  return `${now.year}${p(now.month)}${p(now.day)}`;
}

/** 导出备份 */
export function exportBackup(): void {
  const data = {
    app: 'aevum',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: getSettings(),
    events: getEvents(),
    tags: getTags(),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `aevum-backup-${todayStamp()}.json`);
}

/** 导入确认面板所需的已解析数据。解析阶段不产生任何 store 写入。 */
export interface BackupPreview {
  fileName: string;
  eventCount: number;
  /** 备份文件自身携带的标签数量；旧格式事件内嵌标签会另行合并 */
  tagCount: number;
  hasSettings: boolean;
  events: AevumEvent[];
  tags: TagDef[];
  settingsPatch: Partial<AevumSettings>;
}

function normLabel(s: string): string {
  return s.trim().toLowerCase();
}

/** 在导入标签库 / 当前标签库上合并旧格式 {label,color}，不直接写 store */
function createImportTagMerger(baseTags: TagDef[]) {
  const tags: TagDef[] = [];
  const byLabel = new Map<string, TagDef>();
  const register = (tag: TagDef) => {
    tags.push(tag);
    if (!byLabel.has(normLabel(tag.label))) byLabel.set(normLabel(tag.label), tag);
  };
  baseTags.forEach(register);

  return {
    tags,
    merge(label: string, color: string): string {
      const key = normLabel(label);
      const existing = byLabel.get(key);
      if (existing) return existing.id;
      const tag: TagDef = {
        id: `tag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        label: label.trim().slice(0, 24),
        color,
      };
      register(tag);
      return tag.id;
    },
  };
}

/**
 * 解析并清洗备份文件，供导入确认面板展示。
 * @throws 'invalid-json' / 'invalid-shape' / 'too-large'
 */
export async function parseBackupForImport(file: File): Promise<BackupPreview> {
  // 先用文件字节数预检，避免把明显超限的超大文件完整读入内存
  if (file.size > MAX_BACKUP_CHARS) throw new Error('too-large');
  const text = await file.text();
  if (text.length > MAX_BACKUP_CHARS) throw new Error('too-large');

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('invalid-json');
  }
  const rawEvents = Array.isArray(parsed)
    ? parsed
    : (parsed as Record<string, unknown>)?.events;
  if (!Array.isArray(rawEvents)) throw new Error('invalid-shape');

  const root =
    !Array.isArray(parsed) && parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : undefined;

  // 若备份包含标签库，以其为合并基准，使导入事件引用的标签 id 有效；
  // 旧备份无标签库时以当前标签库为基准，只追加旧格式事件带来的标签。
  const explicitTags = root && Array.isArray(root.tags) ? sanitizeTagDefs(root.tags) : undefined;
  const merger = createImportTagMerger(explicitTags ?? getTags());
  const events = rawEvents
    .map((raw) => sanitizeEventRecord(raw, merger.merge))
    .filter((e): e is AevumEvent => e !== null);
  // id 去重（后来的覆盖先来的）
  const dedup = new Map(events.map((e) => [e.id, e]));

  const settingsPatch = sanitizeSettingsPatch(
    root?.settings,
    (typeof navigator !== 'undefined' && navigator.language) || 'zh-CN'
  );

  return {
    fileName: file.name,
    eventCount: dedup.size,
    tagCount: explicitTags?.length ?? 0,
    hasSettings: Object.keys(settingsPatch).length > 0,
    events: [...dedup.values()],
    tags: merger.tags,
    settingsPatch,
  };
}

/**
 * 应用已经过用户确认的备份快照；任一阶段失败即恢复导入前状态。
 * @throws 'storage-full'
 */
export async function importBackupPreview(preview: BackupPreview): Promise<number> {
  const oldEvents = [...getEvents()];
  const oldTags = [...getTags()];
  const oldSettings = getSettings();

  try {
    if (!replaceTags([...preview.tags])) throw new Error('storage-full');
    if (!replaceAllEvents([...preview.events])) throw new Error('storage-full');
    if (
      Object.keys(preview.settingsPatch).length > 0 &&
      !updateSettings(preview.settingsPatch)
    ) {
      throw new Error('storage-full');
    }
  } catch {
    // localStorage 没有真正的事务；按提交相反顺序尽力恢复快照，避免留下“导入了一半”的状态
    try { updateSettings(oldSettings); } catch { /* 保持原始异常 */ }
    try { replaceAllEvents(oldEvents); } catch { /* 保持原始异常 */ }
    try { replaceTags(oldTags); } catch { /* 保持原始异常 */ }
    throw new Error('storage-full');
  }
  return preview.events.length;
}

/** 解析并应用备份（供程序化调用与既有测试使用） */
export async function importBackup(file: File): Promise<number> {
  const preview = await parseBackupForImport(file);
  return importBackupPreview(preview);
}
