import { describe, expect, test } from 'bun:test';

import { renderReleaseStatus } from './release-status';

function runReleaseStatus(env: Record<string, string | undefined>) {
  return renderReleaseStatus(env);
}

describe('release status proof gates', () => {
  test('requires explicit marker values instead of non-empty strings', async () => {
    const result = await runReleaseStatus({
      RELEASE_STATUS_STRICT: '1',
      LOCAL_VERIFY_PASSED: 'yes',
      LOCAL_SMOKE_PASSED: 'true',
      HOSTED_SMOKE_PASSED: 'done',
      CONVEX_PROD_DEPLOYED: 'done',
      LEGACY_TOKEN_CLEANUP_DONE: 'done',
      TESTFLIGHT_BUILD_SUBMITTED: 'done',
      PHYSICAL_IPHONE_WIDGET_VALIDATED: 'done',
      ENCRYPTED_WIDGET_DEVICE_VALIDATED: 'done',
      APP_STORE_PRIVACY_REVIEWED: 'done'
    });

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[missing] local verification');
    expect(result.stderr).toContain('Release status strict mode failed');
  });

  test('does not pass hosted smoke without hosted URLs and expected release', async () => {
    const result = await runReleaseStatus({
      RELEASE_STATUS_STRICT: '1',
      LOCAL_VERIFY_PASSED: '1',
      LOCAL_SMOKE_PASSED: '1',
      HOSTED_SMOKE_PASSED: '1',
      CONVEX_PROD_DEPLOYED: '1',
      LEGACY_TOKEN_CLEANUP_DONE: '1',
      TESTFLIGHT_BUILD_SUBMITTED: '1',
      PHYSICAL_IPHONE_WIDGET_VALIDATED: '1',
      ENCRYPTED_WIDGET_DEVICE_VALIDATED: '1',
      APP_STORE_PRIVACY_REVIEWED: '1'
    });

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[missing] hosted smoke env');
    expect(result.stdout).toContain('[missing] hosted smoke passed');
  });
});
