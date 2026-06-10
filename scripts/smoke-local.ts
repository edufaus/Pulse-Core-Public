import { createServer } from 'node:net';

type Child = {
  name: string;
  proc: Bun.Subprocess;
};

type SmokeFailure = {
  check: string;
  message: string;
};

const release = Bun.env.PULSECORE_RELEASE ?? 'local-smoke';
const fetchToken = 'local-fetch-token';
const widgetToken = 'local-widget-token';
const maxWidgetImageBytes = 1024;
const children: Child[] = [];
const failures: SmokeFailure[] = [];

async function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === 'object') {
          resolve(address.port);
        } else {
          reject(new Error('Could not allocate a local smoke test port.'));
        }
      });
    });
  });
}

function spawn(name: string, args: string[], env: Record<string, string>) {
  const proc = Bun.spawn(args, {
    env: {
      ...Bun.env,
      ...env
    },
    stdout: 'pipe',
    stderr: 'pipe'
  });

  children.push({ name, proc });
  captureOutput(name, proc.stdout);
  captureOutput(name, proc.stderr);
  return proc;
}

function captureOutput(name: string, stream: ReadableStream<Uint8Array> | null) {
  if (!stream) {
    return;
  }

  void (async () => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) {
          console.log(`[${name}] ${line}`);
        }
      }
    }
  })();
}

async function stopChildren() {
  for (const { proc } of children) {
    proc.kill();
  }
  await Promise.race([
    Promise.all(children.map(({ proc }) => proc.exited.catch(() => null))),
    Bun.sleep(5000)
  ]);
}

async function fetchJson(url: string, check: string) {
  const response = await fetch(url, {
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

async function waitForReady(url: string, check: string) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const ready = await fetchJson(url, check);
    if (ready?.ok === true) {
      return ready;
    }
    failures.splice(0, failures.length);
    await Bun.sleep(250);
  }

  failures.push({ check, message: `${url} did not become ready within 15s.` });
  return null;
}

function expect(condition: unknown, check: string, message: string) {
  if (!condition) {
    failures.push({ check, message });
  }
}

function nested(value: Record<string, unknown> | null, key: string) {
  const parent = value?.[key];
  return parent && typeof parent === 'object' ? (parent as Record<string, unknown>) : null;
}

const apiPort = Bun.env.LOCAL_SMOKE_API_PORT ? Number(Bun.env.LOCAL_SMOKE_API_PORT) : await freePort();
const mcpPort = Bun.env.LOCAL_SMOKE_MCP_PORT ? Number(Bun.env.LOCAL_SMOKE_MCP_PORT) : await freePort();
const apiUrl = `http://127.0.0.1:${apiPort}`;
const mcpUrl = `http://127.0.0.1:${mcpPort}`;

spawn('api', ['bun', 'apps/api/src/index.ts'], {
  HOST: '127.0.0.1',
  PORT: String(apiPort),
  PUBLIC_APP_URL: apiUrl,
  CONVEX_URL: 'https://example.convex.cloud',
  PULSECORE_RELEASE: release,
  MAX_WIDGET_IMAGE_BYTES: String(maxWidgetImageBytes),
  NODE_ENV: 'production'
});

spawn('mcp', ['bun', 'apps/mcp/src/index.ts'], {
  HOST: '127.0.0.1',
  PORT: String(mcpPort),
  PUBLIC_MCP_URL: mcpUrl,
  PULSECORE_API_URL: apiUrl,
  FETCH_MCP_TOKEN: fetchToken,
  WIDGET_MCP_TOKEN: widgetToken,
  PULSECORE_RELEASE: release,
  ENABLE_HOSTED_IMAGE_GENERATION: '0',
  NODE_ENV: 'production'
});

try {
  const apiReady = await waitForReady(`${apiUrl}/ready`, 'api ready');
  expect(apiReady?.service === 'api', 'api ready', 'API ready endpoint must identify service=api.');
  expect(apiReady?.release === release, 'api ready', 'API ready endpoint must expose release metadata.');
  expect(
    nested(apiReady, 'dependencies')?.convex === 'not_checked',
    'api ready',
    'API ready endpoint must not claim Convex health.'
  );

  const mcpReady = await waitForReady(`${mcpUrl}/ready`, 'mcp ready');
  expect(mcpReady?.service === 'mcp', 'mcp ready', 'MCP ready endpoint must identify service=mcp.');
  expect(mcpReady?.release === release, 'mcp ready', 'MCP ready endpoint must expose release metadata.');
  expect(mcpReady?.hostedImageGenerationEnabled === false, 'mcp ready', 'Hosted generation must be disabled.');
  expect(String(mcpReady?.pulseCoreUrl) === apiUrl, 'mcp ready', 'MCP must point at the local API URL.');

  const info = await fetchJson(`${apiUrl}/v1/info`, 'api info');
  expect(info?.publicUrl === apiUrl, 'api info', 'API info must expose the configured public URL.');

  const sizes = await fetchJson(`${apiUrl}/v1/widget-sizes`, 'widget sizes');
  const sizeMap = sizes?.sizes as Record<string, unknown> | undefined;
  expect(sizeMap?.small, 'widget sizes', 'Widget sizes must include small.');
  expect(sizeMap?.medium, 'widget sizes', 'Widget sizes must include medium.');
  expect(sizeMap?.large, 'widget sizes', 'Widget sizes must include large.');

  const skillHead = await fetch(`${apiUrl}/skills/pulse-widget-agent.md`, { method: 'HEAD' });
  expect(skillHead.ok, 'skill asset', 'Agent skill markdown must be served.');
  expect(
    skillHead.headers.get('content-type')?.includes('text/markdown'),
    'skill asset',
    'Agent skill markdown must have a markdown content type.'
  );

  const oversizedBody = JSON.stringify({
    email: `${'a'.repeat(maxWidgetImageBytes + 300_000)}@example.com`
  });
  const oversizedResponse = await fetch(`${apiUrl}/v1/users/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: oversizedBody
  });
  expect(
    oversizedResponse.status === 413,
    'api body limit',
    `Oversized API requests must be rejected before route handling; got HTTP ${oversizedResponse.status}.`
  );
} finally {
  await stopChildren();
}

if (failures.length > 0) {
  console.error('Local smoke test failed:');
  for (const failure of failures) {
    console.error(`- ${failure.check}: ${failure.message}`);
  }
  process.exit(1);
}

console.log('Local smoke test passed.');
