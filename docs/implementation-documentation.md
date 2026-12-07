# GIGW Compliance Checker

## System Implementation Documentation

**Document type:** Project implementation and technical documentation
**Project stage:** Fourth-year undergraduate project
**Prepared from:** Current repository source code, including the current dashboard and printable report implementation
**Revision date:** 7 December 2026
**Student:** [Enter student name]
**Roll number:** [Enter roll number]
**Department / institution:** [Enter department and institution]
**Project guide:** [Enter guide name]

> **Assessment notice:** This application provides technical observations from automated checks. It is not an official GIGW or STQC certification. Several requirements need human, contextual, or organisational review.

## Abstract

The GIGW Compliance Checker is a web application for assessing selected technical characteristics of a public website against a conservative subset of the Guidelines for Indian Government Websites (GIGW) 3.0. A user submits a URL through a React dashboard. An Express API validates the request and starts a scan. A Playwright-controlled Chromium browser loads the page, collects rendered page facts and response headers, and runs axe-core accessibility analysis and project-specific rules. The application returns a structured result containing statuses, severity, evidence, recommendations, and limitations. Users can review these findings in the dashboard or request a standalone HTML report.

The system separates deterministic checks from partial checks and requirements that need manual assessment. It uses TypeScript across its API and shared rule engine, Vite for the web interface, Playwright for browser automation, and a Docker image whose bundled browser version is aligned with the Playwright package. The current implementation is a single-page, in-memory MVP: it does not persist scan history, crawl a multi-page site, or establish official conformance.

**Keywords:** GIGW 3.0, website accessibility, compliance assessment, Playwright, axe-core, React, Express, TypeScript.

## 1. Introduction

Government websites need to be accessible, usable, secure, and maintained in line with applicable standards and governance practices. Many of these characteristics can be checked automatically, but a rendered page cannot demonstrate every organisational or contextual requirement. The project therefore provides an initial technical assessment while clearly identifying findings that require human review.

### 1.1 Problem statement

Website reviewers need a repeatable way to inspect selected technical page characteristics and collect evidence. Manual inspection can be time-consuming, while a fully automated score can overstate what a tool can establish. This project addresses the first need with browser-based checks and addresses the second by separating GIGW-specific rules, generic checks, axe-core findings, and manual requirements.

### 1.2 Objectives

- Accept a public HTTP or HTTPS URL through a browser-based interface.
- Inspect a rendered page rather than relying only on the original HTML response.
- Apply a small, documented set of GIGW-related checks and generic technical checks.
- Report evidence and remediation guidance with each finding.
- Keep uncertain, contextual, and organisational requirements in a manual-review state.
- Provide a readable dashboard and a downloadable-by-browser HTML report endpoint.
- Build and validate the application using CI, dependency auditing, and a browser-capable container.

### 1.3 Scope

One scan targets one page load. It extracts page facts, runs the registered rules and axe-core, and reports the findings. The current code does not implement the optional multi-page crawl, a user account system, persistent scan storage, an administrator console, or formal certification.

## 2. Requirements and users

### 2.1 Primary user

The expected user is a developer, website maintainer, or reviewer who wants an initial technical view of a public site. The tool assumes the user is authorised to scan the target.

### 2.2 Functional requirements

| ID | Requirement | Implementation |
|---|---|---|
| FR-01 | Submit a website URL | Dashboard form sends JSON to `POST /api/scans`. |
| FR-02 | Reject invalid scan URLs | API checks URL syntax, HTTP(S), and a 2,048-character maximum; scanner applies additional target checks. |
| FR-03 | Run browser-based assessment | Scanner opens a Playwright Chromium context and inspects the rendered page. |
| FR-04 | Return scan progress/result | API returns a queued job and exposes it through `GET /api/scans/:id`. |
| FR-05 | Explain findings | Results include status, severity, message, recommendation, and evidence where available. |
| FR-06 | Display aggregate counts | Dashboard displays score and result counts from the returned scan. |
| FR-07 | Return an HTML report | `GET /api/scans/:id/report` returns an escaped standalone HTML report after completion. |
| FR-08 | Expose service health | `GET /api/health` returns `{ "status": "ok" }`. |

### 2.3 Non-functional requirements

- **Maintainability:** TypeScript packages separate the API, shared data contracts, rules, scanner, and report rendering.
- **Responsiveness:** The React dashboard adapts to smaller screens.
- **Safety:** URLs are restricted to HTTP(S); obvious local/private targets and credential-bearing URLs are blocked before navigation.
- **Traceability:** Findings use stable rule identifiers and include the source or method in the rule registry.
- **Transparency:** Manual requirements and assessment limitations are shown separately.
- **Build repeatability:** CI creates a lockfile from declared workspace dependencies, installs with `npm ci`, and runs quality gates.

