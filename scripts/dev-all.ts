const children: Array<{ name: string; proc: Bun.Subprocess }> = [];
const shuttingDown = { value: false };
const childEnvOverrides: Record<string, string> = {};
const staleProcessPattern =
  /scripts\/tunnel\.ts|apps\/api\/src\/index\.ts|node .*\.bin\/lt --port 3001|convex-local-backend --port 3210/;

async function stopStalePulseCoreProcesses() {
  const ps = Bun.spawn(['ps', '-axo', 'pid,command'], {
    stdout: 'pipe',
    stderr: 'ignore'
  });
  const output = await new Response(ps.stdout).text();
  await ps.exited;

  const currentPid = process.pid;
  const stalePids = output
    .split('\n')
    .map((line) => {
      const match = line.trim().match(/^(\d+)\s+(.+)$/);
      if (!match) {
        return null;
      }
      return { pid: Number(match[1]), command: match[2] };
    })
    .filter((entry): entry is { pid: number; command: string } =>
      Boolean(entry && entry.pid !== currentPid && staleProcessPattern.test(entry.command))
    );

  if (!stalePids.length) {
    return;
  }

  console.log(`Stopping ${stalePids.length} stale PulseCore dev process(es)...`);
  for (const { pid } of stalePids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }

  await Bun.sleep(1500);
}

async function resetStableLocaltunnelUrl() {
  const envPath = `${import.meta.dir}/../.env.local`;
  const envFile = Bun.file(envPath);
  if (!(await envFile.exists())) {
    return null;
  }

  const contents = await envFile.text();
  const tunnel = contents.match(/^TUNNEL=(.+)$/m)?.[1]?.trim() ?? 'localtunnel';
  if (tunnel !== 'localtunnel') {
    return null;
  }

  const subdomain = contents.match(/^TUNNEL_SUBDOMAIN=(.+)$/m)?.[1]?.trim();
  if (!subdomain) {
    return null;
  }

  const stableUrl = `https://${subdomain}.loca.lt`;
  const line = `PUBLIC_APP_URL=${stableUrl}`;
  const updated = contents.includes('PUBLIC_APP_URL=')
    ? contents.replace(/^PUBLIC_APP_URL=.*$/m, line)
    : `${contents.trimEnd()}\n${line}\n`;

  if (updated !== contents) {
    await Bun.write(envPath, updated);
    console.log(`Reset PUBLIC_APP_URL to ${stableUrl}`);
  }

  Bun.env.PUBLIC_APP_URL = stableUrl;
  childEnvOverrides.PUBLIC_APP_URL = stableUrl;
  return stableUrl;
}

function prefixOutput(name: string, stream: ReadableStream<Uint8Array> | null) {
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

    if (buffer.trim()) {
      console.log(`[${name}] ${buffer}`);
    }
  })();
}

function spawn(name: string, args: string[]) {
  const proc = Bun.spawn(args, {
    env: {
      ...Bun.env,
      ...childEnvOverrides
    },
    stdout: 'pipe',
    stderr: 'pipe'
  });

  children.push({ name, proc });
  prefixOutput(name, proc.stdout);
  prefixOutput(name, proc.stderr);

  void proc.exited.then((code) => {
    if (!shuttingDown.value && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
      shutdown(code ?? 1);
    }
  });

  return proc;
}

async function shutdown(code = 0) {
  shuttingDown.value = true;
  for (const child of children) {
    child.proc.kill();
  }

  await Promise.race([
    Promise.all(children.map((child) => child.proc.exited)),
    Bun.sleep(5000)
  ]);

  await stopStalePulseCoreProcesses();

  process.exit(code);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));
process.on('SIGHUP', () => void shutdown(0));

await stopStalePulseCoreProcesses();
await resetStableLocaltunnelUrl();

console.log('Starting PulseCore services. Press Ctrl+C to stop all of them.');
spawn('convex', ['bunx', 'convex', 'dev']);
spawn('server', ['bun', '--env-file=.env.local', '--watch', 'apps/api/src/index.ts']);
spawn('tunnel', ['bun', '--env-file=.env.local', 'scripts/tunnel.ts']);

await Promise.all(children.map((child) => child.proc.exited));
await stopStalePulseCoreProcesses();
