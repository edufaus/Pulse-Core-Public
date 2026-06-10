type CheckFailure = {
  check: string;
  message: string;
};

const failures: CheckFailure[] = [];

function expect(condition: unknown, check: string, message: string) {
  if (!condition) {
    failures.push({ check, message });
  }
}

async function runScript(script: string, env: Record<string, string>) {
  const proc = Bun.spawn(['bun', 'run', script], {
    cwd: new URL('..', import.meta.url).pathname,
    env: {
      ...Bun.env,
      ...env,
      RAILWAY_DRY_RUN: '1',
      RAILWAY_API_SERVICE: 'pulsecore-api',
      RAILWAY_MCP_SERVICE: 'pulsecore-mcp',
      PUBLIC_APP_URL: 'https://api.example.com',
      PUBLIC_MCP_URL: 'https://mcp.example.com',
      CONVEX_URL: 'https://your-convex-deployment.convex.cloud',
      PULSECORE_RELEASE: 'deploy-check',
      FETCH_MCP_TOKEN: 'fetch-token-for-dry-run',
      WIDGET_MCP_TOKEN: 'widget-token-for-dry-run'
    },
    stdout: 'pipe',
    stderr: 'pipe'
  });

  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited
  ]);

  return { stdout, stderr, code };
}

const vars = await runScript('deploy:railway:vars', {});
expect(vars.code === 0, 'railway vars dry run', `deploy:railway:vars exited with ${vars.code}: ${vars.stderr}`);
expect(
  vars.stdout.includes('bunx railway variable set'),
  'railway vars dry run',
  'deploy:railway:vars must use railway variable set.'
);
expect(
  vars.stdout.includes('--skip-deploys'),
  'railway vars dry run',
  'deploy:railway:vars must update variables with --skip-deploys before deploy.'
);
expect(
  vars.stdout.includes('--service pulsecore-api') && vars.stdout.includes('--service pulsecore-mcp'),
  'railway vars dry run',
  'deploy:railway:vars must target both API and MCP services.'
);
expect(
  vars.stdout.includes('MCP_SERVICE=1'),
  'railway vars dry run',
  'MCP Railway service variables must set MCP_SERVICE=1.'
);
expect(
  vars.stdout.includes('CONVEX_URL=<redacted>') &&
    vars.stdout.includes('FETCH_MCP_TOKEN=<redacted>') &&
    vars.stdout.includes('WIDGET_MCP_TOKEN=<redacted>'),
  'railway vars dry run',
  'deploy:railway:vars dry-run output must redact sensitive values.'
);
expect(
  !vars.stdout.includes('fetch-token-for-dry-run') && !vars.stdout.includes('widget-token-for-dry-run'),
  'railway vars dry run',
  'deploy:railway:vars dry-run output must not leak token values.'
);

const deploy = await runScript('deploy:railway', {});
expect(deploy.code === 0, 'railway deploy dry run', `deploy:railway exited with ${deploy.code}: ${deploy.stderr}`);
expect(
  deploy.stdout.includes('bunx railway up --service pulsecore-api') &&
    deploy.stdout.includes('bunx railway up --service pulsecore-mcp'),
  'railway deploy dry run',
  'deploy:railway must deploy API and MCP services explicitly.'
);
expect(
  deploy.stdout.indexOf('--service pulsecore-api') < deploy.stdout.indexOf('--service pulsecore-mcp'),
  'railway deploy dry run',
  'deploy:railway must deploy the API service before MCP.'
);

if (failures.length > 0) {
  console.error('Deploy check failed:');
  for (const failure of failures) {
    console.error(`- ${failure.check}: ${failure.message}`);
  }
  process.exit(1);
}

console.log('Deploy check passed.');
