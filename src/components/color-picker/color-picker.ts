import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { resetStyles } from '../../styles/reset.css.js';
import { ValidationController } from '../../internal/controllers/validation.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';
import {
  isFormFallbackEnabled,
  syncFormFallback,
  teardownFormFallback,
  warnBelowFloorOnce,
} from '../../internal/helpers/form-participation.js';
import { loadFloating, prefetchFloating } from '../../internal/helpers/lazy-floating.js';
import { uniqueId } from '../../utilities/unique-id.js';

export type ColorPickerSize = 'sm' | 'md' | 'lg';

/** Native-style message shown when a required color-picker has no value (D-01). */
const REQUIRED_MESSAGE = 'Please choose a color.';

/**
 * Color Picker — a visual color selection control with a saturation/brightness
 * area, hue slider, optional opacity slider, and hex/rgb input.
 *
 * @csspart swatch - The color preview swatch
 * @csspart panel - The picker dropdown panel
 * @csspart error - The validation error message region
 *
 * @fires {Event} input - Fires when the color changes
 * @fires {Event} change - Fires when the color changes
 *
 * @example
 * ```html
 * <am-color-picker value="#6366f1"></am-color-picker>
 * <am-color-picker value="#ff5733" show-alpha label="Brand color"></am-color-picker>
 * ```
 */
@customElement('am-color-picker')
export class AmColorPicker extends LitElement {
  static formAssociated = true;

  @property() value = '#000000';
  @property() label = '';
  @property() name = '';
  @property({ reflect: true }) size: ColorPickerSize = 'md';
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
  /** Marks the picker as required — must have a value to satisfy validation. */
  @property({ type: Boolean, reflect: true }) required = false;
  @property({ type: Boolean, attribute: 'show-alpha' }) showAlpha = false;

  /** Predefined swatches. */
  @property({ type: Array }) swatches: string[] = [];

  /** Stable id shared by the error message node and the trigger's aria-describedby. */
  private readonly _errorId = uniqueId('am-color-picker-error');

  /** Resolved error text mirrored from the controller for render. */
  @state() private _errorMessage = '';
  /** Whether the error message region is currently shown. */
  @state() private _showError = false;
  /** True once a failed form submit occurred — drives assertive role=alert (D-04). */
  @state() private _submitFailed = false;
  /** Tracks whether the reflected `invalid` attribute is owned by validation. */
  private _invalidFromValidation = false;

  @state() private _open = false;
  @state() private _hue = 0;
  @state() private _saturation = 100;
  @state() private _brightness = 100;
  @state() private _alpha = 1;
  @state() private _hexInput = '';

  @query('.area') private _area!: HTMLElement;
  @query('.hue-slider') private _hueSlider!: HTMLElement;
  @query('.alpha-slider') private _alphaSlider!: HTMLElement;
  @query('.trigger') private _trigger!: HTMLElement;
  @query('.panel') private _panel!: HTMLElement;

  /**
   * Attached form internals, or `null` below the ElementInternals floor where
   * {@link attachInternalsSafe} could not attach (COMPAT-02). All call sites
   * null-safe this so the picker still constructs, connects, and renders.
   */
  private _internals: ElementInternals | null;
  private _draggingTarget: 'area' | 'hue' | 'alpha' | null = null;
  private _dragRect: DOMRect | null = null;
  private _internalValueChange = false;
  private _globalListenersAttached = false;
  private _dragListenersAttached = false;

  /**
   * Resolves the displayed validation message + shown-state from the required
   * constraint and any consumer-supplied {@link setCustomError} error, anchored
   * on the trigger. Lives on the src/internal boundary — never on the public
   * surface (D-09).
   */
  private _validation = new ValidationController(this, {
    internals: () => this._internals,
    anchor: () => this._trigger,
    describedById: this._errorId,
  });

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
      :host { display: inline-block; font-family: var(--am-font-sans); }
      :host([disabled]),
      :host(:disabled) { opacity: var(--am-disabled-opacity); pointer-events: none; }

      .label {
        display: block;
        font-size: var(--am-text-sm);
        font-weight: var(--am-weight-medium);
        color: var(--am-text);
        margin-bottom: var(--am-space-1-5);
      }

