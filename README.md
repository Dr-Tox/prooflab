# ProofLab

Private English and scientific proofreading, entirely in your browser. React, TypeScript, Vite, Tailwind CSS, Harper WebAssembly, and IndexedDB. No remote grammar services, accounts, analytics, or cloud document storage. An optional experimental on-device GECToR model runs without transmitting manuscript text.

## Develop

Use Node.js 22.12+ and npm. The lockfile pins the dependency graph.

```sh
npm ci
npm run dev
```

Open the local Vite URL. Development mode includes a local engine diagnostics panel and logs raw lint excerpts to the browser/worker console. Use synthetic text when debugging. Diagnostics are session-only and are neither remotely logged nor persisted. The dev server permits Vite’s inline preamble/styles and loopback HMR; the production build and preview retain the restrictive production CSP and have no diagnostics panel or raw-lint logging. Harper is excluded from Vite dependency prebundling so its relative WASM URL remains valid in development. The offline service worker is enabled only in production builds. Use `npm run build && npm run preview` for production/privacy checks.

```sh
npm run build
npm run preview
npm test
npx playwright install --with-deps chromium
npm run test:e2e
npm run format:check
```

Browser tests use the built production application on port 4173. Rebuild after source changes. If using a custom Playwright browser location, set `PLAYWRIGHT_BROWSERS_PATH` consistently for installation and testing.

## v3.1 workspace

Desktop uses a two-column manuscript/review layout; **Focus mode** collapses suggestions. On mobile, use **Manuscript** and **Suggestions** to switch views without replacing the editor or clearing its history. Highlighted findings open the review view. Category filters show counts; review-only cards have no automatic replacement. Expand Rule details for engine identifiers.

Undo: Ctrl/⌘+Z. Redo: Ctrl/⌘+Shift+Z or Ctrl+Y. Bold/italic and correction transactions preserve supported inline formatting. All controls remain keyboard reachable. Local document saving remains opt-in; manuscript content is not part of release metadata or the offline asset cache.

Production builds emit `release.json` with version, Harper version and the GitHub Actions commit SHA, for checking the actual Pages release. Local builds identify their commit as `local` unless `GITHUB_SHA` is supplied.

## Experimental opt-in local ML (v3.2 beta)

The **Check with local ML** control runs only when clicked and requires a one-time ~130 MB download from the same GitHub Pages origin. No manuscript text, predictions or edits are sent to third parties. The Apache-2.0 GECToR ONNX candidate runs in a dedicated browser worker; the Harper worker, rules, profiles, dictionaries, manual accept, formatting and Undo/Redo remain authoritative. ML produces only conservative isolated token replacements after exact-span and scientific-safety checks; uncertain edits are dropped. The mode may be slow or unavailable on some browsers/devices; standard proofreading works independently. iPhone/Safari compatibility is not yet verified and must pass device-specific tests before a full release. The optional model files are not included in the initial offline precache but may be retained by the browser after first use. Browser storage limits may prevent caching. See THIRD_PARTY_NOTICES.md and PRIVACY.md.

## Features

- Real Harper grammar, spelling, punctuation, common word confusion and selected agreement/style rules; all available rule switches are discovered at runtime.
- Rich editing with bold/italic, plain-text paste, live counts, highlighted review, issue filters, accept/dismiss/Undo/Redo, and copy text.
- Three writing profiles, per-rule overrides, separate ignored words/rules, and manual preferred terminology reviews.
- Case-sensitive scientific dictionary, TXT/JSON import/export, local IndexedDB persistence.
- Conservative scientific checks; no automatic correction or scientific validity claims.
- Document content stays in memory by default. Local saving requires explicit consent in Settings; revoking consent deletes the saved copy.
- Installable PWA with the engine and application assets precached. Wait for the offline-ready message before disconnecting. Installation UI depends on browser support.

The highlighted review is a separate plain-text rendering, so formatting cannot shift correction offsets. Bold/italic formatting is session-only; copying and optional local saving use plain text. The editor deliberately does not import rich clipboard HTML or arbitrary embedded content. See [ARCHITECTURE.md](ARCHITECTURE.md) for editor limitations.

## GitHub Pages deployment

The `Pages` workflow runs unit and production browser tests on pushes to `main` and pull requests. Deployment runs on `main` only, after verification succeeds.

1. In GitHub **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
2. Push or merge this application into `main`.
3. The workflow builds with `BASE_PATH=/prooflab/` (computed from the repository name), uploads `dist/`, and deploys Pages.

For a user/organization root site, use `BASE_PATH=/`. For another static host, build with its path and serve `dist` via HTTPS. Never deploy the source tree or `node_modules`. The Pages workflow requests only read access for tests; Pages write and identity permissions are scoped to the deploy job. The CI workflow does not need application secrets.

GitHub Pages does not offer arbitrary response headers. The HTML includes a restrictive CSP; a host that supports response headers should also send `Content-Security-Policy`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and `frame-ancestors 'none'` in its CSP response header. `frame-ancestors` cannot be enforced from a CSP meta element.