## 3. System architecture

### 3.1 Component overview

```text
Reviewer
   |
   v
React + Vite dashboard  <------ JSON / polling ------>  Express API
                                                            |
                                   +------------------------+------------------+
                                   |                        |                  |
                                   v                        v                  v
                           In-memory job Map          Playwright scanner   HTML report
                                                            |
                                          +-----------------+------------------+
                                          |                                    |
                                          v                                    v
                                    DOM extraction                        axe-core
                                          |
                                          v
                                  Rule engine (GIGW + generic)
                                          |
                                          v
                                Shared result/data contracts
```

### 3.2 Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Front end | React, TypeScript, Vite | URL submission, progress polling, metrics, findings, and details drawer. |
| API | Node.js, Express, TypeScript | Request validation, job state, scan orchestration, health and report routes, static production files. |
| Browser automation | Playwright 1.65.1 and Chromium | Loads and inspects the rendered target page. |
| Accessibility analysis | axe-core | Produces automated accessibility violations and associated evidence. |
| Rule engine | Project TypeScript packages | Applies GIGW-mapped and generic deterministic checks. |
| Reports | TypeScript HTML renderer | Escapes and renders scan results as standalone HTML. |
| Build and tests | TypeScript, ESLint, Vitest, GitHub Actions | Compile, lint, execute tests, and build the web bundle. |
| Container | `mcr.microsoft.com/playwright:v1.65.1-noble` | Supplies the operating system dependencies and browser build matching the installed Playwright package. |

### 3.3 Workspace structure

```text
apps/
  api/                  Express API and production static-file serving
  web/                  React/Vite dashboard
packages/
  shared/               Shared TypeScript result, evidence, and rule contracts
  rules/                GIGW rule registry and rule execution
  scanner/              Target checks, browser scan, DOM facts, generic checks
  reports/              Escaped HTML report rendering
tests/
  rules/                Rule-engine tests
  fixtures/             Controlled page fixtures
  scanner/              Scanner fixture tests
docs/                   Architecture, methodology, mapping, and this document
.github/workflows/      CI and scheduled/manual dependency audit workflows
Dockerfile              Playwright-based production container
docker-compose.yml      Local container service definition
```

## 4. Implementation details

### 4.1 Shared data model

`packages/shared/src/index.ts` defines the contracts exchanged among the API, scanner, rules, and report renderer.

| Type | Purpose |
|---|---|
| `Severity` | One of `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, or `INFO`. |
| `ResultStatus` | One of `PASS`, `FAIL`, `WARNING`, `MANUAL`, `NOT_APPLICABLE`, or `ERROR`. |
| `AutomationStatus` | Describes whether a rule is `AUTOMATED`, `PARTIAL`, or `MANUAL`. |
| `Evidence` | Optional URL, selector, element sample, and explanatory message. |
| `RuleResult` | One evaluated outcome with rule ID, status, severity, message, recommendation, and evidence. |
| `AuditContext` | Page URL, source HTML, extracted facts, response headers, and HTTP status passed to rules. |
| `ScanSummary` | Counts and the automated pass-rate percentage. |
| `ScanResult` | Job identity, state, target, timestamps, summary, findings, axe data, limitations, or error. |

The shared package keeps the API response and rule outputs structurally consistent without duplicating their TypeScript definitions in each layer.

### 4.2 API and job handling

`apps/api/src/index.ts` creates the Express application. JSON request bodies are limited to 10 KB. Scan jobs are stored in an in-memory `Map<string, ScanResult>`.

The scan endpoint validates the submitted value, creates a UUID, stores a `queued` result, and starts the scanner asynchronously. The browser client polls the job endpoint until the result is no longer queued or running. Since storage is in memory, a process restart clears jobs; this is a known MVP limitation.

#### API endpoints

| Method and path | Input | Successful response | Other outcomes |
|---|---|---|---|
| `GET /api/health` | None | `200`, `{ "status": "ok" }` | — |
| `POST /api/scans` | JSON `{ "url": "https://example.gov.in" }` | `202`, queued `ScanResult` with job ID | `400` for invalid URL or unsupported protocol. |
| `GET /api/scans/:id` | Job ID in path | `200`, current `ScanResult` | `404` if job is unknown. |
| `GET /api/scans/:id/report` | Job ID in path | `200`, `text/html` report after completion | `404` if unknown; `409` if not complete. |

The API accepts HTTP and HTTPS URLs up to 2,048 characters. The scanner applies further URL validation before browser navigation. The API can also serve the built `apps/web/dist` files when run as a production server.

#### Scan submission logic

```text
Receive POST /api/scans
  -> Extract `url` only when it is a string
  -> Parse with the standard URL parser
  -> Reject invalid, overlong, or non-HTTP(S) values
  -> Create UUID and queued result
  -> Store queued result in memory
  -> Start scanner without holding the HTTP request open
  -> Replace stored job with completed/error result
  -> Return HTTP 202 and queued result immediately
