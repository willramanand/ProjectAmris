import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { resetStyles } from '../../styles/reset.css.js';
import { FloatingPositionController } from '../../internal/controllers/floating-position.js';
import { ValidationController } from '../../internal/controllers/validation.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';
import {
  isFormFallbackEnabled,
  syncFormFallback,
  teardownFormFallback,
  warnBelowFloorOnce,
} from '../../internal/helpers/form-participation.js';
import { prefetchFloating } from '../../internal/helpers/lazy-floating.js';
import { uniqueId } from '../../utilities/unique-id.js';

export type RichSelectSize = 'sm' | 'md' | 'lg';

/**
 * Default message surfaced for a required-empty rich-select. The primary
 * focusable is a `role=combobox` trigger button (no native inner input), so the
 * host supplies the `valueMissing` message it mirrors onto
 * `ElementInternals.setValidity` (D-01/FEAT-01).
 */
const VALUE_MISSING_MESSAGE = 'Please fill out this field.';

export interface RichOption {
  value: string;
  label: string;
  description?: string;
  icon?: string;
  disabled?: boolean;
  group?: string;
}

/**
 * Rich Select — a select dropdown with support for descriptions, icons, and groups.
 *
 * Unlike `am-select` (which uses slotted `am-option` elements), Rich Select
 * takes a `RichOption[]` property for fully data-driven rendering.
 *
 * @csspart trigger - The select trigger button
 * @csspart listbox - The dropdown panel
 * @csspart error - The validation error message region
 *
 * @fires {Event} input - Fires on selection
 * @fires {Event} change - Fires on selection
 *
 * @example
 * ```html
 * <am-rich-select label="Assignee" .options=${[
 *   { value: 'alice', label: 'Alice', description: 'Engineering' },
 *   { value: 'bob', label: 'Bob', description: 'Design', icon: '🎨' },
 * ]}></am-rich-select>
 * ```
 */
@customElement('am-rich-select')
export class AmRichSelect extends LitElement {
  static formAssociated = true;

  @property() label = '';
  @property() value = '';
  @property() placeholder = 'Select…';
  @property() name = '';
  @property({ reflect: true }) size: RichSelectSize = 'md';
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
  @property({ type: Boolean, reflect: true }) invalid = false;
  @property({ type: Boolean, reflect: true }) required = false;
  @property({ type: Boolean }) searchable = false;

  @property({ type: Array }) options: RichOption[] = [];

  @state() private _open = false;
  @state() private _focused = false;
  @state() private _highlightedIndex = -1;
  @state() private _searchQuery = '';

  /**
   * Hidden-until-positioned gate (D-02). The listbox stays `visibility:hidden`
   * until the controller's first `computePosition` writes `left/top` (set true
   * in `onPositioned`), so the deferred-loader `await` seam can never paint the
   * listbox at `0,0` before it is anchored. Reset on close so a re-open re-hides
   * until the next reposition resolves. Internal `@state` — not reflected, off
   * the frozen CEM surface.
   */
  @state() private _positioned = false;

  @query('.trigger') private _trigger!: HTMLElement;
  @query('.listbox') private _listbox!: HTMLElement;
  @query('.search-input') private _searchInput!: HTMLInputElement;

  /**
   * Attached form internals, or `null` below the ElementInternals floor where
   * {@link attachInternalsSafe} could not attach (COMPAT-02). Null-safe at every
   * call site; below the floor the opt-in hidden-input fallback (COMPAT-03)
   * mirrors the selected value instead.
   */
  private _internals: ElementInternals | null;

