import type { BugCategory, FixPlan, ParsedError, Severity } from './types.js';

export interface ClassificationResult {
  category: BugCategory;
  severity: Severity;
  confidence: number;
  fixPlan: FixPlan;
}

interface RuleDefinition {
  category: BugCategory;
  severity: Severity;
  confidence: number;
  pattern: RegExp;
  summary: string;
  probableCause: string;
  steps: string[];
  verificationChecklist: string[];
}

const CLASSIFICATION_RULES: RuleDefinition[] = [
  {
    category: 'hydration-mismatch',
    severity: 'high',
    confidence: 0.94,
    pattern:
      /Hydration failed|Text content does not match server-rendered HTML|There was an error while hydrating|HydrationError/i,
    summary: 'Resolve React/Next.js SSR vs client hydration mismatch',
    probableCause:
      'Server-rendered HTML differs from the initial client render (common causes: Date.now(), Math.random(), locale/timezone formatting, window/localStorage checks during render, or invalid nested HTML tags).',
    steps: [
      'Locate the component referenced in the primary frame and inspect all non-deterministic values used during initial render.',
      'Move browser-only reads (window, localStorage, matchMedia) or current-time formatting into useEffect or a mounted state guard.',
      'Verify valid HTML nesting (for example, avoid <p> inside <p> or <div> inside <p>).',
      'Pass deterministic props/locale from Server Components to Client Components.',
    ],
    verificationChecklist: [
      'Write a unit/component test verifying identical initial markup across server and client render.',
      'Re-run production build/start or SSR test and confirm zero hydration warnings in browser console.',
    ],
  },
  {
    category: 'auth-csrf',
    severity: 'high',
    confidence: 0.93,
    pattern:
      /TokenMismatchException|CSRF token mismatch|419\s+unknown status|Unauthorized|Invalid signature|jwt expired|401\b|403\b/i,
    summary: 'Fix authentication, session, or CSRF token verification failure',
    probableCause:
      'Request is missing a valid CSRF token, session cookie domain/SameSite configuration mismatches, or bearer/JWT credentials expired or failed verification.',
    steps: [
      'Verify the form or API client sends the required CSRF token (@csrf / X-XSRF-TOKEN) or Authorization header.',
      'Check SESSION_DOMAIN, SANCTUM_STATEFUL_DOMAINS, CORS credentials, and SameSite cookie settings for cross-origin or subdomain requests.',
      'Confirm server clock sync and secret key parity across environments if JWT/signed tokens fail.',
    ],
    verificationChecklist: [
      'Add an automated integration test covering valid token (2xx) and missing/invalid token (401/403/419).',
      'Verify cookie/header transmission in the failing endpoint.',
    ],
  },
  {
    category: 'database-sql',
    severity: 'critical',
    confidence: 0.93,
    pattern:
      /SQLSTATE\[|QueryException|Deadlock found|database is locked|relation .* does not exist|Base table or view not found|Unknown column|Duplicate entry|violates unique constraint|Integrity constraint violation/i,
    summary: 'Fix database query, schema migration, or constraint failure',
    probableCause:
      'Database schema is out of sync with migrations, a query references a missing table/column, or concurrent writes triggered a unique constraint violation or deadlock.',
    steps: [
      'Inspect the failing SQL query and compare referenced tables/columns against pending migrations.',
      'Run or repair missing migrations and ensure foreign-key/unique constraints match application validation.',
      'Wrap multi-step writes in a transaction with proper upsert/idempotency handling and explicit validation before insert.',
    ],
    verificationChecklist: [
      'Write a regression test reproducing the constraint, missing column, or concurrency scenario.',
      'Run migrations on a clean test database and verify the query succeeds.',
    ],
  },
  {
    category: 'laravel-http-model',
    severity: 'medium',
    confidence: 0.9,
    pattern:
      /ModelNotFoundException|NotFoundHttpException|MethodNotAllowedHttpException|Route \[[^\]]+\] not defined|No query results for model/i,
    summary: 'Fix Laravel route, HTTP method, or Eloquent model resolution',
    probableCause:
      'Route name or HTTP verb does not match routes/web.php or routes/api.php, or findOrFail()/route-model binding received an ID that does not exist or is soft-deleted.',
    steps: [
      'Check route definition, HTTP method, and route name via `php artisan route:list`.',
      'Verify route-model binding parameter names match controller method arguments.',
      'Handle missing records gracefully (return 404 or authorization check) and verify scope/soft-delete filters.',
    ],
    verificationChecklist: [
      'Add feature tests for both existing and non-existent model IDs and allowed HTTP verbs.',
      'Confirm `php artisan route:list` resolves the expected route and middleware.',
    ],
  },
  {
    category: 'missing-dependency',
    severity: 'high',
    confidence: 0.92,
    pattern:
      /Cannot find module|ERR_MODULE_NOT_FOUND|ModuleNotFoundError|ImportError|Class ["'][^"']+["'] not found|Failed to resolve import/i,
    summary: 'Resolve missing package, import path, or autoloaded symbol',
    probableCause:
      'A required dependency is missing from package.json/composer.json/requirements, an ESM relative import lacks its extension, or a namespace/autoload map is stale.',
    steps: [
      'Confirm the missing module or class exists in dependencies (not devDependencies in production) and install/lock it.',
      'Check import casing, relative path, and ESM `.js` extension / tsconfig `moduleResolution` alignment.',
      'For PHP/Laravel, verify PSR-4 namespace matches directory structure and run `composer dump-autoload`.',
    ],
    verificationChecklist: [
      'Run clean install + build/typecheck in CI-like environment.',
      'Execute unit/smoke test importing the affected entrypoint.',
    ],
  },
  {
    category: 'null-dereference',
    severity: 'high',
    confidence: 0.91,
    pattern:
      /Cannot read propert(?:y|ies) of (?:undefined|null)|is not an object|undefined is not a function|NoneType['’]? object has no attribute|Attempt to read property .* on null|Call to a member function .* on null/i,
    summary: 'Guard nullable or undefined value before property/method access',
    probableCause:
      'An expected object, array element, API response field, or database record evaluated to null/undefined before dereferencing.',
    steps: [
      'Inspect the variable accessed at the primary frame line and trace where it can return null/undefined.',
      'Validate inputs at the trust boundary and add an explicit guard/early return or optional chaining with a safe fallback.',
      'Tighten TypeScript/PHP/Python return types so callers must handle missing values.',
    ],
    verificationChecklist: [
      'Write a unit test passing null/undefined/empty input to reproduce the crash first (RED), then verify the fix (GREEN).',
      'Run full typecheck and test suite.',
    ],
  },
  {
    category: 'network-connection',
    severity: 'high',
    confidence: 0.89,
    pattern:
      /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|fetch failed|ConnectionRefusedError|cURL error|getaddrinfo/i,
    summary: 'Fix upstream service connectivity, timeout, or DNS resolution',
    probableCause:
      'Target service/database/Redis host is unreachable, port or env URL is misconfigured, or upstream timed out without retry/timeout handling.',
    steps: [
      'Verify the target host, port, and protocol environment variables (e.g. REDIS_HOST, DATABASE_URL, API_BASE_URL).',
      'Confirm the downstream service is running and reachable from the current container/network.',
      'Add explicit request timeouts, bounded retries with backoff, and structured error handling.',
    ],
    verificationChecklist: [
      'Add an automated test mocking connection refusal/timeout to verify graceful error handling.',
      'Verify connectivity with a health check against the configured endpoint.',
    ],
  },
  {
    category: 'filesystem-path',
    severity: 'medium',
    confidence: 0.88,
    pattern: /ENOENT|EACCES|EPERM|FileNotFoundError|PermissionError|failed to open stream|No such file or directory/i,
    summary: 'Fix missing file path, working directory assumption, or permissions',
    probableCause:
      'Code assumes a relative path or missing directory exists, or the process lacks read/write permissions on the target path.',
    steps: [
      'Resolve paths relative to an explicit base directory (`path.resolve`, `storage_path`, `Path(__file__).resolve()`) instead of `process.cwd()`.',
      'Ensure parent directories are created (`mkdir(..., { recursive: true })`) before writing.',
      'Validate path inputs to prevent traversal and verify OS file permissions.',
    ],
    verificationChecklist: [
      'Add a test covering missing file/directory and non-default working directory.',
      'Verify file creation/read works on both POSIX and Windows path separators.',
    ],
  },
  {
    category: 'syntax-parse',
    severity: 'medium',
    confidence: 0.87,
    pattern: /SyntaxError|Unexpected token|JSON\.parse|ParseError|JSONDecodeError|Unexpected end of JSON input/i,
    summary: 'Fix malformed JSON/payload parsing or syntax error',
    probableCause:
      'An API returned HTML/empty body instead of JSON, a config file has invalid syntax, or a non-guarded parse threw on malformed input.',
    steps: [
      'Inspect the raw payload or source file line reported in the stack trace.',
      'Check HTTP status and `Content-Type` before calling `JSON.parse()` / `response.json()` / `json.loads()`.',
      'Wrap untrusted input parsing in try/catch and surface a clear contextual error.',
    ],
    verificationChecklist: [
      'Add a test with empty string and malformed HTML/JSON input to verify graceful failure.',
      'Run syntax/typecheck across the repository.',
    ],
  },
  {
    category: 'async-rejection',
    severity: 'medium',
    confidence: 0.84,
    pattern: /UnhandledPromiseRejection|Unhandled promise rejection|Promise rejected/i,
    summary: 'Handle rejected async Promise chain',
    probableCause:
      'An async call or Promise chain lacks an `await` inside `try/catch` or a `.catch()` handler.',
    steps: [
      'Trace the unawaited Promise in the primary frame and add `await` with `try/catch` or `.catch()`.',
      'Ensure background tasks report and log structured failures rather than crashing the process.',
    ],
    verificationChecklist: [
      'Add an async rejection test ensuring the error is caught and handled cleanly.',
    ],
  },
  {
    category: 'type-mismatch',
    severity: 'medium',
    confidence: 0.78,
    pattern: /TypeError|ValueError|ArgumentCountError|TypeError:|InvalidArgumentException/i,
    summary: 'Fix argument type or contract mismatch',
    probableCause:
      'A function or method received a value of an unexpected type, shape, or arity.',
    steps: [
      'Compare caller arguments at the primary frame against the callee signature.',
      'Add runtime schema/type validation at the boundary and tighten static type definitions.',
    ],
    verificationChecklist: [
      'Write a test covering valid and invalid argument types.',
      'Run static typechecker (`tsc --noEmit` / PHPStan / mypy).',
    ],
  },
];

function toKebabSlug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 38) || 'triage-issue';
}

