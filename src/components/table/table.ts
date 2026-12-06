import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { resetStyles } from '../../styles/reset.css.js';
import { hasAdoptedStyleSheets } from '../../internal/helpers/capabilities.js';

const TABLE_LIGHT_CSS = `
am-table table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--am-font-sans);
  font-size: var(--am-text-sm);
  color: var(--am-text);
}
am-table[compact] table {
  font-size: var(--am-text-xs);
}
am-table th {
  padding: 0.75rem 1rem;
  text-align: start;
  font-weight: var(--am-weight-semibold, 600);
  color: var(--am-text-secondary);
  border-bottom: 1px solid var(--am-border);
  white-space: nowrap;
  font-size: var(--am-text-xs);
  letter-spacing: 0.03em;
  text-transform: uppercase;
}
am-table[compact] th {
  padding: 0.5rem 0.75rem;
}
am-table td {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--am-border-subtle, var(--am-border));
}
am-table[compact] td {
  padding: 0.5rem 0.75rem;
}
am-table[striped] tbody tr:nth-child(even) {
  background: var(--am-surface-sunken);
}
am-table[hoverable] tbody tr {
  transition: background var(--am-duration-fast) var(--am-ease-default);
}
am-table[hoverable] tbody tr:hover {
  background: var(--am-hover-overlay);
}
@media (prefers-reduced-motion: reduce) {
  am-table[hoverable] tbody tr { transition: none; }
}
`;

let sharedTableSheet: CSSStyleSheet | null = null;
const installedRoots = new WeakSet<Document | ShadowRoot>();

function ensureTableStyles(el: HTMLElement): void {
  if (typeof document === 'undefined') return;
  const root = el.getRootNode();
  const target: Document | ShadowRoot =
    root instanceof ShadowRoot ? root : document;
  if (installedRoots.has(target)) return;
  installedRoots.add(target);

  if (hasAdoptedStyleSheets() && typeof CSSStyleSheet !== 'undefined') {
    if (!sharedTableSheet) {
      sharedTableSheet = new CSSStyleSheet();
      sharedTableSheet.replaceSync(TABLE_LIGHT_CSS);
    }
    if (!target.adoptedStyleSheets.includes(sharedTableSheet)) {
      target.adoptedStyleSheets = [...target.adoptedStyleSheets, sharedTableSheet];
    }
    return;
  }

  // Fallback for environments without adoptedStyleSheets (e.g. jsdom):
  // install ONE shared <style> in document.head / shadow root rather than per-table.
  const container = target instanceof ShadowRoot ? target : document.head;
  if (container && !container.querySelector('style[data-am-table-styles]')) {
    const style = document.createElement('style');
    style.setAttribute('data-am-table-styles', '');
    style.textContent = TABLE_LIGHT_CSS;
    container.appendChild(style);
  }
}

/**
 * Table — a styled data table.
 *
 * Wraps a native `<table>` in shadow DOM styling. Place your
 * `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>` elements in the
 * default slot.
 *
 * @slot - Native table content (thead, tbody, tr, th, td)
 * @csspart table - The table wrapper
 *
 * @cssprop --am-table-radius - Override border radius
 *
 * @example
 * ```html
 * <am-table striped>
 *   <table>
 *     <thead><tr><th>Name</th><th>Role</th></tr></thead>
 *     <tbody>
 *       <tr><td>Alice</td><td>Engineer</td></tr>
 *       <tr><td>Bob</td><td>Designer</td></tr>
 *     </tbody>
 *   </table>
 * </am-table>
 * ```
 */
@customElement('am-table')
export class AmTable extends LitElement {
  /** Whether to show striped rows. */
  @property({ type: Boolean, reflect: true }) striped = false;

  /** Whether to show hover highlighting on rows. */
  @property({ type: Boolean, reflect: true }) hoverable = false;

  /** Whether the table has a border. */
  @property({ type: Boolean, reflect: true }) bordered = true;

  /** Whether the table is compact. */
  @property({ type: Boolean, reflect: true }) compact = false;

  static styles = [
    resetStyles,
    css`
      :host {
        display: block;
        overflow-x: auto;
        border-radius: var(--am-table-radius, var(--am-radius-xl));
        corner-shape: squircle;
      }

      :host([bordered]) {
        border: var(--am-border-1) solid var(--am-border);
      }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    ensureTableStyles(this);
  }

  render() {
    return html`<div part="table"><slot></slot></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-table': AmTable;
  }
}
