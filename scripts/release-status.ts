type Status = 'pass' | 'missing';

type Gate = {
  name: string;
  status: Status;
  detail: string;
};

function envSet(env: Record<string, string | undefined>, name: string) {
  return Boolean(env[name]?.trim());
}

function markerSet(env: Record<string, string | undefined>, name: string) {
  return env[name]?.trim() === '1';
}

function gate(name: string, ok: boolean, detail: string): Gate {
  return { name, status: ok ? 'pass' : 'missing', detail };
}

export function renderReleaseStatus(env: Record<string, string | undefined> = Bun.env) {
  const strictMode = env.RELEASE_STATUS_STRICT === '1';
  const hostedSmokeEnvReady =
    envSet(env, 'PUBLIC_APP_URL') &&
    envSet(env, 'PUBLIC_MCP_URL') &&
    envSet(env, 'EXPECTED_PULSECORE_RELEASE');

  const gates: Gate[] = [
    gate(
      'local verification',
      markerSet(env, 'LOCAL_VERIFY_PASSED'),
      'Run `bun run verify` and set LOCAL_VERIFY_PASSED=1 for strict release audits.'
    ),
    gate(
      'local smoke',
      markerSet(env, 'LOCAL_SMOKE_PASSED'),
      'Run `bun run smoke:local` and set LOCAL_SMOKE_PASSED=1 for strict release audits.'
    ),
    gate(
      'hosted smoke env',
      hostedSmokeEnvReady,
      'Set PUBLIC_APP_URL, PUBLIC_MCP_URL, and EXPECTED_PULSECORE_RELEASE, then run `bun run smoke:deploy`.'
    ),
    gate(
      'hosted smoke passed',
      hostedSmokeEnvReady && markerSet(env, 'HOSTED_SMOKE_PASSED'),
      'After `bun run smoke:deploy` passes, set HOSTED_SMOKE_PASSED=1 for strict release audits.'
    ),
    gate(
      'convex production deployed',
      markerSet(env, 'CONVEX_PROD_DEPLOYED'),
      'Deploy Convex production functions/schema and set CONVEX_PROD_DEPLOYED=1.'
    ),
    gate(
      'legacy token cleanup',
      markerSet(env, 'LEGACY_TOKEN_CLEANUP_DONE'),
      'If migrating an older deployment, run the plaintext-token cleanup and set LEGACY_TOKEN_CLEANUP_DONE=1.'
    ),
    gate(
      'testflight build submitted',
      markerSet(env, 'TESTFLIGHT_BUILD_SUBMITTED'),
      'Run `cd apps/mobile && bun run build:testflight && bun run submit:testflight`, then set TESTFLIGHT_BUILD_SUBMITTED=1.'
    ),
    gate(
      'physical iphone widget validation',
      markerSet(env, 'PHYSICAL_IPHONE_WIDGET_VALIDATED'),
      'Complete docs/testflight-checklist.md on a physical iPhone and set PHYSICAL_IPHONE_WIDGET_VALIDATED=1.'
    ),
    gate(
      'encrypted widget device validation',
      markerSet(env, 'ENCRYPTED_WIDGET_DEVICE_VALIDATED'),
      'Validate encrypted widget decrypt/render on device and set ENCRYPTED_WIDGET_DEVICE_VALIDATED=1.'
    ),
    gate(
      'app store privacy reviewed',
      markerSet(env, 'APP_STORE_PRIVACY_REVIEWED'),
      'Review docs/privacy-policy.md and docs/app-store-privacy-labels.md, then set APP_STORE_PRIVACY_REVIEWED=1.'
    )
  ];

  const stdout = ['Release status:'];
  for (const item of gates) {
    const marker = item.status === 'pass' ? '[pass]' : '[missing]';
    stdout.push(`${marker} ${item.name}: ${item.detail}`);
  }

  const missing = gates.filter((item) => item.status === 'missing');
  if (strictMode && missing.length > 0) {
    return {
      stdout: `${stdout.join('\n')}\n`,
      stderr: `Release status strict mode failed: ${missing.length} gate(s) missing.\n`,
      code: 1
    };
  }

  if (missing.length > 0) {
    stdout.push(
      `Release status is incomplete: ${missing.length} external/local proof marker(s) missing. ` +
        'Run with RELEASE_STATUS_STRICT=1 to fail on missing gates.'
    );
  } else {
    stdout.push('Release status passed: all proof markers are present.');
  }

  return { stdout: `${stdout.join('\n')}\n`, stderr: '', code: 0 };
}

if (import.meta.main) {
  const result = renderReleaseStatus();
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exit(result.code);
}
