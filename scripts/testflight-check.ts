import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Failure = {
  check: string;
  message: string;
};

type AppConfig = {
  expo?: {
    name?: string;
    slug?: string;
    version?: string;
    runtimeVersion?: { policy?: string } | string;
    ios?: {
      bundleIdentifier?: string;
      appleTeamId?: string;
      infoPlist?: Record<string, unknown>;
    };
    plugins?: unknown[];
  };
};

type EasConfig = {
  cli?: { version?: string; appVersionSource?: string };
  build?: Record<string, { distribution?: string; autoIncrement?: boolean; developmentClient?: boolean; ios?: { simulator?: boolean } }>;
  submit?: Record<string, { ios?: Record<string, unknown> }>;
};

const root = new URL('..', import.meta.url).pathname;
const failures: Failure[] = [];

function fail(check: string, message: string) {
  failures.push({ check, message });
}

function readJson<T>(relativePath: string): T | null {
  try {
    return JSON.parse(readFileSync(join(root, relativePath), 'utf8')) as T;
  } catch (error) {
    fail(relativePath, error instanceof Error ? error.message : String(error));
    return null;
  }
}

function pluginTuple(plugin: unknown) {
  return Array.isArray(plugin) ? plugin : null;
}

function pluginName(plugin: unknown) {
  return pluginTuple(plugin)?.[0] ?? plugin;
}

const app = readJson<AppConfig>('apps/mobile/app.json');
const eas = readJson<EasConfig>('apps/mobile/eas.json');
const mobilePackage = readJson<{ scripts?: Record<string, string> }>('apps/mobile/package.json');
const expectedAppBundleIdentifier = 'com.pulsecore.widgetsample';
const expectedWidgetBundleIdentifier = 'com.pulsecore.widgetsample.ExpoWidgetsTarget';
const expectedAppGroupIdentifier = 'group.com.pulsecore.widgetsample';

const expo = app?.expo;
if (!expo) {
  fail('app config', 'apps/mobile/app.json must contain expo config.');
} else {
  if (expo.name !== 'PulseCore') fail('app config', 'Expo name must be PulseCore.');
  if (expo.slug !== 'pulsecore') fail('app config', 'Expo slug must be pulsecore.');
  if (!expo.version) fail('app config', 'Expo version must be set for runtimeVersion.policy=appVersion.');
  if (typeof expo.runtimeVersion !== 'object' || expo.runtimeVersion.policy !== 'appVersion') {
    fail('app config', 'runtimeVersion.policy must be appVersion for EAS update/build compatibility.');
  }
  if (expo.ios?.bundleIdentifier !== expectedAppBundleIdentifier) {
    fail('app config', 'iOS bundle identifier must match the provisioned TestFlight app.');
  }
  if (!expo.ios?.appleTeamId) {
    fail('app config', 'appleTeamId must be present before TestFlight builds.');
  }

  const ats = expo.ios?.infoPlist?.NSAppTransportSecurity as
    | { NSAllowsArbitraryLoads?: unknown; NSAllowsLocalNetworking?: unknown }
    | undefined;
  if (ats?.NSAllowsArbitraryLoads === true || ats?.NSAllowsLocalNetworking === true) {
    fail('app config', 'Production TestFlight config must not allow arbitrary loads or broad local networking.');
  }

  const widgetPlugin = expo.plugins?.find((plugin) => pluginName(plugin) === 'expo-widgets');
  const widgetConfig = pluginTuple(widgetPlugin)?.[1] as
    | { bundleIdentifier?: string; groupIdentifier?: string; widgets?: Array<{ name?: string; supportedFamilies?: string[] }> }
    | undefined;
  if (!widgetConfig) {
    fail('widgets', 'expo-widgets plugin config must be present.');
  } else {
    if (widgetConfig.bundleIdentifier !== expectedWidgetBundleIdentifier) {
      fail('widgets', 'Widget extension bundle identifier must match the provisioned target.');
    }
    if (widgetConfig.groupIdentifier !== expectedAppGroupIdentifier) {
      fail('widgets', 'Widget App Group must match the provisioned app group.');
    }
    const pulseCore = widgetConfig.widgets?.find((widget) => widget.name === 'PulseCoreWidget');
    const reload = widgetConfig.widgets?.find((widget) => widget.name === 'PulseCoreReloadWidget');
    const families = pulseCore?.supportedFamilies ?? [];
    if (
      !families.includes('systemSmall') ||
      !families.includes('systemMedium') ||
      !families.includes('systemLarge')
    ) {
      fail('widgets', 'PulseCoreWidget must support systemSmall, systemMedium, and systemLarge.');
    }
    if (!reload?.supportedFamilies?.includes('systemSmall')) {
      fail('widgets', 'PulseCoreReloadWidget must support systemSmall.');
    }
  }
}

