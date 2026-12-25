# Phase 2 — Design system and homepage foundation

Branch: `upgrade/v2-foundation`

## Implemented

- Added `site/tokens.css` as a separate v2 design-token and presentation layer.
- Kept the existing stylesheet and page architecture; no framework migration.
- Updated the homepage hero to explain the product in task-oriented language.
- Replaced the decorative image-workflow hero card with a simple three-step use flow.
- Added a concise trust strip describing local browser processing, focused workflows, and account-free use.
- Refined spacing, typography, cards, buttons, responsive grids, dark-theme tokens, visible focus, and reduced-motion behavior.
- Updated the shared HTML shell so generated pages load the token stylesheet.
- Added the token stylesheet to the generated service-worker asset manifest and cache hash.
- Added regression tests for the generated homepage, token layer, and offline precache manifest.
- Added a branch-specific GitHub Actions workflow for build and test verification.

## Architecture decisions

- The application remains a static, browser-first site. Existing tools are not moved to a server.
- The existing build script remains the source of truth for generated HTML and service-worker assets.
- The design layer is additive; existing tool execution modules are not rewritten in this phase.
- The production `main` branch and Render production service are not modified.

## Verification

The new CI workflow runs:

1. `npm ci --no-audit --no-fund`
2. `npm run build`
3. `npm test`

The workflow must report success before this phase is marked tested. The current development environment could not clone GitHub directly, so no local build/test result is claimed here.

## Remaining in Phase 2

- Review the generated homepage at desktop, tablet, and mobile widths.
- Verify both light and dark themes in a real browser.
- Fix any build or regression failures reported by CI.
