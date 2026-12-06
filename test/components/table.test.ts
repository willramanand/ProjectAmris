import { describe, expect, it } from 'vitest';

import '../../src/components/table/table';
import { fixture, shadowQuery } from '../helpers';

describe('am-table', () => {
  it('renders slotted table content via the part="table" wrapper', async () => {
    const el = await fixture<HTMLElement>(
      `<am-table>
         <table>
           <thead><tr><th>Name</th></tr></thead>
           <tbody><tr><td>Alice</td></tr></tbody>
         </table>
       </am-table>`,
    );
    expect(shadowQuery<HTMLElement>(el, '[part="table"]')).toBeTruthy();
    expect(el.querySelector('table')).toBeTruthy();
  });

  it('reflects striped/hoverable/bordered/compact attrs', async () => {
    const el = await fixture<HTMLElement>(
      '<am-table striped hoverable compact><table></table></am-table>',
    );
    expect(el.hasAttribute('striped')).toBe(true);
    expect(el.hasAttribute('hoverable')).toBe(true);
    expect(el.hasAttribute('bordered')).toBe(true); // default true
    expect(el.hasAttribute('compact')).toBe(true);
  });

  it('styles slotted table via a single shared stylesheet without polluting light DOM', async () => {
    const el1 = await fixture<HTMLElement>('<am-table><table></table></am-table>');
    const el2 = await fixture<HTMLElement>('<am-table striped><table></table></am-table>');
    expect(el1.querySelector('style')).toBeNull();
    expect(el2.querySelector('style')).toBeNull();
    const fallbackStyles = document.head.querySelectorAll('style[data-am-table-styles]');
    const hasAdopted =
      typeof Document !== 'undefined' &&
      'adoptedStyleSheets' in Document.prototype &&
      document.adoptedStyleSheets.length > 0;
    expect(fallbackStyles.length === 1 || hasAdopted).toBe(true);
  });
});
