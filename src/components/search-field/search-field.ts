import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { resetStyles } from '../../styles/reset.css.js';
import { requestAssociatedFormSubmit } from '../../utilities/form-actions.js';
import { ValidationController } from '../../internal/controllers/validation.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';
import {
  isFormFallbackEnabled,
  syncFormFallback,
  teardownFormFallback,
  warnBelowFloorOnce,
} from '../../internal/helpers/form-participation.js';
import { uniqueId } from '../../utilities/unique-id.js';

export type SearchFieldSize = 'sm' | 'md' | 'lg';

/**
 * SearchField — a search-optimized input with a search icon prefix and
 * clear button. Built standalone (no am-input wrapping) to avoid shadow
 * DOM nesting issues.
 *
 * @csspart wrapper - The outer wrapper div
 * @csspart input - The native input element
 * @csspart clear - The clear button
 * @csspart error - The validation error message region
 *
 * @fires {Event} input - Fires on input
 * @fires {Event} change - Fires on change
 * @fires {CustomEvent<void>} am-clear - Fires when the clear button is clicked
 * @fires {CustomEvent<{ value: string }>} am-search - Fires on Enter key press with { value } detail
 *
 * @example
 * ```html
 * <am-search-field placeholder="Search items..."></am-search-field>
 * <am-search-field size="lg" placeholder="Find anything"></am-search-field>
 * ```
 */
@customElement('am-search-field')
export class AmSearchField extends LitElement {
  static formAssociated = true;

  @property() value = '';
  @property() placeholder = 'Search...';
  @property({ reflect: true }) size: SearchFieldSize = 'md';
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
  @property({ type: Boolean, reflect: true }) required = false;
  @property({ type: Boolean, reflect: true }) invalid = false;
  @property() name = '';

  @query('input') private inputEl!: HTMLInputElement;

  private _internals: ElementInternals | null;
  private readonly _errorId = uniqueId('am-search-error');
  private _validation = new ValidationController(this, {
    internals: () => this._internals,
    anchor: () => this.inputEl,
    describedById: this._errorId,
  });

  @state() private _focused = false;
  @state() private _errorMessage = '';
  @state() private _showError = false;
  @state() private _submitFailed = false;
  private _invalidFromValidation = false;
  private _defaultValue = '';
  private _defaultCaptured = false;

  constructor() {
    super();
    this._internals = attachInternalsSafe(this);
    this.addEventListener('invalid', this._onInvalid);
  }

