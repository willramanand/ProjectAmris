import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { resetStyles, focusRingStyles } from '../../styles/reset.css.js';
import { requestAssociatedFormSubmit, resetAssociatedForm } from '../../utilities/form-actions.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';
import { warnBelowFloorOnce } from '../../internal/helpers/form-participation.js';

export type ButtonVariant =
  | 'primary'
  | 'outlined'
  | 'ghost'
  | 'subtle'
  | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * @slot - Button label content
 * @slot prefix - Leading icon or element
 * @slot suffix - Trailing icon or element
 *
 * @csspart button - The native button element
 * @csspart label - The label span wrapping the default slot
 *
 * @cssprop --am-button-radius - Override corner radius (default: --am-radius-xl)
 * @cssprop --am-button-font-weight - Override font weight (default: --am-weight-semibold)
 */
@customElement('am-button')
export class AmButton extends LitElement {
  static formAssociated = true;

  @property({ reflect: true })
  variant: ButtonVariant = 'primary';

  @property({ reflect: true })
  size: ButtonSize = 'md';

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

  @property({ type: Boolean, reflect: true })
  loading = false;

  @property()
  type: 'button' | 'submit' | 'reset' = 'button';

  @property() name = '';
  @property() value = '';

  @property({ attribute: 'aria-label' })
  label: string | null = null;

  /**
   * Attached form internals, or `null` below the ElementInternals floor where
   * {@link attachInternalsSafe} could not attach (COMPAT-02). All call sites
   * null-safe this so the button still constructs, connects, and renders.
   */
  private _internals: ElementInternals | null;

  constructor() {
    super();
    this._internals = attachInternalsSafe(this);
  }

  /** The form this button is associated with, if any. */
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
        gap: var(--am-space-2);
        box-sizing: border-box;
        cursor: pointer;
        user-select: none;
        white-space: nowrap;
        text-decoration: none;
        font-family: var(--am-font-sans);
        font-weight: var(--am-button-font-weight, var(--am-weight-medium));
        border-radius: var(--am-button-radius, var(--am-radius-xl));
        corner-shape: squircle;
        transition:
          background var(--am-duration-fast) var(--am-ease-default),
          color var(--am-duration-fast) var(--am-ease-default),
          border-color var(--am-duration-fast) var(--am-ease-default),
          box-shadow var(--am-duration-fast) var(--am-ease-default),
          opacity var(--am-duration-fast) var(--am-ease-default),
          transform var(--am-duration-fast) var(--am-ease-spring);
        position: relative;
      }

      :host([size='sm']) button,
      button.sm {
        height: var(--am-size-sm);
        padding-inline: var(--am-space-3);
        font-size: var(--am-text-sm);
        border-radius: var(--am-button-radius, var(--am-radius-lg));
      }

      :host([size='md']) button,
      :host(:not([size])) button,
      button.md {
        height: var(--am-size-md);
        padding-inline: var(--am-space-4);
        font-size: var(--am-text-sm);
      }

      :host([size='lg']) button,
      button.lg {
        height: var(--am-size-lg);
        padding-inline: var(--am-space-6);
        font-size: var(--am-text-base);
      }

      :host([variant='primary']) button,
      :host(:not([variant])) button {
        background: var(--am-primary);
        color: var(--am-primary-text);
      }

      :host([variant='primary']) button:hover,
      :host(:not([variant])) button:hover {
        background: var(--am-primary-hover);
      }

      :host([variant='primary']) button:active,
      :host(:not([variant])) button:active {
        background: var(--am-primary-active);
        transform: scale(0.98);
      }

      :host([variant='outlined']) button {
        background: transparent;
        color: var(--am-text);
        border: var(--am-border-1) solid var(--am-border-strong);
      }

      :host([variant='outlined']) button:hover {
        background: var(--am-hover-overlay);
        border-color: var(--am-text-secondary);
      }

      :host([variant='outlined']) button:active {
        background: var(--am-active-overlay);
        transform: scale(0.98);
      }

      :host([variant='ghost']) button {
        background: transparent;
        color: var(--am-text);
      }

      :host([variant='ghost']) button:hover {
        background: var(--am-hover-overlay);
      }

      :host([variant='ghost']) button:active {
        background: var(--am-active-overlay);
        transform: scale(0.98);
      }

      :host([variant='subtle']) button {
        background: var(--am-primary-subtle);
        color: var(--am-primary-subtle-text, var(--am-primary));
      }

      :host([variant='subtle']) button:hover {
        background: var(--am-primary-subtle-hover);
      }

      :host([variant='subtle']) button:active {
        background: var(--am-primary-subtle-hover);
        transform: scale(0.98);
      }

      :host([variant='danger']) button {
        background: var(--am-danger);
        color: var(--am-color-neutral-0);
      }

      :host([variant='danger']) button:hover {
        background: var(--am-danger-hover);
      }

      :host([variant='danger']) button:active {
        background: var(--am-danger-active);
        transform: scale(0.98);
      }

      :host([disabled]) button,
      :host(:disabled) button {
        opacity: var(--am-disabled-opacity);
        cursor: not-allowed;
        pointer-events: none;
      }

      :host([loading]) button {
        cursor: wait;
        pointer-events: none;
      }

      .label {
        display: inline-flex;
        align-items: center;
      }

      :host([loading]) .label {
        visibility: hidden;
      }

      :host([loading]) ::slotted([slot='prefix']),
      :host([loading]) ::slotted([slot='suffix']) {
        visibility: hidden;
      }

      .spinner-overlay {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .loading-spinner {
        width: 1em;
        height: 1em;
        border-radius: var(--am-radius-full);
        border: 2px solid currentColor;
        border-top-color: transparent;
        animation: button-spin 0.6s linear infinite;
        opacity: 0.8;
      }

      @keyframes button-spin {
        to {
          transform: rotate(360deg);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        button {
          transition: none;
        }
        button:active {
          transform: none;
        }
        .loading-spinner {
          animation-duration: 1.5s;
        }
      }
    `,
  ];

  protected updated(changed: PropertyValues) {
    if (changed.has('disabled') || changed.has('loading')) {
      this.setAttribute(
        'aria-disabled',
        String(this.disabled || this.loading)
      );
    }
    // Below the ElementInternals floor (`_internals` is null) a submit/reset
    // button cannot drive its associated form via ElementInternals, and a button
    // has no value to mirror into a hidden-input fallback — so there is no
    // fallback branch here, only the one-time DX warning (D-04) pointing at the
    // opt-in. Deduped globally by warnBelowFloorOnce.
    if (!this._internals) {
      warnBelowFloorOnce('am-button');
    }
  }

  private handleClick(event: Event) {
    if (this.disabled || this.loading || this.type === 'button') {
      return;
    }

    if (this.type === 'submit') {
      requestAssociatedFormSubmit(this, {
        event,
        internals: this._internals,
        disabled: this.disabled || this.loading,
      });
      return;
    }

    if (this.type === 'reset') {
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
        aria-label=${this.label || (this.loading ? 'Loading' : nothing)}
        aria-busy=${this.loading ? 'true' : nothing}
        class=${classMap({
          [this.size]: true,
          [this.variant]: true,
        })}
        @click=${this.handleClick}
      >
        <slot name="prefix"></slot>
        <span class="label" part="label">
          <slot></slot>
        </span>
        <slot name="suffix"></slot>
        ${this.loading
          ? html`
              <span class="spinner-overlay" aria-hidden="true">
                <span class="loading-spinner"></span>
              </span>
            `
          : nothing}
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-button': AmButton;
  }
}

