import { join } from 'node:path';

const port = Number(process.env.PORT ?? 3001);
const provider = (process.env.TUNNEL ?? 'localtunnel').toLowerCase();
const subdomain = process.env.TUNNEL_SUBDOMAIN ?? 'pulsecore-dev';
const envLocalPath = join(import.meta.dir, '..', '.env.local');

function stableLocaltunnelUrl(requestedSubdomain: string) {
  return `https://${requestedSubdomain}.loca.lt`;
}

async function waitForHealth(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // server not ready yet
    }
    await Bun.sleep(500);
  }

  throw new Error(
    `PulseCore server is not running on port ${port}. Start it first: bun run dev:server`
  );
}

async function readNgrokUrl(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch('http://127.0.0.1:4040/api/tunnels');
      if (!response.ok) {
        await Bun.sleep(500);
        continue;
      }

      const data = (await response.json()) as {
        tunnels?: Array<{ public_url?: string }>;
      };

      const httpsTunnel = data.tunnels?.find((tunnel) => tunnel.public_url?.startsWith('https://'));
      if (httpsTunnel?.public_url) {
        return httpsTunnel.public_url.replace(/\/$/, '');
      }
    } catch {
      // ngrok api not ready
    }
    await Bun.sleep(500);
  }

  throw new Error('Timed out waiting for ngrok. Run: ngrok config add-authtoken <token>');
}

function parseLocaltunnelUrl(line: string) {
  const match = line.match(/https:\/\/[^\s]+\.loca\.lt/i);
  return match?.[0]?.replace(/\/$/, '');
}

async function readUrlFromStream(
  stream: ReadableStream<Uint8Array> | null,
  parser: (line: string) => string | undefined,
  timeoutMs = 30000
) {
  if (!stream) {
    throw new Error('Tunnel process produced no output.');
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    for (const line of buffer.split('\n')) {
      const url = parser(line);
      if (url) {
        reader.releaseLock();
        return url;
      }
    }
  }

  throw new Error('Timed out waiting for tunnel URL.');
}

async function startNgrokTunnel() {
  const ngrokDomain = Bun.env.NGROK_DOMAIN;
  const args = ['ngrok', 'http', String(port), '--log=stdout'];
  if (ngrokDomain) {
    args.push('--url', ngrokDomain);
  }

  const proc = Bun.spawn(args, {
    stdout: 'pipe',
    stderr: 'pipe'
  });

  const url = await readNgrokUrl();
  return { proc, url, provider: 'ngrok' as const };
}

function parseCloudflareUrl(line: string) {
  const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  return match?.[0]?.replace(/\/$/, '');
}

async function startCloudflareTunnel() {
  const args = ['cloudflared', 'tunnel', '--url', `http://localhost:${port}`];

  const proc = Bun.spawn(args, {
    stdout: 'pipe',
    stderr: 'pipe'
  });

  const url = await readUrlFromStream(proc.stderr, parseCloudflareUrl);
  return { proc, url, provider: 'cloudflare' as const };
}

async function startLocaltunnel(requestedSubdomain: string) {
  const expectedUrl = stableLocaltunnelUrl(requestedSubdomain);
  const args = ['bunx', 'localtunnel', '--port', String(port), '--subdomain', requestedSubdomain];

  const proc = Bun.spawn(args, {
    stdout: 'pipe',
    stderr: 'pipe'
  });

  const url = await readUrlFromStream(proc.stdout, parseLocaltunnelUrl);

  if (url !== expectedUrl) {
    console.warn(`Could not claim ${expectedUrl}; using ${url} for this run.`);
    console.warn('Another process may be using that fixed subdomain.');
    console.warn(`For a stable URL, stop the other tunnel or change TUNNEL_SUBDOMAIN in .env.local.`);
  }

  return { proc, url, provider: 'localtunnel' as const };
}

async function setPublicAppUrl(publicUrl: string) {
  const envFile = Bun.file(envLocalPath);
  if (!(await envFile.exists())) {
    return;
  }

  const contents = await envFile.text();
  const line = `PUBLIC_APP_URL=${publicUrl}`;

  if (contents.includes('PUBLIC_APP_URL=')) {
    const updated = contents.replace(/^PUBLIC_APP_URL=.*$/m, line);
    if (updated !== contents) {
      await Bun.write(envLocalPath, updated);
      console.log('Updated PUBLIC_APP_URL in .env.local');
    }
    return;
  }

  await Bun.write(envLocalPath, `${contents.trimEnd()}\n\n${line}\n`);
  console.log('Added PUBLIC_APP_URL to .env.local');
}

async function restorePublicAppUrl(publicUrl: string) {
  if (provider !== 'localtunnel') {
    return;
  }

  await setPublicAppUrl(publicUrl);
  console.log(`Restored PUBLIC_APP_URL in .env.local to ${publicUrl}`);
}

async function startTunnel() {
  if (provider === 'ngrok') {
    return startNgrokTunnel();
  }

  if (provider === 'cloudflare' || provider === 'cloudflared') {
    return startCloudflareTunnel();
  }

  return startLocaltunnel(subdomain);
}

console.log(`Checking PulseCore on port ${port}...`);
await waitForHealth();

const expectedUrl =
  provider === 'localtunnel' ? stableLocaltunnelUrl(subdomain) : '(set by tunnel provider)';

console.log(`Starting stable public tunnel (${provider})...`);
if (provider === 'localtunnel') {
  console.log(`Fixed URL: ${expectedUrl}`);
}

const { proc, url, provider: activeProvider } = await startTunnel();
const expectedStableUrl = stableLocaltunnelUrl(subdomain);

if (provider === 'localtunnel') {
  await setPublicAppUrl(url);
}

console.log('');
console.log('PulseCore is public:');
console.log(`  ${url}`);
console.log('');
if (activeProvider === 'localtunnel') {
  console.log('Localtunnel will release the subdomain when this process exits cleanly.');
  console.log(`Subdomain: ${subdomain} (change in .env.local with TUNNEL_SUBDOMAIN)`);
}
if (activeProvider === 'ngrok') {
  console.log('Set NGROK_DOMAIN in .env.local for a fixed ngrok URL on your account.');
}
if (activeProvider === 'cloudflare') {
  console.log('Cloudflare quick tunnel URLs change between runs.');
  console.log('For a stable Cloudflare URL, create a named tunnel and set PUBLIC_APP_URL.');
}
console.log('');
console.log('Press Ctrl+C to stop the tunnel.');

let shuttingDown = false;

async function shutdown(code = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  proc.kill();

  try {
    await Promise.race([proc.exited, Bun.sleep(3000)]);
  } finally {
    if (activeProvider === 'localtunnel' && url !== expectedStableUrl) {
      await restorePublicAppUrl(expectedStableUrl);
    }
    process.exit(code);
  }
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));
process.on('SIGHUP', () => void shutdown(0));

const exitCode = await proc.exited;
if (activeProvider === 'localtunnel' && url !== expectedStableUrl) {
  await restorePublicAppUrl(expectedStableUrl);
}
process.exit(exitCode ?? 0);
