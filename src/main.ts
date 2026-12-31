/**
 * Aevum 应用入口：全局样式、Material Web 组件注册、设置初始化、PWA Service Worker
 *
 * 性能优化：
 * - Temporal兼容包按需执行，离线安装时保留预缓存
 * - 编辑、设置与分享图页按路由加载
 */
import './styles/global.css';

/* Material Web (M3) 首屏组件注册；编辑/设置/分享图页专用控件随各自路由 chunk 注册 */
import '@material/web/button/filled-button.js';
import '@material/web/fab/fab.js';
import '@material/web/iconbutton/icon-button.js';

import { getSettings, onSettingsChange } from './store/settings.js';
import { applyLocalePref, t } from './i18n.js';
import { applyTheme } from './theme.js';
import { initInstall } from './install.js';
import { initUpdateWatcher } from './update.js';
import { ensureTemporalReady } from './utils/temporal.js';
import { getEvents } from './store/events.js';
import './app.js';

/* 初始化语言与主题，并跟随设置变更 */
function bootstrapSettings() {
  let s = getSettings();
  applyLocalePref(s.locale);
  applyTheme(s);
  onSettingsChange((next) => {
    if (s.locale !== next.locale) applyLocalePref(next.locale);
    if (s.themeMode !== next.themeMode || s.seedColor !== next.seedColor || s.gradientBg !== next.gradientBg) {
      applyTheme(next);
    }
    s = next;
  });
}

bootstrapSettings();

/* 启动骨架的文案走 i18n，避免静态 HTML 里硬编码语言 */
const bootText = document.getElementById('boot-skeleton-text');
if (bootText) bootText.textContent = t('bootLoading');
const bootError = document.getElementById('boot-skeleton-error');
const bootRetry = document.getElementById('boot-skeleton-retry') as HTMLButtonElement | null;
bootRetry?.addEventListener('click', () => location.reload());

/* PWA：注册 Service Worker（离线缓存）并开启更新检测（新版本就绪时提醒用户） */
initUpdateWatcher();

/* PWA：捕获「安装到主屏幕」提示事件 */
initInstall();

/* 确保 Temporal polyfill 已加载（如需要），完成后才渲染应用；失败显示可恢复错误 */
function renderApp() {
  try {
    getEvents(); // Temporal就绪后才能规范化多段日期
  } catch (err) {
    console.error('[Aevum] Event store failed to load:', err);
    showBootFailure('bootStorageHint');
    return;
  }
  document.getElementById('boot-skeleton')?.remove();
  const app = document.createElement('aevum-app');
  document.body.append(app);
}

function showBootFailure(hint: 'bootFailedHint' | 'bootStorageHint' = 'bootFailedHint') {
  if (bootText) bootText.textContent = t('bootFailed');
  if (bootError) {
    bootError.textContent = t(hint);
    bootError.hidden = false;
  }
  if (bootRetry) {
    bootRetry.textContent = t('actionReload');
    bootRetry.hidden = false;
  }
}

ensureTemporalReady()
  .then(renderApp)
  .catch((err) => {
    console.error('[Aevum] Startup failed:', err);
    showBootFailure();
  });
