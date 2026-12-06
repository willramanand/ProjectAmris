import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { repeat } from 'lit/directives/repeat.js';
import { resetStyles } from '../../styles/reset.css.js';
import { ValidationController } from '../../internal/controllers/validation.js';
import { attachInternalsSafe } from '../../internal/helpers/attach-internals-safe.js';
import { uniqueId } from '../../utilities/unique-id.js';

export interface UploadFile {
  file: File;
  id: string;
  progress: number;
  status: 'pending' | 'uploading' | 'complete' | 'error';
  error?: string;
}

const REQUIRED_MESSAGE = 'Please select a file.';

/**
 * File Upload — a drag-and-drop file upload zone with file list.
 *
 * Handles file selection via click, keyboard, or drag-and-drop. Does NOT
 * perform actual uploads — fires events for the consumer to handle and
 * participates in `<form>` submission via ElementInternals.
 *
 * @csspart dropzone - The drop area
 * @csspart file-list - The file list container
 * @csspart error - The validation error message region
 *
 * @fires {CustomEvent<{ files: File[]; items: UploadFile[] }>} am-files-selected - Fires when files are selected with { files, items } detail
 * @fires {CustomEvent<{ file: File; id: string }>} am-file-remove - Fires when a file is removed with { file, id } detail
 *
 * @example
 * ```html
 * <am-file-upload accept=".jpg,.png,.pdf" max-size="5242880" multiple></am-file-upload>
 * ```
 */
@customElement('am-file-upload')
export class AmFileUpload extends LitElement {
  static formAssociated = true;

  @property() label = '';
  @property() name = '';
  /** Comma-separated accepted file types (e.g. ".jpg,.png,image/*"). */
  @property() accept = '';
  /** Maximum file size in bytes. */
  @property({ type: Number, attribute: 'max-size' }) maxSize = 0;
  /** Maximum number of files. */
  @property({ type: Number, attribute: 'max-files' }) maxFiles = 0;
  @property({ type: Boolean, reflect: true }) multiple = false;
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

  @state() private _files: UploadFile[] = [];
  @state() private _dragging = false;
  @state() private _errorMessage = '';
  @state() private _showError = false;
  @state() private _submitFailed = false;
  private _invalidFromValidation = false;

  @query('input[type="file"]') private _input!: HTMLInputElement;
  @query('.dropzone') private _dropzone!: HTMLElement;

  private _internals: ElementInternals | null;
  private readonly _errorId = uniqueId('am-file-upload-error');
  private _validation = new ValidationController(this, {
    internals: () => this._internals,
    anchor: () => this._dropzone,
    describedById: this._errorId,
  });

  constructor() {
    super();
    this._internals = attachInternalsSafe(this);
    this.addEventListener('invalid', this._onInvalid);
  }

