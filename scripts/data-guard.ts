import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ALLOWED_PREFIXES = ['data/providers/', 'public/data/'] as const;

export function assertBotPaths(changedFiles: string[]): string[] {
  const violations: string[] = [];
  for (const f of changedFiles) {
    const normalized = f.replace(/^\.\//, '');
    if (!ALLOWED_PREFIXES.some((p) => normalized.startsWith(p))) violations.push(normalized);
  }
  return violations;
}

const SAFE_REF_RE = /^[A-Za-z0-9._/-]+$/;
const SAFE_SHA_RE = /^[A-Fa-f0-9]{7,64}$/;

export function assertSafeRefs(baseRef: string, headSha: string): void {
  if (!SAFE_REF_RE.test(baseRef) || baseRef.startsWith('-')) throw new Error('data-guard: unsafe base ref: ' + baseRef);
  if (!SAFE_SHA_RE.test(headSha)) throw new Error('data-guard: unsafe head SHA: ' + headSha);
}

export function listChangedFiles(baseRef: string, headSha: string): string[] {
  // Validate inline (same flow as the exec call) so tainted argv values are
  // proven sanitized before they reach the child process.
  if (!SAFE_REF_RE.test(baseRef) || baseRef.startsWith('-')) throw new Error('data-guard: unsafe base ref: ' + baseRef);
  if (!SAFE_SHA_RE.test(headSha)) throw new Error('data-guard: unsafe head SHA: ' + headSha);
  const gitBin = existsSync('/usr/bin/git') ? '/usr/bin/git' : 'git';
  const rangeArg = baseRef + '...' + headSha;
  const out = execFileSync(gitBin, ['diff', '--name-only', rangeArg, '--'], { encoding: 'utf8' });
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}

function main(): void {
  const baseRef = process.env.BASE_REF ?? 'origin/main';
  const headSha = process.argv[2] ?? process.env.HEAD_SHA ?? '';
  if (!headSha) {
    console.error('data-guard: HEAD_SHA (argv[2] or env) required');
    process.exit(2);
  }
  const files = listChangedFiles(baseRef, headSha);
  const violations = assertBotPaths(files);
  if (violations.length) {
    console.error('data-guard: FAIL — bot PR touches non-data paths:');
    for (const v of violations) console.error(' - ' + v);
    console.error('Allowed prefixes: ' + ALLOWED_PREFIXES.join(', '));
    process.exit(1);
  }
  console.log('data-guard: OK — ' + files.length + ' file(s), all under data/providers/ or public/data/');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
