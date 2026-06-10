type SmokeFailure = {
  check: string;
  message: string;
};

const failures: SmokeFailure[] = [];
let expectedRelease: string | undefined;

function resetFailures() {
  failures.splice(0, failures.length);
}

function requireExpectedRelease(env: Record<string, string | undefined>) {
  expectedRelease = env.EXPECTED_PULSECORE_RELEASE?.trim();
  if (!expectedRelease) {
    failures.push({
      check: 'EXPECTED_PULSECORE_RELEASE',
      message: 'Missing EXPECTED_PULSECORE_RELEASE. Deployment smoke must prove the exact hosted release.'
    });
  }
}

function envUrl(name: string, env: Record<string, string | undefined> = Bun.env) {
  const value = env[name]?.trim().replace(/\/$/, '');
  if (!value) {
    failures.push({ check: name, message: `Missing ${name}.` });
    return null;
  }

  try {
    return new URL(value).toString().replace(/\/$/, '');
  } catch {
    failures.push({ check: name, message: `${name} must be a valid URL.` });
    return null;
  }
}

async function fetchJson(url: string, check: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(url, {
    headers: { accept: 'application/json' }
  }).catch((error) => {
    failures.push({ check, message: error instanceof Error ? error.message : String(error) });
    return null;
  });

  if (!response) {
    return null;
  }

  if (!response.ok) {
    failures.push({ check, message: `${url} returned HTTP ${response.status}.` });
    return null;
  }

  return response.json().catch((error) => {
    failures.push({
      check,
      message: `${url} did not return JSON: ${error instanceof Error ? error.message : String(error)}`
    });
    return null;
  }) as Promise<Record<string, unknown> | null>;
}

function expect(condition: unknown, check: string, message: string) {
  if (!condition) {
    failures.push({ check, message });
  }
}

function nestedBoolean(value: Record<string, unknown> | null, key: string, nested: string) {
  const parent = value?.[key];
  return parent && typeof parent === 'object' && nested in parent
    ? Boolean((parent as Record<string, unknown>)[nested])
    : false;
}

function nestedValue(value: Record<string, unknown> | null, key: string, nested: string) {
  const parent = value?.[key];
  return parent && typeof parent === 'object' && nested in parent
    ? (parent as Record<string, unknown>)[nested]
    : undefined;
}

function expectRelease(value: Record<string, unknown> | null, check: string, service: string) {
  expect(
    value?.release === expectedRelease,
    check,
    `${service} release must match EXPECTED_PULSECORE_RELEASE=${expectedRelease}.`
  );
}

async function smokeApi(apiUrl: string, fetcher: typeof fetch = fetch) {
  const ready = await fetchJson(`${apiUrl}/ready`, 'api ready', fetcher);
  if (ready) {
    expect(ready.ok === true, 'api ready', 'API ready must return ok=true.');
    expect(
      ready.service === 'api',
      'api ready',
      'API ready must identify service=api. If this fails, Railway may still be serving an older build.'
    );
    expect(
      nestedValue(ready, 'dependencies', 'convex') === 'not_checked',
      'api ready',
      'API ready must not claim Convex health; /health is the dependency check.'
    );
    expectRelease(ready, 'api ready', 'API ready');
  }

  const health = await fetchJson(`${apiUrl}/health`, 'api health', fetcher);
  if (health) {
    expect(health.ok === true, 'api health', 'API health must return ok=true.');
    expect(
      health.service === 'api',
      'api health',
      'API health must identify service=api.'
    );
    expect(
      nestedBoolean(health, 'dependencies', 'convex') === true,
      'api health',
      'API health must report dependencies.convex=true.'
    );
    expectRelease(health, 'api health', 'API health');
  }

  const info = await fetchJson(`${apiUrl}/v1/info`, 'api info', fetcher);
  expect(info?.publicUrl, 'api info', 'API info must expose publicUrl.');

  const sizes = await fetchJson(`${apiUrl}/v1/widget-sizes`, 'widget sizes', fetcher);
  const sizeMap = sizes?.sizes as Record<string, unknown> | undefined;
  expect(sizeMap?.small, 'widget sizes', 'Widget sizes must include small.');
  expect(sizeMap?.medium, 'widget sizes', 'Widget sizes must include medium.');
  expect(sizeMap?.large, 'widget sizes', 'Widget sizes must include large.');
}

async function smokeMcp(mcpUrl: string, expectedApiUrl: string, fetcher: typeof fetch = fetch) {
  const ready = await fetchJson(`${mcpUrl}/ready`, 'mcp ready', fetcher);
  if (ready) {
    expect(ready.ok === true, 'mcp ready', 'MCP ready must return ok=true.');
    expect(
      ready.service === 'mcp',
      'mcp ready',
      'MCP ready must identify service=mcp. If this fails, Railway may still be serving an older build or the API image may be running in the MCP service.'
    );
    expect(
      nestedValue(ready, 'dependencies', 'api') === 'not_checked',
      'mcp ready',
      'MCP ready must not claim API health; /health is the dependency check.'
    );
    expect(
      ready.hostedImageGenerationEnabled === false,
      'mcp ready',
      'Hosted image generation must be disabled for public TestFlight smoke checks.'
    );
    expect(
      String(ready.pulseCoreUrl ?? '').replace(/\/$/, '') === expectedApiUrl,
      'mcp ready',
      'MCP ready pulseCoreUrl must match PUBLIC_APP_URL.'
    );
    expectRelease(ready, 'mcp ready', 'MCP ready');
  }

  const health = await fetchJson(`${mcpUrl}/health`, 'mcp health', fetcher);
  if (health) {
    expect(health.ok === true, 'mcp health', 'MCP health must return ok=true.');
    expect(
      health.service === 'mcp',
      'mcp health',
      'MCP health must identify service=mcp.'
    );
    expect(
      nestedBoolean(health, 'dependencies', 'api') === true,
      'mcp health',
      'MCP health must report dependencies.api=true.'
    );
    expect(
      health.hostedImageGenerationEnabled === false,
      'mcp health',
      'Hosted image generation must be disabled for public TestFlight smoke checks.'
    );
    expect(
      String(health.pulseCoreUrl ?? '').replace(/\/$/, '') === expectedApiUrl,
      'mcp health',
      'MCP health pulseCoreUrl must match PUBLIC_APP_URL.'
    );
    expectRelease(health, 'mcp health', 'MCP health');
  }
}

export async function runDeploymentSmoke({
  env = Bun.env,
  fetcher = fetch
}: {
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
} = {}) {
  resetFailures();
  requireExpectedRelease(env);

  const apiUrl = envUrl('PUBLIC_APP_URL', env);
  const mcpUrl = envUrl('PUBLIC_MCP_URL', env);

  if (apiUrl) {
    await smokeApi(apiUrl, fetcher);
  }
  if (mcpUrl && apiUrl) {
    await smokeMcp(mcpUrl, apiUrl, fetcher);
  }

  if (failures.length > 0) {
    const stderr = ['Deployment smoke test failed:'];
    for (const failure of failures) {
      stderr.push(`- ${failure.check}: ${failure.message}`);
    }
    return { stdout: '', stderr: `${stderr.join('\n')}\n`, code: 1 };
  }

  return { stdout: 'Deployment smoke test passed.\n', stderr: '', code: 0 };
}

if (import.meta.main) {
  const result = await runDeploymentSmoke();
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exit(result.code);
}
