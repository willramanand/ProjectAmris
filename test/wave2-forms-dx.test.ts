import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/index.all.js';
import type { AmFileSelectedDetail, AmSortDetail } from '../src/events.js';
import { fixture, keydown, shadowQuery, waitForUpdate } from './helpers.js';

interface FormLifecycleControl extends HTMLElement {
  value?: unknown;
  checked?: boolean;
  disabled: boolean;
  required?: boolean;
  form: HTMLFormElement | null;
  validity: ValidityState | undefined;
  validationMessage: string;
  willValidate: boolean;
  checkValidity(): boolean;
  reportValidity(): boolean;
  setCustomValidity(message: string): void;
  formResetCallback(): void;
  formDisabledCallback(disabled: boolean): void;
  formStateRestoreCallback?(
    state: File | string | FormData | null,
    mode: 'restore' | 'autocomplete',
  ): void;
}

describe('Wave 2: Typed Events, FACE Lifecycle, Constraint Validation & DX', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('augments GlobalEventHandlersEventMap for strongly typed event listeners', () => {
    const grid = document.createElement('am-data-grid');
    let observedDirection: AmSortDetail['direction'] = null;
    let observedColumn = '';

    grid.addEventListener('am-sort', (e) => {
      observedDirection = e.detail.direction;
      observedColumn = e.detail.column;
    });

    grid.dispatchEvent(
      new CustomEvent<AmSortDetail>('am-sort', {
        detail: { column: 'name', direction: 'asc' },
      }),
    );

    expect(observedColumn).toBe('name');
    expect(observedDirection).toBe('asc');
  });

  describe('FACE lifecycle & Constraint Validation API across value controls', () => {
    const cases: Array<{
      tag: string;
      markup: string;
      mutatedValue: string;
      expectedDefault: string;
      restoreValue: string;
    }> = [
      {
        tag: 'am-input',
        markup: '<form><am-input name="v" value="init" required></am-input></form>',
        mutatedValue: 'changed',
        expectedDefault: 'init',
        restoreValue: 'restored',
      },
      {
        tag: 'am-textarea',
        markup: '<form><am-textarea name="v" value="init" required></am-textarea></form>',
        mutatedValue: 'changed',
        expectedDefault: 'init',
        restoreValue: 'restored',
      },
      {
        tag: 'am-search-field',
        markup: '<form><am-search-field name="v" value="init" required></am-search-field></form>',
        mutatedValue: 'changed',
        expectedDefault: 'init',
        restoreValue: 'restored',
      },
      {
        tag: 'am-select',
        markup:
          '<form><am-select name="v" value="a" required><am-option value="a">A</am-option><am-option value="b">B</am-option></am-select></form>',
        mutatedValue: 'b',
        expectedDefault: 'a',
        restoreValue: 'b',
      },
      {
        tag: 'am-combobox',
        markup:
          '<form><am-combobox name="v" value="alpha" required><am-option value="alpha">Alpha</am-option><am-option value="beta">Beta</am-option></am-combobox></form>',
        mutatedValue: 'beta',
        expectedDefault: 'alpha',
        restoreValue: 'beta',
      },
      {
        tag: 'am-rich-select',
        markup:
          '<form><am-rich-select name="v" value="a" required><am-option value="a">A</am-option><am-option value="b">B</am-option></am-rich-select></form>',
        mutatedValue: 'b',
        expectedDefault: 'a',
        restoreValue: 'b',
      },
      {
        tag: 'am-date-picker',
        markup: '<form><am-date-picker name="v" value="2026-01-01" required></am-date-picker></form>',
        mutatedValue: '2026-06-15',
        expectedDefault: '2026-01-01',
        restoreValue: '2026-03-10',
      },
      {
        tag: 'am-time-picker',
        markup: '<form><am-time-picker name="v" value="09:00" required></am-time-picker></form>',
        mutatedValue: '14:30',
        expectedDefault: '09:00',
        restoreValue: '16:45',
      },
      {
        tag: 'am-color-picker',
        markup: '<form><am-color-picker name="v" value="#112233" required></am-color-picker></form>',
        mutatedValue: '#abcdef',
        expectedDefault: '#112233',
        restoreValue: '#445566',
      },
    ];

    for (const c of cases) {
      it(`${c.tag}: reset, disabled, restore, validity, checkValidity, reportValidity, setCustomValidity`, async () => {
        const form = await fixture<HTMLFormElement>(c.markup);
        const el = form.querySelector(c.tag) as FormLifecycleControl;
        await waitForUpdate(el);

        expect(el.form).toBe(form);
        expect(el.willValidate).toBe(true);
        expect(el.checkValidity()).toBe(true);
        expect(el.reportValidity()).toBe(true);
        expect(el.validity?.valid).toBe(true);
        expect(el.validationMessage).toBe('');

        // Mutate and reset
        el.value = c.mutatedValue;
        await waitForUpdate(el);
        expect(el.value).toBe(c.mutatedValue);

        el.formResetCallback();
        await waitForUpdate(el);
        expect(el.value).toBe(c.expectedDefault);

        // State restore
        el.formStateRestoreCallback?.(c.restoreValue, 'restore');
        await waitForUpdate(el);
        expect(el.value).toBe(c.restoreValue);

        // Custom validity
        el.setCustomValidity('Custom invalid');
        await waitForUpdate(el);
        expect(el.checkValidity()).toBe(false);
        expect(el.validationMessage).toBe('Custom invalid');

        el.setCustomValidity('');
        await waitForUpdate(el);
        expect(el.checkValidity()).toBe(true);

        // Disabled callback
        el.formDisabledCallback(true);
        await waitForUpdate(el);
        expect(el.disabled).toBe(true);

        el.formDisabledCallback(false);
        await waitForUpdate(el);
        expect(el.disabled).toBe(false);
      });
    }

    it('am-input-otp supports FACE lifecycle & constraint validation', async () => {
      const form = await fixture<HTMLFormElement>(
        '<form><am-input-otp name="otp" length="4" required></am-input-otp></form>',
      );
      const otp = form.querySelector('am-input-otp') as FormLifecycleControl;
      await waitForUpdate(otp);

      expect(otp.form).toBe(form);
      expect(otp.willValidate).toBe(true);
      expect(otp.checkValidity()).toBe(false);
      expect(otp.validity?.valueMissing).toBe(true);

      otp.formStateRestoreCallback?.('5678', 'restore');
      await waitForUpdate(otp);
      expect(otp.value).toBe('5678');
      expect(otp.checkValidity()).toBe(true);
      expect(otp.reportValidity()).toBe(true);
      expect(otp.validity?.valid).toBe(true);

      otp.setCustomValidity('Invalid code');
      await waitForUpdate(otp);
      expect(otp.checkValidity()).toBe(false);
      expect(otp.validationMessage).toBe('Invalid code');
      expect(otp.validity?.customError).toBe(true);

      otp.setCustomValidity('');
      await waitForUpdate(otp);
      expect(otp.checkValidity()).toBe(true);

      otp.formResetCallback();
      await waitForUpdate(otp);
      expect(otp.value).toBe('');
      expect(otp.checkValidity()).toBe(false);

      otp.formDisabledCallback(true);
      await waitForUpdate(otp);
      expect(otp.disabled).toBe(true);
    });

    it('am-number-field and am-slider support FACE lifecycle & constraint validation', async () => {
      const form = await fixture<HTMLFormElement>(`
        <form>
          <am-number-field name="qty" value="5" min="1" max="10" required></am-number-field>
          <am-slider name="vol" value="25" min="0" max="100"></am-slider>
        </form>
      `);
      const num = form.querySelector('am-number-field') as HTMLElement & {
        value: number | null;
        disabled: boolean;
        form: HTMLFormElement | null;
        validity: ValidityState | undefined;
        validationMessage: string;
        willValidate: boolean;
        checkValidity(): boolean;
        reportValidity(): boolean;
        setCustomValidity(m: string): void;
        formResetCallback(): void;
        formDisabledCallback(d: boolean): void;
        formStateRestoreCallback(s: File | string | FormData | null, m: 'restore' | 'autocomplete'): void;
      };
      const slider = form.querySelector('am-slider') as HTMLElement & {
        value: number;
        disabled: boolean;
        form: HTMLFormElement | null;
        validity: ValidityState | undefined;
        validationMessage: string;
        willValidate: boolean;
        checkValidity(): boolean;
        reportValidity(): boolean;
        setCustomValidity(m: string): void;
        formResetCallback(): void;
        formDisabledCallback(d: boolean): void;
        formStateRestoreCallback(s: File | string | FormData | null, m: 'restore' | 'autocomplete'): void;
      };
      await waitForUpdate(num);
      await waitForUpdate(slider);

      expect(num.form).toBe(form);
      expect(slider.form).toBe(form);
      expect(num.willValidate).toBe(true);
      expect(slider.willValidate).toBe(true);
      expect(num.checkValidity()).toBe(true);
      expect(slider.checkValidity()).toBe(true);

      num.value = 9;
      slider.value = 80;
      await waitForUpdate(num);
      await waitForUpdate(slider);
      num.formResetCallback();
      slider.formResetCallback();
      await waitForUpdate(num);
      await waitForUpdate(slider);
      expect(num.value).toBe(5);
      expect(slider.value).toBe(25);

      num.formStateRestoreCallback('7', 'restore');
      slider.formStateRestoreCallback('60', 'restore');
      await waitForUpdate(num);
      await waitForUpdate(slider);
      expect(num.value).toBe(7);
      expect(slider.value).toBe(60);

      num.setCustomValidity('Bad qty');
      slider.setCustomValidity('Bad vol');
      await waitForUpdate(num);
      await waitForUpdate(slider);
      expect(num.checkValidity()).toBe(false);
      expect(num.reportValidity()).toBe(false);
      expect(num.validationMessage).toBe('Bad qty');
      expect(slider.checkValidity()).toBe(false);
      expect(slider.validationMessage).toBe('Bad vol');
      expect(slider.validity?.customError).toBe(true);

      num.formDisabledCallback(true);
      slider.formDisabledCallback(true);
      await waitForUpdate(num);
      await waitForUpdate(slider);
      expect(num.disabled).toBe(true);
      expect(slider.disabled).toBe(true);
    });

    it('am-checkbox, am-switch, and am-radio-group support FACE lifecycle & constraint validation', async () => {
      const form = await fixture<HTMLFormElement>(`
        <form>
          <am-checkbox name="agree" checked required>Agree</am-checkbox>
          <am-switch name="notify" checked required>Notify</am-switch>
          <am-radio-group name="plan" value="pro" required>
            <am-radio value="free">Free</am-radio>
            <am-radio value="pro">Pro</am-radio>
          </am-radio-group>
        </form>
      `);
      const cb = form.querySelector('am-checkbox') as FormLifecycleControl;
      const sw = form.querySelector('am-switch') as FormLifecycleControl;
      const rg = form.querySelector('am-radio-group') as FormLifecycleControl;
      const radio = form.querySelector('am-radio') as HTMLElement & {
        disabled: boolean;
        formDisabledCallback(d: boolean): void;
      };
      await Promise.all([waitForUpdate(cb), waitForUpdate(sw), waitForUpdate(rg)]);

      expect(cb.form).toBe(form);
      expect(sw.form).toBe(form);
      expect(rg.form).toBe(form);
      expect(cb.checkValidity()).toBe(true);
      expect(sw.checkValidity()).toBe(true);
      expect(rg.checkValidity()).toBe(true);

      cb.checked = false;
      sw.checked = false;
      rg.value = 'free';
      await Promise.all([waitForUpdate(cb), waitForUpdate(sw), waitForUpdate(rg)]);

      expect(cb.checkValidity()).toBe(false);
      expect(sw.reportValidity()).toBe(false);

      cb.formResetCallback();
      sw.formResetCallback();
      rg.formResetCallback();
      await Promise.all([waitForUpdate(cb), waitForUpdate(sw), waitForUpdate(rg)]);
      expect(cb.checked).toBe(true);
      expect(sw.checked).toBe(true);
      expect(rg.value).toBe('pro');

      cb.formStateRestoreCallback?.(null, 'restore');
      sw.formStateRestoreCallback?.('on', 'restore');
      rg.formStateRestoreCallback?.('free', 'restore');
      await Promise.all([waitForUpdate(cb), waitForUpdate(sw), waitForUpdate(rg)]);
      expect(cb.checked).toBe(false);
      expect(sw.checked).toBe(true);
      expect(rg.value).toBe('free');

      cb.setCustomValidity('Must check');
      sw.setCustomValidity('Must toggle');
      rg.setCustomValidity('Pick another');
      await Promise.all([waitForUpdate(cb), waitForUpdate(sw), waitForUpdate(rg)]);
      expect(cb.validationMessage).toBe('Must check');
      expect(sw.validationMessage).toBe('Must toggle');
      expect(rg.validationMessage).toBe('Pick another');
      expect(rg.validity?.customError).toBe(true);

      cb.formDisabledCallback(true);
      sw.formDisabledCallback(true);
      rg.formDisabledCallback(true);
      radio.formDisabledCallback(true);
      await Promise.all([waitForUpdate(cb), waitForUpdate(sw), waitForUpdate(rg), waitForUpdate(radio)]);
      expect(cb.disabled).toBe(true);
      expect(sw.disabled).toBe(true);
      expect(rg.disabled).toBe(true);
      expect(radio.disabled).toBe(true);
    });
  });

  describe('am-file-upload FACE, keyboard dropzone, accept filtering & item IDs', () => {
    it('supports required constraint validation, formResetCallback, formDisabledCallback, keyboard open, accept filtering, and item IDs', async () => {
      const form = await fixture<HTMLFormElement>(
        '<form><am-file-upload name="doc" accept=".txt,image/*" required></am-file-upload></form>',
      );
      const upload = form.querySelector('am-file-upload') as FormLifecycleControl & {
        updateFileProgress(id: string, progress: number, status?: string): void;
      };
      await waitForUpdate(upload);

      expect(upload.form).toBe(form);
      expect(upload.willValidate).toBe(true);
      expect(upload.checkValidity()).toBe(false);
      expect(upload.reportValidity()).toBe(false);

      // Keyboard Enter & Space on dropzone triggers hidden file input click
      const hiddenInput = shadowQuery<HTMLInputElement>(upload, 'input[type="file"]');
      const dropzone = shadowQuery<HTMLElement>(upload, '.dropzone');
      const inputClickSpy = vi.spyOn(hiddenInput, 'click');
      await keydown(dropzone, 'Enter', upload);
      await keydown(dropzone, ' ', upload);
      expect(inputClickSpy).toHaveBeenCalledTimes(2);

      // Drag-and-drop accept filtering: reject .exe, accept .txt
      const badFile = new File(['bin'], 'malware.exe', { type: 'application/x-msdownload' });
      const goodFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });

      let selectedDetail: AmFileSelectedDetail | null = null;
      upload.addEventListener('am-files-selected', (e) => {
        selectedDetail = e.detail;
      });

      const badDrop = new Event('drop', { bubbles: true, cancelable: true }) as DragEvent;
      Object.defineProperty(badDrop, 'dataTransfer', {
        value: { files: [badFile] },
      });
      dropzone.dispatchEvent(badDrop);
      await waitForUpdate(upload);
      expect(selectedDetail).toBeNull();
      expect(upload.checkValidity()).toBe(false);

      const goodDrop = new Event('drop', { bubbles: true, cancelable: true }) as DragEvent;
      Object.defineProperty(goodDrop, 'dataTransfer', {
        value: { files: [goodFile] },
      });
      dropzone.dispatchEvent(goodDrop);
      await waitForUpdate(upload);

      expect(selectedDetail).not.toBeNull();
      expect(selectedDetail!.files[0].name).toBe('notes.txt');
      expect(selectedDetail!.items[0].id).toMatch(/^am-file-/);
      expect(upload.checkValidity()).toBe(true);

      upload.updateFileProgress(selectedDetail!.items[0].id, 65);
      await waitForUpdate(upload);
      expect(upload.shadowRoot?.textContent).toContain('notes.txt');

      upload.setCustomValidity('Upload rejected');
      await waitForUpdate(upload);
      expect(upload.checkValidity()).toBe(false);
      expect(upload.validationMessage).toBe('Upload rejected');

      upload.formDisabledCallback(true);
      await waitForUpdate(upload);
      expect(upload.disabled).toBe(true);

      upload.formResetCallback();
      await waitForUpdate(upload);
      expect(upload.validity?.customError).toBeFalsy();
    });
  });

  describe('am-icon-button & am-button FACE support', () => {
    it('submits and resets enclosing form via am-icon-button and respects formDisabledCallback', async () => {
      const form = await fixture<HTMLFormElement>(`
        <form>
          <am-input name="q" value="initial"></am-input>
          <am-button type="submit">Go</am-button>
          <am-icon-button id="sub" type="submit" label="Send">S</am-icon-button>
          <am-icon-button id="rst" type="reset" label="Reset">R</am-icon-button>
        </form>
      `);
      const btn = form.querySelector('am-button') as HTMLElement & {
        disabled: boolean;
        formDisabledCallback(d: boolean): void;
      };
      const subBtn = form.querySelector('#sub') as HTMLElement & {
        form: HTMLFormElement | null;
        disabled: boolean;
        formDisabledCallback(d: boolean): void;
      };
      const rstBtn = form.querySelector('#rst') as HTMLElement;
      await Promise.all([waitForUpdate(btn), waitForUpdate(subBtn), waitForUpdate(rstBtn)]);

      expect(subBtn.form).toBe(form);

      const requestSubmitSpy = vi.spyOn(form, 'requestSubmit').mockImplementation(() => {});
      const resetSpy = vi.spyOn(form, 'reset').mockImplementation(() => {});

      shadowQuery<HTMLButtonElement>(subBtn, 'button').click();
      expect(requestSubmitSpy).toHaveBeenCalledTimes(1);

      shadowQuery<HTMLButtonElement>(rstBtn, 'button').click();
      expect(resetSpy).toHaveBeenCalledTimes(1);

      subBtn.formDisabledCallback(true);
      btn.formDisabledCallback(true);
      await Promise.all([waitForUpdate(subBtn), waitForUpdate(btn)]);
      expect(subBtn.disabled).toBe(true);
      expect(btn.disabled).toBe(true);

      shadowQuery<HTMLButtonElement>(subBtn, 'button').click();
      expect(requestSubmitSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('am-field DX improvements', () => {
    it('auto-wires am-label and control, suppresses duplicate internal errors when slot="error" is provided, and re-attaches observer on reconnect', async () => {
      const field = await fixture<HTMLElement>(`
        <am-field hint="Helpful hint">
          <am-label slot="label">Username</am-label>
          <am-input></am-input>
          <span slot="error">Field-level error</span>
        </am-field>
      `);
      const label = field.querySelector('am-label')!;
      const input = field.querySelector('am-input')!;
      await waitForUpdate(field);
      await waitForUpdate(input);

      expect(input.id).toMatch(/^am-field-ctrl-/);
      expect(label.getAttribute('for')).toBe(input.id);
      expect(label.id).toMatch(/^am-field-label-/);
      expect(input.getAttribute('aria-labelledby')).toBe(label.id);

      const wrapper = shadowQuery<HTMLElement>(field, '.field');
      expect(wrapper.classList.contains('has-error-slot')).toBe(true);

      // Reconnect test: remove, re-append, then flip `invalid` on input -> slot swaps hint -> error
      field.remove();
      document.body.appendChild(field);
      await waitForUpdate(field);

      input.setAttribute('invalid', '');
      await waitForUpdate(field);
      // MutationObserver callback runs as microtask + Lit update
      await Promise.resolve();
      await waitForUpdate(field);

      const slots = Array.from(field.shadowRoot!.querySelectorAll('slot')).map((s) =>
        s.getAttribute('name'),
      );
      expect(slots).toContain('error');
    });
  });
});