      .trigger {
        all: unset;
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        gap: var(--am-space-2);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-xl);
        corner-shape: squircle;
        background: var(--am-surface);
        font-family: var(--am-font-sans);
        cursor: pointer;
        transition: border-color var(--am-duration-fast) var(--am-ease-default);
      }

      .trigger:focus-visible {
        outline: var(--am-focus-ring-width) solid var(--am-focus-ring);
        outline-offset: var(--am-focus-ring-offset);
      }

      :host([size='sm']) .trigger { height: var(--am-size-sm); padding-inline: var(--am-space-2); font-size: var(--am-text-sm); }
      :host([size='md']) .trigger, :host(:not([size])) .trigger { height: var(--am-size-md); padding-inline: var(--am-space-2-5); font-size: var(--am-text-sm); }
      :host([size='lg']) .trigger { height: var(--am-size-lg); padding-inline: var(--am-space-3); font-size: var(--am-text-base); }

      .trigger:hover { border-color: var(--am-border-strong); }
      .trigger.invalid { border-color: var(--am-danger); }

      .swatch {
        width: 1.5rem; height: 1.5rem;
        border-radius: var(--am-radius-md);
        corner-shape: squircle;
        border: var(--am-border-1) solid var(--am-border);
        flex-shrink: 0;
        background: var(--_swatch-bg);
      }

      .trigger-value {
        color: var(--am-text);
        font-variant-numeric: tabular-nums;
        min-width: 4.5em;
      }

      .panel {
        position: fixed;
        z-index: var(--am-z-dropdown);
        background: var(--am-surface-raised);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-xl);
        corner-shape: squircle;
        box-shadow: var(--am-shadow-lg);
        padding: var(--am-space-3);
        width: 14rem;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--am-duration-fast) var(--am-ease-default);
      }

      .panel.open { opacity: 1; pointer-events: auto; }

      .area {
        position: relative;
        width: 100%;
        height: 8rem;
        border-radius: var(--am-radius-md);
        corner-shape: squircle;
        cursor: crosshair;
        overflow: hidden;
        margin-bottom: var(--am-space-3);
        background-color: var(--_area-bg);
      }

      .area-gradient {
        position: absolute;
        inset: 0;
        background:
          linear-gradient(to top, #000, transparent),
          linear-gradient(to right, #fff, transparent);
      }

      .area-thumb {
        position: absolute;
        width: 0.875rem; height: 0.875rem;
        border-radius: var(--am-radius-full);
        border: 2px solid white;
        box-shadow: 0 0 2px rgba(0,0,0,0.5);
        transform: translate(-50%, -50%);
        pointer-events: none;
        left: var(--_thumb-x);
        top: var(--_thumb-y);
        background: var(--_thumb-bg);
      }

      .slider-row {
        display: flex;
        align-items: center;
        gap: var(--am-space-2);
        margin-bottom: var(--am-space-2);
      }

      .slider-preview {
        width: 1.75rem; height: 1.75rem;
        border-radius: var(--am-radius-md);
        corner-shape: squircle;
        border: var(--am-border-1) solid var(--am-border);
        flex-shrink: 0;
        background: var(--_preview-bg);
      }

      .sliders { flex: 1; display: flex; flex-direction: column; gap: var(--am-space-1-5); }

      .hue-slider, .alpha-slider {
        position: relative;
        width: 100%;
        height: 0.625rem;
        border-radius: var(--am-radius-full);
        cursor: pointer;
      }

      .hue-slider {
        background: linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%);
      }

      .alpha-slider {
        background:
          linear-gradient(to right, transparent, var(--_alpha-color)),
          repeating-conic-gradient(#ccc 0% 25%, white 0% 50%) 0 0 / 8px 8px;
      }

      .slider-thumb {
        position: absolute;
        top: 50%;
        width: 0.875rem; height: 0.875rem;
        border-radius: var(--am-radius-full);
        border: 2px solid white;
        box-shadow: 0 0 2px rgba(0,0,0,0.4);
        transform: translate(-50%, -50%);
        pointer-events: none;
        left: var(--_slider-pos);
        background: var(--_slider-bg);
      }

      .hex-row {
        display: flex;
        align-items: center;
        gap: var(--am-space-2);
      }

      .hex-input {
        all: unset;
        flex: 1;
        font-size: var(--am-text-sm);
        font-variant-numeric: tabular-nums;
        color: var(--am-text);
        padding: var(--am-space-1-5) var(--am-space-2);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-md);
        corner-shape: squircle;
      }

      .swatches {
        display: flex;
        flex-wrap: wrap;
        gap: var(--am-space-1);
        margin-top: var(--am-space-2);
      }

      .swatch-btn {
        all: unset;
        width: 1.25rem; height: 1.25rem;
        border-radius: var(--am-radius-sm);
        corner-shape: squircle;
        border: var(--am-border-1) solid var(--am-border);
        cursor: pointer;
        transition: transform var(--am-duration-fast) var(--am-ease-default);
        background: var(--_swatch-bg);
      }

      .swatch-btn:hover { transform: scale(1.15); }
      .swatch-btn:focus-visible {
        outline: var(--am-focus-ring-width) solid var(--am-focus-ring);
        outline-offset: 1px;
      }

      /* ---- Validation message ---- */

      .error-text {
        display: var(--_am-error-display, block);
        margin-top: var(--am-space-1-5);
        color: var(--am-danger);
        font-size: var(--am-text-sm);
        line-height: 1.3;
      }

      @media (prefers-reduced-motion: reduce) {
        .trigger, .panel, .swatch-btn { transition: none; }
      }
    `,
  ];

  private _defaultValue = '#6366f1';
  private _defaultCaptured = false;

  connectedCallback() {
    super.connectedCallback();
    if (!this._defaultCaptured) {
      this._defaultCaptured = true;
      this._defaultValue = this.value;
    }
    this._parseHex(this.value);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._detachGlobalListeners();
    this._detachDragListeners();
    // Remove any Light-DOM hidden-input mirror appended below the floor (a no-op
    // if none was ever attached), leaving no stale node behind.
    teardownFormFallback(this);
  }

  protected willUpdate(changed: PropertyValues) {
    if (changed.has('value') && !this._internalValueChange) {
      this._parseHex(this.value);
    }
    this._internalValueChange = false;
  }

  protected updated(changed: PropertyValues) {
    this._internals?.setFormValue(this.value);
    // Below the ElementInternals floor (`_internals` is null), the value can only
    // reach an enclosing <form> via the opt-in Light-DOM hidden-input fallback
    // (COMPAT-03). Entered ONLY when `_internals` is null — the same guard that
    // gates setFormValue above (XOR: no double-submit).
    if (!this._internals) {
      if (isFormFallbackEnabled()) {
        syncFormFallback(this, {
          name: this.name,
          value: this.value,
          required: this.required,
          disabled: this.disabled,
        });
      } else {
        warnBelowFloorOnce('am-color-picker');
      }
    }
    if (changed.has('_open')) {
      if (this._open) {
        this._attachGlobalListeners();
        void this._updatePosition();
      } else {
        this._detachGlobalListeners();
      }
    }
    // The required constraint depends on the value, only settled post-render;
    // reflect here (bounded, idempotent extra update).
    this._syncValidation();
  }

  /**
   * Mirror the required constraint onto the host ElementInternals (so
   * `validationMessage` is populated), then reflect the controller's resolved
   * message + shown-state into render state and the `invalid` attribute. Never
   * throws; bounded (idempotent) re-render.
   */
  private _syncValidation(): void {
    const valueMissing = this.required && !this.value;
    if (valueMissing) {
      this._internals?.setValidity({ valueMissing: true }, REQUIRED_MESSAGE, this._trigger);
    } else {
      this._internals?.setValidity({});
    }

    const show = this._validation.invalid;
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
    this._validation.markTouched();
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
    this._parseHex(this.value);
    this._open = false;
    this._submitFailed = false;
    this._validation.reset();
  }

  formStateRestoreCallback(state: string | File | FormData | null): void {
    if (typeof state === 'string') {
      this.value = state;
      this._parseHex(state);
    }
  }

  private _handleTriggerBlur = (): void => {
    // D-01 timing gate: a native constraint error may surface only after the
    // control is touched (blur), never on first paint.
    this._validation.markTouched();
  };

  /**
   * Warm the deferred floating-ui chunk on trigger intent (D-03) so the module is
   * usually resolved by the time the panel opens and {@link _updatePosition}
   * awaits it — keeping the one-shot open→position path tight across the loader gap.
   */
  private _handlePrefetch = (): void => {
    prefetchFloating();
  };

  private _attachGlobalListeners() {
    if (this._globalListenersAttached) return;
    this._globalListenersAttached = true;
    document.addEventListener('click', this._handleOutsideClick);
    document.addEventListener('keydown', this._handleEscapeKey);
  }

  private _detachGlobalListeners() {
    if (!this._globalListenersAttached) return;
    this._globalListenersAttached = false;
    document.removeEventListener('click', this._handleOutsideClick);
    document.removeEventListener('keydown', this._handleEscapeKey);
  }

  private _attachDragListeners() {
    if (this._dragListenersAttached) return;
    this._dragListenersAttached = true;
    document.addEventListener('pointermove', this._handlePointerMove);
    document.addEventListener('pointerup', this._handlePointerUp);
  }

  private _detachDragListeners() {
    if (!this._dragListenersAttached) return;
    this._dragListenersAttached = false;
    document.removeEventListener('pointermove', this._handlePointerMove);
    document.removeEventListener('pointerup', this._handlePointerUp);
    this._draggingTarget = null;
    this._dragRect = null;
  }

  private _handleOutsideClick = (e: MouseEvent) => {
    if (this._open && !e.composedPath().includes(this)) this._open = false;
  };

  private _handleEscapeKey = (e: KeyboardEvent) => {
    if (this._open && e.key === 'Escape') {
      e.preventDefault();
      this._open = false;
      this._trigger?.focus();
    }
  };

  // --- Color conversion helpers ---

  private _parseHex(hex: string) {
    const clean = hex.replace('#', '');
    let r = 0, g = 0, b = 0, a = 1;
    if (clean.length >= 6) {
      r = parseInt(clean.slice(0, 2), 16);
      g = parseInt(clean.slice(2, 4), 16);
      b = parseInt(clean.slice(4, 6), 16);
      if (clean.length === 8) a = parseInt(clean.slice(6, 8), 16) / 255;
    }
    const [h, s, v] = this._rgbToHsv(r, g, b);
    this._hue = h;
    this._saturation = s;
    this._brightness = v;
    this._alpha = a;
    this._hexInput = hex;
  }

  private _rgbToHsv(r: number, g: number, b: number): [number, number, number] {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d > 0) {
      if (max === r) h = ((g - b) / d + 6) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    const s = max > 0 ? (d / max) * 100 : 0;
    const v = max * 100;
    return [h, s, v];
  }

  private _hsvToRgb(h: number, s: number, v: number): [number, number, number] {
    s /= 100; v /= 100;
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255),
    ];
  }

  private _toHex(): string {
    const [r, g, b] = this._hsvToRgb(this._hue, this._saturation, this._brightness);
    const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    if (this.showAlpha && this._alpha < 1) {
      return hex + Math.round(this._alpha * 255).toString(16).padStart(2, '0');
    }
    return hex;
  }

  private _emitChange() {
    this._internalValueChange = true;
    this.value = this._toHex();
    this._hexInput = this.value;
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  // --- Interaction handlers ---

  private _handleAreaPointerDown(e: PointerEvent) {
    if (!this._area) return;
    this._draggingTarget = 'area';
    this._dragRect = this._area.getBoundingClientRect();
    this._attachDragListeners();
    this._updateAreaFromPointer(e);
  }

  private _handleHuePointerDown(e: PointerEvent) {
    if (!this._hueSlider) return;
    this._draggingTarget = 'hue';
    this._dragRect = this._hueSlider.getBoundingClientRect();
    this._attachDragListeners();
    this._updateHueFromPointer(e);
  }

  private _handleAlphaPointerDown(e: PointerEvent) {
    if (!this._alphaSlider) return;
    this._draggingTarget = 'alpha';
    this._dragRect = this._alphaSlider.getBoundingClientRect();
    this._attachDragListeners();
    this._updateAlphaFromPointer(e);
  }

  private _handlePointerMove = (e: PointerEvent) => {
    if (this._draggingTarget === 'area') this._updateAreaFromPointer(e);
    else if (this._draggingTarget === 'hue') this._updateHueFromPointer(e);
    else if (this._draggingTarget === 'alpha') this._updateAlphaFromPointer(e);
  };

  private _handlePointerUp = () => {
    this._detachDragListeners();
  };

  private _updateAreaFromPointer(e: PointerEvent) {
    const rect = this._dragRect ?? this._area?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    this._saturation = x * 100;
    this._brightness = (1 - y) * 100;
    this._emitChange();
  }

  private _updateHueFromPointer(e: PointerEvent) {
    const rect = this._dragRect ?? this._hueSlider?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    this._hue = x * 360;
    this._emitChange();
  }

  private _updateAlphaFromPointer(e: PointerEvent) {
    const rect = this._dragRect ?? this._alphaSlider?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    this._alpha = Math.round(x * 100) / 100;
    this._emitChange();
  }

  private _handleHexInput(e: Event) {
    const raw = (e.target as HTMLInputElement).value;
    this._hexInput = raw;
    if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(raw)) {
      this._parseHex(raw);
      this._internalValueChange = true;
      this.value = raw;
      this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
  }

  private _handleSwatchClick(hex: string) {
    this._parseHex(hex);
    this._emitChange();
  }

  /**
   * ONE-SHOT positioning (Pitfall CP1): color-picker computes its panel position
   * a single time per open — NO `autoUpdate`, and deliberately NOT routed through
   * {@link FloatingPositionController} (whose `start()` always arms an autoUpdate
   * loop). floating-ui is deferred via the shared memoized {@link loadFloating}
   * loader; the middleware stack + placement are byte-for-byte the previous inline
   * setup, so behavior is unchanged apart from awaiting the loader on first open
   * (usually already resolved via {@link _handlePrefetch}).
   */
  private async _updatePosition() {
    if (!this._trigger || !this._panel) return;
    let mod: typeof import('@floating-ui/dom');
    try {
      mod = await loadFloating();
    } catch {
      return;
    }
    if (!this.isConnected || !this._open || !this._trigger || !this._panel) return;
    const { x, y } = await mod.computePosition(this._trigger, this._panel, {
      placement: 'bottom-start',
      strategy: 'fixed',
      middleware: [mod.offset(4), mod.flip(), mod.shift({ padding: 8 })],
    });
    if (!this.isConnected || !this._open) return;
    Object.assign(this._panel.style, { left: `${x}px`, top: `${y}px` });
  }

  render() {
    const [r, g, b] = this._hsvToRgb(this._hue, this._saturation, this._brightness);
    const currentColor = `rgba(${r},${g},${b},${this._alpha})`;
    const hueColor = `hsl(${this._hue}, 100%, 50%)`;
    const alphaColor = `rgb(${r},${g},${b})`;

    return html`
      ${this.label ? html`<span class="label">${this.label}</span>` : nothing}
      <button
        type="button"
        class="trigger ${this.invalid ? 'invalid' : ''}"
        aria-label=${this.label || 'Choose color'}
        aria-expanded=${String(this._open)}
        aria-haspopup="dialog"
        aria-invalid=${this.invalid ? 'true' : nothing}
        aria-describedby=${this._showError ? this._errorId : nothing}
        ?disabled=${this.disabled}
        @click=${() => { if (!this.disabled) this._open = !this._open; }}
        @blur=${this._handleTriggerBlur}
        @pointerenter=${this._handlePrefetch}
        @focusin=${this._handlePrefetch}
      >
        <div class="swatch" part="swatch" style=${styleMap({'--_swatch-bg': currentColor})}></div>
        <span class="trigger-value">${this._hexInput || this.value}</span>
      </button>

      <div class="panel ${this._open ? 'open' : ''}" part="panel" style=${styleMap({'--_alpha-color': alphaColor})}>
        <div class="area" style=${styleMap({'--_area-bg': hueColor})} @pointerdown=${this._handleAreaPointerDown}>
          <div class="area-gradient"></div>
          <div class="area-thumb" style=${styleMap({'--_thumb-x': `${this._saturation}%`, '--_thumb-y': `${100 - this._brightness}%`, '--_thumb-bg': currentColor})}></div>
        </div>

        <div class="slider-row">
          <div class="slider-preview" style=${styleMap({'--_preview-bg': currentColor})}></div>
          <div class="sliders">
            <div class="hue-slider" @pointerdown=${this._handleHuePointerDown}>
              <div class="slider-thumb" style=${styleMap({'--_slider-pos': `${(this._hue / 360) * 100}%`, '--_slider-bg': hueColor})}></div>
            </div>
            ${this.showAlpha ? html`
              <div class="alpha-slider" @pointerdown=${this._handleAlphaPointerDown}>
                <div class="slider-thumb" style=${styleMap({'--_slider-pos': `${this._alpha * 100}%`, '--_slider-bg': currentColor})}></div>
              </div>
            ` : nothing}
          </div>
        </div>

        <div class="hex-row">
          <input class="hex-input" type="text" .value=${this._hexInput} @input=${this._handleHexInput} aria-label="Hex color" />
        </div>

        ${this.swatches.length > 0 ? html`
          <div class="swatches">
            ${this.swatches.map(s => html`
              <button type="button" class="swatch-btn" style=${styleMap({'--_swatch-bg': s})} aria-label=${s}
                @click=${() => this._handleSwatchClick(s)}></button>
            `)}
          </div>
        ` : nothing}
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
    'am-color-picker': AmColorPicker;
  }
}