```

### 4.3 Scanner and browser lifecycle

The scanner implementation resides in `packages/scanner/src/index.ts` with target validation in `security.ts` and page-fact collection in `extract.ts`.

1. **Validate target:** Parse the URL, require HTTP(S), reject credentials and `localhost`, resolve the host, and block the explicit private, loopback, and link-local ranges checked by the current implementation.
2. **Open browser:** Lazily start and reuse a headless Chromium browser process.
3. **Isolate scan:** Create a new browser context for each scan, use a 1,440 × 900 viewport, and set page timeouts from `SCAN_TIMEOUT` (default 30 seconds).
4. **Load page:** Navigate until `DOMContentLoaded`. A short best-effort `networkidle` wait allows client rendering to settle but does not fail the scan if background requests continue.
5. **Collect evidence:** Save rendered HTML, extracted DOM facts, response status and headers, and browser console errors.
6. **Run axe-core:** Inject the axe-core source into the page and execute it against the live document.
7. **Evaluate rules:** Run the GIGW rule set and generic quality/security checks. Axe violations are appended as `AXE-*` results.
8. **Summarise and close context:** Count result statuses, calculate the automated pass rate, and close the per-scan context.
9. **Return result:** Return a completed result or an error result with a message and limitations.

The extracted page-fact object includes title, document language, headings, images, links, form controls, IDs, iframes, video caption presence, table markers, landmark count, metadata indicators, PDF links, and skip-link presence. These facts are derived from the rendered DOM and passed to rules as an `AuditContext`.

### 4.4 Target safety checks

`packages/scanner/src/security.ts` uses the Node URL, DNS, and network modules to apply initial target checks. The current rules reject non-HTTP(S) schemes, embedded credentials, localhost names, and resolved addresses matching the implementation’s private/loopback/link-local checks.

These checks are an MVP safeguard rather than a complete network security boundary. Production deployment should additionally isolate Chromium, restrict outbound traffic with an allow-list or controlled proxy, enforce request and rate limits, and account for redirects and DNS changes at the network layer. Only scan sites for which the operator has permission.

### 4.5 Rules and classification

Rule metadata is defined in `packages/rules/src/rule-registry.ts`; execution is implemented in `packages/rules/src/index.ts`. Rule implementations return the same `RuleResult` shape.

#### GIGW-mapped rules

| Rule ID | Check | Automation level | Current behavior |
|---|---|---|---|
| `GIGW-A11Y-LANG` | Root document language | Automated | Checks that `html[lang]` is present and can be canonicalised as a language tag. |
| `GIGW-A11Y-IMG-ALT` | Image text alternative presence | Partial | Detects missing `alt` and accessible name; empty `alt` is permitted for potentially decorative images. Correctness of the text remains contextual. |
| `GIGW-QUALITY-TITLE` | Page title | Automated | Checks for a non-empty document title. |
| `GIGW-MANUAL-ALT-MEANING` | Contextual meaning of alternative text | Manual | Always returns `MANUAL`. |
| `GIGW-MANUAL-POLICIES` | Policy and governance evidence | Manual | Always returns `MANUAL`; the rendered page cannot establish organisational evidence. |

#### Generic scanner checks

The `quality` function in `packages/scanner/src/index.ts` separately reports duplicate IDs, missing meta description, missing viewport metadata, iframe titles, PDF links requiring manual review, HTTPS use, selected response security headers, and an HTTP warning when the target responds with status 400 or higher. These generic `QUALITY-*` and `SECURITY-*` checks are not labelled as GIGW-specific. The dashboard surfaces the HTTP warning in a prominent callout so a blocked or error response is not mistaken for a normal assessment.

axe-core violations are returned with IDs prefixed by `AXE-`. Each carries the axe help text and URL, severity mapped from axe impact, selector, HTML snippet, and failure summary when available. Axe incomplete and pass data are included in the raw `axe` result; they are not converted to individual summary findings in the current implementation.

#### Score calculation

The automated pass rate is:

```text
passed / (passed + failed) × 100
```

If there are no pass/fail results, the value is `null`. `WARNING`, `MANUAL`, and `ERROR` results are excluded from the denominator. This is a technical summary of the implemented checks; it is not a percentage of complete GIGW compliance.

### 4.6 Dashboard implementation

The UI is a React single-page application in `apps/web/src/main.tsx`, styled in `style.css`. Its top-level navigation switches between three views:

- **Overview:** Four scan summary cards, a point-in-time severity breakdown, scan details, and priority findings. Trend charts are not shown because the current API has no scan-history store.
- **Findings:** Status filters, text search across title/rule/location, expandable result rows, evidence, plain-language explanations, recommendations, contextual references, and a copy action with a visible and screen-reader confirmation. A report link opens the HTML report.
- **Manual Checklist:** Keyboard and focus checks, content/context checks, and governance/document checks. Each item has a completion checkbox and optional notes. Completion and notes are saved in the current browser's local storage; they are not sent to the scan API.
- **Shared navigation and assessment form:** Workspace context, reviewer badge, Overview / Findings / Manual Checklist navigation, and a prominent labeled URL form.
- **Structured feedback:** Service and target errors appear in callouts; long technical errors are available in a disclosure. Certification and manual-review limitations remain visible in a separate notice.

The summary cards are populated from the most recent scan in the current page session. Before the first scan, metrics display placeholders instead of historical values. The design avoids fabricated trend lines and labels the displayed result as point-in-time. Scan history is not stored or displayed as a persistent list in the current API.

The API base is controlled by the build-time `VITE_API_URL` setting. In Vite development mode, it defaults to `http://localhost:3001`.

