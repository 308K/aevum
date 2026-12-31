import { css, html } from 'lit';
import { resolveEventTags, tagDisplay } from '../store/tags.js';
import type { AevumEvent } from '../types.js';

export const eventTagStyles = css`
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 10px;
    border-radius: var(--md-sys-shape-corner-full);
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1.4;
    color: var(--md-sys-color-on-surface);
    background: color-mix(in oklch, var(--tag-color) 16%, var(--md-sys-color-surface-container));
  }
  .tag .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
    background: color-mix(in oklch, var(--tag-color) 65%, var(--md-sys-color-on-surface));
  }
`;

export function renderEventTags(event: AevumEvent) {
  const tags = resolveEventTags(event);
  return tags.length ? html`
    <div class="tags">
      ${tags.map(tag => html`
        <span class="tag" style="--tag-color: ${tag.color}"><span class="dot"></span>${tagDisplay(tag)}</span>
      `)}
    </div>
  ` : null;
}
