import { describe, expect, test } from 'bun:test';

import { maxRequestBodyBytesForUploadLimit, readPositiveIntegerEnv } from './config';

describe('server config', () => {
  test('uses a positive integer environment value when present', () => {
    expect(readPositiveIntegerEnv('4194304', 2_097_152)).toBe(4_194_304);
  });

  test('falls back when an environment value is missing or invalid', () => {
    expect(readPositiveIntegerEnv(undefined, 2_097_152)).toBe(2_097_152);
    expect(readPositiveIntegerEnv('0', 2_097_152)).toBe(2_097_152);
    expect(readPositiveIntegerEnv('-1', 2_097_152)).toBe(2_097_152);
    expect(readPositiveIntegerEnv('not-a-number', 2_097_152)).toBe(2_097_152);
  });

  test('adds bounded multipart overhead to the image upload cap for server body parsing', () => {
    expect(maxRequestBodyBytesForUploadLimit(2_097_152)).toBe(2_359_296);
  });
});