### 4.7 HTML report generation

`packages/reports/src/index.ts` builds a self-contained HTML document. Dynamic strings are passed through an HTML-escaping helper before insertion. The report includes the target, scan ID, summary JSON, a status/severity/issue/location/recommendation table, certification notice, and limitation list. Fixed-width table columns, safe word wrapping, repeating table headings, and landscape print rules are used to reduce clipping in browser printing and PDF export.

## 5. GIGW mapping and evidence policy

The project maps only rules with a documented and defensible relation to the GIGW 3.0 manual. The authoritative reference maintained in the project is the NIC/MeitY GIGW 3.0 manual: <https://guidelines.india.gov.in/gigw3/>.

Where the manual’s online presentation does not provide a stable numbered checkpoint, the implementation avoids inventing a checkpoint identifier. GIGW rules are identified separately from generic technical checks. Contextual and governance requirements remain `MANUAL`; they are not reported as automated passes.

## 6. Testing and quality assurance

The repository uses Vitest, ESLint, TypeScript project references, and a GitHub Actions CI workflow.

### 6.1 Existing automated test coverage

- `tests/rules/rules.test.ts` checks valid, invalid, and missing language tags; image alternatives; title behavior; and manual classification.
- `tests/scanner/fixtures.test.ts` evaluates conforming, violating, and ambiguous page-fact fixtures across GIGW and generic rules.
- `tests/fixtures/` contains small HTML fixtures for missing language, missing image alternative, form labeling, duplicate IDs, heading issues, link issues, PDF links, and a good page.

### 6.2 Project verification commands

```sh
npm run lint       # ESLint over repository sources
npm run typecheck  # TypeScript project-reference type check
npm run test       # Vitest test suite
npm run build      # TypeScript build and Vite production build
```

The CI workflow installs Chromium and runs these commands on pushes and pull requests. The Security workflow runs on a schedule or manual dispatch and audits production dependencies with a high-severity threshold.

## 7. Installation and operation

### 7.1 Local development

Prerequisites: Node.js 24 is used by the current CI workflow; npm is required. From the repository root:

```sh
npm install
npm run playwright:install
npm run dev
```

The Vite dashboard normally starts at `http://localhost:5173`; the API defaults to port `3001`. Create a local `.env` from `.env.example` when overriding defaults.

### 7.2 Environment variables

| Variable | Read by current code | Default / meaning |
|---|---|---|
| `PORT` | API | API listener port; defaults to `3001`. |
| `VITE_API_URL` | Web build | API base URL; in development, defaults to `http://localhost:3001`. |
| `SCAN_TIMEOUT` | Scanner | Browser navigation/page timeout in milliseconds; defaults to `30000`. |
| `MAX_PAGES` | Not currently read | Reserved in `.env.example`; multi-page crawl is not implemented. |
| `MAX_CONCURRENCY` | Not currently read | Reserved in `.env.example`; explicit scan concurrency control is not implemented. |

