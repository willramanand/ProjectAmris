import { afterEach, describe, expect, it } from 'vitest';
import '../../src/index.all.js';
import { fixture } from '../helpers.js';

async function settle(el: Element | null): Promise<void> {
  if (el && 'updateComplete' in el) {
    await (el as Element & { updateComplete: Promise<unknown> }).updateComplete;
  }
  await Promise.resolve();
}

describe('Browser form lifecycle: form.reset(), <fieldset disabled>, am-icon-button submit/reset', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('restores initial values across controls when native form.reset() is called', async () => {
    const form = await fixture<HTMLFormElement>(`
      <form>
        <am-input name="text" value="initial"></am-input>
        <am-checkbox name="agree" checked>Agree</am-checkbox>
        <am-select name="color" value="red">
          <am-option value="red">Red</am-option>
          <am-option value="blue">Blue</am-option>
        </am-select>
        <am-date-picker name="date" value="2026-01-15"></am-date-picker>
        <am-search-field name="q" value="alpha"></am-search-field>
        <am-file-upload name="doc"></am-file-upload>
      </form>
    `);

    const input = form.querySelector('am-input') as HTMLElement & { value: string };
    const checkbox = form.querySelector('am-checkbox') as HTMLElement & { checked: boolean };
    const select = form.querySelector('am-select') as HTMLElement & { value: string };
    const datePicker = form.querySelector('am-date-picker') as HTMLElement & { value: string };
    const search = form.querySelector('am-search-field') as HTMLElement & { value: string };
    const upload = form.querySelector('am-file-upload') as HTMLElement;

    await Promise.all([
      settle(input),
      settle(checkbox),
      settle(select),
      settle(datePicker),
      settle(search),
      settle(upload),
    ]);

    // Mutate values and attach a file
    input.value = 'modified';
    checkbox.checked = false;
    select.value = 'blue';
    datePicker.value = '2026-12-31';
    search.value = 'omega';

    const dt = new DataTransfer();
    dt.items.add(new File(['hi'], 'doc.txt', { type: 'text/plain' }));
    const fileInput = upload.shadowRoot!.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: dt.files, configurable: true });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));

    await Promise.all([
      settle(input),
      settle(checkbox),
      settle(select),
      settle(datePicker),
      settle(search),
      settle(upload),
    ]);

    expect(new FormData(form).get('text')).toBe('modified');
    expect((new FormData(form).get('doc') as File).name).toBe('doc.txt');

    form.reset();
    await Promise.all([
      settle(input),
      settle(checkbox),
      settle(select),
      settle(datePicker),
      settle(search),
      settle(upload),
    ]);

    expect(input.value).toBe('initial');
    expect(checkbox.checked).toBe(true);
    expect(select.value).toBe('red');
    expect(datePicker.value).toBe('2026-01-15');
    expect(search.value).toBe('alpha');

    const fd = new FormData(form);
    expect(fd.get('text')).toBe('initial');
    expect(fd.get('agree')).toBe('on');
    expect(fd.get('color')).toBe('red');
    expect(fd.get('date')).toBe('2026-01-15');
    expect(fd.get('q')).toBe('alpha');
    expect(fd.get('doc')).toBeNull();
  });

  it('propagates <fieldset disabled> via native formDisabledCallback', async () => {
    const form = await fixture<HTMLFormElement>(`
      <form>
        <fieldset disabled>
          <am-input name="a" value="1"></am-input>
          <am-checkbox name="b" checked>B</am-checkbox>
          <am-select name="c" value="one">
            <am-option value="one">One</am-option>
          </am-select>
          <am-button>Submit</am-button>
          <am-icon-button label="Save">S</am-icon-button>
        </fieldset>
      </form>
    `);

    const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
    const controls = Array.from(fieldset.children) as Array<HTMLElement & { disabled: boolean }>;
    await Promise.all(controls.map((c) => settle(c)));

    for (const c of controls) {
      expect(c.disabled).toBe(true);
    }

    fieldset.disabled = false;
    await Promise.all(controls.map((c) => settle(c)));

    for (const c of controls) {
      expect(c.disabled).toBe(false);
    }
  });

  it('submits and resets forms via native <am-icon-button>', async () => {
    const form = await fixture<HTMLFormElement>(`
      <form>
        <am-input name="q" value="initial"></am-input>
        <am-icon-button id="sub" type="submit" label="Submit">S</am-icon-button>
        <am-icon-button id="rst" type="reset" label="Reset">R</am-icon-button>
      </form>
    `);

    const input = form.querySelector('am-input') as HTMLElement & { value: string };
    const subBtn = form.querySelector('#sub') as HTMLElement;
    const rstBtn = form.querySelector('#rst') as HTMLElement;
    await Promise.all([settle(input), settle(subBtn), settle(rstBtn)]);

    let submitted = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitted = true;
    });

    (subBtn.shadowRoot!.querySelector('button') as HTMLButtonElement).click();
    expect(submitted).toBe(true);

    input.value = 'changed';
    await settle(input);
    (rstBtn.shadowRoot!.querySelector('button') as HTMLButtonElement).click();
    await settle(input);
    expect(input.value).toBe('initial');
  });
});
