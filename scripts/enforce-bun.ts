const userAgent = process.env.npm_config_user_agent ?? '';

if (!userAgent.startsWith('bun/')) {
  console.error('PulseCore uses Bun only. Run installs and scripts with `bun`, not npm, yarn, or pnpm.');
  process.exit(1);
}
