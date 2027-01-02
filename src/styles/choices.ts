import { css } from 'lit';
import '@material/web/ripple/ripple.js';

/** 单选按钮组与可换行的多选标签共用选中态（M3 Expressive Connected Button Group）。 */
export const choiceStyles = css`
  .choice {
    position: relative;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 16px;
    border: none;
    border-radius: var(--md-sys-shape-corner-small);
    background: var(--choice-background, var(--md-sys-color-surface-container-high));
    color: var(--md-sys-color-on-surface-variant);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
    overflow-wrap: anywhere;
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
  }
  .connected > .choice:first-child {
    border-start-start-radius: var(--md-sys-shape-corner-large-increased, 20px);
    border-end-start-radius: var(--md-sys-shape-corner-large-increased, 20px);
  }
  .connected > .choice:last-child {
    border-start-end-radius: var(--md-sys-shape-corner-large-increased, 20px);
    border-end-end-radius: var(--md-sys-shape-corner-large-increased, 20px);
  }
  .choice[aria-pressed="true"] {
    border-radius: var(--md-sys-shape-corner-large-increased, 20px);
    background: var(--md-sys-color-primary);
    color: var(--md-sys-color-on-primary);
  }
  .choice:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
  }
  .choice .dot {
    /* 和勾选图标同宽，切换筛选时按钮位置保持不变 */
    flex: none;
    width: 10px;
    height: 10px;
    margin-inline: 4px;
    border-radius: 50%;
    background: color-mix(in oklch, var(--chip-color) 65%, var(--md-sys-color-on-surface));
  }
  @media (prefers-reduced-motion: no-preference) {
    .choice {
      transition:
        border-radius var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter)),
        background-color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease),
        color var(--m3-duration-fast-effects, 150ms) var(--m3-spring-fast-effects, ease);
    }
    .choice:active {
      border-radius: var(--md-sys-shape-corner-medium);
    }
    .choice[aria-pressed="true"]:active {
      border-radius: var(--md-sys-shape-corner-large);
    }
  }
`;
