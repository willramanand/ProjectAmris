/**
 * lazy-virtualizer — internal helper for memoized dynamic-`import()` of
 * `@lit-labs/virtualizer/virtualize.js`.
 *
 * Kept separate from `lazy-floating.ts` so `data-grid` never pulls
 * `@floating-ui/dom` into its chunk graph, and pure overlays never pull
 * `@lit-labs/virtualizer`.
 */

let virtualizerPromise: Promise<typeof import('@lit-labs/virtualizer/virtualize.js')> | null =
  null;

/**
 * Test-only rejecting-importer seam for proving null-on-reject retry without
 * a real chunk 404. Defaults to the static bare specifier so bundler
 * externalization is preserved.
 * @internal
 */
let virtualizerImporter: () => Promise<typeof import('@lit-labs/virtualizer/virtualize.js')> =
  () => import('@lit-labs/virtualizer/virtualize.js');

/**
 * Load the `@lit-labs/virtualizer` `virtualize()` directive module, memoized.
 */
export function loadVirtualizer(): Promise<
  typeof import('@lit-labs/virtualizer/virtualize.js')
> {
  return (virtualizerPromise ??= virtualizerImporter().catch((err) => {
    virtualizerPromise = null;
    throw err;
  }));
}

/**
 * Fire-and-forget warm of the virtualizer chunk near-threshold / on popup-open.
 * Swallows rejections so prefetch never triggers an unhandled rejection; the
 * next explicit `loadVirtualizer()` retries cleanly.
 */
export function prefetchVirtualizer(): void {
  void loadVirtualizer().catch(() => {});
}

/**
 * Test-only: clear the memoized virtualizer loader cache.
 * @internal
 */
export function __resetVirtualizerCacheForTest(): void {
  virtualizerPromise = null;
}

/**
 * Test-only: override the dynamic-import function for virtualizer.
 * @internal
 */
export function __setVirtualizerImporterForTest(
  importer: () => Promise<typeof import('@lit-labs/virtualizer/virtualize.js')>,
): void {
  virtualizerImporter = importer;
}

/**
 * Test-only: restore the default static bare-specifier importer.
 * @internal
 */
export function __resetVirtualizerImporterForTest(): void {
  virtualizerImporter = () => import('@lit-labs/virtualizer/virtualize.js');
}
