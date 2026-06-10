import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

type AppConfig = {
  expo?: {
    name?: string;
    slug?: string;
    runtimeVersion?: {
      policy?: string;
    };
    ios?: {
      bundleIdentifier?: string;
      appleTeamId?: string;
      infoPlist?: Record<string, unknown>;
    };
    plugins?: unknown[];
  };
};

type EasConfig = {
  cli?: {
    version?: string;
    appVersionSource?: string;
  };
  build?: Record<
    string,
    {
      developmentClient?: boolean;
      distribution?: string;
      autoIncrement?: boolean;
      ios?: {
        simulator?: boolean;
      };
    }
  >;
  submit?: Record<string, { ios?: Record<string, unknown> }>;
};

type RailwayConfig = {
  build?: {
    builder?: string;
    dockerfilePath?: string;
  };
  deploy?: {
    healthcheckPath?: string;
    restartPolicyType?: string;
    restartPolicyMaxRetries?: number;
  };
};

const root = new URL('..', import.meta.url).pathname;
const failures: string[] = [];

function fail(message: string) {
  failures.push(message);
}

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (error) {
    fail(`Could not read JSON ${path}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function requireFile(path: string) {
  if (!existsSync(path)) {
    fail(`Missing required file: ${path.replace(`${root}/`, '')}`);
  }
}

function findFiles(dir: string, fileName: string, results: string[] = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git' || entry === 'node_modules' || entry === '.expo' || entry === 'ios') {
      continue;
    }

    const path = join(dir, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      findFiles(path, fileName, results);
    } else if (entry === fileName) {
      results.push(path);
    }
  }

  return results;
}

function pluginTuple(plugin: unknown) {
  return Array.isArray(plugin) ? plugin : null;
}

function pluginName(plugin: unknown) {
  const tuple = pluginTuple(plugin);
  if (tuple) {
    return tuple[0];
  }

  return plugin;
}

function checkPackageManager() {
  requireFile(join(root, 'bun.lock'));
  requireFile(join(root, 'bunfig.toml'));

  const rootPackage = readJson<{ name?: string; packageManager?: string; scripts?: Record<string, string>; workspaces?: string[] }>(
    join(root, 'package.json')
  );
  if (rootPackage?.name !== 'pulsecore') {
    fail('Root package.json must use the product repo name pulsecore.');
  }
  if (rootPackage?.packageManager !== 'bun@1.3.4') {
    fail('Root package.json must pin packageManager to bun@1.3.4.');
  }
  for (const workspace of ['apps/mobile', 'apps/api', 'apps/mcp', 'packages/contracts', 'packages/agent-skill']) {
    if (!rootPackage?.workspaces?.includes(workspace)) {
      fail(`Root package.json must include workspace ${workspace}.`);
    }
  }
  if (!rootPackage?.scripts?.verify?.includes('bun run check') || !rootPackage.scripts.verify.includes('bun run test')) {
    fail('Root verify script must run both typecheck and tests.');
  }
  if (!rootPackage?.scripts?.test?.includes('scripts/release-status.test.ts')) {
    fail('Root test script must include release-status proof gate coverage.');
  }
  if (!rootPackage?.scripts?.test?.includes('scripts/smoke-deploy.test.ts')) {
    fail('Root test script must include deployment smoke proof gate coverage.');
  }
  if (!rootPackage?.scripts?.['typecheck:convex'] || !rootPackage.scripts.check?.includes('typecheck:convex')) {
    fail('Root check script must include Convex function typechecking.');
  }
  if (!rootPackage?.scripts?.['deploy:railway:vars'] || !rootPackage.scripts['deploy:railway']) {
    fail('Root package.json must include Railway deploy helper scripts.');
  }
  if (!rootPackage?.scripts?.['maintenance:clear-plaintext-tokens']) {
    fail('Root package.json must include the plaintext token cleanup maintenance script.');
  }
  if (!rootPackage?.scripts?.['secret:scan'] || !rootPackage.scripts.verify?.includes('bun run secret:scan')) {
    fail('Root package.json must include secret:scan and run it as part of verify.');
  }
  if (!rootPackage?.scripts?.['deploy:check'] || !rootPackage.scripts.verify?.includes('bun run deploy:check')) {
    fail('Root package.json must include deploy:check and run it as part of verify.');
  }
  if (!rootPackage?.scripts?.['docker:context:check'] || !rootPackage.scripts.verify?.includes('bun run docker:context:check')) {
    fail('Root package.json must include docker:context:check and run it as part of verify.');
  }
  if (!rootPackage?.scripts?.['testflight:check'] || !rootPackage.scripts.verify?.includes('bun run testflight:check')) {
    fail('Root package.json must include testflight:check and run it as part of verify.');
  }
  if (!rootPackage?.scripts?.['release:status']) {
    fail('Root package.json must include release:status for external release gate reporting.');
  }
  if (!rootPackage?.scripts?.['release:ready:external']) {
    fail('Root package.json must include release:ready:external for deploy/TestFlight input checks.');
  }
  if (!rootPackage?.scripts?.test?.includes('scripts/external-readiness.test.ts')) {
    fail('Root test script must include external readiness coverage.');
  }

  const packageLocks = findFiles(root, 'package-lock.json');
  if (packageLocks.length > 0) {
    fail(`Remove npm lockfiles; this repo is Bun-only: ${packageLocks.map((path) => path.replace(`${root}/`, '')).join(', ')}`);
  }
}

function checkWorkspaceDependencyConsistency() {
  const packagePaths = [
    'package.json',
    'apps/mobile/package.json',
    'apps/api/package.json',
    'apps/mcp/package.json',
    'packages/contracts/package.json',
    'packages/agent-skill/package.json'
  ];
  const versions = new Map<string, Map<string, string[]>>();

  for (const relativePath of packagePaths) {
    const packageJson = readJson<{
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    }>(join(root, relativePath));
    if (!packageJson) {
      continue;
    }

    for (const field of ['dependencies', 'devDependencies'] as const) {
      const deps = packageJson[field] ?? {};
      for (const [name, version] of Object.entries(deps)) {
        const byVersion = versions.get(name) ?? new Map<string, string[]>();
        byVersion.set(version, [...(byVersion.get(version) ?? []), `${relativePath}:${field}`]);
        versions.set(name, byVersion);
      }
    }
  }

  for (const dependencyName of ['convex', 'typescript', '@types/bun', 'sharp']) {
    const byVersion = versions.get(dependencyName);
    if (byVersion && byVersion.size > 1) {
      const details = [...byVersion.entries()]
        .map(([version, locations]) => `${version} in ${locations.join(', ')}`)
        .join('; ');
      fail(`Workspace dependency ${dependencyName} must use one version range across packages: ${details}.`);
    }
  }
}

function checkEnvExamples() {
  const rootEnvExample = readFileSync(join(root, '.env.example'), 'utf8');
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
    if (!rootEnvExample.includes(`${name}=`)) {
      fail(`.env.example must include ${name} for release:ready:external.`);
    }
  }

  for (const relativePath of ['apps/api/.env.example', 'apps/mcp/.env.example']) {
    const body = readFileSync(join(root, relativePath), 'utf8');
    if (!body.includes('EXPECTED_PULSECORE_RELEASE=')) {
      fail(`${relativePath} must include EXPECTED_PULSECORE_RELEASE for exact hosted smoke proof.`);
    }
  }
}

function checkExpoConfig() {
  const appConfig = readJson<AppConfig>(join(root, 'apps/mobile/app.json'));
  const expo = appConfig?.expo;
  const expectedAppBundleIdentifier = 'com.pulsecore.widgetsample';
  const expectedWidgetBundleIdentifier = 'com.pulsecore.widgetsample.ExpoWidgetsTarget';
  const expectedAppGroupIdentifier = 'group.com.pulsecore.widgetsample';
  if (!expo) {
    fail('apps/mobile/app.json must include an expo config.');
    return;
  }

  if (expo.name !== 'PulseCore') fail('Expo app name must be PulseCore.');
  if (expo.slug !== 'pulsecore') fail('Expo app slug must be pulsecore.');
  if (expo.runtimeVersion?.policy !== 'appVersion') {
    fail('Expo app config must set runtimeVersion.policy=appVersion for EAS build/update compatibility.');
  }
  if (expo.ios?.bundleIdentifier !== expectedAppBundleIdentifier) {
    fail(`iOS bundle identifier must be ${expectedAppBundleIdentifier}.`);
  }
  if (!expo.ios?.appleTeamId) {
    fail('iOS appleTeamId must be set before TestFlight builds.');
  }

  const ats = expo.ios?.infoPlist?.NSAppTransportSecurity as
    | { NSAllowsArbitraryLoads?: unknown; NSAllowsLocalNetworking?: unknown }
    | undefined;
  if (ats?.NSAllowsArbitraryLoads === true) {
    fail('Production app config must not set NSAllowsArbitraryLoads=true.');
  }
  if (ats?.NSAllowsLocalNetworking === true) {
    fail('Production app config must not set NSAllowsLocalNetworking=true; use an HTTPS tunnel for local testing.');
  }

  const widgetPlugin = expo.plugins?.find((plugin) => pluginName(plugin) === 'expo-widgets');
  const widgetTuple = pluginTuple(widgetPlugin);
  const widgetConfig = widgetTuple?.[1] as
    | { bundleIdentifier?: string; groupIdentifier?: string; widgets?: Array<{ name?: string; supportedFamilies?: string[] }> }
    | undefined;

  if (!widgetConfig) {
    fail('Expo config must include expo-widgets plugin configuration.');
    return;
  }
  if (widgetConfig.bundleIdentifier !== expectedWidgetBundleIdentifier) {
    fail('Widget extension bundle identifier is not the expected production identifier.');
  }
  if (widgetConfig.groupIdentifier !== expectedAppGroupIdentifier) {
    fail('Widget App Group identifier is not the expected production identifier.');
  }
  for (const [relativePath, expected, label] of [
    ['apps/mobile/ios/PulseCore.xcodeproj/project.pbxproj', expectedAppBundleIdentifier, 'native app bundle identifier'],
    [
      'apps/mobile/ios/PulseCore.xcodeproj/project.pbxproj',
      expectedWidgetBundleIdentifier,
      'native widget bundle identifier'
    ],
    ['apps/mobile/ios/PulseCore/Info.plist', expectedAppBundleIdentifier, 'native app Info.plist identifier'],
    ['apps/mobile/ios/PulseCore/Info.plist', expectedAppGroupIdentifier, 'native app Info.plist App Group'],
    ['apps/mobile/ios/PulseCore/PulseCore.entitlements', expectedAppGroupIdentifier, 'native app entitlements'],
    [
      'apps/mobile/ios/ExpoWidgetsTarget/ExpoWidgetsTarget.entitlements',
      expectedAppGroupIdentifier,
      'native widget entitlements'
    ],
    ['apps/mobile/lib/widget-files.ts', expectedAppGroupIdentifier, 'runtime shared container lookup']
  ] as const) {
    // The apps/mobile/ios tree is generated by `expo prebuild` and git-ignored,
    // so it is absent on fresh checkouts (e.g. CI). Only validate the generated
    // native files when the native project is present.
    if (relativePath.includes('/ios/') && !existsSync(join(root, 'apps/mobile/ios'))) {
      continue;
    }
    const path = join(root, relativePath);
    if (!existsSync(path) || !readFileSync(path, 'utf8').includes(expected)) {
      fail(`${relativePath} must include ${expected} for ${label}.`);
    }
  }

  const widgets = widgetConfig.widgets ?? [];
  const mainWidget = widgets.find((widget) => widget.name === 'PulseCoreWidget');
  const reloadWidget = widgets.find((widget) => widget.name === 'PulseCoreReloadWidget');
  if (
    !mainWidget?.supportedFamilies?.includes('systemSmall') ||
    !mainWidget.supportedFamilies.includes('systemMedium') ||
    !mainWidget.supportedFamilies.includes('systemLarge')
  ) {
    fail('PulseCoreWidget must support systemSmall, systemMedium, and systemLarge.');
  }
  if (!reloadWidget?.supportedFamilies?.includes('systemSmall')) {
    fail('PulseCoreReloadWidget must support systemSmall.');
  }
}

function checkEasConfig() {
  const easPath = join(root, 'apps/mobile/eas.json');
  requireFile(easPath);
  const easConfig = readJson<EasConfig>(easPath);
  if (!easConfig) {
    return;
  }

  if (!easConfig.cli?.version) {
    fail('apps/mobile/eas.json must pin a minimum EAS CLI version.');
  }
  if (easConfig.cli?.appVersionSource !== 'remote') {
    fail('apps/mobile/eas.json must use remote app version source for TestFlight builds.');
  }

  for (const profileName of ['testflight', 'production']) {
    const profile = easConfig.build?.[profileName];
    if (!profile) {
      fail(`Missing EAS build profile: ${profileName}.`);
      continue;
    }
    if (profile.distribution !== 'store') {
      fail(`EAS build profile ${profileName} must use distribution=store.`);
    }
    if (profile.autoIncrement !== true) {
      fail(`EAS build profile ${profileName} must enable autoIncrement.`);
    }
    if (profile.ios?.simulator !== false) {
      fail(`EAS build profile ${profileName} must build for physical iOS devices, not simulator.`);
    }
    if (!easConfig.submit?.[profileName]?.ios) {
      fail(`Missing EAS submit iOS profile: ${profileName}.`);
    }
  }
}

function checkDeploymentDefaults() {
  const rootEnv = readFileSync(join(root, '.env.example'), 'utf8');
  const mcpEnv = readFileSync(join(root, 'apps/mcp/.env.example'), 'utf8');
  const serverEnv = readFileSync(join(root, 'apps/api/.env.example'), 'utf8');
  const mobileServerUrl = readFileSync(join(root, 'apps/mobile/lib/server-url.ts'), 'utf8');
  const widgetContracts = readFileSync(join(root, 'packages/contracts/src/widgets.ts'), 'utf8');
  const convexWidgets = readFileSync(join(root, 'convex/widgets.ts'), 'utf8');
  const mobileApp = readFileSync(join(root, 'apps/mobile/App.tsx'), 'utf8');
  const dashboardScreen = readFileSync(join(root, 'apps/mobile/components/DashboardScreen.tsx'), 'utf8');
  const onboardingFlow = readFileSync(join(root, 'apps/mobile/components/OnboardingFlow.tsx'), 'utf8');
  const agentPrompts = readFileSync(join(root, 'packages/agent-skill/prompts.ts'), 'utf8');
  const apiServer = readFileSync(join(root, 'apps/api/src/index.ts'), 'utf8');
  const apiConfig = readFileSync(join(root, 'apps/api/src/config.ts'), 'utf8');
  const mcpServer = readFileSync(join(root, 'apps/mcp/src/index.ts'), 'utf8');
  const apiLogger = readFileSync(join(root, 'apps/api/src/logger.ts'), 'utf8');
  const mcpLogger = readFileSync(join(root, 'apps/mcp/src/logger.ts'), 'utf8');

  for (const [label, body] of [
    ['.env.example', rootEnv],
    ['apps/mcp/.env.example', mcpEnv]
  ] as const) {
    if (!body.includes('ENABLE_HOSTED_IMAGE_GENERATION=0')) {
      fail(`${label} must keep hosted image generation disabled by default.`);
    }
    if (!body.includes('MAX_WIDGET_IMAGE_BYTES=2097152')) {
      fail(`${label} must define MAX_WIDGET_IMAGE_BYTES=2097152.`);
    }
    if (!body.includes('HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT=25')) {
      fail(`${label} must define HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT=25.`);
    }
  }

  if (!serverEnv.includes('MAX_ACTIVE_WIDGETS_PER_USER=12')) {
    fail('apps/api/.env.example must define MAX_ACTIVE_WIDGETS_PER_USER=12.');
  }
  if (!serverEnv.includes('MAX_WIDGET_IMAGE_BYTES=2097152')) {
    fail('apps/api/.env.example must define MAX_WIDGET_IMAGE_BYTES=2097152.');
  }
  if (!apiConfig.includes('maxRequestBodyBytesForUploadLimit') || !apiConfig.includes('multipartUploadOverheadBytes')) {
    fail('API config must derive server request body size from the upload cap plus bounded multipart overhead.');
  }
  if (!apiServer.includes('maxRequestBodySize: maxRequestBodyBytes')) {
    fail('API server must set Elysia serve.maxRequestBodySize to the bounded upload request cap.');
  }
  const localSmoke = readFileSync(join(root, 'scripts/smoke-local.ts'), 'utf8');
  if (!localSmoke.includes('api body limit') || !localSmoke.includes('oversizedResponse.status === 413')) {
    fail('Local smoke must verify oversized API requests are rejected by the server body limit.');
  }

  if (!mobileServerUrl.includes("DEFAULT_PUBLIC_SERVER_URL = 'https://pulsecore-server-production.up.railway.app'")) {
    fail('Mobile default server URL must point at the hosted HTTPS API for TestFlight builds.');
  }
  if (mobileServerUrl.includes('http://localhost') && !mobileServerUrl.includes('discoverServerUrl')) {
    fail('Mobile production defaults must not prefer localhost outside discovery fallback logic.');
  }

  if (!widgetContracts.includes('retainedWidgetImageVersions = 1')) {
    fail('Shared widget contracts must keep retainedWidgetImageVersions=1 for storage cost control.');
  }
  if (!convexWidgets.includes('retainedWidgetImageVersions = 1')) {
    fail('Convex widget upload retention must keep only the latest image version.');
  }
  if (!convexWidgets.includes('ctx.storage.delete(image.storageId)')) {
    fail('Convex widget upload retention must delete replaced storage blobs.');
  }
  if (!convexWidgets.includes('!image.widgetId') || !convexWidgets.includes('!candidate.widgetId')) {
    fail('Convex legacy image reads must ignore dynamic widgetId records.');
  }
  if (/writeToken:\s*v\.optional\(v\.string\(\)\)|writeToken:\s*v\.string\(\)/.test(readFileSync(join(root, 'convex/schema.ts'), 'utf8'))) {
    fail('Convex schema must not store plaintext widget write tokens.');
  }
  if (/writeToken:\s*v\.string\(\)/.test(convexWidgets)) {
    fail('Convex registerUser mutation must not accept plaintext widget write tokens.');
  }
  if (!convexWidgets.includes('clearLegacyPlaintextWriteTokens') || !convexWidgets.includes('PULSECORE_MAINTENANCE_TOKEN')) {
    fail('Convex must include the guarded legacy plaintext write-token cleanup mutation.');
  }
  if (!mobileApp.includes('resumeSavedRegistrationFromStorage') || mobileApp.includes('refreshRegistrationFromServer(saved, base, false)')) {
    fail('Mobile startup must resume saved credentials locally instead of minting a fresh server token.');
  }
  if (!dashboardScreen.includes('Rotate credentials') || !onboardingFlow.includes('Rotate credentials')) {
    fail('Mobile credential action copy must say Rotate credentials.');
  }
  if (!agentPrompts.includes('Rotate credentials')) {
    fail('Agent stale-token guidance must tell users to rotate credentials.');
  }
  for (const [label, body] of [
    ['apps/api/src/logger.ts', apiLogger],
    ['apps/mcp/src/logger.ts', mcpLogger]
  ] as const) {
    if (!body.includes('JSON.stringify') || !body.includes('sensitiveKeyPattern') || !body.includes("'<redacted>'")) {
      fail(`${label} must emit structured logs with explicit sensitive field redaction.`);
    }
  }
  for (const event of [
    'user_registered',
    'widget_created',
    'widget_updated',
    'widget_archived',
    'widget_upload_recorded_v2',
    'rate_limited',
    'auth_failed'
  ]) {
    if (!apiServer.includes(event)) {
      fail(`API must log production event ${event}.`);
    }
  }
  for (const event of [
    'mcp_auth_failed',
    'mcp_rate_limited',
    'upload_ticket_created',
    'upload_ticket_consumed',
    'upload_ticket_rejected',
    'direct_upload_forwarded'
  ]) {
    if (!mcpServer.includes(event)) {
      fail(`MCP must log production event ${event}.`);
    }
  }
  if (!mcpServer.includes('hosted_generation_quota_exceeded')) {
    fail('MCP hosted image generation must enforce and log a hard monthly quota.');
  }
  if (!mcpServer.includes('reserveHostedGenerationQuota') || !mcpServer.includes('hosted_generation_quota_unavailable')) {
    fail('MCP hosted image generation must reserve durable Convex quota before model calls.');
  }
  if (!readFileSync(join(root, 'convex/schema.ts'), 'utf8').includes('hostedGenerationUsage')) {
    fail('Convex schema must include hostedGenerationUsage for durable hosted-generation quotas.');
  }
  if (!convexWidgets.includes('reserveHostedGenerationQuota') || !convexWidgets.includes('by_quota_key_period')) {
    fail('Convex widgets functions must include durable hosted-generation quota reservation.');
  }
  const deleteUserRoute = ".delete('/v1/users/:publicUserId'";
  const deleteUserIndex = apiServer.indexOf(deleteUserRoute);
  if (deleteUserIndex === -1) {
    fail(`API auth preflight could not find protected route ${deleteUserRoute}.`);
  } else {
    const routeBody = apiServer.slice(deleteUserIndex, deleteUserIndex + 1600);
    if (!routeBody.includes('verifyClerkUser') || !routeBody.includes('getUserByClerkUserId')) {
      fail(`API protected route ${deleteUserRoute} must require the owning Clerk session.`);
    }
  }

  for (const route of [
    ".get('/v1/users/:publicUserId/widgets'",
    ".post(\n    '/v1/users/:publicUserId/widgets'",
    ".patch(\n    '/v1/users/:publicUserId/widgets/:widgetId'",
    ".delete('/v1/users/:publicUserId/widgets/:widgetId'"
  ]) {
    const index = apiServer.indexOf(route);
    if (index === -1) {
      fail(`API auth preflight could not find protected route ${route}.`);
      continue;
    }

    const routeBody = apiServer.slice(index, index + 1200);
    if (!routeBody.includes('requireRouteWriteToken')) {
      fail(`API protected route ${route} must require the widget write token.`);
    }
  }
  for (const route of [
    ".post(\n    '/v1/widget-targets/:publicUserId/:widgetId/image'",
    ".post(\n    '/v1/widgets/:publicUserId/:slot/:family'"
  ]) {
    const index = apiServer.indexOf(route);
    if (index === -1) {
      fail(`API auth preflight could not find protected upload route ${route}.`);
      continue;
    }

    const routeBody = apiServer.slice(index, index + 1600);
    if (!routeBody.includes('requireWriteToken')) {
      fail(`API protected upload route ${route} must require the widget write token.`);
    }
    if (!routeBody.includes('checkRateLimit')) {
      fail(`API protected upload route ${route} must rate limit uploads.`);
    }
  }
  if (!mcpServer.includes("app.post('/fetch/mcp', auth(fetchMcpToken, 'fetch')")) {
    fail('Fetch MCP endpoint must require the fetch bearer token.');
  }
  if (!mcpServer.includes("app.post('/widget/mcp', auth(widgetMcpToken, 'widget')")) {
    fail('Widget MCP endpoint must require the widget bearer token.');
  }
  for (const snippet of [
    'const ticket = consumeUploadTicket(req.params.ticket)',
    'details.used',
    'details.expiresAt <= Date.now()',
    'details.used = true',
    'uploadTickets.delete(ticket)',
    'limit: maxImageBytes'
  ]) {
    if (!mcpServer.includes(snippet)) {
      fail(`MCP direct upload tickets must preserve single-use, expiring, size-limited behavior: missing ${snippet}.`);
    }
  }
}

function checkDeploymentConfig() {
  const dockerfilePath = join(root, 'Dockerfile');
  const dockerignorePath = join(root, '.dockerignore');
  const railwayPath = join(root, 'railway.json');
  requireFile(dockerfilePath);
  requireFile(dockerignorePath);
  requireFile(railwayPath);

  if (existsSync(dockerfilePath)) {
    const dockerfile = readFileSync(dockerfilePath, 'utf8');
    const requiredDockerfileSnippets = [
      'FROM oven/bun:1.3.4-alpine',
      'bun install --frozen-lockfile',
      'MCP_SERVICE',
      'apps/mcp/src/index.ts',
      'apps/api/src/index.ts'
    ];

    for (const snippet of requiredDockerfileSnippets) {
      if (!dockerfile.includes(snippet)) {
        fail(`Dockerfile must include ${snippet} for the Bun-only API/MCP deployment split.`);
      }
    }
  }

  if (existsSync(dockerignorePath)) {
    const dockerignore = readFileSync(dockerignorePath, 'utf8');
    for (const ignoredPath of [
      'node_modules',
      '.env.*',
      'apps/mobile/ios',
      'apps/mobile/.expo',
      'docs/superpowers',
      '*.p8',
      '*.p12',
      '*.mobileprovision',
      'credentials.json'
    ]) {
      if (!dockerignore.includes(ignoredPath)) {
        fail(`.dockerignore must exclude ${ignoredPath} from production build contexts.`);
      }
    }
  }

  const railwayConfig = readJson<RailwayConfig>(railwayPath);
  if (!railwayConfig) {
    return;
  }

  if (railwayConfig.build?.builder !== 'DOCKERFILE') {
    fail('railway.json must use the Dockerfile builder.');
  }
  if (railwayConfig.build?.dockerfilePath !== 'Dockerfile') {
    fail('railway.json must point at the root Dockerfile.');
  }
  if (railwayConfig.deploy?.healthcheckPath !== '/health') {
    fail('railway.json must use /health as the deployment healthcheck path.');
  }
  if (railwayConfig.deploy?.restartPolicyType !== 'ON_FAILURE') {
    fail('railway.json must restart services on failure.');
  }
  if (railwayConfig.deploy?.restartPolicyMaxRetries !== 3) {
    fail('railway.json must keep restartPolicyMaxRetries at 3.');
  }
}

function checkDocs() {
  for (const path of [
    'AGENTS.md',
    'README.md',
    'LICENSE',
    'SECURITY.md',
    'docs/deployment.md',
    'docs/security.md',
    'docs/privacy-policy.md',
    'docs/app-store-privacy-labels.md',
    'docs/testflight-checklist.md'
  ]) {
    requireFile(join(root, path));
  }
}

function checkCiConfig() {
  const ciPath = join(root, '.github/workflows/ci.yml');
  requireFile(ciPath);
  if (!existsSync(ciPath)) {
    return;
  }

  const ci = readFileSync(ciPath, 'utf8');
  for (const snippet of [
    'oven-sh/setup-bun@v2',
    'bun-version: 1.3.4',
    'bun install --frozen-lockfile',
    'bun run smoke:local',
    'bun run verify'
  ]) {
    if (!ci.includes(snippet)) {
      fail(`CI workflow must include ${snippet}.`);
    }
  }
}

function checkReleaseHygiene() {
  for (const legacyPath of ['pulse-widget-sample', 'apps/server', 'apps/mcp-server']) {
    if (existsSync(join(root, legacyPath))) {
      fail(`Legacy demo-era path should not be present: ${legacyPath}.`);
    }
  }
  if (existsSync(join(root, 'docs/superpowers'))) {
    fail('Internal superpowers planning docs should not be part of the publishable repository tree.');
  }

  for (const duplicateAppFile of [
    'apps/mobile/README.md',
    'apps/mobile/LICENSE',
    'apps/mobile/CLAUDE.md',
    'apps/mobile/AGENTS.md',
    'apps/mobile/.gitignore'
  ]) {
    if (existsSync(join(root, duplicateAppFile))) {
      fail(`Duplicate app-level metadata should be consolidated at the repo root: ${duplicateAppFile}.`);
    }
  }

  for (const fileName of [
    'example.png',
    'for-you-large.png',
    'greeting-medium.png',
    'greeting-medium-pedri.png',
    'pulse-widget-agent.md'
  ]) {
    if (existsSync(join(root, fileName))) {
      fail(`Root scratch/generated file should not be present: ${fileName}.`);
    }
  }

  requireFile(join(root, 'docs/assets/examples/source-example.png'));
  requireFile(join(root, 'packages/agent-skill/example.png'));
}

function checkProductNaming() {
  const filesToScan = [
    'README.md',
    'SECURITY.md',
    'docs/deployment.md',
    'docs/security.md',
    'docs/privacy-policy.md',
    'docs/app-store-privacy-labels.md',
    'docs/testflight-checklist.md',
    'packages/agent-skill/SKILL.md',
    'packages/agent-skill/prompts.ts',
    'apps/mobile/App.tsx',
    'apps/mobile/components/OnboardingFlow.tsx',
    'apps/mobile/components/DashboardScreen.tsx',
    'apps/mobile/lib/widget-targets.ts'
  ];

  for (const relativePath of filesToScan) {
    const path = join(root, relativePath);
    if (!existsSync(path)) {
      continue;
    }

    const body = readFileSync(path, 'utf8');
    if (/\bPostCore\b/.test(body)) {
      fail(`${relativePath} must use the final product name PulseCore in user-facing copy.`);
    }
  }
}

function checkPrivacyPolicy() {
  const policyPath = join(root, 'docs/privacy-policy.md');
  if (!existsSync(policyPath)) {
    return;
  }

  const policy = readFileSync(policyPath, 'utf8').toLowerCase();
  for (const phrase of [
    'fast mode',
    'encrypted mode',
    'write token',
    'root key',
    'retention',
    'deletion',
    'contact'
  ]) {
    if (!policy.includes(phrase)) {
      fail(`docs/privacy-policy.md must mention ${phrase}.`);
    }
  }

  for (const unfinished of ['add maintainer contact', 'todo']) {
    if (policy.includes(unfinished)) {
      fail(`docs/privacy-policy.md still contains unfinished release copy: ${unfinished}.`);
    }
  }
}

function checkAppStorePrivacyLabels() {
  const labelsPath = join(root, 'docs/app-store-privacy-labels.md');
  if (!existsSync(labelsPath)) {
    return;
  }

  const labels = readFileSync(labelsPath, 'utf8').toLowerCase();
  for (const phrase of [
    'email address',
    'user content',
    'public user id',
    'widget write token',
    'encrypted mode',
    'tracking: no'
  ]) {
    if (!labels.includes(phrase)) {
      fail(`docs/app-store-privacy-labels.md must mention ${phrase}.`);
    }
  }
}

function checkPublicDocsForPrivateValues() {
  const filesToScan = [
    'README.md',
    'apps/api/README.md',
    'apps/mcp/README.md',
    'apps/mobile/app.json',
    'apps/mobile/lib/server-url.ts',
    'package.json',
    'Dockerfile',
    'railway.json',
    '.env.example',
    'apps/api/.env.example',
    'apps/mcp/.env.example',
    'scripts/dev-all.ts',
    'scripts/tunnel.ts',
    'scripts/railway-set-vars.ts',
    'scripts/railway-deploy.ts',
    'scripts/deploy-check.ts',
    'scripts/testflight-check.ts',
    'scripts/release-status.ts',
    'scripts/secret-scan.ts',
    'docs/deployment.md',
    'docs/security.md',
    'docs/privacy-policy.md',
    'docs/app-store-privacy-labels.md',
    'docs/testflight-checklist.md'
  ];
  const blockedPatterns = [
    /friendly-fish-\d+\.convex\.cloud/i,
    /pc-efg-widgets-[a-z0-9-]+/i,
    /CONVEX_URL=https:\/\/(?!your-convex-deployment\.convex\.cloud)[^\s]+/i
  ];

  for (const relativePath of filesToScan) {
    const path = join(root, relativePath);
    if (!existsSync(path)) {
      continue;
    }

    const body = readFileSync(path, 'utf8');
    for (const pattern of blockedPatterns) {
      if (pattern.test(body)) {
        fail(`${relativePath} contains a private deployment value matching ${pattern}.`);
      }
    }
  }
}

checkPackageManager();
checkWorkspaceDependencyConsistency();
checkEnvExamples();
checkExpoConfig();
checkEasConfig();
checkDeploymentDefaults();
checkDeploymentConfig();
checkDocs();
checkCiConfig();
checkReleaseHygiene();
checkProductNaming();
checkPrivacyPolicy();
checkAppStorePrivacyLabels();
checkPublicDocsForPrivateValues();

if (failures.length > 0) {
  console.error('Preflight failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('Preflight passed.');
