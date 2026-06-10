const apiService = Bun.env.RAILWAY_API_SERVICE?.trim();
const mcpService = Bun.env.RAILWAY_MCP_SERVICE?.trim();
const apiUrl = Bun.env.PUBLIC_APP_URL?.trim().replace(/\/$/, '');
const mcpUrl = Bun.env.PUBLIC_MCP_URL?.trim().replace(/\/$/, '');
const convexUrl = Bun.env.CONVEX_URL?.trim();
const release = Bun.env.PULSECORE_RELEASE?.trim() ?? Bun.env.EXPECTED_PULSECORE_RELEASE?.trim();
const fetchToken = Bun.env.FETCH_MCP_TOKEN?.trim();
const widgetToken = Bun.env.WIDGET_MCP_TOKEN?.trim();
const dryRun = Bun.env.RAILWAY_DRY_RUN === '1';

const missing = [
  ['RAILWAY_API_SERVICE', apiService],
  ['RAILWAY_MCP_SERVICE', mcpService],
  ['PUBLIC_APP_URL', apiUrl],
  ['PUBLIC_MCP_URL', mcpUrl],
  ['CONVEX_URL', convexUrl],
  ['PULSECORE_RELEASE or EXPECTED_PULSECORE_RELEASE', release],
  ['FETCH_MCP_TOKEN', fetchToken],
  ['WIDGET_MCP_TOKEN', widgetToken]
].filter(([, value]) => !value);

if (missing.length > 0) {
  console.error('Missing required deployment variables:');
  for (const [name] of missing) {
    console.error(`- ${name}`);
  }
  process.exit(1);
}

function redactArg(arg: string) {
  if (/^(CONVEX_URL|FETCH_MCP_TOKEN|WIDGET_MCP_TOKEN)=/.test(arg)) {
    const [key] = arg.split('=');
    return `${key}=<redacted>`;
  }

  return arg;
}

async function run(args: string[]) {
  if (dryRun) {
    console.log(['bunx', 'railway', ...args.map(redactArg)].join(' '));
    return;
  }

  const proc = Bun.spawn(['bunx', 'railway', ...args], {
    stdout: 'inherit',
    stderr: 'inherit',
    stdin: 'inherit'
  });
  const code = await proc.exited;
  if (code !== 0) {
    process.exit(code);
  }
}

async function setVars(service: string, vars: Record<string, string>) {
  await run([
    'variable',
    'set',
    ...Object.entries(vars).map(([key, value]) => `${key}=${value}`),
    '--service',
    service,
    '--skip-deploys'
  ]);
}

await setVars(apiService!, {
  CONVEX_URL: convexUrl!,
  PUBLIC_APP_URL: apiUrl!,
  PULSECORE_RELEASE: release!,
  DEFAULT_RATE_LIMIT_PER_HOUR: Bun.env.DEFAULT_RATE_LIMIT_PER_HOUR?.trim() || '24',
  MAX_ACTIVE_WIDGETS_PER_USER: Bun.env.MAX_ACTIVE_WIDGETS_PER_USER?.trim() || '12',
  MAX_WIDGET_IMAGE_BYTES: Bun.env.MAX_WIDGET_IMAGE_BYTES?.trim() || '2097152'
});

await setVars(mcpService!, {
  MCP_SERVICE: '1',
  CONVEX_URL: convexUrl!,
  PULSECORE_API_URL: apiUrl!,
  PUBLIC_MCP_URL: mcpUrl!,
  PULSECORE_RELEASE: release!,
  FETCH_MCP_TOKEN: fetchToken!,
  WIDGET_MCP_TOKEN: widgetToken!,
  ENABLE_HOSTED_IMAGE_GENERATION: Bun.env.ENABLE_HOSTED_IMAGE_GENERATION?.trim() || '0',
  HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT: Bun.env.HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT?.trim() || '25',
  REQUEST_TIMEOUT_MS: Bun.env.REQUEST_TIMEOUT_MS?.trim() || '30000',
  MAX_FETCH_RESPONSE_CHARS: Bun.env.MAX_FETCH_RESPONSE_CHARS?.trim() || '80000',
  FETCH_RATE_LIMIT_PER_MINUTE: Bun.env.FETCH_RATE_LIMIT_PER_MINUTE?.trim() || '30',
  WIDGET_RATE_LIMIT_PER_MINUTE: Bun.env.WIDGET_RATE_LIMIT_PER_MINUTE?.trim() || '60',
  UPLOAD_TICKET_TTL_MS: Bun.env.UPLOAD_TICKET_TTL_MS?.trim() || '600000',
  MAX_WIDGET_IMAGE_BYTES: Bun.env.MAX_WIDGET_IMAGE_BYTES?.trim() || '2097152'
});

console.log(
  dryRun
    ? 'Railway variable dry run complete.'
    : 'Railway variables updated with --skip-deploys. Run bun run deploy:railway next.'
);
