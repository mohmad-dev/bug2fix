# Bug2Fix (`@mohmad-dev/bug2fix`)

Zero-dependency offline stack trace parser, bug classifier, source context extractor, and fix-plan generator for **Node.js / Next.js / React**, **PHP / Laravel**, and **Python**.

Turn raw crash logs, CI failures, or Markdown bug reports into structured triage reports, GitHub Actions annotations, and actionable RED → GREEN verification plans.

---

## Features

- **Multi-Ecosystem Stack Parser**: Parses Node/TypeScript (`at fn (file:line:col)`), PHP/Laravel (`#0 file.php(line): ...`, `SQLSTATE[...]`), Python tracebacks (`File "...", line N, in fn`), and fenced code blocks inside Markdown GitHub issues.
- **First-Party Frame Detection**: Automatically filters `node_modules`, `node:internal`, `vendor/`, `site-packages`, and `.next/server/chunks` to highlight the primary user-code frame.
- **Deterministic Bug Classification**: Classifies common failure modes (`null-dereference`, `hydration-mismatch`, `database-sql`, `auth-csrf`, `missing-dependency`, `network-connection`, `filesystem-path`, `laravel-http-model`, `syntax-parse`, `async-rejection`, `type-mismatch`) with severity, confidence, probable cause, fix steps, verification checklist, and branch/commit suggestions.
- **Safe Source Context Extraction**: Reads surrounding source lines inside `--repo` while blocking path traversal and redacting inline secrets (`sk_live_...`, `ghp_...`, `Bearer ...`, `PASSWORD=...`, `TOKEN=...`).
- **4 Output Formats**: `text`, `json`, `markdown`, and `github` (`::error` / `::warning` workflow annotations).
- **100% Offline & Zero Runtime Dependencies**: No telemetry, no external API calls, deterministic output.

---

## Installation

Run directly with `npx`:

```bash
npx @mohmad-dev/bug2fix analyze crash.log --repo .
```

Or install as a dev dependency:

```bash
npm install -D @mohmad-dev/bug2fix
```

---

## CLI Usage

```bash
# Analyze a crash log with local source context
bug2fix analyze crash.log --repo .

# Pipe logs from stdin and emit GitHub issue Markdown
cat error.log | bug2fix analyze --format markdown --out triage.md

# Fail CI when severity is high or critical
bug2fix analyze ci-error.log --format github --fail-on high

# Parse a raw stack trace into structured JSON
bug2fix parse --text "TypeError: Cannot read properties of undefined (reading 'id')"

# Print a Markdown bug report or triage blueprint template
bug2fix template --type bug
bug2fix template --type triage
```

### CLI Options

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--text <string>` | Inline stack trace string instead of a file | — |
| `--format <fmt>` | `text`, `json`, `markdown`, or `github` | `text` |
| `--repo <dir>` | Repository root for extracting surrounding source lines | — |
| `--context <lines>` | Source lines before/after the failing line | `3` |
| `--title <string>` | Optional bug title used to refine the suggested branch slug | — |
| `--fail-on <severity>` | Exit `1` if severity ≥ `critical`, `high`, `medium`, `low`, or `none` | `none` |
| `--out <file>` | Write formatted output to a file as well as stdout | — |
| `-v, --version` | Print package version | — |
| `-h, --help` | Print CLI help | — |

### Exit Codes

- `0`: Completed without exceeding `--fail-on`
- `1`: Bug severity met or exceeded `--fail-on`
- `2`: Invalid CLI arguments or missing input

---

## Programmatic API

```ts
import { analyzeBug, formatReport } from '@mohmad-dev/bug2fix';

const report = analyzeBug(
  `TypeError: Cannot read properties of undefined (reading 'total')
    at OrderSummary (src/components/OrderSummary.tsx:42:15)`,
  { repoDir: process.cwd(), contextLines: 3 }
);

console.log(report.category); // "null-dereference"
console.log(report.severity); // "high"
console.log(formatReport(report, 'markdown'));
```

---

## GitHub Actions

```yaml
- name: Triage CI Failure
  if: failure()
  uses: mohmad-dev/bug2fix@v1.0.0
  with:
    file: test-failure.log
    repo: .
    format: github
    fail-on: none
```

---

## Security & Privacy

- Runs completely offline with **zero runtime dependencies**.
- `--repo` code context resolution prevents directory traversal outside the repository root.
- Extracted source snippets automatically redact common secret patterns (`sk_live_`, `ghp_`, `Bearer`, `PASSWORD=`, `API_KEY=`, `TOKEN=`).

---

## License

MIT © [mohmad-dev](https://github.com/mohmad-dev)
