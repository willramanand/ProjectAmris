import { describe, expect, it } from 'vitest';

import {
  buildCssCustomData,
  buildHtmlCustomData,
  buildWebTypes,
} from '../scripts/build-ide-data.mjs';

const MOCK_CEM = {
  modules: [
    {
      path: 'src/components/button/button.ts',
      declarations: [
        {
          kind: 'type',
          name: 'ButtonVariant',
          type: { text: "'primary' | 'outlined'" },
        },
        {
          kind: 'class',
          tagName: 'am-button',
          summary: 'A button.',
          attributes: [
            { name: 'variant', type: { text: 'ButtonVariant' }, default: "'primary'" },
            { name: 'disabled', type: { text: 'boolean' }, default: 'false' },
          ],
          members: [
            { kind: 'field', name: 'variant', type: { text: 'ButtonVariant' } },
            { kind: 'field', name: '_internal', privacy: 'private', type: { text: 'boolean' } },
          ],
          events: [{ name: 'am-click', description: 'Clicked', type: { text: 'CustomEvent<void>' } }],
          slots: [{ name: '', description: 'Default slot' }],
          cssParts: [{ name: 'button', description: 'Inner button' }],
          cssProperties: [{ name: '--am-button-radius', description: 'Radius' }],
        },
      ],
    },
  ],
};

const MOCK_TOKENS = [{ name: '--am-primary', defaultValue: '#8525f5' }];

describe('build-ide-data', () => {
  it('buildHtmlCustomData generates VS Code HTML custom data with booleans and resolved unions', () => {
    const out = buildHtmlCustomData(MOCK_CEM);
    expect(out.version).toBe(1.1);
    expect(out.tags).toHaveLength(1);
    const tag = out.tags[0];
    expect(tag.name).toBe('am-button');
    const disabled = tag.attributes.find((a) => a.name === 'disabled');
    expect(disabled?.valueSet).toBe('v');
    const variant = tag.attributes.find((a) => a.name === 'variant');
    expect(variant?.values).toEqual([{ name: 'primary' }, { name: 'outlined' }]);
  });

  it('buildCssCustomData merges global tokens, component cssProperties, and ::part() pseudoElements', () => {
    const out = buildCssCustomData(MOCK_CEM, MOCK_TOKENS);
    expect(out.version).toBe(1.1);
    expect(out.properties.map((p) => p.name)).toEqual(['--am-button-radius', '--am-primary']);
    expect(out.pseudoElements.map((p) => p.name)).toEqual(['::part(button)']);
  });

  it('buildWebTypes produces deterministic JetBrains web-types excluding private fields', () => {
    const out = buildWebTypes(MOCK_CEM, MOCK_TOKENS, { name: '@willramanand/amris', version: '1.0.0' });
    expect(out.framework).toBe('web-components');
    const el = out.contributions.html.elements[0];
    expect(el.name).toBe('am-button');
    expect(el.js.properties.map((p) => p.name)).toEqual(['variant']);
    expect(el.js.events.map((e) => e.name)).toEqual(['am-click']);
    expect(out.contributions.css['pseudo-elements'].map((p) => p.name)).toEqual(['part(button)']);
  });
});
