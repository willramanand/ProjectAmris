/**
 * lazy-floating — internal helper for memoized dynamic-`import()` of
 * `@floating-ui/dom`.
 *
 * Kept separate from `lazy-virtualizer.ts` so overlay components never pull
 * `@lit-labs/virtualizer` into their chunk graph, and data-grid never pulls
 * `@floating-ui/dom`.
 */

let floatingPromise: Promise<typeof import('@floating-ui/dom')> | null = null;

/**
 * Test-only rejecting-importer seam for proving null-on-reject retry without
 * a real chunk 404. Defaults to the static bare specifier so bundler
 * externalization is preserved.
 * @internal
 */
let floatingImporter: () => Promise<typeof import('@floating-ui/dom')> = () =>
  import('@floating-ui/dom');

/**
 * Load `@floating-ui/dom` (`computePosition`/`autoUpdate`/`flip`/`shift`/`offset`
 * plus the `size`/`arrow` middleware factories), memoized.
 */
export function loadFloating(): Promise<typeof import('@floating-ui/dom')> {
  return (floatingPromise ??= floatingImporter().catch((err) => {
    floatingPromise = null;
    throw err;
  }));
}

/**
 * Fire-and-forget warm of the floating-ui chunk on trigger intent
 * (`pointerenter`/`focus`). Swallows rejections so prefetch never triggers
 * an unhandled rejection; the next explicit `loadFloating()` retries cleanly.
 */
export function prefetchFloating(): void {
  void loadFloating().catch(() => {});
}

/**
 * Test-only: clear the memoized floating loader cache.
 * @internal
 */
export function __resetFloatingCacheForTest(): void {
  floatingPromise = null;
}

/**
 * Test-only: override the dynamic-import function for floating-ui.
 * @internal
 */
export function __setFloatingImporterForTest(
  importer: () => Promise<typeof import('@floating-ui/dom')>,
): void {
  floatingImporter = importer;
}

/**
 * Test-only: restore the default static bare-specifier importer.
 * @internal
 */
export function __resetFloatingImporterForTest(): void {
  floatingImporter = () => import('@floating-ui/dom');
}
