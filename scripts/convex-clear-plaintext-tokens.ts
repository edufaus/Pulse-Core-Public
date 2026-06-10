const maintenanceToken = Bun.env.PULSECORE_MAINTENANCE_TOKEN?.trim();
const prod = Bun.env.CONVEX_PROD === '1';
const deployment = prod ? undefined : Bun.env.CONVEX_DEPLOYMENT?.trim();
const dryRun = Bun.env.CONVEX_DRY_RUN === '1';

if (!maintenanceToken) {
  console.error('Missing PULSECORE_MAINTENANCE_TOKEN.');
  process.exit(1);
}

const args = [
  'convex',
  'run',
  'widgets:clearLegacyPlaintextWriteTokens',
  JSON.stringify({ maintenanceToken })
];

if (prod) {
  args.push('--prod');
}
if (deployment) {
  args.push('--deployment', deployment);
}

if (dryRun) {
  console.log(
    ['bunx', ...args.map((arg) => (arg.includes(maintenanceToken) ? '{"maintenanceToken":"<redacted>"}' : arg))].join(' ')
  );
  process.exit(0);
}

const proc = Bun.spawn(['bunx', ...args], {
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit'
});

const code = await proc.exited;
process.exit(code ?? 0);
