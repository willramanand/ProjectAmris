import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { resetStyles } from '../../styles/reset.css.js';
import { ValidationController } from '../../internal/controllers/validation.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';
import {
  isFormFallbackEnabled,
  syncFormFallback,
  teardownFormFallback,
  warnBelowFloorOnce,
} from '../../internal/helpers/form-participation.js';
import { uniqueId } from '../../utilities/unique-id.js';

/**
 * Textarea — a styled multi-line text input with a Pegasus-style
 * floating label that animates upward when focused or filled.
 *
 * @csspart textarea - The native textarea element
 * @csspart wrapper - The outer wrapper
 * @csspart label - The floating label element
 * @csspart clear - The clear button
 * @csspart error - The validation error message region
 *
 * @cssprop --am-textarea-radius - Override border radius
 * @cssprop --am-textarea-min-height - Override minimum height
 *
 * @fires {Event} input - Fires on input
 * @fires {Event} change - Fires on change
 * @fires {CustomEvent<void>} am-clear - Fires when the clear button is clicked
 *
 * @example
 * ```html
 * <am-textarea label="Message"></am-textarea>
 * <am-textarea label="Bio" clearable></am-textarea>
 * ```
 */
@customElement('am-textarea')
export class AmTextarea extends LitElement {
  static formAssociated = true;

  /** Floating label text. */
  @property() label = '';

  @property() value = '';
  @property() placeholder = '';
  @property() name = '';
  @property({ type: Number }) rows = 3;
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
  @property({ type: Boolean, reflect: true }) readonly = false;
  @property({ type: Boolean, reflect: true }) invalid = false;
  @property({ type: Boolean, reflect: true }) required = false;
  @property({ type: Boolean, reflect: true }) resize = true;
  @property({ type: Boolean, reflect: true }) clearable = false;
  @property({ type: Number }) minlength?: number;
  @property({ type: Number }) maxlength?: number;

  @query('textarea') private textareaEl!: HTMLTextAreaElement;
  /**
   * Attached form internals, or `null` below the ElementInternals floor where
   * {@link attachInternalsSafe} could not attach (COMPAT-02). All call sites
   * null-safe this so the component still constructs and renders.
   */
  private internals: ElementInternals | null;

  /** Stable id shared by the error message node and the textarea's aria-describedby. */
  private readonly _errorId = uniqueId('am-textarea-error');

  /**
   * Resolves the displayed validation message + shown-state from the native
   * constraint message and any consumer-supplied {@link setCustomError} error.
   * Lives on the src/internal boundary — never on the public surface (D-09).
   */
  private _validation = new ValidationController(this, {
    internals: () => this.internals,
    anchor: () => this.textareaEl,
    describedById: this._errorId,
  });

  /** Resolved error text mirrored from the controller for render. */
  @state() private _errorMessage = '';
  /** Whether the error message region is currently shown. */
  @state() private _showError = false;
  /** True once a failed form submit occurred — drives assertive role=alert (D-04). */
  @state() private _submitFailed = false;
  /** Tracks whether the reflected `invalid` attribute is owned by validation. */
  private _invalidFromValidation = false;

  constructor() {
    super();
    this.internals = attachInternalsSafe(this);
    // A failed constraint check on form submit fires `invalid` on this host;
    // suppress the browser's default bubble and surface our own message (D-04).
    this.addEventListener('invalid', this._onInvalid);
  }

