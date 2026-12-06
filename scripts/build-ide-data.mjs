// Emits IDE metadata files from dist/custom-elements.json + src/tokens/*.css.ts:
//   - dist/vscode.html-custom-data.json
//   - dist/vscode.css-custom-data.json
//   - dist/web-types.json
//
// Zero-dependency ESM Node script. Uses code-point sorting for deterministic
// outputs across platforms and locales.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

const TOKEN_SOURCES = [
  'src/tokens/primitives.css.ts',
  'src/tokens/semantic.css.ts',
  'src/tokens/dark.css.ts',
];

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Extract all global `--am-*` CSS custom properties from src/tokens/*.css.ts. */
export function extractGlobalTokens(repoRoot = root) {
  const tokens = new Map();
  for (const rel of TOKEN_SOURCES) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    for (const blockMatch of src.matchAll(/css`([\s\S]*?)`/g)) {
      const block = blockMatch[1];
      for (const m of block.matchAll(/(--am-[\w-]+)\s*:\s*([^;]+);/g)) {
        const name = m[1];
        const value = m[2].replace(/\s+/g, ' ').trim();
        if (!tokens.has(name)) {
          tokens.set(name, value);
        }
      }
    }
  }
  return [...tokens.entries()]
    .sort(([a], [b]) => cmp(a, b))
    .map(([name, defaultValue]) => ({ name, defaultValue }));
}

/** Collect exported string-literal union type aliases from CEM modules or source. */
function collectTypeMap(manifest) {
  const map = new Map();
  for (const mod of manifest.modules ?? []) {
    for (const decl of mod.declarations ?? []) {
      if (decl.kind === 'type' && decl.name && decl.type?.text) {
        map.set(decl.name, decl.type.text);
      }
    }
  }
  return map;
}

/** Parse `'a' | 'b'` string literal unions (resolving type aliases if indexed). */
function parseEnumValues(typeText, typeMap) {
  if (!typeText) return [];
  const resolved = typeMap.get(typeText.trim()) ?? typeText;
  const values = [];
  for (const part of resolved.split('|')) {
    const trimmed = part.trim();
    const m = trimmed.match(/^['"]([^'"]+)['"]$/);
    if (m) values.push(m[1]);
  }
  return [...new Set(values)];
}

/** Collect sorted `{ tagName, decl }` entries from CEM. */
function collectElements(manifest) {
  const elements = [];
  for (const mod of manifest.modules ?? []) {
    for (const decl of mod.declarations ?? []) {
      if (decl.tagName) {
        elements.push({ tagName: decl.tagName, decl });
      }
    }
  }
  elements.sort((a, b) => cmp(a.tagName, b.tagName));
  return elements;
}

/** Build VS Code HTML Custom Data v1.1 JSON object. */
export function buildHtmlCustomData(manifest) {
  const typeMap = collectTypeMap(manifest);
  const elements = collectElements(manifest);

  const tags = elements.map(({ tagName, decl }) => {
    const attrMap = new Map();
    for (const attr of decl.attributes ?? []) {
      if (!attr.name) continue;
      const typeText = attr.type?.text ?? '';
      const isBool = typeText === 'boolean';
      const enumVals = isBool ? [] : parseEnumValues(typeText, typeMap);
      const entry = {
        name: attr.name,
        ...(attr.description ? { description: attr.description } : {}),
        ...(isBool
          ? { valueSet: 'v' }
          : enumVals.length > 0
            ? { values: enumVals.map((v) => ({ name: v })) }
            : {}),
      };
      attrMap.set(attr.name, entry);
    }

    const attributes = [...attrMap.values()].sort((a, b) => cmp(a.name, b.name));
    const description = decl.summary || decl.description || '';
    return {
      name: tagName,
      ...(description ? { description } : {}),
      attributes,
    };
  });

  return {
    version: 1.1,
    tags,
  };
}

/** Build VS Code CSS Custom Data v1.1 JSON object. */
export function buildCssCustomData(manifest, globalTokens = []) {
  const elements = collectElements(manifest);
  const propMap = new Map();
  const partSet = new Set();

  for (const tok of globalTokens) {
    propMap.set(tok.name, {
      name: tok.name,
      description: `Global Amris design token (default: ${tok.defaultValue})`,
    });
  }

  for (const { tagName, decl } of elements) {
    for (const prop of decl.cssProperties ?? []) {
      if (!prop.name) continue;
      if (!propMap.has(prop.name)) {
        propMap.set(prop.name, {
          name: prop.name,
          description: prop.description
            ? `${tagName}: ${prop.description}`
            : `Component token for <${tagName}>`,
        });
      }
    }
    for (const part of decl.cssParts ?? []) {
      if (part.name) partSet.add(part.name);
    }
  }

  const properties = [...propMap.values()].sort((a, b) => cmp(a.name, b.name));
  const pseudoElements = [...partSet]
    .sort(cmp)
    .map((name) => ({
      name: `::part(${name})`,
      description: `Shadow part "${name}" exposed by Amris custom elements.`,
    }));

  return {
    version: 1.1,
    properties,
    pseudoElements,
  };
}

