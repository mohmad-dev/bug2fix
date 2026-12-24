import type { Ecosystem, ParsedError, StackFrame } from './types.js';

const NON_USER_PATH_PATTERNS = [
  /(?:^|[\\/])node_modules(?:[\\/]|$)/i,
  /^node:internal/i,
  /^internal[\\/]/i,
  /(?:^|[\\/])vendor(?:[\\/]|$)/i,
  /<anonymous>/i,
  /(?:^|[\\/])site-packages(?:[\\/]|$)/i,
  /(?:^|[\\/])usr[\\/]lib[\\/]python/i,
  /(?:^|[\\/])dist[\\/]compiled(?:[\\/]|$)/i,
  /(?:^|[\\/])\.next[\\/]server[\\/]chunks(?:[\\/]|$)/i,
];

/** Determine whether a frame file path belongs to first-party user code. */
export function isUserCodePath(filePath: string): boolean {
  const normalized = filePath.trim();
  if (!normalized) return false;
  return !NON_USER_PATH_PATTERNS.some((pattern) => pattern.test(normalized));
}

function cleanFilePath(rawFile: string): string {
  let cleaned = rawFile.trim();
  if (cleaned.startsWith('file:///')) {
    cleaned = cleaned.slice('file:///'.length);
    // Preserve leading slash on POSIX paths unless Windows drive letter (e.g. C:/...)
    if (!/^[A-Za-z]:[\\/]/.test(cleaned)) {
      cleaned = `/${cleaned}`;
    }
  }
  return cleaned.replace(/^webpack-internal:\/\/\/(?:\([^)]+\)\/)?/, '');
}