  /**
   * Floating positioning delegated to the shared controller (D-06). Options
   * mirror the previous inline setup exactly: anchored to `.trigger`, fixed
   * strategy, 4px offset, plus a `size` middleware — built from the deferred-
   * loaded `@floating-ui/dom` module — that sets the listbox `min-width` to the
   * trigger width. The controller's base stack (`offset(4) → flip() →
   * shift({padding:8})`) is byte-identical to the former inline stack, so
   * positioning is behavior-neutral. autoUpdate is gated to the open transition
   * — {@link FloatingPositionController.start} on open,
   * {@link FloatingPositionController.stop} on close/disconnect.
   */
  private _floatingController = new FloatingPositionController(this, {
    reference: () => this._trigger,
    floating: () => this._listbox,
    placement: 'bottom-start',
    strategy: 'fixed',
    offset: 4,
    middleware: (mod) => [
      mod.size({
        apply({ rects, elements }) {
          elements.floating.style.minWidth = `${rects.reference.width}px`;
        },
      }),
    ],
    onPositioned: () => {
      // First position resolved — reveal the listbox (hidden-until-positioned, D-02).
      this._positioned = true;
    },
  });

  /** Stable id shared by the error message node and the trigger's aria-describedby. */
  private readonly _errorId = uniqueId('am-rich-select-error');

