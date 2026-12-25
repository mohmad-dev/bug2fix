# Contributing to Bug2Fix

Thanks for helping turn crash logs into clear fix plans. Small, focused pull requests are very welcome.

## Setup

```bash
git clone https://github.com/mohmad-dev/bug2fix.git
cd bug2fix
npm install
npm test
npm run build
```

Node.js 18 or newer is required. Bug2Fix runs 100% offline with zero runtime dependencies — please keep it that way; no network calls, no telemetry.

## Good places to start

- Add a stack-trace fixture for a framework or language variant (with a test) under `tests/`.
- Add or refine a bug classification rule, with a failing-then-passing test.
- Improve a fix-plan step so it is concrete enough to act on without guessing.
- Look for issues labeled `good first issue`.

## Pull request rules

- One change per pull request, with a clear title and a short explanation of why.
- Every behavior change needs a test. Run `npm test` and `npm run build` before pushing; CI must be green.
- Classification must stay deterministic: the same log always produces the same category and severity.
- Never paste real production logs, secrets, tokens, or personal data into issues, tests, or fixtures. Redact first (`PASSWORD=<redacted>`), and keep the built-in secret redaction working for any new format you add.
- Source-context extraction must never read outside the `--repo` root.
- By contributing you agree your work is licensed under the MIT License.

Questions or ideas are welcome as issues — a redacted example log that Bug2Fix classifies wrong is the most useful report of all.
