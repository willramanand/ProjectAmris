# Contributing to Amris

Thank you for your interest in contributing to Amris (`@willramanand/amris`), a framework-agnostic Lit 3 Web Component library.

## Prerequisites

- **Node.js**: `>=22.18` (required by `size-limit` and local tooling; CI verifies Node 20 compatibility where applicable)
- **npm**: `>=10`

## Development Setup

```bash
npm ci
npm run dev
```

Run Storybook locally:

```bash
npm run storybook
```

## Verification Checklist

Before opening a pull request, run the full local verification suite:

```bash
npm run lint
npx tsc --noEmit
npm run test:coverage
npm run test:browser
npm run build
npm run diff:surface
npm run assert:no-lit
npm run purity:check
npm run size
npm run smoke
```

## Adding or Modifying Components

- Export custom elements and their types from `src/components/<name>/index.ts` and register them in `src/index.ts` / `src/index.all.ts` as appropriate.
- Document every custom event with `@fires {CustomEvent<DetailType>}` (or `@fires {Event}`) JSDoc annotations and register typed event details in `src/events.ts`.
- Keep all component styles in Shadow DOM using `--am-*` CSS custom properties and `css` tagged template literals; avoid bundling `lit` inside build outputs.
- Form-associated controls must implement `static formAssociated = true`, `ElementInternals` (`attachInternalsSafe`), `formResetCallback()`, `formDisabledCallback()`, `formStateRestoreCallback()`, and Constraint Validation properties/methods (`form`, `validity`, `validationMessage`, `willValidate`, `checkValidity()`, `reportValidity()`, `setCustomValidity()`).
- If you change public APIs, attributes, events, slots, or CSS parts/custom properties, add a Changeset (`npx changeset`) and regenerate baselines (`npm run build`, update `api/custom-elements.baseline.json`, and `npm run build:contract-doc`).
