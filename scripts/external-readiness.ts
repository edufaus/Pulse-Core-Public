type Check = {
  name: string;
  ok: boolean;
  detail: string;
};

const checks: Check[] = [];

function envSet(env: Record<string, string | undefined>, name: string) {
  return Boolean(env[name]?.trim());
}

function add(name: string, ok: boolean, detail: string, target = checks) {
  target.push({ name, ok, detail });
}

async function commandExists(command: string) {
  const proc = Bun.spawn(['sh', '-lc', `command -v ${command} >/dev/null 2>&1`], {
    stdout: 'pipe',
    stderr: 'pipe'
  });
  return (await proc.exited) === 0;
}

const hasRailway = await commandExists('railway');
const hasEas = await commandExists('eas');
const hasBunx = await commandExists('bunx');

export function renderExternalReadiness({
  env = Bun.env,
  cli = { hasRailway, hasEas, hasBunx }
}: {
  env?: Record<string, string | undefined>;
  cli?: { hasRailway: boolean; hasEas: boolean; hasBunx: boolean };
} = {}) {
  const outputChecks: Check[] = [];
  add('railway cli', cli.hasRailway, cli.hasRailway ? 'Railway CLI is available.' : 'Install or authenticate Railway CLI before hosted deploy.', outputChecks);
  add('eas cli', cli.hasEas, cli.hasEas ? 'EAS CLI is available.' : 'Install EAS CLI before TestFlight builds.', outputChecks);
  add('bunx', cli.hasBunx, cli.hasBunx ? 'bunx is available for Convex CLI commands.' : 'Install Bun so bunx can run Convex CLI commands.', outputChecks);

  for (const name of ['RAILWAY_API_SERVICE', 'RAILWAY_MCP_SERVICE']) {
    add(name, envSet(env, name), envSet(env, name) ? `${name} is set.` : `${name} is required for Railway deploy helpers.`, outputChecks);
  }

  for (const name of ['PUBLIC_APP_URL', 'PUBLIC_MCP_URL', 'EXPECTED_PULSECORE_RELEASE']) {
    add(name, envSet(env, name), envSet(env, name) ? `${name} is set.` : `${name} is required for hosted smoke proof.`, outputChecks);
  }

  for (const name of ['CONVEX_URL', 'FETCH_MCP_TOKEN', 'WIDGET_MCP_TOKEN']) {
    add(name, envSet(env, name), envSet(env, name) ? `${name} is set.` : `${name} is required before deploying hosted API/MCP services.`, outputChecks);
  }

  add(
    'convex prod marker input',
    envSet(env, 'CONVEX_URL'),
    envSet(env, 'CONVEX_URL')
      ? 'CONVEX_URL is available for production deploy and smoke checks.'
      : 'Set CONVEX_URL before `bun run deploy:convex` or hosted API/MCP deploy.',
    outputChecks
  );
  add(
    'legacy cleanup token',
    env.LEGACY_TOKEN_CLEANUP_REQUIRED !== '1' || envSet(env, 'PULSECORE_MAINTENANCE_TOKEN'),
    env.LEGACY_TOKEN_CLEANUP_REQUIRED !== '1'
      ? 'Not required unless LEGACY_TOKEN_CLEANUP_REQUIRED=1 for an older deployment.'
      : envSet(env, 'PULSECORE_MAINTENANCE_TOKEN')
      ? 'PULSECORE_MAINTENANCE_TOKEN is set for guarded legacy cleanup.'
      : 'Set PULSECORE_MAINTENANCE_TOKEN for older deployments with plaintext tokens.',
    outputChecks
  );
  add(
    'testflight auth hint',
    envSet(env, 'EXPO_TOKEN') || cli.hasEas,
    envSet(env, 'EXPO_TOKEN')
      ? 'EXPO_TOKEN is set for non-interactive EAS commands.'
      : 'EAS CLI is available; confirm `eas whoami` before starting a TestFlight build.',
    outputChecks
  );

  const stdout = ['External readiness:'];
  for (const check of outputChecks) {
    stdout.push(`${check.ok ? '[pass]' : '[missing]'} ${check.name}: ${check.detail}`);
  }

  const missing = outputChecks.filter((check) => !check.ok);
  if (missing.length > 0) {
    return {
      stdout: `${stdout.join('\n')}\n`,
      stderr: `External readiness incomplete: ${missing.length} item(s) missing.\n`,
      code: 1
    };
  }

  stdout.push('External readiness passed: deploy/TestFlight inputs appear present.');
  return { stdout: `${stdout.join('\n')}\n`, stderr: '', code: 0 };
}

if (import.meta.main) {
  const result = renderExternalReadiness();
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exit(result.code);
}