/** Classify a parsed error into a category, severity, confidence score, and actionable fix plan. */
export function classifyBug(parsed: ParsedError, title?: string): ClassificationResult {
  const combined = `${parsed.errorType}: ${parsed.message}\n${parsed.rawSnippet}`;

  for (const rule of CLASSIFICATION_RULES) {
    if (rule.pattern.test(combined)) {
      const slugSource = title || `${rule.category}-${parsed.primaryFrame?.fn ?? parsed.errorType}`;
      const slug = toKebabSlug(slugSource);
      const scope = parsed.ecosystem === 'unknown' ? rule.category : parsed.ecosystem;
      return {
        category: rule.category,
        severity: rule.severity,
        confidence: rule.confidence,
        fixPlan: {
          summary: rule.summary,
          probableCause: rule.probableCause,
          steps: [...rule.steps],
          verificationChecklist: [...rule.verificationChecklist],
          suggestedBranch: `fix/${slug}`,
          suggestedCommit: `fix(${scope}): ${rule.summary.toLowerCase()}`,
          labels: ['bug', `severity:${rule.severity}`, `ecosystem:${parsed.ecosystem}`, `category:${rule.category}`],
        },
      };
    }
  }

  const slug = toKebabSlug(title || parsed.errorType || 'unknown-bug');
  return {
    category: 'unknown',
    severity: 'medium',
    confidence: 0.35,
    fixPlan: {
      summary: `Investigate and fix ${parsed.errorType}`,
      probableCause: `Unclassified runtime error (${parsed.errorType}): ${parsed.message}`,
      steps: [
        'Reproduce the failure locally using the exact inputs and stack trace.',
        'Inspect the primary user-code frame and surrounding state mutations.',
        'Implement the minimal fix and add a regression test.',
      ],
      verificationChecklist: [
        'Write a failing test that reproduces the reported error before applying the fix.',
        'Run the full test suite and typechecker after the fix.',
      ],
      suggestedBranch: `fix/${slug}`,
      suggestedCommit: `fix(core): resolve ${parsed.errorType.toLowerCase()}`,
      labels: ['bug', 'severity:medium', `ecosystem:${parsed.ecosystem}`, 'category:unknown'],
    },
  };
}