function scoreTraceBlock(block: string): number {
  let score = 0;
  if (/Traceback \(most recent call last\):/i.test(block)) score += 5;
  if (/\bat\s+.+\(\S+:\d+(?::\d+)?\)|\bat\s+\S+:\d+(?::\d+)?/m.test(block)) score += 4;
  if (/^#\d+\s+\S+\(\d+\):/m.test(block)) score += 4;
  if (/^\s*File\s+"[^"]+",\s+line\s+\d+/m.test(block)) score += 4;
  if (/^[A-Za-z0-9_.\\]+(?:Error|Exception):\s*.+/m.test(block)) score += 3;
  if (/SQLSTATE\[|Hydration failed/i.test(block)) score += 3;
  return score;
}

/** Extract the most stack-trace-like fenced code block from a Markdown bug report. */
export function extractTraceFromMarkdown(input: string): string {
  const fenceRegex = /```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)```/g;
  let bestBlock = '';
  let bestScore = 0;

  for (const match of input.matchAll(fenceRegex)) {
    const content = match[1]?.trim() ?? '';
    if (!content) continue;
    const score = scoreTraceBlock(content);
    if (score > bestScore) {
      bestScore = score;
      bestBlock = content;
    }
  }

  return bestScore > 0 ? bestBlock : input;
}

function parseNodeFrame(line: string): StackFrame | undefined {
  // Pattern 1: at fnName (file:line:col) or at async fnName (file:line:col)
  const withParen = line.match(/^\s*at\s+(?:async\s+)?(.+?)\s+\((.+):(\d+):(\d+)\)\s*$/);
  if (withParen) {
    const fn = withParen[1]?.trim();
    const file = cleanFilePath(withParen[2] ?? '');
    const lineNum = Number(withParen[3]);
    const colNum = Number(withParen[4]);
    return {
      raw: line.trim(),
      file,
      line: lineNum,
      column: colNum,
      fn,
      isUserCode: isUserCodePath(file),
    };
  }

  // Pattern 2: at fnName (file:line)
  const withParenNoCol = line.match(/^\s*at\s+(?:async\s+)?(.+?)\s+\((.+):(\d+)\)\s*$/);
  if (withParenNoCol) {
    const fn = withParenNoCol[1]?.trim();
    const file = cleanFilePath(withParenNoCol[2] ?? '');
    return {
      raw: line.trim(),
      file,
      line: Number(withParenNoCol[3]),
      fn,
      isUserCode: isUserCodePath(file),
    };
  }

  // Pattern 3: at file:line:col (anonymous top-level)
  const bare = line.match(/^\s*at\s+(?:async\s+)?(.+):(\d+):(\d+)\s*$/);
  if (bare) {
    const file = cleanFilePath(bare[1] ?? '');
    return {
      raw: line.trim(),
      file,
      line: Number(bare[2]),
      column: Number(bare[3]),
      isUserCode: isUserCodePath(file),
    };
  }

  return undefined;
}

function parsePhpFrame(line: string): StackFrame | undefined {
  // #0 /var/www/app/Http/Controllers/OrderController.php(42): App\Services\...
  const numbered = line.match(/^#\d+\s+(.+?)\((\d+)\):\s*(.*)$/);
  if (numbered) {
    const file = cleanFilePath(numbered[1] ?? '');
    const fn = numbered[3]?.trim() || undefined;
    return {
      raw: line.trim(),
      file,
      line: Number(numbered[2]),
      fn,
      isUserCode: isUserCodePath(file),
    };
  }

  // ... in /var/www/app/file.php on line 42
  const inline = line.match(/\bin\s+([^\s:]+\.php)\s+(?:on\s+line|:)\s*(\d+)/i);
  if (inline) {
    const file = cleanFilePath(inline[1] ?? '');
    return {
      raw: line.trim(),
      file,
      line: Number(inline[2]),
      isUserCode: isUserCodePath(file),
    };
  }

  return undefined;
}

function parsePythonFrame(line: string): StackFrame | undefined {
  const match = line.match(/^\s*File\s+"([^"]+)",\s+line\s+(\d+)(?:,\s+in\s+(.+))?\s*$/);
  if (!match) return undefined;
  const file = cleanFilePath(match[1] ?? '');
  return {
    raw: line.trim(),
    file,
    line: Number(match[2]),
    fn: match[3]?.trim(),
    isUserCode: isUserCodePath(file),
  };
}

function detectEcosystem(text: string, frames: StackFrame[]): Ecosystem {
  if (
    /Traceback \(most recent call last\):/i.test(text) ||
    frames.some((f) => f.file.endsWith('.py')) ||
    /ModuleNotFoundError|FileNotFoundError|AttributeError|KeyError|ZeroDivisionError/.test(text)
  ) {
    return 'python';
  }
  if (
    /Illuminate\\|SQLSTATE\[|TokenMismatchException|Laravel|Fatal error:|\.php(?:\(\d+\)|:\d+|\s+on\s+line)/i.test(
      text,
    ) ||
    frames.some((f) => f.file.endsWith('.php'))
  ) {
    return 'php';
  }
  if (
    /^\s*at\s+/m.test(text) ||
    /TypeError:|ReferenceError:|SyntaxError:|UnhandledPromiseRejection|Hydration failed|ERR_MODULE_NOT_FOUND|ECONNREFUSED|ENOENT/i.test(
      text,
    ) ||
    frames.some((f) => /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i.test(f.file))
  ) {
    return 'node';
  }
  return 'unknown';
}

function extractHeader(lines: string[], ecosystem: Ecosystem): { errorType: string; message: string } {
  if (ecosystem === 'python') {
    for (let i = lines.length - 1; i >= 0; i--) {
      const candidate = lines[i]?.trim() ?? '';
      if (!candidate || candidate.startsWith('File ') || candidate.startsWith('Traceback')) continue;
      const pyMatch = candidate.match(/^([A-Za-z_][A-Za-z0-9_.]*(?:Error|Exception|Warning)):\s*(.*)$/);
      if (pyMatch) {
        return {
          errorType: pyMatch[1] ?? 'PythonError',
          message: pyMatch[2]?.trim() || candidate,
        };
      }
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('at ') || /^#\d+\s+/.test(line) || line.startsWith('File ')) continue;

    // PHP / Laravel exception header e.g. [2026-..] local.ERROR: Illuminate\...\QueryException: SQLSTATE...
    const laravelLog = line.match(/(?:ERROR|CRITICAL|ALERT):\s*([A-Za-z0-9_\\]+(?:Exception|Error)):\s*(.+)$/);
    if (laravelLog) {
      return {
        errorType: laravelLog[1] ?? 'Exception',
        message: laravelLog[2]?.trim() || line,
      };
    }

    // Standard TypeError: msg or Illuminate\...\Exception: msg
    const generic = line.match(/^([A-Za-z0-9_.\\]+(?:Error|Exception|Rejection)):\s*(.+)$/);
    if (generic) {
      return {
        errorType: generic[1] ?? 'Error',
        message: generic[2]?.trim() || line,
      };
    }

    // Unprefixed SQLSTATE or Hydration failed
    if (/^SQLSTATE\[/i.test(line)) {
      return { errorType: 'QueryException', message: line };
    }
    if (/Hydration failed/i.test(line)) {
      return { errorType: 'HydrationError', message: line };
    }
  }

  const firstNonEmpty = lines.find((l) => l.trim().length > 0)?.trim() ?? 'Unknown error';
  return { errorType: 'UnknownError', message: firstNonEmpty };
}

/** Parse raw logs, stack traces, or Markdown bug reports into a structured ParsedError. */
export function parseStackTrace(rawInput: string): ParsedError {
  const extracted = extractTraceFromMarkdown(rawInput).trim();
  const lines = extracted ? extracted.split(/\r?\n/) : [];
  const frames: StackFrame[] = [];

  for (const line of lines) {
    const nodeFrame = parseNodeFrame(line);
    if (nodeFrame) {
      frames.push(nodeFrame);
      continue;
    }
    const phpFrame = parsePhpFrame(line);
    if (phpFrame) {
      frames.push(phpFrame);
      continue;
    }
    const pyFrame = parsePythonFrame(line);
    if (pyFrame) {
      frames.push(pyFrame);
    }
  }

  const ecosystem = detectEcosystem(extracted, frames);
  const { errorType, message } = extractHeader(lines, ecosystem);
  const primaryFrame = frames.find((f) => f.isUserCode) ?? frames[0];
  const rawSnippet = lines.slice(0, 15).join('\n');

  return {
    ecosystem,
    errorType,
    message,
    frames,
    primaryFrame,
    rawSnippet,
  };
}
