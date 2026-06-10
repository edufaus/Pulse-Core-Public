import { describe, expect, test } from 'bun:test';

import { pulseCoreRelease, runtimeRelease } from './release';

describe('release metadata', () => {
  test('uses explicit runtime release values when provided', () => {
    expect(runtimeRelease('abc123')).toBe('abc123');
  });

  test('falls back to the package release when env is missing or blank', () => {
    expect(runtimeRelease(undefined)).toBe(pulseCoreRelease);
    expect(runtimeRelease('   ')).toBe(pulseCoreRelease);
  });
});