  static styles = [
    resetStyles,
    css`
      :host { display: block; font-family: var(--am-font-sans); }
      :host([disabled]),
      :host(:disabled) { opacity: var(--am-disabled-opacity); pointer-events: none; }

      .label {
        display: block;
        font-size: var(--am-text-sm);
        font-weight: var(--am-weight-medium);
        color: var(--am-text);
        margin-bottom: var(--am-space-1-5);
      }

      .dropzone {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--am-space-2);
        padding: var(--am-space-8) var(--am-space-4);
        border: 2px dashed var(--am-border);
        border-radius: var(--am-radius-xl);
        corner-shape: squircle;
        background: var(--am-surface-sunken);
        cursor: pointer;
        transition: border-color var(--am-duration-fast) var(--am-ease-default),
                    background var(--am-duration-fast) var(--am-ease-default);
      }

      .dropzone:hover { border-color: var(--am-primary); }

      .dropzone:focus-visible {
        outline: var(--am-focus-ring-width) solid var(--am-focus-ring);
        outline-offset: var(--am-focus-ring-offset);
      }

      .dropzone.dragging {
        border-color: var(--am-primary);
        background: var(--am-primary-subtle);
      }

      .dropzone.invalid { border-color: var(--am-danger); }

      .upload-icon {
        width: 2.5rem; height: 2.5rem;
        color: var(--am-text-tertiary);
      }

      .dropzone-text {
        font-size: var(--am-text-sm);
        color: var(--am-text-secondary);
        text-align: center;
      }

      .dropzone-text strong {
        color: var(--am-primary);
        font-weight: var(--am-weight-medium);
      }

      .hint {
        font-size: var(--am-text-xs);
        color: var(--am-text-tertiary);
      }

      input[type='file'] { display: none; }

      .file-list {
        display: flex;
        flex-direction: column;
        gap: var(--am-space-2);
        margin-top: var(--am-space-3);
      }

      .file-item {
        display: flex;
        align-items: center;
        gap: var(--am-space-3);
        padding: var(--am-space-2-5) var(--am-space-3);
        border: var(--am-border-1) solid var(--am-border);
        border-radius: var(--am-radius-lg);
        corner-shape: squircle;
        background: var(--am-surface);
        font-size: var(--am-text-sm);
      }

      .file-item.error { border-color: var(--am-danger); }

      .file-icon {
        width: 1.25rem; height: 1.25rem;
        color: var(--am-text-tertiary);
        flex-shrink: 0;
      }

      .file-info {
        flex: 1;
        min-width: 0;
      }

      .file-name {
        color: var(--am-text);
        font-weight: var(--am-weight-medium);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .file-size {
        font-size: var(--am-text-xs);
        color: var(--am-text-tertiary);
      }

      .file-error {
        font-size: var(--am-text-xs);
        color: var(--am-danger);
      }

      .remove-btn {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 1.5rem; height: 1.5rem;
        border-radius: var(--am-radius-full);
        cursor: pointer;
        color: var(--am-text-tertiary);
        flex-shrink: 0;
        transition: background var(--am-duration-fast) var(--am-ease-default),
                    color var(--am-duration-fast) var(--am-ease-default);
      }

      .remove-btn:hover { background: var(--am-hover-overlay); color: var(--am-text); }
      .remove-btn:focus-visible {
        outline: var(--am-focus-ring-width) solid var(--am-focus-ring);
        outline-offset: var(--am-focus-ring-offset);
      }

      .progress-bar {
        width: 100%;
        height: 3px;
        background: var(--am-border);
        border-radius: var(--am-radius-full);
        margin-top: var(--am-space-1);
        overflow: hidden;
      }

      .progress-fill {
        height: 100%;
        background: var(--am-primary);
        border-radius: var(--am-radius-full);
        width: var(--_progress);
        transition: width var(--am-duration-fast) var(--am-ease-default);
      }

      .error-text {
        display: var(--_am-error-display, block);
        margin-top: var(--am-space-1-5);
        color: var(--am-danger);
        font-size: var(--am-text-sm);
        line-height: 1.3;
      }

      @media (prefers-reduced-motion: reduce) {
        .dropzone, .remove-btn, .progress-fill { transition: none; }
      }
    `,
  ];

  protected updated(changed: PropertyValues) {
    if (changed.has('_files') || changed.has('name') || changed.has('multiple')) {
      this._syncFormValue();
    }
    this._syncValidation();
  }

  private _syncFormValue(): void {
    const validFiles = this._files.filter((f) => f.status !== 'error').map((f) => f.file);
    if (validFiles.length === 0) {
      this._internals?.setFormValue(null);
    } else if (!this.multiple) {
      this._internals?.setFormValue(validFiles[0]);
    } else {
      const fd = new FormData();
      const fieldName = this.name || 'file';
      for (const file of validFiles) fd.append(fieldName, file);
      this._internals?.setFormValue(fd);
    }
  }

