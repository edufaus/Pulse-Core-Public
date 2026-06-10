const apiService = Bun.env.RAILWAY_API_SERVICE?.trim();
const mcpService = Bun.env.RAILWAY_MCP_SERVICE?.trim();
const dryRun = Bun.env.RAILWAY_DRY_RUN === '1';

const missing = [
  ['RAILWAY_API_SERVICE', apiService],
  ['RAILWAY_MCP_SERVICE', mcpService]
].filter(([, value]) => !value);

if (missing.length > 0) {
  console.error('Missing required deployment variables:');
  for (const [name] of missing) {
    console.error(`- ${name}`);
  }
  process.exit(1);
}

async function deploy(service: string) {
  if (dryRun) {
    console.log(['bunx', 'railway', 'up', '--service', service].join(' '));
    return;
  }

  const proc = Bun.spawn(['bunx', 'railway', 'up', '--service', service], {
    stdout: 'inherit',
    stderr: 'inherit',
    stdin: 'inherit'
  });
  const code = await proc.exited;
  if (code !== 0) {
    process.exit(code);
  }
}

await deploy(apiService!);
await deploy(mcpService!);

console.log(
  dryRun
    ? 'Railway deploy dry run complete.'
    : 'Railway deploy commands completed. Run bun run smoke:deploy with EXPECTED_PULSECORE_RELEASE.'
);
