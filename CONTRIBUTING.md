# Contributing

FileFlow Studio is a local-first, static browser-first web workspace. Keep each activity on its own page, use the existing neutral design system, and avoid paid APIs, tracking and file uploads.

1. Fork and clone the repository; create a feature branch.
2. Add or modify tool logic in `site/`; update `site/catalog.js` and `scripts/build.mjs` when adding pages.
3. Run `npm run check` and both browser suites (Chromium and Firefox) for UI changes. Include representative valid, malformed and boundary inputs.
4. Update documentation and privacy/format limitations. Never commit personal files, credentials or proprietary datasets.
5. Open a pull request with a description, test results and screenshots for UI changes.

Pin dependencies in the package lock, run npm audit, and keep browser dependencies bundled locally. Use the Apache-2.0 license for contributions. Keep the optional local companion separate from the static web app.
