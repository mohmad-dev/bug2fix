import fs from 'node:fs';
import path from 'node:path';
import type { CodeContext, StackFrame } from './types.js';

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\b(sk_live_|sk_test_|pk_live_|rk_live_)[A-Za-z0-9_-]{8,}/g, '$1[REDACTED]'],
  [/\b(ghp_|gho_|ghu_|ghs_|github_pat_)[A-Za-z0-9_]{8,}/g, '$1[REDACTED]'],
  [/\b(AIza[0-9A-Za-z_-]{16,})/g, 'AIza[REDACTED]'],
  [/\b(Bearer\s+)[A-Za-z0-9._-]{10,}/gi, '$1[REDACTED]'],
  [
    /(\b[A-Za-z0-9_]*(?:PASSWORD|PASSWD|SECRET|API_KEY|ACCESS_TOKEN|PRIVATE_KEY|TOKEN)\s*[:=]\s*['"]?)([^\s'"`;,]{4,})(['"]?)/gi,
    '$1[REDACTED]$3',
  ],
];

/** Redact obvious inline secret tokens or credentials from extracted source lines. */
export function redactSecrets(line: string): string {
  let sanitized = line;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement);
  }
  return sanitized;
}

function resolveInsideRepo(repoDir: string, frameFile: string): string | undefined {
  const root = path.resolve(repoDir);
  const direct = path.isAbsolute(frameFile)
    ? path.resolve(frameFile)
    : path.resolve(root, frameFile);

  const relative = path.relative(root, direct);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    return direct;
  }

  // Try stripping common container prefixes (e.g., /var/www/html/app/...)
  const normalizedFrame = frameFile.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalizedFrame.split('/').filter(Boolean);
  for (let i = 1; i < segments.length; i++) {
    const tail = segments.slice(i).join(path.sep);
    const candidate = path.resolve(root, tail);
    const relCandidate = path.relative(root, candidate);
    if (!relCandidate.startsWith('..') && !path.isAbsolute(relCandidate) && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

/** Extract source lines around the primary stack frame safely within repoDir. */
export function extractCodeContext(
  repoDir: string,
  frame?: StackFrame,
  contextLines = 3,
): CodeContext | undefined {
  if (!frame || !frame.line || frame.line < 1) return undefined;

  const resolved = resolveInsideRepo(repoDir, frame.file);
  if (!resolved || !fs.existsSync(resolved)) return undefined;

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) return undefined;

  const content = fs.readFileSync(resolved, 'utf8');
  const allLines = content.split(/\r?\n/);
  if (frame.line > allLines.length) return undefined;

  const radius = Math.max(0, Math.min(contextLines, 20));
  const startLine = Math.max(1, frame.line - radius);
  const endLine = Math.min(allLines.length, frame.line + radius);

  const lines = [];
  for (let ln = startLine; ln <= endLine; ln++) {
    lines.push({
      line: ln,
      text: redactSecrets(allLines[ln - 1] ?? ''),
    });
  }

  const displayFile = path.relative(path.resolve(repoDir), resolved).replace(/\\/g, '/');
  return {
    file: displayFile || frame.file,
    startLine,
    highlightLine: frame.line,
    lines,
  };
}
