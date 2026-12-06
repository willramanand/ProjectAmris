import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../src/components/tooltip/tooltip';
import { fixture, shadowQuery, waitForUpdate } from '../helpers';

describe('am-tooltip', () => {
  // Safety net (WR-07): the timer-based tests below enable fake timers inline
  // and only restore them at the end. If any assertion between throws, the
  // inline vi.useRealTimers() is skipped and fake timers would bleed into the
  // next test. restoreMocks restores spies, not the timer mode — so restore it
  // here unconditionally after every test.
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders a tooltip element with role="tooltip"', async () => {
    const element = await fixture<HTMLElement>(
      `<am-tooltip content="Help text">
        <button>Hover me</button>
      </am-tooltip>`,
    );
    const tooltip = shadowQuery<HTMLElement>(element, '[role="tooltip"]');

    expect(tooltip).toBeTruthy();
    expect(tooltip.textContent?.trim()).toBe('Help text');
  });

  it('does not render tooltip when content is empty', async () => {
    const element = await fixture<HTMLElement>(
      `<am-tooltip>
        <button>No tip</button>
      </am-tooltip>`,
    );

    expect(element.shadowRoot?.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('shows tooltip on mouseenter after delay', async () => {
    vi.useFakeTimers();

    const element = await fixture<HTMLElement & { delay: number }>(
      `<am-tooltip content="Tip" delay="50">
        <button>Hover</button>
      </am-tooltip>`,
    );

    const trigger = shadowQuery<HTMLElement>(element, '.trigger');
    trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    vi.advanceTimersByTime(50);
    await waitForUpdate(element);

    expect(element.hasAttribute('visible')).toBe(true);

    vi.useRealTimers();
  });

  it('hides tooltip on mouseleave', async () => {
    vi.useFakeTimers();

    const element = await fixture<HTMLElement & { delay: number }>(
      `<am-tooltip content="Tip" delay="0">
        <button>Hover</button>
      </am-tooltip>`,
    );

    const trigger = shadowQuery<HTMLElement>(element, '.trigger');

    // Show it
    trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    vi.advanceTimersByTime(0);
    await waitForUpdate(element);

    // Hide it
    trigger.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    vi.advanceTimersByTime(100);
    await waitForUpdate(element);

    expect(element.hasAttribute('visible')).toBe(false);

    vi.useRealTimers();
  });

  it('does not show when disabled', async () => {
    vi.useFakeTimers();

    const element = await fixture<HTMLElement>(
      `<am-tooltip content="Tip" delay="0" disabled>
        <button>Hover</button>
      </am-tooltip>`,
    );

    const trigger = shadowQuery<HTMLElement>(element, '.trigger');
    trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    vi.advanceTimersByTime(0);
    await waitForUpdate(element);

    expect(element.hasAttribute('visible')).toBe(false);

    vi.useRealTimers();
  });

  // TEST-05 — global-listener teardown (jsdom lifecycle lane).
  // FINDING (Phase 3 FIX-02): unlike the other overlays, am-tooltip attaches NO
  // TEST-05 — global-listener teardown spies (jsdom lifecycle lane).
  // am-tooltip attaches a document-level `keydown` listener (for WCAG 1.4.13
  // Escape dismissal) only while visible, and tears down the exact handler on
  // hide and on disconnect while visible. Never attaches a `click` listener.
  describe('am-tooltip — listener lifecycle (TEST-05)', () => {
    it('attaches keydown on show and removes the exact handler on hide and disconnect', async () => {
      vi.useFakeTimers();

      const element = await fixture<HTMLElement & { delay: number }>(
        `<am-tooltip content="Tip" delay="0">
          <button>Hover</button>
        </am-tooltip>`,
      );

      const addSpy = vi.spyOn(document, 'addEventListener');
      const removeSpy = vi.spyOn(document, 'removeEventListener');
      const trigger = shadowQuery<HTMLElement>(element, '.trigger');

      // Show attaches keydown (no click).
      trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      vi.advanceTimersByTime(0);
      await waitForUpdate(element);
      expect(element.hasAttribute('visible')).toBe(true);
      expect(addSpy).not.toHaveBeenCalledWith('click', expect.anything());
      const keydownCall = addSpy.mock.calls.find(([evt]) => evt === 'keydown');
      expect(keydownCall).toBeDefined();
      const registeredHandler = keydownCall![1];

      // Hide removes the exact same handler.
      trigger.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      vi.advanceTimersByTime(100);
      await waitForUpdate(element);
      expect(element.hasAttribute('visible')).toBe(false);
      expect(removeSpy).toHaveBeenCalledWith('keydown', registeredHandler);

      // Show again and disconnect while visible -> tears down keydown handler.
      removeSpy.mockClear();
      trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      vi.advanceTimersByTime(0);
      await waitForUpdate(element);
      expect(element.hasAttribute('visible')).toBe(true);
      element.remove();
      expect(removeSpy).toHaveBeenCalledWith('keydown', registeredHandler);

      addSpy.mockRestore();
      removeSpy.mockRestore();
      vi.useRealTimers();
    });
  });
});