### 7.3 Container build and deployment

The root `Dockerfile` uses `mcr.microsoft.com/playwright:v1.65.1-noble`, matching the exact Playwright version in `packages/scanner/package.json`. It copies workspace manifests, installs dependencies, copies the source, runs the production build, exposes port 3001, and starts the API workspace. The API serves the built web assets from `apps/web/dist`.

Build and run with Docker:

```sh
docker build -t gigw-compliance-checker .
docker run --rm -p 3001:3001 -e PORT=3001 gigw-compliance-checker
```

Alternatively, `docker compose up --build` uses `docker-compose.yml` to expose the API on port 3001. A deployment platform must support the container’s Chromium dependencies and browser process. For a hosted deployment, configure the platform to build from the repository’s current branch and verify that its deployment uses the matching Dockerfile revision.

### 7.4 Continuous integration and dependency maintenance

The CI workflow uses `actions/checkout@v5` and `actions/setup-node@v5`, configures Node.js 24, generates the npm lockfile, installs from it with `npm ci`, installs Chromium, and runs lint, typecheck, tests, and build. The Security workflow uses the same runtime and installation flow before running `npm audit --omit=dev --audit-level=high`.

The root npm overrides set minimum compatible versions for `body-parser`, `proxy-addr`, and `qs`. The Playwright npm package is pinned to 1.65.1 and its Docker base image to the corresponding 1.65.1 Noble image. These version constraints help prevent dependency/browser drift.

## 8. Security, privacy, and operational considerations

- Treat each target site and its content as untrusted input.
- Scan only websites for which permission has been granted.
- The current browser scan runs in a per-scan browser context, but production should also use container or equivalent process isolation and outbound-network restrictions.
- URL validation blocks common local/private targets, but a network-level egress policy is still required for a production scanning service.
- Scan jobs are kept in process memory; they are lost on restart and are not shared across multiple application instances.
- The current MVP does not implement authentication, per-user authorisation, request rate limiting, durable audit logs, or persistent storage.
- Reports escape dynamic content before embedding it in HTML.
- Avoid placing secrets or personal data in URLs submitted for assessment.

## 9. Known limitations

1. A single rendered page is assessed; site-wide crawl coverage is not implemented.
2. Browser behavior, authenticated content, CAPTCHA challenges, and pages requiring interactions may not be represented by the initial load.
3. The scanner cannot judge whether alternative text is contextually correct.
4. Governance, policy approvals, content quality, and organisational evidence need human review.
5. Automated findings cannot establish legal compliance or official GIGW/STQC certification.
6. PDF links are detected but the PDFs themselves are not inspected for accessibility.
7. Scan history is not durable, and there is no production queue or concurrency controller.
8. Network safety checks are not a substitute for production egress isolation, redirect validation, rate limits, and operational monitoring.
9. The current score only summarizes implemented pass/fail checks and excludes manual, warning, and error statuses.

## 10. Future enhancements

- Add a durable database and scan-job queue with controlled concurrency.
- Implement opt-in multi-page crawling with depth, page-count, and domain limits.
- Enforce robust egress rules and redirect/DNS revalidation in the deployment network.
- Add authentication, role-based access, rate limiting, and audit logging.
- Add an axe incomplete-review workflow and richer status filters.
- Add a documented PDF accessibility pipeline or a clear external review integration.
- Add historical scan comparison only after durable and clearly scoped storage is available.
- Expand the rule registry with source citations, deterministic fixtures, and human review notes for each new rule.

## 11. Conclusion

The GIGW Compliance Checker implements a layered workflow that connects a dashboard, API, browser scanner, rule engine, and report renderer. It automates a defined technical subset while preserving a clear distinction between deterministic checks and work that requires human judgment. The project’s modular TypeScript structure supports further rule development, while the documented limitations identify the additional operational controls required before treating the MVP as a production compliance service.

## References

1. National Informatics Centre / Ministry of Electronics and Information Technology, *Guidelines for Indian Government Websites (GIGW) 3.0*, <https://guidelines.india.gov.in/gigw3/>.
2. Project architecture and design notes: `docs/architecture.md`, `docs/methodology.md`, `docs/limitations.md`, and `docs/gigw-rule-mapping.md`.
3. Project source code: `apps/`, `packages/`, and `.github/workflows/`.