  private _syncValidation(): void {
    const validCount = this._files.filter((f) => f.status !== 'error').length;
    if (this.required && validCount === 0) {
      this._internals?.setValidity({ valueMissing: true }, REQUIRED_MESSAGE, this._dropzone);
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
    this._files = [];
    if (this._input) this._input.value = '';
    this._internals?.setFormValue(null);
    this._submitFailed = false;
    this._validation.reset();
  }

  private _handleClick() {
    if (this.disabled) return;
    this._input?.click();
  }

  private _handleDropzoneKeydown(e: KeyboardEvent) {
    if (this.disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this._handleClick();
    }
  }

  private _handleDropzoneBlur() {
    this._validation.markTouched();
  }

  private _handleFileSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files) this._addFiles(Array.from(input.files));
    input.value = '';
  }

  private _handleDragOver(e: DragEvent) {
    e.preventDefault();
    this._dragging = true;
  }

  private _handleDragLeave() {
    this._dragging = false;
  }

  private _handleDrop(e: DragEvent) {
    e.preventDefault();
    this._dragging = false;
    if (e.dataTransfer?.files) {
      this._addFiles(Array.from(e.dataTransfer.files));
    }
  }

  private _isAccepted(file: File): boolean {
    if (!this.accept.trim()) return true;
    const tokens = this.accept
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.length === 0) return true;
    const fileName = file.name.toLowerCase();
    const mime = file.type.toLowerCase();
    return tokens.some((tok) => {
      if (tok.startsWith('.')) return fileName.endsWith(tok);
      if (tok.endsWith('/*')) return mime.startsWith(tok.slice(0, -1));
      return mime === tok;
    });
  }

  private _addFiles(files: File[]) {
    if (files.length === 0) return;
    const newFiles: UploadFile[] = files.map((file) => {
      let status: UploadFile['status'] = 'pending';
      let error: string | undefined;

      if (!this._isAccepted(file)) {
        status = 'error';
        error = `File type not accepted (${this.accept})`;
      } else if (this.maxSize && file.size > this.maxSize) {
        status = 'error';
        error = `File exceeds maximum size (${this._formatSize(this.maxSize)})`;
      }

      return {
        file,
        id: uniqueId('am-file'),
        progress: 0,
        status,
        error,
      };
    });

    if (this.multiple) {
      const total = this._files.length + newFiles.length;
      if (this.maxFiles && total > this.maxFiles) {
        newFiles.splice(this.maxFiles - this._files.length);
      }
      this._files = [...this._files, ...newFiles];
    } else {
      this._files = [newFiles[0]];
    }

    const validItems = newFiles.filter((f) => f.status !== 'error');
    const validFiles = validItems.map((f) => f.file);
    if (validFiles.length > 0) {
      this.dispatchEvent(
        new CustomEvent('am-files-selected', {
          detail: { files: validFiles, items: validItems },
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private _removeFile(uploadFile: UploadFile) {
    this._files = this._files.filter((f) => f.id !== uploadFile.id);
    this.dispatchEvent(
      new CustomEvent('am-file-remove', {
        detail: { file: uploadFile.file, id: uploadFile.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** Update file progress externally. */
  updateFileProgress(id: string, progress: number, status?: UploadFile['status']) {
    this._files = this._files.map((f) =>
      f.id === id ? { ...f, progress, status: status ?? (progress >= 100 ? 'complete' : 'uploading') } : f,
    );
  }

  private _formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  render() {
    const hintParts: string[] = [];
    if (this.accept) hintParts.push(this.accept);
    if (this.maxSize) hintParts.push(`Max ${this._formatSize(this.maxSize)}`);
    if (this.maxFiles) hintParts.push(`Up to ${this.maxFiles} files`);

    return html`
      ${this.label ? html`<span class="label">${this.label}</span>` : nothing}
      <div
        class="dropzone ${this._dragging ? 'dragging' : ''} ${this.invalid ? 'invalid' : ''}"
        part="dropzone"
        role="button"
        tabindex=${this.disabled ? '-1' : '0'}
        aria-label=${this.label || 'Upload file'}
        aria-disabled=${this.disabled ? 'true' : nothing}
        aria-invalid=${this.invalid ? 'true' : nothing}
        aria-describedby=${this._showError ? this._errorId : nothing}
        @click=${this._handleClick}
        @keydown=${this._handleDropzoneKeydown}
        @blur=${this._handleDropzoneBlur}
        @dragover=${this._handleDragOver}
        @dragleave=${this._handleDragLeave}
        @drop=${this._handleDrop}
      >
        <svg class="upload-icon" viewBox="0 0 24 24" fill="none">
          <path d="M12 16V4m0 0L8 8m4-4l4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M20 16v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        <div class="dropzone-text">
          <strong>Click to upload</strong> or drag and drop
        </div>
        ${hintParts.length > 0 ? html`<div class="hint">${hintParts.join(' · ')}</div>` : nothing}
      </div>
      <input type="file" aria-label=${this.label || 'Upload file'} .accept=${this.accept} ?multiple=${this.multiple} @change=${this._handleFileSelect} />

      ${this._files.length > 0 ? html`
        <div class="file-list" part="file-list">
          ${repeat(this._files, (f) => f.id, (f) => html`
            <div class="file-item ${f.status === 'error' ? 'error' : ''}">
              <svg class="file-icon" viewBox="0 0 16 16" fill="none">
                <path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" stroke="currentColor" stroke-width="1.2"/>
                <path d="M9 1v4h4" stroke="currentColor" stroke-width="1.2"/>
              </svg>
              <div class="file-info">
                <div class="file-name">${f.file.name}</div>
                <div class="file-size">${this._formatSize(f.file.size)}</div>
                ${f.error ? html`<div class="file-error">${f.error}</div>` : nothing}
                ${f.status === 'uploading' ? html`
                  <div class="progress-bar">
                    <div class="progress-fill" style=${styleMap({'--_progress': `${f.progress}%`})}></div>
                  </div>
                ` : nothing}
              </div>
              <button type="button" class="remove-btn" aria-label="Remove file" @click=${() => this._removeFile(f)}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M9 3L3 9M3 3l6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
          `)}
        </div>
      ` : nothing}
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
    'am-file-upload': AmFileUpload;
  }
}