  /**
   * Resolves the displayed validation message + shown-state from the native
   * constraint message and any consumer-supplied {@link setCustomError} error.
   * Lives on the src/internal boundary — never on the public surface (D-09).
   */
  private _validation = new ValidationController(this, {
    internals: () => this._internals,
    anchor: () => this._trigger,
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
    this._internals = attachInternalsSafe(this);
    // A failed constraint check on form submit fires `invalid` on this host;
    // suppress the browser's default bubble and surface our own message (D-04).
    this.addEventListener('invalid', this._onInvalid);
  }

  static styles = [
    resetStyles,
    css`
      :host { display: flex; flex-direction: column; font-family: var(--am-font-sans); }

      .label {
        display: block;
        font-size: var(--am-text-sm);
        font-weight: var(--am-weight-medium);
        color: var(--am-text);
        margin-bottom: var(--am-space-1-5);
      }

      .trigger {
        all: unset;
        display: flex;
        align-items: center;
        gap: var(--am-space-2);
        box-sizing: border-box;
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-xl);
        corner-shape: squircle;
        background: var(--am-surface);
        cursor: pointer;
        transition: border-color var(--am-duration-fast) var(--am-ease-default),
                    box-shadow var(--am-duration-fast) var(--am-ease-default);
      }

      :host([size='sm']) .trigger { height: var(--am-size-sm); padding-inline: var(--am-space-2-5); font-size: var(--am-text-sm); }
      :host([size='md']) .trigger, :host(:not([size])) .trigger { height: var(--am-size-md); padding-inline: var(--am-space-3); font-size: var(--am-text-sm); }
      :host([size='lg']) .trigger { height: var(--am-size-lg); padding-inline: var(--am-space-4); font-size: var(--am-text-base); }

      .trigger.focused {
        border-color: var(--am-primary);
        box-shadow: 0 0 0 var(--am-focus-ring-width) color-mix(in srgb, var(--am-focus-ring) 25%, transparent);
      }

      .trigger.invalid { border-color: var(--am-danger); }
      :host([disabled]) .trigger,
      :host(:disabled) .trigger { opacity: var(--am-disabled-opacity); cursor: not-allowed; }

      .selected-display {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--am-space-2);
      }

      .selected-icon { flex-shrink: 0; }

      .selected-label {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--am-text);
      }

      .placeholder { color: var(--am-text-tertiary); }

      .chevron {
        width: 1rem; height: 1rem;
        color: var(--am-text-tertiary);
        flex-shrink: 0;
        transition: transform var(--am-duration-fast) var(--am-ease-default);
      }

      .chevron.open { transform: rotate(180deg); }

      .listbox {
        position: fixed;
        z-index: var(--am-z-dropdown);
        background: var(--am-surface-raised);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-xl);
        corner-shape: squircle;
        box-shadow: var(--am-shadow-lg);
        padding: var(--am-space-1);
        width: max-content;
        max-height: 20rem;
        overflow-y: auto;
        opacity: 0;
        /* Hidden-until-positioned (D-02): stay unpainted until the controller's
           first computePosition writes left/top, so the deferred-loader await
           seam never flashes the listbox at 0,0. */
        visibility: hidden;
        pointer-events: none;
        transition: opacity var(--am-duration-fast) var(--am-ease-default);
      }

      .listbox.open.positioned { opacity: 1; visibility: visible; pointer-events: auto; }

      .search-wrapper {
        padding: var(--am-space-1) var(--am-space-2) var(--am-space-2);
        position: sticky;
        top: 0;
        background: var(--am-surface-raised);
      }

      .search-input {
        all: unset;
        width: 100%;
        box-sizing: border-box;
        padding: var(--am-space-1-5) var(--am-space-2);
        font-size: var(--am-text-sm);
        color: var(--am-text);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-md);
        corner-shape: squircle;
      }

      .search-input::placeholder { color: var(--am-text-tertiary); }

      .group-label {
        padding: var(--am-space-2) var(--am-space-3) var(--am-space-1);
        font-size: var(--am-text-xs);
        font-weight: var(--am-weight-semibold);
        color: var(--am-text-tertiary);
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }

      .option {
        display: flex;
        align-items: center;
        gap: var(--am-space-2-5);
        padding: var(--am-space-2) var(--am-space-3);
        border-radius: var(--am-radius-md);
        corner-shape: squircle;
        cursor: pointer;
        transition: background var(--am-duration-fast) var(--am-ease-default);
      }

      .option:hover, .option.highlighted { background: var(--am-hover-overlay); }
      .option.selected { color: var(--am-primary); }
      .option.disabled { opacity: var(--am-disabled-opacity); pointer-events: none; }

      .option-icon { flex-shrink: 0; font-size: 1.125rem; }

      .option-content {
        flex: 1;
        min-width: 0;
      }

      .option-label {
        font-size: var(--am-text-sm);
        color: var(--am-text);
      }

      .option.selected .option-label { color: var(--am-primary); font-weight: var(--am-weight-medium); }

      .option-description {
        font-size: var(--am-text-xs);
        color: var(--am-text-tertiary);
        margin-top: 1px;
      }

      .check {
        width: 0.875rem; height: 0.875rem;
        color: var(--am-primary);
        flex-shrink: 0;
      }

      .empty {
        padding: var(--am-space-4);
        text-align: center;
        font-size: var(--am-text-sm);
        color: var(--am-text-tertiary);
      }

      .error-text {
        display: var(--_am-error-display, block);
        margin-top: var(--am-space-1);
        color: var(--am-danger);
        font-size: var(--am-text-sm);
        line-height: 1.3;
      }

      @media (prefers-reduced-motion: reduce) {
        .trigger, .chevron, .listbox, .option { transition: none; }
      }
    `,
  ];

  private _defaultValue = '';
  private _defaultCaptured = false;

  connectedCallback() {
    super.connectedCallback();
    if (!this._defaultCaptured) {
      this._defaultCaptured = true;
      this._defaultValue = this.value;
    }
    document.addEventListener('click', this._handleOutsideClick);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('click', this._handleOutsideClick);
    // The floating autoUpdate teardown is mirrored in the controller's
    // hostDisconnected (invoked during super.disconnectedCallback above).
    // Remove the below-floor hidden-input mirror (if one was created) so a
    // disconnect leaves no stale light-DOM node (COMPAT-03 teardown).
    teardownFormFallback(this);
  }

  protected updated(changed: PropertyValues) {
    if (changed.has('value')) {
      this._internals?.setFormValue(this.value);
      // Below the ElementInternals floor (internals null): the XOR-gated opt-in
      // hidden-input fallback mirrors the selected value (COMPAT-03), else a
      // one-time dev warning.
      if (!this._internals) {
        isFormFallbackEnabled()
          ? syncFormFallback(this, {
              name: this.name,
              value: this.value,
              required: this.required,
              disabled: this.disabled,
            })
          : warnBelowFloorOnce('am-rich-select');
      }
    }
    if (changed.has('_open')) {
      if (this._open) {
        this._floatingController.start();
      } else {
        this._floatingController.stop();
        // Re-hide until the next open repositions (hidden-until-positioned, D-02).
        this._positioned = false;
      }
    }
    // Native constraint validity is computed from the required/empty state (no
    // inner native input) and mirrored onto internals post-render; this
    // reflection may schedule one further bounded update.
    this._syncValidation();
  }

  /**
   * Mirror the control's required/empty validity onto ElementInternals, then
   * reflect the controller's resolved message + shown-state into render state
   * and the `invalid` attribute. Never throws; bounded (idempotent) re-render.
   */
  private _syncValidation(): void {
    const anchor = this._trigger;
    if (anchor) {
      if (this.required && this.value === '') {
        this._internals?.setValidity({ valueMissing: true }, VALUE_MISSING_MESSAGE, anchor);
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

  /**
   * Set or clear a custom validation error (e.g. a server-side rejection).
   *
   * A non-empty message overrides the native constraint message and is shown
   * immediately; passing `''` clears the custom error and falls back to the
   * native constraint message (if any). Custom message wins over native (D-03).
   *
   * @param message - The error text to display, or `''` to clear to native.
   */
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
    this._close();
    this._submitFailed = false;
    this._validation.reset();
  }

  formStateRestoreCallback(state: string | File | FormData | null): void {
    if (typeof state === 'string') {
      this.value = state;
    }
  }

  private _handleOutsideClick = (e: MouseEvent) => {
    if (this._open && !e.composedPath().includes(this)) {
      this._close();
    }
  };

  /**
   * Warm the deferred floating-ui chunk on trigger intent (D-03) so the module
   * is usually resolved by the time {@link FloatingPositionController.start}
   * awaits it on open — keeping the open→position→reveal ordering tight. A
   * wasted hover/focus fetch is accepted cost.
   */
  private _handlePrefetch = () => {
    prefetchFloating();
  };

  private get _filteredOptions(): RichOption[] {
    if (!this._searchQuery) return this.options;
    const q = this._searchQuery.toLowerCase();
    return this.options.filter(o =>
      o.label.toLowerCase().includes(q) ||
      (o.description?.toLowerCase().includes(q))
    );
  }

  private get _selectedOption(): RichOption | undefined {
    return this.options.find(o => o.value === this.value);
  }

  private _toggleOpen() {
    if (this.disabled) return;
    this._open = !this._open;
    if (this._open) {
      this._highlightedIndex = -1;
      this._searchQuery = '';
      requestAnimationFrame(() => this._searchInput?.focus());
    }
  }

  private _close() {
    this._open = false;
    this._searchQuery = '';
    this._highlightedIndex = -1;
  }

  private _select(option: RichOption) {
    if (option.disabled) return;
    this.value = option.value;
    this._close();
    this._trigger?.focus();
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  private _handleSearchInput(e: Event) {
    this._searchQuery = (e.target as HTMLInputElement).value;
    this._highlightedIndex = -1;
  }

  private _partitionedOptions(): { ungrouped: RichOption[]; groups: Map<string, RichOption[]>; ordered: RichOption[] } {
    const filtered = this._filteredOptions;
    const groups = new Map<string, RichOption[]>();
    const ungrouped: RichOption[] = [];
    for (const opt of filtered) {
      if (opt.group) {
        let arr = groups.get(opt.group);
        if (!arr) {
          arr = [];
          groups.set(opt.group, arr);
        }
        arr.push(opt);
      } else {
        ungrouped.push(opt);
      }
    }
    const ordered: RichOption[] = [...ungrouped];
    for (const opts of groups.values()) ordered.push(...opts);
    return { ungrouped, groups, ordered };
  }

  private _handleKeydown(e: KeyboardEvent) {
    const options = this._partitionedOptions().ordered.filter(o => !o.disabled);

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!this._open) { this._toggleOpen(); return; }
        this._highlightedIndex = Math.min(this._highlightedIndex + 1, options.length - 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this._highlightedIndex = Math.max(this._highlightedIndex - 1, 0);
        break;
      case 'Enter':
        e.preventDefault();
        if (this._open && this._highlightedIndex >= 0) {
          const target = options[this._highlightedIndex];
          if (target) this._select(target);
        } else {
          this._toggleOpen();
        }
        break;
      case 'Escape':
        if (this._open) { e.preventDefault(); this._close(); this._trigger?.focus(); }
        break;
    }
  }

  private _renderOptions() {
    const { ungrouped, groups, ordered } = this._partitionedOptions();
    if (ordered.length === 0) return html`<div class="empty">No options</div>`;

    const enabled = ordered.filter(o => !o.disabled);
    const highlightedOption =
      this._highlightedIndex >= 0 ? enabled[this._highlightedIndex] : undefined;

    const renderOption = (opt: RichOption) => {
      const selected = opt.value === this.value;
      const isHighlighted = opt === highlightedOption;
      return html`
        <div class="option ${selected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''} ${opt.disabled ? 'disabled' : ''}"
          role="option" aria-selected=${selected ? 'true' : 'false'}
          aria-disabled=${opt.disabled ? 'true' : nothing}
          @click=${() => this._select(opt)}>
          ${opt.icon ? html`<span class="option-icon">${opt.icon}</span>` : nothing}
          <div class="option-content">
            <div class="option-label">${opt.label}</div>
            ${opt.description ? html`<div class="option-description">${opt.description}</div>` : nothing}
          </div>
          ${selected ? html`<svg class="check" viewBox="0 0 14 14" fill="none">
            <polyline points="2.5,7 5.5,10 11.5,4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>` : nothing}
        </div>
      `;
    };

    return html`
      ${repeat(ungrouped, opt => opt.value, renderOption)}
      ${repeat([...groups.entries()], ([group]) => group, ([group, opts]) => html`
        <div class="group-label">${group}</div>
        ${repeat(opts, opt => opt.value, renderOption)}
      `)}
    `;
  }

  render() {
    const selected = this._selectedOption;

    return html`
      ${this.label ? html`<span class="label">${this.label}</span>` : nothing}
      <button class="trigger ${this._focused ? 'focused' : ''} ${this.invalid ? 'invalid' : ''}"
        part="trigger"
        type="button"
        role="combobox"
        aria-expanded=${String(this._open)}
        aria-haspopup="listbox"
        aria-invalid=${this.invalid ? 'true' : nothing}
        aria-describedby=${this._showError ? this._errorId : nothing}
        aria-label=${this.label || nothing}
        ?disabled=${this.disabled}
        @click=${this._toggleOpen}
        @pointerenter=${this._handlePrefetch}
        @focus=${() => { this._focused = true; this._handlePrefetch(); }}
        @blur=${() => { this._focused = false; this._validation.markTouched(); }}
        @keydown=${this._handleKeydown}>
        <div class="selected-display">
          ${selected
            ? html`
                ${selected.icon ? html`<span class="selected-icon">${selected.icon}</span>` : nothing}
                <span class="selected-label">${selected.label}</span>
              `
            : html`<span class="selected-label placeholder">${this.placeholder}</span>`}
        </div>
        <svg class="chevron ${this._open ? 'open' : ''}" viewBox="0 0 16 16" fill="none">
          <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <div class="listbox ${this._open ? 'open' : ''} ${this._positioned ? 'positioned' : ''}" part="listbox">
        ${this.searchable ? html`
          <div class="search-wrapper">
            <input class="search-input" type="text" placeholder="Search…"
              aria-label="Filter options"
              .value=${this._searchQuery}
              @input=${this._handleSearchInput}
              @keydown=${this._handleKeydown} />
          </div>
        ` : nothing}
        <div role="listbox" aria-label=${this.label || 'Options'}>
          ${this._renderOptions()}
        </div>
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
    'am-rich-select': AmRichSelect;
  }
}
