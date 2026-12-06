/**
 * lazy-load — compatibility barrel re-exporting {@link ./lazy-floating.js} and
 * {@link ./lazy-virtualizer.js} for existing tests/specs.
 *
 * Production components and controllers import directly from `lazy-floating.js`
 * or `lazy-virtualizer.js` so their chunk graphs never cross-contaminate.
 */
import {
  loadFloating,
  prefetchFloating,
  __resetFloatingCacheForTest,
  __setFloatingImporterForTest,
  __resetFloatingImporterForTest,
} from './lazy-floating.js';
import {
  loadVirtualizer,
  prefetchVirtualizer,
  __resetVirtualizerCacheForTest,
  __setVirtualizerImporterForTest,
  __resetVirtualizerImporterForTest,
} from './lazy-virtualizer.js';

export { loadFloating, prefetchFloating, loadVirtualizer, prefetchVirtualizer };

/** @internal */
export function __resetLazyLoadCachesForTest(): void {
  __resetFloatingCacheForTest();
  __resetVirtualizerCacheForTest();
}

/** @internal */
export function __setLazyLoadImportersForTest(overrides: {
  floating?: () => Promise<typeof import('@floating-ui/dom')>;
  virtualizer?: () => Promise<typeof import('@lit-labs/virtualizer/virtualize.js')>;
}): void {
  if (overrides.floating) __setFloatingImporterForTest(overrides.floating);
  if (overrides.virtualizer) __setVirtualizerImporterForTest(overrides.virtualizer);
}

/** @internal */
export function __resetLazyLoadImportersForTest(): void {
  __resetFloatingImporterForTest();
  __resetVirtualizerImporterForTest();
}
