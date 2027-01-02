import { css } from 'lit';

/** 设置与分享页共用的分组列表，首尾圆角与首页卡片一致。 */
export const sectionStyles = css`
  .group {
    margin-bottom: 12px;
  }
  .group-title {
    margin: 0;
    padding: 12px 18px 10px;
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--md-sys-color-primary);
  }
  .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 3px;
    border-radius: var(--md-sys-shape-corner-extra-large);
  }
  .card > * {
    padding: 16px 20px;
    background: var(--md-sys-color-surface-container-high);
    border-radius: var(--md-sys-shape-corner-small);
  }
  .card > :first-child {
    border-top-left-radius: inherit;
    border-top-right-radius: inherit;
  }
  .card > :last-child {
    border-bottom-left-radius: inherit;
    border-bottom-right-radius: inherit;
  }
  .item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .item .label {
    font-size: 1rem;
    color: var(--md-sys-color-on-surface);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: flex-end;
  }
  .swatch {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: none;
    cursor: pointer;
    padding: 0;
    background: var(--swatch-color);
  }
  .swatch[aria-pressed="true"] {
    border-radius: var(--md-sys-shape-corner-medium);
    outline: 2px solid var(--md-sys-color-on-surface);
    outline-offset: 2px;
  }
  .swatch:focus-visible {
    outline: 3px solid var(--md-sys-color-primary);
    outline-offset: 3px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .swatch {
      transition:
        border-radius var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter)),
        transform var(--m3-duration-fast-spatial, 320ms) var(--m3-spring-fast-spatial, var(--m3-easing-enter));
    }
    .swatch:hover {
      transform: scale(1.06);
    }
    .swatch:active {
      border-radius: var(--md-sys-shape-corner-medium);
      transform: scale(0.95);
    }
  }
  @media (max-width: 560px) {
    .card > * {
      padding: 16px;
    }
    .swatches {
      display: grid;
      grid-template-columns: repeat(4, 36px);
      gap: 14px 18px;
      justify-content: start;
    }
  }
  @media (min-width: 430px) and (max-width: 560px) {
    .item > .swatches {
      grid-template-columns: repeat(8, 36px);
      gap: 10px;
    }
  }
`;
