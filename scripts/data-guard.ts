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

export function listChangedFiles(baseRef: string, headSha: string): string[] {
  const gitBin = existsSync('/usr/bin/git') ? '/usr/bin/git' : 'git';
  const out = execFileSync(gitBin, ['diff', '--name-only', baseRef + '...' + headSha, '--'], { encoding: 'utf8' });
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
