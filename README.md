# Aevum · 倒数日

> 极简优雅的倒数日 PWA —— 纯前端、可离线、支持多历法与多粒度时间展示。

[![CI](https://img.shields.io/github/actions/workflow/status/308K/aevum/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/308K/aevum/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/308K/aevum?style=flat-square)](./LICENSE)
[![Last Commit](https://img.shields.io/github/last-commit/308K/aevum?style=flat-square)](https://github.com/308K/aevum/commits)
[![Repo Size](https://img.shields.io/github/repo-size/308K/aevum?style=flat-square)](https://github.com/308K/aevum)
[![Issues](https://img.shields.io/github/issues/308K/aevum?style=flat-square)](https://github.com/308K/aevum/issues)
[![Stars](https://img.shields.io/github/stars/308K/aevum?style=flat-square)](https://github.com/308K/aevum/stargazers)
[![TypeScript](https://img.shields.io/badge/built%20with-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Lit](https://img.shields.io/badge/Lit-3.2-324FFF?style=flat-square&logo=lit&logoColor=white)](https://lit.dev/)
[![Material 3](https://img.shields.io/badge/Material%203-M3-6750A4?style=flat-square)](https://m3.material.io/)
[![PWA](https://img.shields.io/badge/PWA-ready-5A0FC8?style=flat-square)](https://vite-pwa-org.netlify.app/)
[![Bun](https://img.shields.io/badge/Bun-1.4-000000?style=flat-square&logo=bun&logoColor=white)](https://bun.sh/)

---

## 特性

### 核心功能

- **倒数日**：记录重要日期，自动计算距离今天的天数（未来倒数 / 过去已历 / 今日）。
- **多段正数日**：可在一个事件中添加多个不连续日期区间，暂停期间累计值保持不变；区间首尾日均计入，重叠或相邻区间自动合并，避免重复计数。
- **日期区间选择器**：日历支持两次点选完成一个闭区间，反向选择自动交换，并可沿用完整键盘操作。
- **循环事件**：支持不循环 / 每周 / 每月 / 每年，自动推算下一次发生日；可配置日不存在时的溢出策略（RFC 5545 跳过 / 月末收敛 / 次月顺延）与闰月策略（从正不从闰 / 严格闰月 / 平闰皆可）。
- **多历法**：基于 TC39 Temporal API + `Intl`，支持公历、农历、伊斯兰历（乌姆库拉/民用/天文表算）、希伯来历、波斯历、佛历、日本和历、民国纪年、印度国家历、埃塞俄比亚历、科普特历、韩国农历、主体历共 16 种，无需重型日期库。
- **多粒度时间展示**：天 / 天-时-分-秒 / 年月日 / 年周天 / 周天 多种呈现。
- **精确时间**：可设置目标时刻（HH:MM），配合「天-时-分-秒」粒度精确到秒。
- **自定义日界限**：设置一天从何时开始（如 `04:00`），影响"今天"的判定。

### 个性化

- **事件置顶与背景图**：可置顶重要事件；支持为单个事件设置背景图。
- **自定义主题色**：管理多个主题色（添加 / 删除 / 重命名 / 改色 / 切换），由种子色生成完整 M3 OKLCH 配色，并可选 OKLCH 渐变背景；图标随主题色实时变化。
- **标签分类**：为事件打标签，首页按标签单选筛选；标签在设置页统一管理（含 6 个预设）。

### 数据与隐私

- **数据备份与迁移**：一键导出 / 导入 JSON 备份；导入前展示事件、标签与设置摘要并需用户确认，设置和事件逐字段白名单校验，提交失败自动恢复导入前快照（禁用 `eval` / 动态执行、不注入 HTML），安全迁移数据。
- **输入加固**：事件背景图只接受 base64 位图 data URL（`src/utils/bg-image.ts` 白名单），导入与读取侧都会清洗，杜绝把外部数据拼进 `style` 造成 CSS 注入；备份导入有总大小预检。
- **存储兜底**：`localStorage` 写入统一经 `safePersist()`，配额溢出时回滚内存、广播错误并提示用户，不会出现「内存已改、磁盘未存」。
- **部署安全头**：`public/_headers` 为 Cloudflare Pages 提供 CSP、nosniff、Referrer-Policy 等响应头（其他平台需自行配置等价规则）。
- **分享图**：将事件导出 / 分享为图片，自动带上产品品牌域名。
- **本地存储**：数据保存在浏览器 `localStorage`，无后端、无账号、无网络请求、无遥测，隐私完全可控。

### 体验

- **中英文界面**：跟随系统或手动切换，词典式 i18n。
- **更新检测与提醒**：Service Worker 采用 `prompt` 模式，新版本就绪时不静默接管，而是在所有页面顶部弹出提示横幅，用户确认后才切换并刷新；设置页提供手动「检查更新」，页面重新可见时按 1 小时间隔自动检查一次。
- **无障碍**：日历式日期选择器实现完整 WAI-ARIA Grid 键盘模型（方向键移动、Home/End 本月首末、PageUp·Down 换月、Shift+PageUp·Down 换年、Enter/Space 选择）与读屏语义（role=grid、sr-only 操作提示）；年份/月份选择视图同样可全程键盘操作（方向键移动、Enter 选择、Esc 返回，焦点自动移入视图并在返回时交还日期网格）；应用级 Esc 分级返回（对话框/菜单优先处理 → 文本框失焦 → 子页面返回主页）；支持本地化周起始日与多历法月份切换；全局适配 `prefers-reduced-motion`，关键提示带 ARIA 实时区域。
- **手势翻页**：日期网格支持左右滑动切换月份，拖拽实时跟手（超过视口一半后加阻尼），松手按位移（44px）或速度（0.35px/ms 轻扫）判定翻页，不足则弹回；纵向滑动仍交还页面滚动，翻页后的 click 会被拦截以免误选日期。相邻月份以三面板轨道预渲染（`[前月, 当前月, 后月]`），滑动全程无白屏；邻月面板整体 `inert` + `aria-hidden`，不污染读屏与 Tab 序。
- **PWA 离线可用**：可安装到主屏，无网络也能查看。

## 技术栈

| 领域 | 技术 | 说明 |
|------|------|------|
| 框架 | [Lit 3](https://lit.dev/) | Web Components，无虚拟 DOM 运行时 |
| 组件库 | [@material/web](https://github.com/material-components/material-web) | Material 3 官方组件 |
| 配色 | [material-color-utilities](https://github.com/material-foundation/material-color-utilities) | 由种子色动态生成 OKLCH 全套 M3 色阶 |
| 日期/历法 | [TC39 Temporal API](https://tc39.es/proposal-temporal/) | 原生优先，按需回退 `temporal-polyfill` |
| 构建 | [Vite 5](https://vitejs.dev/) + [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) | 路由级代码分割 + Service Worker |
| 语言 | [TypeScript](https://www.typescriptlang.org/) | 严格类型，`tsc --noEmit` 检查 |
| 测试 | [Vitest](https://vitest.dev/) | 多时区回归和浏览器交互测试 |
| 包管理 | [Bun](https://bun.sh/) | 依赖安装与脚本运行 |

### 性能优化

- **启动与离线**：在Temporal就绪后读取本地事件。原生支持所有历法时无需执行兼容包，Service Worker仍预缓存兼容包及各页面分块，确保离线可用。
- **路由级代码分割**：编辑、设置和分享图页均按路由加载。首屏骨架支持暗色模式与加载失败重试。
- **首页**：先按标签筛选，再按置顶状态和下次发生日期排序。列表、详情与分享图共用循环计算结果，事件修改、跨日、到达目标时刻或更换循环策略时重新计算。
- **分级时钟**：日时分秒视图每秒刷新，其他带时间的事件按分钟刷新，纯日期事件按逻辑日刷新。页面隐藏时暂停，恢复可见后立即更新。

## 本地开发

前置条件：已安装 [Bun](https://bun.sh/)。

```bash
bun install        # 安装依赖
bun run dev        # 启动开发服务器
bun run typecheck  # 类型检查（tsc --noEmit）
bun run build      # 类型检查 + 生产构建（产物输出到 dist/）
bun run preview    # 本地预览构建产物
```

## 测试

项目使用 [Vitest](https://vitest.dev/) 作为自动化测试框架，覆盖历法转换、时间计算、循环事件、多段日期区间累计、主题管理、备份导入与失败回滚，以及 IME 回车、Esc 分级、背景图白名单与存储配额兜底等回归：

```bash
bun run test          # 单次运行全部测试
bun run test:watch    # watch 模式
bun run test:coverage # 带覆盖率报告
bun run build         # 生成浏览器测试所需的生产产物
bun run test:browser  # 在独立的无头浏览器中测试生产产物
```

浏览器测试使用Playwright Core驱动已安装的浏览器。Windows默认使用Edge，其余平台默认使用Chrome。可设置环境变量`BROWSER_CHANNEL`为`msedge`或`chrome`。测试分别使用默认环境和强制加载Temporal兼容包的环境，覆盖标签筛选、倒数更新、离线重启、日历键盘导航和滑动翻页。

[GitHub Actions CI](https://github.com/308K/aevum/actions/workflows/ci.yml)执行类型检查，在UTC、Asia/Shanghai和America/New_York三个时区运行Vitest，随后构建并运行浏览器测试。

## 部署

### Cloudflare Pages（推荐）

| 配置项 | 值 |
|--------|-----|
| 构建命令 | `bun install && bun run build` |
| 输出目录 | `dist` |
| 环境变量 | `SKIP_DEPENDENCY_INSTALL` = `true` |

### 其他平台

任何静态托管（GitHub Pages、Netlify、Vercel 等）均可，将输出目录设为 `dist`。

PWA（service worker + manifest）由 vite-plugin-pwa 自动生成，构建后含 `sw.js` 与 Web App Manifest。

Cloudflare Pages 会读取构建产物中的 `_headers`（源文件 `public/_headers`）附加 CSP 与安全响应头；其他托管平台请配置等价规则，尤其是 `Content-Security-Policy`。

### 应用更新

`vite.config.ts` 中 `registerType: 'prompt'` —— 生成的 `sw.js` 不再于 install 阶段无条件 `skipWaiting()`，而是注册 `message` 监听器等待客户端发 `SKIP_WAITING`。流程如下：

1. `src/update.ts` 的 `initUpdateWatcher()` 调用 `registerSW({ immediate: true, onNeedRefresh })`
2. 浏览器检测到新 `sw.js` → 新 SW 下载并进入 `waiting` → workbox-window 派发 `waiting` 事件 → `onNeedRefresh` → 状态置为 `available`
3. `app.ts` 顶部渲染更新横幅（全页面可见，含设置页），用户点「立即更新」→ `applyUpdate()` 发 `SKIP_WAITING` → 新 SW 接管 → `controlling` 事件触发自动 reload
4. 用户点「稍后」仅隐藏横幅，更新仍在等待，下次加载继续提示

手动检查入口在设置页「检查更新」；`visibilitychange` 时若距上次检查超过 1 小时会再自动检查一次（限流逻辑见 `utils/update-state.ts` 的 `shouldAutoCheck`）。

### 构建版本

设置页「检查更新」项内展示当前部署对应的 commit id（链接到 GitHub 仓库的对应 commit）。构建期通过 `vite.config.ts` 的 `define` 注入：优先取 Cloudflare Pages 的 `COMMIT_REF` 环境变量，本地构建回退 `git rev-parse --short HEAD`；两者均不可用时该行自动隐藏。

## 项目结构

```
aevum/
├── index.html                  # 应用入口
├── vite.config.ts              # Vite + PWA 配置
├── vitest.config.ts            # Vitest 测试配置
├── tsconfig.json               # TypeScript 配置（experimentalDecorators + !useDefineForClassFields）
├── package.json
├── LICENSE
├── .github/workflows/ci.yml   # GitHub Actions CI（typecheck + test + build）
├── public/
│   ├── icons/                  # PWA 图标（PNG / SVG）
│   └── robots.txt
├── tests/                      # Vitest 自动化测试与浏览器回归
│   ├── browser.mjs             # 生产构建浏览器交互与离线测试
│   ├── startup.test.ts         # 事件读取时序与存档保护
│   ├── clock-date.test.ts      # 时区、日界限和循环
│   ├── tick.test.ts            # 分级时钟
│   ├── event-list.test.ts      # 排序与循环缓存
│   ├── calendar-grid.test.ts   # 七列网格与相邻月
│   ├── setup.ts                # 测试环境垫片（localStorage / navigator / i18n）
│   ├── calendar.test.ts        # 历法转换 / 纪元 / 差值 / 循环 / 网格 / 表头
│   ├── date-range.test.ts      # 日期区间清洗 / 合并 / 多段累计 / 日界限
│   ├── calendar-registry.test.ts # 历法注册表守护（清退迁移 / 无死项）
│   ├── themes.test.ts          # 主题色增删改去重
│   ├── backup.test.ts          # 备份导入清洗
│   ├── dst.test.ts             # DST 回归（16 种非公历经法）
│   ├── recur.test.ts           # 日本和历改元循环
│   ├── era-transition.test.ts  # 改元边界枚举/往返
│   ├── update-state.test.ts    # 更新状态机迁移 / 自动检查限流 / i18n 键覆盖
│   └── overflow.test.ts        # 全历法循环策略（dayOverflow / leapMonthStrategy）
└── src/
    ├── main.ts                 # 入口：全局样式 / M3 组件注册 / 设置初始化 / SW 注册
    ├── app.ts                  # 根组件 AevumApp：Top App Bar + 哈希路由 + FAB + Snackbar
    ├── theme.ts                # 动态主题（种子色 → OKLCH 配色）
    ├── types.ts                # 全局类型与默认值
    ├── i18n.ts                 # 国际化入口
    ├── icons.ts                # 内联 SVG 图标
    ├── install.ts              # PWA 安装提示
    ├── update.ts               # 应用更新检测（封装 virtual:pwa-register）
    ├── tick.ts                 # 秒、分钟、逻辑日共享时钟
    ├── styles/
    │   └── global.css          # 全局样式
    ├── components/             # Web Components
    │   ├── event-card.ts       # 事件卡片
    │   ├── event-detail.ts     # 事件详情弹窗
    │   ├── time-display.ts     # 时间展示（消费计算层结果）
    │   ├── date-calendar.ts    # 日历式日期选择器（键盘导航 + 滑动翻页 + ARIA）
    │   ├── date-calendar.styles.ts # 日历样式
    │   ├── calendar-swipe.ts   # 日历指针手势
    │   ├── color-picker.ts     # 主题色选择器
    │   └── app-snackbar.ts     # Snackbar 提示
    ├── pages/                  # 页面
    │   ├── home-page.ts        # 主页（事件列表 + 筛选）
    │   ├── edit-page.ts        # 编辑/新建事件
    │   ├── settings-page.ts    # 设置（历法/主题/标签/日界限/语言/备份）
    │   └── share-image-page.ts # 分享图渲染
    ├── store/                  # localStorage 状态层
    │   ├── events.ts           # 事件 CRUD + onChange 订阅
    │   ├── settings.ts         # 全局设置 + onChange 订阅
    │   ├── tags.ts             # 标签管理 + onChange 订阅
    │   └── themes.ts           # 主题色管理（settings.customThemes 派生）
    ├── utils/                  # 计算层（纯函数、无 DOM）
    │   ├── temporal.ts         # Temporal 桥接：原生优先 / polyfill 按需加载
    │   ├── calendar-grid.ts    # 周起始日和月视图网格
    │   ├── calendar.ts         # 多历法 ↔ 公历键双向转换 / formatEventDate
    │   ├── time-calc.ts        # 差异引擎 computeDiff / 日界限 / nextOccurrenceDate
    │   ├── backup.ts           # JSON 备份导入/导出 + 结构校验
    │   ├── share-image.ts      # 事件分享图离屏渲染
    │   ├── image-file.ts       # 图片压缩处理
    │   ├── app-icon.ts        # 应用图标动态生成
    │   ├── swipe.ts            # 滑动翻页：手势判定 + 轨道几何（trackGeometry）
    │   ├── update-state.ts     # 更新状态机（纯函数迁移规则 + i18n 键映射）
    │   └── format.ts           # 格式化辅助
    └── locales/                # 国际化词典
        ├── zh-CN.ts            # 简体中文
        └── en-US.ts            # English
```

## 架构概览

```
index.html
    │
    ▼
main.ts ── 全局样式 / M3 组件注册 / 设置初始化 / SW 注册
    │
    ├── ensureTemporalReady() ── Temporal polyfill 按需加载
    │
    ▼
AevumApp (app.ts) ── 哈希路由
    │
    ├── #/           → home-page      （首屏，立即加载）
    ├── #/edit       → edit-page      （懒加载，失败可重试）
    ├── #/settings   → settings-page   （懒加载，失败可重试）
    └── #/share-image → share-image-page（懒加载，失败可重试）

数据流：
    store/ ←── localStorage (aevum.events.v1 / aevum.settings.v1 / aevum.tags.v1)
       │
       ├── onChange 订阅 → components/ 响应更新
       │
    utils/calendar.ts + time-calc.ts （纯函数计算层）
       │
       └── Temporal API (temporal.ts 桥接)
```

## PWA 安装

1. 访问 Aevum 网站
2. 点击浏览器地址栏的安装图标，或从菜单选择「安装应用」
3. 安装后可从主屏启动，离线可用

`public/icons` 同时提供 192/512 PNG（Chromium 安装与启动图）、180×180 `apple-touch-icon.png`（iOS 主屏）、独立 `purpose: maskable` 的 512 PNG（Android 自适应图标）以及 SVG favicon。运行时仅动态更新浏览器标签页 favicon，不覆盖 iOS 所需 PNG。新增图标后需同步 `vite.config.ts` 的 manifest `icons` 与 `includeAssets`。

## 贡献

欢迎提交 [Issue](https://github.com/308K/aevum/issues) 和 Pull Request。

### 开发约定

- 所有可见 UI 文案必须通过 `t(key)` 走 i18n，禁止硬编码
- 图标使用 `src/icons.ts` 内联 SVG，禁止 emoji 或外部图标字体
- 历法与时间计算一律走 TC39 Temporal API（通过 `src/utils/temporal.ts` 桥接），禁止引入重型日期库
- 修改 `utils/calendar.ts`、`utils/time-calc.ts`、`utils/swipe.ts`、`utils/update-state.ts`、`store/` 后运行 `bun run test` 确保无回归
- 主题色由种子色动态生成 M3 色阶，禁止硬编码色值覆盖动态主题
- 新增语言须在 `src/locales/` 新建词典文件并注册到 `src/i18n.ts` 的 `DICTS`

## 许可证

[MIT](./LICENSE) © 2026 308K