if (!eas) {
  fail('eas config', 'apps/mobile/eas.json must exist.');
} else {
  if (!eas.cli?.version) fail('eas config', 'EAS CLI version must be pinned.');
  if (eas.cli?.appVersionSource !== 'remote') {
    fail('eas config', 'EAS appVersionSource must be remote.');
  }
  for (const profileName of ['testflight', 'production']) {
    const profile = eas.build?.[profileName];
    if (!profile) {
      fail('eas config', `Missing EAS build profile ${profileName}.`);
      continue;
    }
    if (profile.distribution !== 'store') fail('eas config', `${profileName} must use distribution=store.`);
    if (profile.autoIncrement !== true) fail('eas config', `${profileName} must autoIncrement.`);
    if (profile.ios?.simulator !== false) fail('eas config', `${profileName} must build for physical devices.`);
    if (!eas.submit?.[profileName]?.ios) fail('eas config', `${profileName} submit.ios must exist.`);
  }
}

if (mobilePackage?.scripts?.['build:testflight'] !== 'eas build --platform ios --profile testflight') {
  fail('mobile scripts', 'build:testflight must use the iOS testflight EAS profile.');
}
if (mobilePackage?.scripts?.['submit:testflight'] !== 'eas submit --platform ios --profile testflight --latest') {
  fail('mobile scripts', 'submit:testflight must submit the latest iOS testflight build.');
}

for (const relativePath of [
  'docs/privacy-policy.md',
  'docs/app-store-privacy-labels.md',
  'docs/testflight-checklist.md'
]) {
  if (!existsSync(join(root, relativePath))) {
    fail('docs', `Missing ${relativePath}.`);
  }
}

const serverUrl = readFileSync(join(root, 'apps/mobile/lib/server-url.ts'), 'utf8');
if (!serverUrl.includes("DEFAULT_PUBLIC_SERVER_URL = 'https://pulsecore-server-production.up.railway.app'")) {
  fail('server url', 'Mobile TestFlight default server URL must point at hosted HTTPS API.');
}

const nativeFiles: Array<[string, string, string]> = [
  ['apps/mobile/ios/PulseCore.xcodeproj/project.pbxproj', expectedAppBundleIdentifier, 'native app bundle identifier'],
  [
    'apps/mobile/ios/PulseCore.xcodeproj/project.pbxproj',
    expectedWidgetBundleIdentifier,
    'native widget extension bundle identifier'
  ],
  ['apps/mobile/ios/PulseCore/Info.plist', expectedAppBundleIdentifier, 'native app URL scheme bundle identifier'],
  ['apps/mobile/ios/PulseCore/Info.plist', expectedAppGroupIdentifier, 'native app group identifier'],
  ['apps/mobile/ios/PulseCore/PulseCore.entitlements', expectedAppGroupIdentifier, 'native app entitlements'],
  [
    'apps/mobile/ios/ExpoWidgetsTarget/ExpoWidgetsTarget.entitlements',
    expectedAppGroupIdentifier,
    'native widget entitlements'
  ],
  ['apps/mobile/lib/widget-files.ts', expectedAppGroupIdentifier, 'runtime shared container lookup']
];

// The apps/mobile/ios tree is generated by `expo prebuild` and is git-ignored,
// so it is absent on fresh checkouts (e.g. CI). Validate the generated native
// files only when the native project is present; the app.json/plugin checks
// above are the source of truth that prebuild derives these from.
const nativeProjectExists = existsSync(join(root, 'apps/mobile/ios'));

for (const [relativePath, expected, check] of nativeFiles) {
  const isGeneratedNativeFile = relativePath.includes('/ios/');
  if (isGeneratedNativeFile && !nativeProjectExists) {
    continue;
  }

  const path = join(root, relativePath);
  if (!existsSync(path)) {
    fail(check, `Missing ${relativePath}.`);
    continue;
  }

  if (!readFileSync(path, 'utf8').includes(expected)) {
    fail(check, `${relativePath} must include ${expected}.`);
  }
}

if (failures.length > 0) {
  console.error('TestFlight check failed:');
  for (const failure of failures) {
    console.error(`- ${failure.check}: ${failure.message}`);
  }
  process.exit(1);
}

console.log('TestFlight check passed.');