  static styles = [
    resetStyles,
    css`
      :host {
        display: block;
      }

      .wrapper {
        display: flex;
        align-items: center;
        gap: var(--am-space-2);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-xl);
        corner-shape: squircle;
        background: var(--am-surface);
        transition:
          border-color var(--am-duration-fast) var(--am-ease-default),
          box-shadow var(--am-duration-fast) var(--am-ease-default);
        color: var(--am-text);
        cursor: text;
      }

      .wrapper:hover:not(.disabled) {
        border-color: var(--am-border-strong);
      }

      .wrapper.focused {
        border-color: var(--am-primary);
        box-shadow: 0 0 0 var(--am-focus-ring-width) color-mix(in srgb, var(--am-focus-ring) 25%, transparent);
      }

      .wrapper.invalid {
        border-color: var(--am-danger);
      }

      .wrapper.invalid.focused {
        box-shadow: 0 0 0 var(--am-focus-ring-width) color-mix(in srgb, var(--am-danger) 25%, transparent);
      }

      .wrapper.disabled {
        opacity: var(--am-disabled-opacity);
        cursor: not-allowed;
      }

      /* ---- Sizes ---- */

      :host([size='sm']) .wrapper {
        height: var(--am-size-sm);
        padding-inline: var(--am-space-2-5);
        font-size: var(--am-text-sm);
      }

      :host([size='md']) .wrapper,
      :host(:not([size])) .wrapper {
        height: var(--am-size-md);
        padding-inline: var(--am-space-3);
        font-size: var(--am-text-sm);
      }

      :host([size='lg']) .wrapper {
        height: var(--am-size-lg);
        padding-inline: var(--am-space-4);
        font-size: var(--am-text-base);
      }

      /* ---- Search icon ---- */

      .search-icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 1rem;
        height: 1rem;
        color: var(--am-text-tertiary);
        flex-shrink: 0;
      }

      /* ---- Input ---- */

      input {
        all: unset;
        flex: 1;
        min-width: 0;
        font: inherit;
        color: inherit;
        line-height: 1.25;
      }

      input::placeholder {
        color: var(--am-text-tertiary);
      }

      input:disabled {
        cursor: not-allowed;
      }

      /* ---- Clear button ---- */

      .clear-btn {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 1.25rem;
        height: 1.25rem;
        border-radius: var(--am-radius-full);
        cursor: pointer;
        color: var(--am-text-tertiary);
        flex-shrink: 0;
        transition:
          color var(--am-duration-fast) var(--am-ease-default),
          background var(--am-duration-fast) var(--am-ease-default);
      }

      .clear-btn:hover {
        color: var(--am-text);
        background: var(--am-hover-overlay);
      }

      .clear-btn:focus-visible {
        outline: var(--am-focus-ring-width) solid var(--am-focus-ring);
        outline-offset: var(--am-focus-ring-offset);
      }

      .error-text {
        display: var(--_am-error-display, block);
        margin-top: var(--am-space-1);
        color: var(--am-danger);
        font-size: var(--am-text-sm);
        line-height: 1.3;
      }

      @media (prefers-reduced-motion: reduce) {
        .wrapper,
        .clear-btn {
          transition: none;
        }
      }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    if (!this._defaultCaptured) {
      this._defaultCaptured = true;
      this._defaultValue = this.value;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    teardownFormFallback(this);
  }

  protected updated(changed: PropertyValues) {
    if (changed.has('value')) {
      this._internals?.setFormValue(this.value);
    }
    if (!this._internals) {
      if (isFormFallbackEnabled()) {
        syncFormFallback(this, {
          name: this.name,
          value: this.value,
          required: this.required,
          disabled: this.disabled,
        });
      } else {
        warnBelowFloorOnce('am-search-field');
      }
    }
    this._syncValidation();
  }

  private _syncValidation(): void {
    const input = this.inputEl;
    if (input) {
      if (input.validity.valueMissing) {
        this._internals?.setValidity({ valueMissing: true }, input.validationMessage, input);
      } else {
        this._internals?.setValidity({});
      }
    }

    const show = this._validation.invalid;
    const message = show ? this._validation.message : '';

    if (message !== this._errorMessage) {
      this._errorMessage = message;
    }
    if (show !== this._showError) {
      this._showError = show;
      if (show) {
        this.invalid = true;
        this._invalidFromValidation = true;
      } else if (this._invalidFromValidation) {
        this.invalid = false;
        this._invalidFromValidation = false;
      }
    }
    if (!show) {
      this._submitFailed = false;
    }
  }

  private _onInvalid = (event: Event): void => {
    event.preventDefault();
    this._submitFailed = true;
    this._validation.markTouched();
  };

  setCustomError(message: string): void {
    this._validation.setCustomError(message);
  }

  get form(): HTMLFormElement | null { return this._validation.form; }
  get validity(): ValidityState | undefined { return this._validation.validity; }
  get validationMessage(): string { return this._validation.validationMessage; }
  get willValidate(): boolean { return this._validation.willValidate; }
  checkValidity(): boolean { return this._validation.checkValidity(); }
  reportValidity(): boolean { return this._validation.reportValidity(); }
  setCustomValidity(message: string): void { this.setCustomError(message); }

  formDisabledCallback(disabled: boolean): void {
    const prev = this.disabled;
    if (this._formDisabled === disabled) return;
    this._formDisabled = disabled;
    this.requestUpdate('disabled', prev);
  }

  formResetCallback(): void {
    this.value = this._defaultValue;
    if (this.inputEl) this.inputEl.value = this._defaultValue;
    this._submitFailed = false;
    this._validation.reset();
  }

  formStateRestoreCallback(state: string | File | FormData | null): void {
    if (typeof state === 'string') {
      this.value = state;
      if (this.inputEl) this.inputEl.value = state;
    }
  }

  private _handleInput(e: Event) {
    const input = e.target as HTMLInputElement;
    this.value = input.value;
  }

  private _handleChange(e: Event) {
    this.value = (e.target as HTMLInputElement).value;
    // Native <input> change events are composed: false and stop at the shadow boundary.
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  private _handleFocus() {
    this._focused = true;
  }

  private _handleBlur() {
    this._focused = false;
    this._validation.markTouched();
  }

  private _handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      this._validation.markTouched();
      this.dispatchEvent(
        new CustomEvent('am-search', {
          detail: { value: this.value },
          bubbles: true,
          composed: true,
        })
      );

      requestAssociatedFormSubmit(this, {
        event: e,
        internals: this._internals,
        disabled: this.disabled,
      });
    }
    if (e.key === 'Escape') {
      this._handleClear();
    }
  }

  private _handleClear() {
    this.value = '';
    if (this.inputEl) {
      this.inputEl.value = '';
      this.inputEl.focus();
    }
    this.dispatchEvent(
      new CustomEvent('am-clear', { bubbles: true, composed: true })
    );
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  private _handleWrapperClick() {
    this.inputEl?.focus();
  }

  /** Programmatically focus the input. */
  focus(options?: FocusOptions) {
    this.inputEl?.focus(options);
  }

  render() {
    const showClear = this.value.length > 0 && !this.disabled;

    const wrapperClasses = [
      'wrapper',
      this._focused ? 'focused' : '',
      this.invalid ? 'invalid' : '',
      this.disabled ? 'disabled' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return html`
      <div class=${wrapperClasses} part="wrapper" @click=${this._handleWrapperClick}>
        <span class="search-icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M7.25 12.5a5.25 5.25 0 100-10.5 5.25 5.25 0 000 10.5zM14 14l-3.6-3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
        <input
          part="input"
          type="search"
          .value=${this.value}
          placeholder=${this.placeholder}
          name=${this.name || nothing}
          ?disabled=${this.disabled}
          ?required=${this.required}
          aria-label=${this.placeholder}
          aria-invalid=${this.invalid ? 'true' : nothing}
          aria-describedby=${this._showError ? this._errorId : nothing}
          @input=${this._handleInput}
          @change=${this._handleChange}
          @focus=${this._handleFocus}
          @blur=${this._handleBlur}
          @keydown=${this._handleKeydown}
        />
        ${showClear
          ? html`
              <button
                class="clear-btn"
                part="clear"
                type="button"
                aria-label="Clear"
                @click=${this._handleClear}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M9 3L3 9M3 3l6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
              </button>
            `
          : nothing}
      </div>
      ${this._showError
        ? html`<div
            id=${this._errorId}
            part="error"
            class="error-text"
            role=${this._submitFailed ? 'alert' : nothing}
            aria-live=${this._submitFailed ? 'off' : 'polite'}
          >${this._errorMessage}</div>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-search-field': AmSearchField;
  }
}