/** Build JetBrains Web Types JSON object. */
export function buildWebTypes(manifest, globalTokens = [], pkg = { name: '@willramanand/amris', version: '1.0.0' }) {
  const typeMap = collectTypeMap(manifest);
  const elements = collectElements(manifest);

  const htmlElements = elements.map(({ tagName, decl }) => {
    const attributes = (decl.attributes ?? [])
      .filter((a) => Boolean(a.name))
      .map((a) => {
        const typeText = a.type?.text ?? 'string';
        const enumVals = parseEnumValues(typeText, typeMap);
        return {
          name: a.name,
          ...(a.description ? { description: a.description } : {}),
          value: {
            type: enumVals.length > 0 ? enumVals : typeText,
            ...(a.default !== undefined ? { default: String(a.default) } : {}),
          },
        };
      })
      .sort((a, b) => cmp(a.name, b.name));

    const properties = (decl.members ?? [])
      .filter((m) => m.kind === 'field' && m.privacy !== 'private' && m.name)
      .map((m) => ({
        name: m.name,
        ...(m.description ? { description: m.description } : {}),
        type: m.type?.text ?? 'unknown',
      }))
      .sort((a, b) => cmp(a.name, b.name));

    const events = (decl.events ?? [])
      .filter((e) => Boolean(e.name))
      .map((e) => ({
        name: e.name,
        ...(e.description ? { description: e.description } : {}),
        ...(e.type?.text ? { type: e.type.text } : {}),
      }))
      .sort((a, b) => cmp(a.name, b.name));

    const slots = (decl.slots ?? []).map((s) => ({
      name: s.name || '',
      ...(s.description ? { description: s.description } : {}),
    }));

    return {
      name: tagName,
      ...(decl.summary || decl.description ? { description: decl.summary || decl.description } : {}),
      attributes,
      slots,
      js: {
        properties,
        events,
      },
    };
  });

  const cssData = buildCssCustomData(manifest, globalTokens);

  return {
    $schema: 'https://raw.githubusercontent.com/JetBrains/web-types/master/schema/web-types.json',
    framework: 'web-components',
    name: pkg.name,
    version: pkg.version,
    'js-types-syntax': 'typescript',
    'description-markup': 'markdown',
    contributions: {
      html: {
        elements: htmlElements,
      },
      css: {
        properties: cssData.properties,
        'pseudo-elements': cssData.pseudoElements.map((p) => ({
          name: p.name.replace(/^::/, ''),
          description: p.description,
        })),
      },
    },
  };
}

export function generateIdeData({
  manifestPath = resolve(root, 'dist/custom-elements.json'),
  pkgPath = resolve(root, 'package.json'),
  outDir = resolve(root, 'dist'),
  repoRoot = root,
} = {}) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const globalTokens = extractGlobalTokens(repoRoot);

  const htmlCustomData = buildHtmlCustomData(manifest);
  const cssCustomData = buildCssCustomData(manifest, globalTokens);
  const webTypes = buildWebTypes(manifest, globalTokens, pkg);

  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'vscode.html-custom-data.json'), `${JSON.stringify(htmlCustomData, null, 2)}\n`);
  writeFileSync(resolve(outDir, 'vscode.css-custom-data.json'), `${JSON.stringify(cssCustomData, null, 2)}\n`);
  writeFileSync(resolve(outDir, 'web-types.json'), `${JSON.stringify(webTypes, null, 2)}\n`);

  return {
    tags: htmlCustomData.tags.length,
    cssProperties: cssCustomData.properties.length,
    pseudoElements: cssCustomData.pseudoElements.length,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const stats = generateIdeData();
  console.log(
    `wrote IDE metadata -> dist/vscode.{html,css}-custom-data.json + dist/web-types.json (${stats.tags} tags, ${stats.cssProperties} CSS tokens, ${stats.pseudoElements} parts)`,
  );
}
