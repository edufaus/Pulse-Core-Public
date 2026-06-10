import { describe, expect, test } from 'bun:test';

import { runDeploymentSmoke } from './smoke-deploy';

async function runSmokeDeploy(env: Record<string, string | undefined>) {
  return runDeploymentSmoke({ env });
}

describe('deployment smoke gate', () => {
  test('requires an exact expected release', async () => {
    const result = await runSmokeDeploy({
      PUBLIC_APP_URL: undefined,
      PUBLIC_MCP_URL: undefined,
      EXPECTED_PULSECORE_RELEASE: undefined
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('EXPECTED_PULSECORE_RELEASE');
    expect(result.stderr).toContain('exact hosted release');
  });
});