  static styles = [
    resetStyles,
    css`
      :host { display: block; }

      .wrapper {
        display: flex;
        position: relative;
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-textarea-radius, var(--am-radius-xl));
        corner-shape: squircle;
        background: var(--am-surface);
        transition:
          border-color var(--am-duration-fast) var(--am-ease-default),
          box-shadow var(--am-duration-fast) var(--am-ease-default);
        cursor: text;
      }

      .wrapper:hover:not(.disabled) { border-color: var(--am-border-strong); }

      .wrapper.focused {
        border-color: var(--am-primary);
        box-shadow: 0 0 0 var(--am-focus-ring-width) color-mix(in srgb, var(--am-focus-ring) 25%, transparent);
      }

      .wrapper.invalid { border-color: var(--am-danger); }
      .wrapper.invalid.focused { box-shadow: 0 0 0 var(--am-focus-ring-width) color-mix(in srgb, var(--am-danger) 25%, transparent); }
      .wrapper.disabled { opacity: var(--am-disabled-opacity); cursor: not-allowed; }

      .textarea-group {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        position: relative;
      }

      textarea {
        all: unset;
        flex: 1;
        min-width: 0;
        font-family: var(--am-font-sans);
        font-size: var(--am-text-sm);
        color: var(--am-text);
        padding: var(--am-space-2-5) var(--am-space-3) var(--am-space-3);
        min-height: var(--am-textarea-min-height, 5rem);
        line-height: var(--am-leading-normal);
        white-space: pre-wrap;
        word-wrap: break-word;
      }

      /* Add top padding when floating label is present */
      .has-label textarea {
        padding-top: 1.625rem;
      }

      /* Hide native placeholder when label is not floated */
      .has-label:not(.floated) textarea::placeholder {
        color: transparent;
      }

      :host([resize]) textarea { resize: vertical; }
      :host(:not([resize])) textarea { resize: none; }

      textarea::placeholder { color: var(--am-text-tertiary); }
      textarea:disabled { cursor: not-allowed; }

      /* ---- Floating label ---- */

      .floating-label {
        position: absolute;
        top: 0.875rem;
        left: var(--am-space-3);
        font-family: var(--am-font-sans);
        font-size: var(--am-text-sm);
        color: var(--am-text-secondary);
        pointer-events: none;
        transform-origin: left center;
        transition:
          top var(--am-duration-normal) var(--am-ease-spring),
          font-size var(--am-duration-normal) var(--am-ease-spring),
          color var(--am-duration-fast) var(--am-ease-default);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: calc(100% - 2rem);
      }

      .floated .floating-label {
        top: 0.3rem;
        font-size: 0.75rem;
        color: var(--am-text-secondary);
      }

      .focused .floating-label {
        color: var(--am-primary);
      }

      .invalid .floating-label {
        color: var(--am-danger);
      }

      /* ---- Clear button ---- */

      .clear-btn {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        position: absolute;
        top: 0.5rem;
        right: 0.5rem;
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

      .clear-btn:hover { color: var(--am-text); background: var(--am-hover-overlay); }
      .clear-btn:focus-visible {
        outline: var(--am-focus-ring-width) solid var(--am-focus-ring);
        outline-offset: var(--am-focus-ring-offset);
      }

      /* ---- Validation message ---- */

      .error-text {
        display: var(--_am-error-display, block);
        margin-top: var(--am-space-1);
        color: var(--am-danger);
        font-size: var(--am-text-sm);
        line-height: 1.3;
      }

      @media (prefers-reduced-motion: reduce) {
        .wrapper, .floating-label, .clear-btn { transition: none; }
      }
    `,
  ];

  @state() private _focused = false;
  private _defaultValue = '';
  private _defaultCaptured = false;

  private get _floated(): boolean {
    return this._focused || this.value.length > 0;
  }

  connectedCallback() {
    super.connectedCallback();
    if (!this._defaultCaptured) {
      this._defaultCaptured = true;
      this._defaultValue = this.value;
    }
  }

  protected updated(changed: PropertyValues) {
    if (changed.has('value')) {
      this.internals?.setFormValue(this.value);
    }
    // COMPAT-03: below the ElementInternals floor (internals is null), mirror the
    // value (and the native `required` constraint) onto a hidden Light-DOM input
    // when the consumer has opted in; otherwise warn once. `minlength`/`maxlength`
    // have no native hidden-input equivalent to project, so those constraints
    // degrade below the floor (documented limit). XOR-gated on `!this.internals`.
    if (!this.internals) {
      if (isFormFallbackEnabled()) {
        syncFormFallback(this, {
          name: this.name,
          value: this.value,
          required: this.required,
          disabled: this.disabled,
        });
      } else {
        warnBelowFloorOnce('am-textarea');
      }
    }
    // Native constraint validity is only knowable from the RENDERED inner
    // <textarea>, so this reflection runs post-render and may schedule one
    // further (bounded, idempotent) update — the standard cost of mirroring
    // native ElementInternals validity into reactive render state.
    this._syncValidation();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    // Remove any Light-DOM fallback mirror so a disconnect leaves no stale node
    // (no-op above the floor, where the fallback never attached).
    teardownFormFallback(this);
  }

