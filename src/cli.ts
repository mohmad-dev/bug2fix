#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  VERSION,
  analyzeBug,
  formatReport,
  generateTemplate,
  meetsFailThreshold,
  parseStackTrace,
} from './index.js';
import type { OutputFormat, Severity } from './types.js';

const VALID_FORMATS = new Set<OutputFormat>(['text', 'json', 'markdown', 'github']);
const VALID_SEVERITIES = new Set<Severity | 'none'>(['critical', 'high', 'medium', 'low', 'none']);

function printHelp(): void {
  console.log(
    [
      `bug2fix v${VERSION} — Offline stack trace parser, bug classifier & fix-plan generator`,
      '',
      'Usage:',
      '  bug2fix analyze [file] [options]    Parse trace, classify bug, and generate fix plan',
      '  bug2fix parse [file] [options]      Parse raw trace/log into structured JSON',
      '  bug2fix template [--type bug|triage] Print a Markdown bug report or triage template',
      '',
      'Options:',
      '  --text <string>           Inline stack trace text instead of reading a file',
      '  --format <fmt>            Output format: text | json | markdown | github (default: text)',
      '  --repo <dir>              Repository root for extracting source code context',
      '  --context <lines>         Number of source lines around failing line (default: 3)',
      '  --title <string>          Optional bug title used to refine branch slug',
      '  --fail-on <severity>      Exit 1 if severity >= threshold: critical|high|medium|low|none (default: none)',
      '  --out <file>              Write formatted report to a file in addition to stdout',
      '  -v, --version             Print version',
      '  -h, --help                Print help',
    ].join('\n'),
  );
}

interface ParsedCliArgs {
  command?: string;
  positional?: string;
  text?: string;
  format: OutputFormat;
  repo?: string;
  contextLines: number;
  title?: string;
  failOn: Severity | 'none';
  out?: string;
  templateType: 'bug' | 'triage';
  version: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): ParsedCliArgs {
  const result: ParsedCliArgs = {
    format: 'text',
    contextLines: 3,
    failOn: 'none',
    templateType: 'bug',
    version: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '-v' || arg === '--version') {
      result.version = true;
      return result;
    }
    if (arg === '-h' || arg === '--help') {
      result.help = true;
      return result;
    }
    if (arg === '--text') {
      const val = argv[++i];
      if (val === undefined) throw new Error('--text requires a value');
      result.text = val;
      continue;
    }
    if (arg === '--format') {
      const val = argv[++i] as OutputFormat | undefined;
      if (!val || !VALID_FORMATS.has(val)) {
        throw new Error(`Invalid --format "${val ?? ''}". Expected text, json, markdown, or github.`);
      }
      result.format = val;
      continue;
    }
    if (arg === '--repo') {
      const val = argv[++i];
      if (!val) throw new Error('--repo requires a directory path');
      result.repo = val;
      continue;
    }
    if (arg === '--context') {
      const val = Number(argv[++i]);
      if (!Number.isFinite(val) || val < 0) throw new Error('--context must be a non-negative integer');
      result.contextLines = val;
      continue;
    }
    if (arg === '--title') {
      const val = argv[++i];
      if (val === undefined) throw new Error('--title requires a value');
      result.title = val;
      continue;
    }
    if (arg === '--fail-on') {
      const val = argv[++i] as Severity | 'none' | undefined;
      if (!val || !VALID_SEVERITIES.has(val)) {
        throw new Error(`Invalid --fail-on "${val ?? ''}". Expected critical, high, medium, low, or none.`);
      }
      result.failOn = val;
      continue;
    }
    if (arg === '--out') {
      const val = argv[++i];
      if (!val) throw new Error('--out requires a file path');
      result.out = val;
      continue;
    }
    if (arg === '--type') {
      const val = argv[++i];
      if (val !== 'bug' && val !== 'triage') {
        throw new Error(`Invalid --type "${val ?? ''}". Expected bug or triage.`);
      }
      result.templateType = val;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    }
    if (!result.command) {
      result.command = arg;
    } else if (!result.positional) {
      result.positional = arg;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }

  return result;
}

async function readInput(args: ParsedCliArgs): Promise<string> {
  if (args.text !== undefined) {
    return args.text;
  }
  if (args.positional) {
    const resolved = path.resolve(args.positional);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Input file not found: ${resolved}`);
    }
    return fs.readFileSync(resolved, 'utf8');
  }
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    const stdinText = Buffer.concat(chunks).toString('utf8');
    if (stdinText.trim().length > 0) return stdinText;
  }
  throw new Error('No input provided. Pass a file path, --text "...", or pipe via stdin.');
}

async function run(): Promise<number> {
  let args: ParsedCliArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }

  if (args.version) {
    console.log(VERSION);
    return 0;
  }
  if (args.help || !args.command) {
    printHelp();
    return 0;
  }

  if (args.command === 'template') {
    console.log(generateTemplate(args.templateType));
    return 0;
  }

  if (args.command !== 'analyze' && args.command !== 'parse') {
    console.error(`Unknown command: ${args.command}`);
    printHelp();
    return 2;
  }

  let input: string;
  try {
    input = await readInput(args);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }

  if (args.command === 'parse') {
    const parsed = parseStackTrace(input);
    const out = JSON.stringify(parsed, null, 2);
    if (args.out) {
      fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
      fs.writeFileSync(path.resolve(args.out), out, 'utf8');
    }
    console.log(out);
    return 0;
  }

  const report = analyzeBug(input, {
    repoDir: args.repo,
    contextLines: args.contextLines,
    title: args.title,
  });
  const rendered = formatReport(report, args.format);

  if (args.out) {
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    fs.writeFileSync(path.resolve(args.out), rendered, 'utf8');
  }
  console.log(rendered);

  return meetsFailThreshold(report.severity, args.failOn) ? 1 : 0;
}

run().then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    console.error(`Fatal: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 2;
  },
);
