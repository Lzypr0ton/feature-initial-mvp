# GIGW Compliance Checker

Open-source, developer-oriented technical assessment for Indian government websites. It combines rendered-page accessibility analysis with a versioned, conservative GIGW 3.0 mapping.

> **Automated assessment — not an official GIGW/STQC certification.** This tool checks a defined technical subset only. Human judgment, organisational evidence, policy review, and manual inspection are required separately.

## Features

- React dashboard with accessible controls, status badges, filtering-ready issue table, details drawer and clear loading/error states.
- Express API: scan lifecycle, persistent scan history, per-scan checklist storage, optional AI summaries, reports, and health endpoint.
- Playwright rendered-DOM scan, axe-core violations/incomplete/passes, custom plugin rules, evidence, JSON API response and HTML report.
- SSRF controls: HTTP(S)-only, no URL credentials, localhost/private/loopback/link-local blocking, isolated browser contexts and bounded timeouts.
- Explicit separation of GIGW, WCAG/axe, generic quality/security, and manual requirements.

## Run locally

```sh
cp .env.example .env
npm install
npm run playwright:install
npm run dev
```

Open the Vite URL (usually `http://localhost:5173`). API requests return a job ID immediately; poll the scan endpoint until complete.

```sh
npm run lint
npm run typecheck
npm run test
npm run build
```

## Architecture

See [architecture](docs/architecture.md), [GIGW mapping](docs/gigw-rule-mapping.md), [methodology](docs/methodology.md), [limitations](docs/limitations.md), and the [system implementation documentation](docs/implementation-documentation.md). The rule registry currently has **3 GIGW-related rules with executable checks** (one is partial) and **2 manual GIGW requirements**. Additional generic quality/security checks and axe-core rules are separate.

## Security

Scan history and per-assessment checklist notes persist in `DATA_DIR/scans.json` (default `./data/scans.json`). The Docker Compose setup mounts `./data` so it survives container restarts. For on-demand AI summaries, [create a Gemini API key in Google AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` on the API service to use Google's free tier, or configure `OPENAI_API_KEY` as an alternative. Keys must never be exposed in a `VITE_*` variable. The API sends only bounded structured finding data, not captured page HTML. Gemini's free-tier availability is limited by quota and its prompts may be used to improve Google products; do not send sensitive data.

The local JSON store requires one API process and a persistent writable filesystem. It is not durable on standard Vercel serverless filesystems and is not suitable for multiple API replicas. For that deployment shape, use a persistent-volume host for the API or replace this storage adapter with a managed database. Only scan websites you are authorised to test. Targets are treated as hostile. Production deployments should run Chromium in a container sandbox with egress allow-listing, add rate limiting, and review every dependency.

## Contributing and license

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). MIT licensed.
