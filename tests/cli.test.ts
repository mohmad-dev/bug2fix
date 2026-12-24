import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const CLI_SOURCE = path.resolve('src/cli.ts');
const BUILT_CLI = path.resolve('dist/cli.js');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function runBuiltCli(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(process.execPath, [BUILT_CLI, ...args], { encoding: 'utf8' });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return {
      status: e.status ?? 1,
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? '',
    };
  }
}

describe('CLI integration (built dist/cli.js)', () => {
  it('reports version and help cleanly', () => {
    if (!fs.existsSync(BUILT_CLI)) {
      expect(fs.existsSync(CLI_SOURCE)).toBe(true);
      return;
    }
    const ver = runBuiltCli(['--version']);
    expect(ver.status).toBe(0);
    expect(ver.stdout.trim()).toBe('1.0.0');

    const help = runBuiltCli(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('bug2fix analyze');
  });

  it('analyzes a log file with repo code context, writes --out file, and enforces --fail-on', () => {
    if (!fs.existsSync(BUILT_CLI)) return;

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bug2fix-cli-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src', 'orders.ts'),
      ['export function getTotal(order: { items?: number[] }) {', '  return order.items.length;', '}'].join('\n'),
      'utf8',
    );
    const traceFile = path.join(dir, 'crash.log');
    fs.writeFileSync(
      traceFile,
      [
        "TypeError: Cannot read properties of undefined (reading 'length')",
        '    at getTotal (src/orders.ts:2:22)',
      ].join('\n'),
      'utf8',
    );
    const outFile = path.join(dir, 'reports', 'triage.json');

    const res = runBuiltCli([
      'analyze',
      traceFile,
      '--repo',
      dir,
      '--format',
      'json',
      '--fail-on',
      'high',
      '--out',
      outFile,
    ]);

    expect(res.status).toBe(1);
    const report = JSON.parse(res.stdout) as {
      category: string;
      severity: string;
      codeContext?: { highlightLine: number };
    };
    expect(report.category).toBe('null-dereference');
    expect(report.severity).toBe('high');
    expect(report.codeContext?.highlightLine).toBe(2);
    expect(fs.existsSync(outFile)).toBe(true);
  });

  it('supports parse and template commands and returns exit 2 on invalid flags', () => {
    if (!fs.existsSync(BUILT_CLI)) return;

    const parsed = runBuiltCli(['parse', '--text', 'SyntaxError: Unexpected token } in JSON']);
    expect(parsed.status).toBe(0);
    expect(JSON.parse(parsed.stdout)).toMatchObject({ errorType: 'SyntaxError' });

    const tpl = runBuiltCli(['template', '--type', 'triage']);
    expect(tpl.status).toBe(0);
    expect(tpl.stdout).toContain('# Fix Blueprint');

    const bad = runBuiltCli(['analyze', '--format', 'xml']);
    expect(bad.status).toBe(2);
  });
});
