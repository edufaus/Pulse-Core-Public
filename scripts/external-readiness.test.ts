import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'bun:test';

import { renderExternalReadiness } from './external-readiness';

function runExternalReadiness(env: Record<string, string | undefined>) {
  return renderExternalReadiness({
    env,
    cli: { hasRailway: true, hasEas: true, hasBunx: true }
  });
}

describe('external readiness', () => {
  test('keeps the root env template aligned with required release inputs', () => {
    const template = readFileSync('.env.example', 'utf8');

    for (const name of [
      'RAILWAY_API_SERVICE',
      'RAILWAY_MCP_SERVICE',
      'PUBLIC_APP_URL',
      'PUBLIC_MCP_URL',
      'EXPECTED_PULSECORE_RELEASE',
      'CONVEX_URL',
      'FETCH_MCP_TOKEN',
      'WIDGET_MCP_TOKEN',
      'LEGACY_TOKEN_CLEANUP_REQUIRED'
    ]) {
      expect(template).toContain(`${name}=`);
    }
  });

  test('reports missing deploy inputs without leaking provided secrets', async () => {
    const result = await runExternalReadiness({
      PUBLIC_APP_URL: 'https://api.example.com',
      PUBLIC_MCP_URL: 'https://mcp.example.com',
      EXPECTED_PULSECORE_RELEASE: 'release-123',
      CONVEX_URL: 'https://your-convex-deployment.convex.cloud',
      FETCH_MCP_TOKEN: 'secret-fetch-token',
      WIDGET_MCP_TOKEN: 'secret-widget-token'
    });

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('External readiness:');
    expect(result.stdout).toContain('[missing] RAILWAY_API_SERVICE');
    expect(result.stdout).not.toContain('secret-fetch-token');
    expect(result.stdout).not.toContain('secret-widget-token');
    expect(result.stderr).toContain('External readiness incomplete');
  });

  test('requires the maintenance token only when legacy cleanup is required', async () => {
    const result = await runExternalReadiness({
      LEGACY_TOKEN_CLEANUP_REQUIRED: '1',
      PULSECORE_MAINTENANCE_TOKEN: undefined
    });

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[missing] legacy cleanup token');
    expect(result.stdout).toContain('older deployments with plaintext tokens');
  });
});
