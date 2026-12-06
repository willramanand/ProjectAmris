import { describe, expect, it } from 'vitest';

import { checkA11y, formatViolations } from '../a11y-helper';
import { fixture, waitForUpdate } from '../helpers';

// Representative set spanning a form control, an overlay, and colored display
// surfaces wrapped in <am-theme-provider> so Chromium axe evaluates real
// light and dark design-token computed contrast.
import '../../src/components/theme-provider/theme-provider';
import '../../src/components/button/button';
import '../../src/components/input/input';
import '../../src/components/badge/badge';
import '../../src/components/alert/alert';
import '../../src/components/dialog/dialog';

/**
 * Browser a11y lane — axe runs in-browser with `color-contrast` and `region`
 * ENABLED (the two rules the jsdom lane disables because it has no computed
 * styles). `{ includeDefaultDisabled: false }` re-enables them here.
 */
async function expectNoViolations(element: HTMLElement) {
  const violations = await checkA11y(element, [], { includeDefaultDisabled: false });
  expect(violations, formatViolations(violations)).toHaveLength(0);
}

async function themedFixture(theme: 'light' | 'dark', markup: string): Promise<HTMLElement> {
  const provider = await fixture(
    `<am-theme-provider theme="${theme}"><div style="background: var(--am-surface); color: var(--am-text); padding: 16px;">${markup}</div></am-theme-provider>`,
  );
  await waitForUpdate(provider);
  const container = provider.firstElementChild as HTMLElement | null;
  if (container) {
    for (const child of Array.from(container.children)) {
      await waitForUpdate(child as HTMLElement);
    }
  }
  return provider;
}

describe('a11y (real browser, light theme tokens, color-contrast + region enabled)', () => {
  it('am-button (primary) — colored surface, contrast checked', async () => {
    const el = await themedFixture('light', '<am-button variant="primary">Submit</am-button>');
    await expectNoViolations(el);
  });

  it('am-input with label — form control', async () => {
    const el = await themedFixture('light', '<am-input label="Email" type="email"></am-input>');
    await expectNoViolations(el);
  });

  it('am-badge (primary) — colored display element', async () => {
    const el = await themedFixture('light', '<am-badge variant="primary">New</am-badge>');
    await expectNoViolations(el);
  });

  it('am-alert (info) — colored status surface', async () => {
    const el = await themedFixture('light', '<am-alert variant="info">Something happened.</am-alert>');
    await expectNoViolations(el);
  });

  it('am-dialog (open) — overlay', async () => {
    const el = await themedFixture('light', '<am-dialog label="Confirm" open>Are you sure?</am-dialog>');
    await expectNoViolations(el);
  });
});

describe('a11y (real browser, dark theme tokens, color-contrast + region enabled)', () => {
  it('am-button (primary) — dark mode contrast checked', async () => {
    const el = await themedFixture('dark', '<am-button variant="primary">Submit</am-button>');
    await expectNoViolations(el);
  });

  it('am-button (outlined & danger) — dark mode contrast checked', async () => {
    const el = await themedFixture(
      'dark',
      '<am-button variant="outlined">Cancel</am-button><am-button variant="danger">Delete</am-button>',
    );
    await expectNoViolations(el);
  });

  it('am-input with label — dark mode form control', async () => {
    const el = await themedFixture('dark', '<am-input label="Email" type="email"></am-input>');
    await expectNoViolations(el);
  });

  it('am-badge (primary) — dark mode display element', async () => {
    const el = await themedFixture('dark', '<am-badge variant="primary">New</am-badge>');
    await expectNoViolations(el);
  });

  it('am-alert (info) — dark mode status surface', async () => {
    const el = await themedFixture('dark', '<am-alert variant="info">Something happened.</am-alert>');
    await expectNoViolations(el);
  });

  it('am-dialog (open) — dark mode overlay', async () => {
    const el = await themedFixture('dark', '<am-dialog label="Confirm" open>Are you sure?</am-dialog>');
    await expectNoViolations(el);
  });
});