  /**
   * Mirror the inner textarea's native constraint validity onto the host
   * ElementInternals (so `validationMessage` is populated), then reflect the
   * controller's resolved message + shown-state into render state and the
   * `invalid` attribute. Never throws; bounded (idempotent) re-render.
   */
  private _syncValidation(): void {
    const control = this.textareaEl;
    if (control) {
      const v = control.validity;
      const flags: ValidityStateFlags = {
        valueMissing: v.valueMissing,
        typeMismatch: v.typeMismatch,
        patternMismatch: v.patternMismatch,
        tooShort: v.tooShort,
        tooLong: v.tooLong,
        rangeUnderflow: v.rangeUnderflow,
        rangeOverflow: v.rangeOverflow,
        stepMismatch: v.stepMismatch,
        badInput: v.badInput,
      };
      const anyInvalid = Object.values(flags).some(Boolean);
      if (anyInvalid) {
        this.internals?.setValidity(flags, control.validationMessage, control);
      } else {
        this.internals?.setValidity({});
      }
    }

    const show = this._validation.invalid;
    // Only hold message text while shown — avoids churning render state with a
    // resolved-but-hidden native message on a pristine (untouched) field.
    const message = show ? this._validation.message : '';

    if (message !== this._errorMessage) {
      this._errorMessage = message;
    }
    if (show !== this._showError) {
      this._showError = show;
      // Reflect :host([invalid]) without clobbering a consumer-set `invalid`
      // attribute — only validation-owned reflections are cleared by validation.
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
    this._validation.markTouched(); // requests update -> willUpdate reflects
  };

  /**
   * Set or clear a custom validation error (e.g. a server-side rejection).
   *
   * A non-empty message overrides the native constraint message and is shown
   * immediately; passing `''` clears the custom error and falls back to the
   * native constraint message (if any). Custom message wins over native.
   *
   * @param message - The error text to display, or `''` to clear to native.
   */
  setCustomError(message: string): void {
    this._validation.setCustomError(message); // requests update -> willUpdate reflects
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
    if (this.textareaEl) this.textareaEl.value = this._defaultValue;
    this._submitFailed = false;
    this._validation.reset();
  }

  formStateRestoreCallback(state: string | File | FormData | null): void {
    if (typeof state === 'string') {
      this.value = state;
      if (this.textareaEl) this.textareaEl.value = state;
    }
  }

  private _handleInput(e: Event) {
    this.value = (e.target as HTMLTextAreaElement).value;
  }

  private _handleChange(e: Event) {
    this.value = (e.target as HTMLTextAreaElement).value;
    // Native <textarea> change events are composed: false and stop at the shadow boundary.
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  private _handleFocus() { this._focused = true; }
  private _handleBlur() {
    this._focused = false;
    // D-01 timing gate: a native constraint error may surface only after the
    // field is touched (blur), never on first paint.
    this._validation.markTouched();
  }

  private _handleClear() {
    this.value = '';
    if (this.textareaEl) {
      this.textareaEl.value = '';
      this.textareaEl.focus();
    }
    this.dispatchEvent(new CustomEvent('am-clear', { bubbles: true, composed: true }));
    this.textareaEl?.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    this.textareaEl?.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  private _handleWrapperClick() {
    this.textareaEl?.focus();
  }

  focus(options?: FocusOptions) { this.textareaEl?.focus(options); }

  render() {
    const hasLabel = !!this.label;
    const floated = hasLabel && this._floated;
    const showClear = this.clearable && this.value.length > 0 && !this.disabled && !this.readonly;

    const classes = [
      'wrapper',
      hasLabel ? 'has-label' : '',
      floated ? 'floated' : '',
      this._focused ? 'focused' : '',
      this.invalid ? 'invalid' : '',
      this.disabled ? 'disabled' : '',
    ].filter(Boolean).join(' ');

    return html`
      <div class=${classes} part="wrapper" @click=${this._handleWrapperClick}>
        <div class="textarea-group">
          ${hasLabel
            ? html`<span class="floating-label" part="label">${this.label}</span>`
            : nothing}
          <textarea
            part="textarea"
            .value=${live(this.value)}
            rows=${this.rows}
            placeholder=${this.placeholder || (hasLabel ? ' ' : nothing)}
            ?disabled=${this.disabled}
            ?readonly=${this.readonly}
            ?required=${this.required}
            minlength=${this.minlength ?? nothing}
            maxlength=${this.maxlength ?? nothing}
            aria-label=${this.label || nothing}
            aria-invalid=${this.invalid ? 'true' : nothing}
            aria-describedby=${this._showError ? this._errorId : nothing}
            @input=${this._handleInput}
            @change=${this._handleChange}
            @focus=${this._handleFocus}
            @blur=${this._handleBlur}
          ></textarea>
        </div>
        ${showClear
          ? html`
              <button class="clear-btn" part="clear" type="button" aria-label="Clear" @click=${this._handleClear}>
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
    'am-textarea': AmTextarea;
  }
}

