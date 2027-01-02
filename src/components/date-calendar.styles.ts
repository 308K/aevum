import { css } from 'lit';

export const calendarStyles = css`
  :host {
    display: block;
    width: 100%;
    text-autospace: normal;
    /* 固定主体高度（周标题40px + 6行日格288px），避免随各月星期数或视图切换跳动 */
    --cal-body-height: 328px;
  }
  :host([expanded]) {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
  }
  .picker {
    background: transparent;
  }
  :host([expanded]) .picker {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
  }
  .header {
    display: flex;
    align-items: center;
    height: 56px;
    box-sizing: border-box;
    gap: 0;
    margin: 0;
    padding: 4px 12px 4px 24px;
  }
  .title-group {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
  }
  .title-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    height: 40px;
    box-sizing: border-box;
    border: none;
    border-radius: var(--md-sys-shape-corner-full);
    background: transparent;
    color: var(--md-sys-color-on-surface-variant);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    line-height: 20px;
    cursor: pointer;
    padding: 0 10px 0 12px;
    overflow: hidden;
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
  }
  .title-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .title-btn:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
  }
  .title-btn.active {
    color: var(--md-sys-color-on-surface-variant);
  }
  .nav {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    flex: none;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--md-sys-color-on-surface-variant);
    cursor: pointer;
    overflow: hidden;
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
  }
  .nav:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
  }
  .weekdays {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    height: 40px;
    margin: 0;
  }
  .wd {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-size: 0.875rem;
    line-height: 20px;
    color: var(--md-sys-color-on-surface-variant);
    padding: 0;
  }
  /* ---- 滑动翻页：视口裁切 + 三面板轨道（相邻月预渲染，翻页无白屏） ---- */
  .viewport {
    overflow: hidden;
    min-height: var(--cal-body-height);
    /* 只允许浏览器处理纵向平移，横向手势才会以 pointermove 送达组件 */
    touch-action: pan-y;
    -webkit-user-select: none;
    user-select: none;
  }
  /* 轨道宽度/位移由 render 按面板数内联给出（--track-w / --track-shift） */
  .track {
    display: flex;
    align-items: flex-start;
    width: var(--track-w, 300%);
    margin-left: var(--track-shift, -100%);
    will-change: transform;
  }
  /* 面板即 role=grid 容器：自身也是列布局，省掉中间层以保住 grid > row > gridcell 三层结构 */
  .panel {
    display: flex;
    flex-direction: column;
    flex: none;
    box-sizing: border-box;
    width: var(--panel-w, 33.3333%);
    min-height: var(--cal-body-height);
    padding: 0 12px;
    transition: opacity 0.15s ease;
  }
  /* 极窄视口（≤340px）下收紧侧边距，保证 7×40px 日格不横向溢出 */
  @media (max-width: 340px) {
    .panel {
      padding: 0 4px;
    }
  }
  /* 拖拽中给邻月降透明度，强调当前页；翻页动画阶段（anim）不降，避免滑入的邻月半透明 */
  .viewport.dragging .panel:not(.current) {
    opacity: 0.4;
  }
  /* 仅在松手后的动画阶段开启过渡，拖拽过程必须即时跟手。
     减弱动效下默认静态，仅在 no-preference 时启用位移动画 */
  @media (prefers-reduced-motion: no-preference) {
    .viewport.anim .track {
      transition: transform 200ms cubic-bezier(0.2, 0, 0, 1);
    }
  }
  .grid-row {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    height: 48px;
  }
  .empty {
    display: block;
    height: 48px;
    pointer-events: none;
  }
  .day {
    position: relative;
    width: 40px;
    height: 40px;
    padding: 0;
    margin: 4px auto;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--md-sys-color-on-surface);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 400;
    line-height: 20px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
    transition:
      background var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
      color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
      box-shadow var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease);
  }
  @media (prefers-reduced-motion: no-preference) {
    .day:not(.range) {
      transition:
        border-radius var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter)),
        background var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
        color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
        box-shadow var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease);
    }
    .day:not(.range):not(.disabled):active {
      border-radius: var(--md-sys-shape-corner-medium);
    }
  }
  .day:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
    position: relative;
    z-index: 1;
  }
  .day.muted {
    color: color-mix(in oklch, var(--md-sys-color-on-surface) 38%, transparent);
  }
  .day.disabled {
    opacity: 0.38;
    cursor: default;
  }
  .day.disabled:hover {
    background: transparent;
  }
  .day.today {
    box-shadow: inset 0 0 0 1px var(--md-sys-color-primary);
    color: var(--md-sys-color-primary);
  }
  .day.selected {
    background: var(--md-sys-color-primary);
    color: var(--md-sys-color-on-primary);
  }
  .day.range {
    position: relative;
    isolation: isolate;
    width: 100%;
    height: 40px;
    margin: 4px 0;
    border-radius: 0;
    background: var(--md-sys-color-secondary-container);
    color: var(--md-sys-color-on-secondary-container);
  }
  .day.range.selected {
    background: transparent;
    color: var(--md-sys-color-on-primary);
  }
  .day.range.selected::before {
    content: '';
    position: absolute;
    z-index: -1;
    top: 0;
    left: 50%;
    width: 40px;
    height: 40px;
    transform: translateX(-50%);
    border-radius: 50%;
    background: var(--md-sys-color-primary);
  }
  .day.range.range-start {
    background: linear-gradient(to right, transparent 50%, var(--md-sys-color-secondary-container) 50%);
  }
  .day.range.range-end {
    background: linear-gradient(to right, var(--md-sys-color-secondary-container) 50%, transparent 50%);
  }
  .day.range:not(.selected).muted {
    opacity: 0.55;
  }
  .day.selected.today,
  .day.range.today {
    box-shadow: none;
  }

  /* ---- 展开模式：纵向多月滚动视图 ---- */
  .expanded-weekdays {
    flex: none;
    padding: 0 12px;
    border-bottom: 1px solid var(--md-sys-color-outline-variant);
  }
  .expanded-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 12px 24px;
    scrollbar-width: thin;
    scrollbar-color: var(--md-sys-color-outline-variant) transparent;
  }
  .expanded-scroll::-webkit-scrollbar {
    width: 6px;
  }
  .expanded-scroll::-webkit-scrollbar-thumb {
    background: var(--md-sys-color-outline-variant);
    border-radius: 3px;
  }
  @media (max-width: 340px) {
    .expanded-weekdays,
    .expanded-scroll {
      padding-left: 4px;
      padding-right: 4px;
    }
  }
  .month-section {
    padding-top: 20px;
  }
  .month-section:first-child {
    padding-top: 12px;
  }
  .month-section-title {
    margin: 0 0 8px;
    padding: 0 12px;
    font-size: 0.875rem;
    font-weight: 500;
    line-height: 20px;
    color: var(--md-sys-color-on-surface-variant);
  }

  /* ---- 年份/月份选择视图 ---- */
  .view-panel {
    box-sizing: border-box;
    height: var(--cal-body-height);
    min-height: var(--cal-body-height);
    padding: 0 20px;
  }
  :host([expanded]) .view-panel {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: auto;
    padding-bottom: 16px;
  }
  .year-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(72px, 1fr));
    grid-auto-rows: 36px;
    gap: 16px 8px;
    overflow-y: auto;
    max-height: var(--cal-body-height);
    scrollbar-width: thin;
    scrollbar-color: var(--md-sys-color-outline-variant) transparent;
  }
  :host([expanded]) .year-grid {
    flex: 1;
    min-height: 0;
    max-height: none;
  }
  .year-grid::-webkit-scrollbar {
    width: 6px;
  }
  .year-grid::-webkit-scrollbar-thumb {
    background: var(--md-sys-color-outline-variant);
    border-radius: 3px;
  }
  .year-cell {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border: none;
    border-radius: var(--md-sys-shape-corner-full);
    background: transparent;
    color: var(--md-sys-color-on-surface);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    line-height: 36px;
    cursor: pointer;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
    transition:
      background var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
      color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease);
  }
  .year-cell:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
  }
  .year-cell.selected {
    background: var(--md-sys-color-primary);
    color: var(--md-sys-color-on-primary);
  }
  .year-cell.current {
    box-shadow: inset 0 0 0 1px var(--md-sys-color-primary);
  }
  .year-cell.selected.current {
    box-shadow: none;
  }
  .month-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(72px, 1fr));
    grid-auto-rows: 36px;
    gap: 16px 8px;
  }
  .month-cell {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border: none;
    border-radius: var(--md-sys-shape-corner-full);
    background: transparent;
    color: var(--md-sys-color-on-surface);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    line-height: 36px;
    cursor: pointer;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
    transition:
      background var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
      color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease);
  }
  .month-cell:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
  }
  .month-cell.selected {
    background: var(--md-sys-color-primary);
    color: var(--md-sys-color-on-primary);
  }
  .month-cell.current {
    box-shadow: inset 0 0 0 1px var(--md-sys-color-primary);
  }
  .month-cell.selected.current {
    box-shadow: none;
  }

  .hint {
    /* 仅供屏幕阅读器：视觉隐藏，但读屏在网格获焦时会念出 */
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;
