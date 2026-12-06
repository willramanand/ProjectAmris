import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { resetStyles, focusRingStyles } from '../../styles/reset.css.js';
import { requestAssociatedFormSubmit, resetAssociatedForm } from '../../utilities/form-actions.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';

export type IconButtonVariant =
  | 'primary'
  | 'outlined'
  | 'ghost'
  | 'subtle'
  | 'danger';
export type IconButtonSize = 'sm' | 'md' | 'lg';

/**
 * Icon Button — a square button for icon-only actions.
 * Always requires an accessible label.
 *
 * @slot - Icon content (SVG or am-icon)
 * @csspart button - The native button element
 *
 * @cssprop --am-icon-button-radius - Override border radius
 *
 * @example
 * ```html
 * <am-icon-button label="Close">
 *   <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2"/></svg>
 * </am-icon-button>
 * ```
 */
@customElement('am-icon-button')
export class AmIconButton extends LitElement {
  static formAssociated = true;

  @property({ reflect: true }) variant: IconButtonVariant = 'ghost';
  @property({ reflect: true }) size: IconButtonSize = 'md';
  private _disabled = false;
  private _formDisabled = false;

  @property({ type: Boolean })
  get disabled(): boolean {
    return this._disabled || this._formDisabled;
  }
  set disabled(value: boolean) {
    const prev = this.disabled;
    const next = Boolean(value);
    if (this._disabled === next) return;
    this._disabled = next;
    this.toggleAttribute('disabled', next);
    this.requestUpdate('disabled', prev);
  }
  @property({ type: Boolean, reflect: true }) loading = false;
  @property() type: 'button' | 'submit' | 'reset' = 'button';
  @property() name = '';
  @property() value = '';

  /** Required accessible label for the icon-only button. */
  @property() label = '';

  private _internals: ElementInternals | null;

  constructor() {
    super();
    this._internals = attachInternalsSafe(this);
  }

  /** The form this icon button is associated with, if any. */
  get form(): HTMLFormElement | null {
    return this._internals?.form ?? null;
  }

  formDisabledCallback(disabled: boolean): void {
    const prev = this.disabled;
    if (this._formDisabled === disabled) return;
    this._formDisabled = disabled;
    this.requestUpdate('disabled', prev);
  }

  static styles = [
    resetStyles,
    focusRingStyles,
    css`
      :host {
        display: inline-flex;
        vertical-align: middle;
      }

      button {
        all: unset;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        cursor: pointer;
        user-select: none;
        border-radius: var(--am-icon-button-radius, var(--am-radius-xl));
        corner-shape: squircle;
        aspect-ratio: 1;
        transition:
          background var(--am-duration-fast) var(--am-ease-default),
          color var(--am-duration-fast) var(--am-ease-default),
          transform var(--am-duration-fast) var(--am-ease-spring);
        position: relative;
      }

      /* Sizes */
      :host([size='sm']) button { width: var(--am-size-sm); height: var(--am-size-sm); font-size: 0.875rem; }
      :host([size='md']) button, :host(:not([size])) button { width: var(--am-size-md); height: var(--am-size-md); font-size: 1.125rem; }
      :host([size='lg']) button { width: var(--am-size-lg); height: var(--am-size-lg); font-size: 1.25rem; }

      /* Primary */
      :host([variant='primary']) button { background: var(--am-primary); color: var(--am-primary-text); }
      :host([variant='primary']) button:hover { background: var(--am-primary-hover); }
      :host([variant='primary']) button:active { background: var(--am-primary-active); transform: scale(0.92); }

      /* Secondary */
      :host([variant='outlined']) button { background: transparent; color: var(--am-text); border: var(--am-border-1) solid var(--am-border-strong); }
      :host([variant='outlined']) button:hover { background: var(--am-hover-overlay); }
      :host([variant='outlined']) button:active { background: var(--am-active-overlay); transform: scale(0.92); }

      /* Ghost */
      :host([variant='ghost']) button, :host(:not([variant])) button { background: transparent; color: var(--am-text-secondary); }
      :host([variant='ghost']) button:hover, :host(:not([variant])) button:hover { background: var(--am-hover-overlay); color: var(--am-text); }
      :host([variant='ghost']) button:active, :host(:not([variant])) button:active { background: var(--am-active-overlay); transform: scale(0.92); }

      /* Subtle */
      :host([variant='subtle']) button { background: var(--am-primary-subtle); color: var(--am-primary-subtle-text, var(--am-primary)); }
      :host([variant='subtle']) button:hover { background: var(--am-primary-subtle-hover); }
      :host([variant='subtle']) button:active { transform: scale(0.92); }

      /* Danger */
      :host([variant='danger']) button { background: transparent; color: var(--am-danger); }
      :host([variant='danger']) button:hover { background: var(--am-danger-subtle); }
      :host([variant='danger']) button:active { transform: scale(0.92); }

      /* Disabled */
      :host([disabled]) button,
      :host(:disabled) button { opacity: var(--am-disabled-opacity); cursor: not-allowed; pointer-events: none; }

      /* Loading */
      :host([loading]) button { cursor: wait; pointer-events: none; }
      :host([loading]) ::slotted(*) { visibility: hidden; }

      .loading-spinner {
        position: absolute;
        width: 1em;
        height: 1em;
        border-radius: var(--am-radius-full);
        border: 2px solid currentColor;
        border-top-color: transparent;
        animation: spin 0.6s linear infinite;
        opacity: 0.8;
      }

      @keyframes spin { to { transform: rotate(360deg); } }

      ::slotted(svg) { width: 1em; height: 1em; }

      @media (prefers-reduced-motion: reduce) {
        button { transition: none; }
        button:active { transform: none; }
        .loading-spinner { animation-duration: 1.5s; }
      }
    `,
  ];

  protected updated(changed: PropertyValues) {
    if (changed.has('disabled') || changed.has('loading')) {
      this.setAttribute('aria-disabled', String(this.disabled || this.loading));
    }
  }

  private _handleClick(event: MouseEvent) {
    if (this.disabled || this.loading) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (this.type === 'submit') {
      requestAssociatedFormSubmit(this, {
        event,
        internals: this._internals,
        disabled: this.disabled || this.loading,
      });
      return;
    } else if (this.type === 'reset') {
      event.preventDefault();
      resetAssociatedForm(this, this._internals);
    }
  }

  render() {
    return html`
      <button
        part="button"
        type=${this.type}
        ?disabled=${this.disabled}
        aria-label=${this.label || nothing}
        aria-busy=${this.loading ? 'true' : nothing}
        @click=${this._handleClick}
      >
        ${this.loading
          ? html`<span class="loading-spinner" aria-hidden="true"></span>`
          : nothing}
        <slot></slot>
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-icon-button': AmIconButton;
  }
}
