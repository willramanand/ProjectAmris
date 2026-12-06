import { describe, expect, it, vi } from 'vitest';

import '../src/components/color-picker/color-picker';
import '../src/components/date-picker/date-picker';
import '../src/components/dropdown/dropdown';
import '../src/components/input/input';
import '../src/components/number-field/number-field';
import '../src/components/popover/popover';
import '../src/components/rich-select/rich-select';
import '../src/components/search-field/search-field';
import '../src/components/select/select';
import '../src/components/slider/slider';
import '../src/components/textarea/textarea';
import '../src/components/time-picker/time-picker';
import '../src/components/tooltip/tooltip';
import {
  __resetCapabilitiesForTest,
  hasAdoptedStyleSheets,
  hasFormAssociation,
} from '../src/internal/helpers/capabilities';
import { fixture, getMockInternals, keydown, shadowQuery, waitForUpdate } from './helpers';

describe('Wave 1 regressions', () => {
  it('re-dispatches composed change events on input, textarea, slider, search-field, number-field', async () => {
    const input = await fixture<HTMLElement & { value: string }>('<am-input></am-input>');
    let inputChanged = false;
    input.addEventListener('change', () => { inputChanged = true; });
    const innerInput = shadowQuery<HTMLInputElement>(input, 'input');
    innerInput.value = 'hello';
    innerInput.dispatchEvent(new Event('change', { bubbles: true, composed: false }));
    expect(inputChanged).toBe(true);

    const textarea = await fixture<HTMLElement & { value: string }>('<am-textarea></am-textarea>');
    let taChanged = false;
    textarea.addEventListener('change', () => { taChanged = true; });
    const innerTa = shadowQuery<HTMLTextAreaElement>(textarea, 'textarea');
    innerTa.value = 'notes';
    innerTa.dispatchEvent(new Event('change', { bubbles: true, composed: false }));
    expect(taChanged).toBe(true);

    const slider = await fixture<HTMLElement & { value: number }>('<am-slider></am-slider>');
    let sliderChanged = false;
    slider.addEventListener('change', () => { sliderChanged = true; });
    const innerRange = shadowQuery<HTMLInputElement>(slider, 'input[type="range"]');
    innerRange.value = '40';
    innerRange.dispatchEvent(new Event('change', { bubbles: true, composed: false }));
    expect(sliderChanged).toBe(true);

    const search = await fixture<HTMLElement & { value: string }>('<am-search-field></am-search-field>');
    let searchChanged = false;
    search.addEventListener('change', () => { searchChanged = true; });
    const innerSearch = shadowQuery<HTMLInputElement>(search, 'input');
    innerSearch.value = 'query';
    innerSearch.dispatchEvent(new Event('change', { bubbles: true, composed: false }));
    expect(searchChanged).toBe(true);

    const num = await fixture<HTMLElement & { value: number | null }>('<am-number-field min="10"></am-number-field>');
    let numChanged = 0;
    num.addEventListener('change', () => { numChanged++; });
    const innerNum = shadowQuery<HTMLInputElement>(num, 'input[type="number"]');
    // Mid-keystroke typing of "5" when min="10" must not clamp to 10 before commit.
    innerNum.value = '5';
    innerNum.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(num.value).toBe(5);
    expect(innerNum.value).toBe('5');
    // Commit on change clamps to min="10" and emits composed change once.
    innerNum.dispatchEvent(new Event('change', { bubbles: true, composed: false }));
    expect(num.value).toBe(10);
    expect(numChanged).toBe(1);
  });

  it('time-picker submits empty string instead of 00:00 when untouched', async () => {
    const el = await fixture<HTMLElement>('<am-time-picker name="t"></am-time-picker>');
    expect(getMockInternals(el).formValue).toBe('');
  });

  it('dropdown and popover do not fire am-close on initial mount', async () => {
    const ddCloses = vi.fn();
    const dd = document.createElement('am-dropdown');
    dd.addEventListener('am-close', ddCloses);
    document.body.appendChild(dd);
    await waitForUpdate(dd);
    expect(ddCloses).not.toHaveBeenCalled();
    dd.remove();

    const popCloses = vi.fn();
    const pop = document.createElement('am-popover');
    pop.addEventListener('am-close', popCloses);
    document.body.appendChild(pop);
    await waitForUpdate(pop);
    expect(popCloses).not.toHaveBeenCalled();
    pop.remove();
  });

  it('rich-select keyboard nav aligns with grouped + disabled rendered order', async () => {
    const el = await fixture<HTMLElement & { options: unknown[]; value: string }>('<am-rich-select></am-rich-select>');
    el.options = [
      { value: 'g1', label: 'Grouped 1', group: 'Alpha' },
      { value: 'u1', label: 'Ungrouped 1', disabled: true },
      { value: 'u2', label: 'Ungrouped 2' },
    ];
    await waitForUpdate(el);
    const trigger = shadowQuery<HTMLButtonElement>(el, '.trigger');
    trigger.click();
    await waitForUpdate(el);
    // Render order is: ungrouped (u1[disabled], u2), then Alpha (g1).
    // Enabled order is [u2, g1]. First ArrowDown highlights u2, Enter selects u2.
    await keydown(trigger, 'ArrowDown', el);
    await keydown(trigger, 'Enter', el);
    expect(el.value).toBe('u2');
  });

  it('select clear button is not nested inside button.trigger', async () => {
    const el = await fixture<HTMLElement & { value: string }>(
      `<am-select clearable value="a"><am-option value="a">A</am-option></am-select>`,
    );
    const trigger = shadowQuery<HTMLButtonElement>(el, '.trigger');
    const clearBtn = shadowQuery<HTMLButtonElement>(el, '.clear-btn');
    expect(trigger.tagName).toBe('BUTTON');
    expect(clearBtn.tagName).toBe('BUTTON');
    expect(trigger.contains(clearBtn)).toBe(false);
  });

  it('color-picker trigger is a focusable button, closes on Escape, and attaches no pointermove while closed', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const el = await fixture<HTMLElement>('<am-color-picker></am-color-picker>');
    const pointerMoves = addSpy.mock.calls.filter(([evt]) => evt === 'pointermove');
    expect(pointerMoves).toHaveLength(0);
    addSpy.mockRestore();

    const trig = shadowQuery<HTMLButtonElement>(el, '.trigger');
    expect(trig.tagName).toBe('BUTTON');
    expect(trig.type).toBe('button');

    trig.click();
    await waitForUpdate(el);
    expect(shadowQuery<HTMLElement>(el, '.panel').classList.contains('open')).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await waitForUpdate(el);
    expect(shadowQuery<HTMLElement>(el, '.panel').classList.contains('open')).toBe(false);
  });

  it('date-picker calendar toggle is a keyboard-focusable button and validates min/max', async () => {
    const el = await fixture<HTMLElement & { value: string; invalid: boolean }>(
      '<am-date-picker min="2025-05-10" max="2025-05-20" value="2025-05-01"></am-date-picker>',
    );
    const calBtn = shadowQuery<HTMLButtonElement>(el, '.calendar-icon');
    expect(calBtn.tagName).toBe('BUTTON');
    expect(calBtn.type).toBe('button');
    expect(getMockInternals(el).validity.rangeUnderflow).toBe(true);
  });

  it('tooltip wires aria-describedby and dismisses on Escape', async () => {
    vi.useFakeTimers();
    try {
      const el = await fixture<HTMLElement>(
        '<am-tooltip content="Help text" delay="0"><button>Info</button></am-tooltip>',
      );
      const btn = el.querySelector('button')!;
      const trigger = shadowQuery<HTMLElement>(el, '.trigger');
      trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      vi.advanceTimersByTime(10);
      await waitForUpdate(el);
      expect(el.hasAttribute('visible')).toBe(true);
      const tooltipEl = shadowQuery<HTMLElement>(el, '[role="tooltip"]');
      expect(btn.getAttribute('aria-describedby')).toContain(tooltipEl.id);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await waitForUpdate(el);
      expect(el.hasAttribute('visible')).toBe(false);
      expect(btn.getAttribute('aria-describedby')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('capabilities probes do not throw when HTMLElement or Document are undefined (SSR)', () => {
    const origHTMLElement = globalThis.HTMLElement;
    const origDocument = globalThis.Document;
    try {
      __resetCapabilitiesForTest();
      vi.stubGlobal('HTMLElement', undefined);
      vi.stubGlobal('Document', undefined);
      expect(hasFormAssociation()).toBe(false);
      expect(hasAdoptedStyleSheets()).toBe(false);
    } finally {
      vi.stubGlobal('HTMLElement', origHTMLElement);
      vi.stubGlobal('Document', origDocument);
      __resetCapabilitiesForTest();
    }
  });
});
