/**
 * 事件背景图：只接受最严格的 data URL，杜绝把外部数据拼进 style 属性造成的 CSS 注入。
 * 应用内生成的图片一律是 canvas.toDataURL('image/jpeg') 的结果；
 * 导入备份同样只接受 base64 位图，SVG / 带参数的 data URL 一律拒绝。
 */
const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

export const MAX_BG_IMAGE_CHARS = 4_500_000;

export function isSafeBgImage(value: unknown): value is string {
  return typeof value === 'string' && value.length < MAX_BG_IMAGE_CHARS && SAFE_DATA_IMAGE.test(value);
}

export function sanitizeBgImage(value: unknown): string | undefined {
  return isSafeBgImage(value) ? value : undefined;
}

/** 生成可安全写入 style 属性的声明（值已白名单，不含引号、括号或分号） */
export function bgImageStyle(value: unknown): string {
  const safe = sanitizeBgImage(value);
  return safe ? `background-image:url("${safe}")` : '';
}
