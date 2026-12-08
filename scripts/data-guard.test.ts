import { describe, it, expect } from 'vitest';
import { assertBotPaths, assertSafeRefs } from './data-guard.js';

describe('data-guard path allowlist', () => {
  it('allows data-only changes', () => {
    expect(assertBotPaths(['data/providers/opencode.json', 'public/data/catalog.json'])).toEqual([]);
  });
  it('blocks code and workflow paths', () => {
    const v = assertBotPaths(['src/App.tsx', '.github/workflows/ci.yml', 'scripts/validate-data.ts']);
    expect(v).toHaveLength(3);
  });
  it('blocks manifests and dotfiles outside allowlist', () => {
    expect(assertBotPaths(['package.json', 'data/estimate-constants.json'])).toHaveLength(2);
  });
  it('allows empty change set', () => {
    expect(assertBotPaths([])).toEqual([]);
  });
  it('normalizes ./ prefix', () => {
    expect(assertBotPaths(['./public/data/plans.json'])).toEqual([]);
  });
});

describe('assertSafeRefs (CLI argument injection guard)', () => {
  it('accepts normal refs and SHAs', () => {
    expect(() => assertSafeRefs('origin/main', 'a'.repeat(40))).not.toThrow();
  });
  it('rejects flag-like and shell-metachar refs', () => {
    expect(() => assertSafeRefs('--upload-pack=touch pwned', 'a'.repeat(40))).toThrow();
    expect(() => assertSafeRefs('origin/main; rm -rf /', 'a'.repeat(40))).toThrow();
    expect(() => assertSafeRefs('origin/main', 'abc;id')).toThrow();
    expect(() => assertSafeRefs('-evil', 'a'.repeat(40))).toThrow();
  });
});