## Verified dependency and license

Harper **3.0.0**, package `harper.js`, is Apache-2.0 (verified from the published package metadata and shipped LICENSE on 2026-10-30). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [LICENSES/Harper-Apache-2.0.txt](LICENSES/Harper-Apache-2.0.txt).

The shipped declarations confirm `LocalLinter`, `harper.js/binary`, `setup`, `organizedLints`, `getLintConfig`, `getLintDescriptions`, `setLintConfig`, `setDialect`, `Lint.span`, `get_problem_text`, and `Suggestion.kind/get_replacement_text`. The app uses `LocalLinter` inside its own ES module worker; it does not invent or mock a Harper API. Vite emits the 20.4 MB full WASM file as a same-origin asset; compression and browser storage quotas affect first-load installation. The `fs` externalization warning comes from Harper's unused Node loading path, not a browser dependency on a remote service.

## Limitations

English proofreading is heuristic and incomplete. Harper supports selected agreement constructions; ProofLab makes no claim of comprehensive subject–verb agreement or scientific understanding. Scientific rules cover explicit patterns, not an ontology. Gene/formula protection is conservative and cannot recognize every identifier. Every correction requires an explicit click; review the context yourself. There is no “accept all”. Offline availability depends on a complete cache, browser support, and storage retention.

Read [PRIVACY.md](PRIVACY.md), [RULES.md](RULES.md), [SCIENTIFIC_VOCABULARY.md](SCIENTIFIC_VOCABULARY.md), [BENCHMARK_RESULTS.md](BENCHMARK_RESULTS.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

## Detection limits and diagnostics

Harper 3.0.0 produces **zero raw lints** for `I wanted to visit mi uncles last nigh`. Its dictionary accepts `mi` and `nigh`; it does not infer the intended pronoun, time expression, or possessive. This is not a promise of complete contextual grammar correction. ProofLab adds a narrow **manual-review-only** warning for `last nigh`, without replacing `mi`, changing `uncles`, or choosing an apostrophe. Individual rules can still be disabled in Settings.

In `npm run dev`, the Editor’s **Engine diagnostics** panel shows initialization, the actual active Harper rules, raw/accepted/custom/final counts, discarded lint reasons, and raw lint snapshots before filtering. For the reported sentence, expect raw **0**, accepted Harper **0**, custom **1**. For `recieve`, `usefull`, and `teh`, expect real Harper spelling findings. A zero raw count indicates an engine coverage gap; a nonzero raw count with discarded findings points to dictionary/protection/deduplication or span validation. Rule overrides, category filters, and dismissed occurrences can also affect the visible count. See [RULES.md](RULES.md).

## Scientific quality and reproducible evaluation

ProofLab adds conservative term-aware conflict resolution, morphology-aware subject-head and auxiliary analysis, coordinated mass-noun edits, SI formatting, and contextual sentence-structure warnings. Valid scientific terminology is distinct from the personal dictionary and unknown terms. Numerical values and epistemic caution are protected; there is no automatic accept-all. Corrections carry a document revision, and coordinated edits/Undo preserve text, unrelated inline formatting and selection context.

`npm run benchmark` evaluates the versioned corpus with real Harper. The baseline, frozen references, full actual results, scoring definitions, performance details and limitations are committed under `benchmark/`. Held-out first-pass results are preserved separately from post-evaluation audits. Historical second-round failures are retained. `npm run benchmark:v2` evaluates the new 333-case agreement/verb/control challenge set; see [benchmark/v2/README.md](benchmark/v2/README.md) for frozen references, source commits, reference errata and evaluation limits. See **BENCHMARK_RESULTS.md**; this small engineering benchmark does not establish superiority over Microsoft Word or complete scientific/grammatical correctness.

### Dedicated tense/aspect evaluation

`npm run benchmark:tense -- --check` evaluates 315 frozen tense/aspect and control cases independently of agreement. Context-dependent temporal findings are manual review; correcting an auxiliary is not a claim to resolve chronology. The [temporal benchmark](benchmark/tense/README.md) records before/after outputs, scientific mixed-tense controls, the held-out split, safety tradeoffs and remaining limitations. Scientific paragraph boundaries are preserved through native block-based editor input.

## My Writing Style (personal phrase pairs)

Open **My Writing Style** to add an original phrase and its preferred scientific wording. Select a section or All, then click **Add Style Example**. Import/export UTF-8 CSV with `original,preferred,section` columns, or JSON arrays of those fields. Use the **Manuscript section** selector in Editor to activate section-specific examples. Suggestions are exact, case-insensitive phrase matches with word boundaries and require manual acceptance; this is not model fine-tuning or semantic generalization. Review every change for scientific accuracy. The library is saved only in local browser IndexedDB; export a backup before clearing site data. Maximum 500 pairs and 1 MB per imported file.
