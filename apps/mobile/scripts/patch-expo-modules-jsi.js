const fs = require('node:fs');
const path = require('node:path');

const bunModulesDir = path.join(__dirname, '..', '..', 'node_modules', '.bun');
const bunPackageRoots = fs.existsSync(bunModulesDir)
  ? fs
    .readdirSync(bunModulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('expo-modules-jsi@'))
    .map((entry) =>
      path.join(
        __dirname,
        '..',
        '..',
        'node_modules',
        '.bun',
        entry.name,
        'node_modules',
        'expo-modules-jsi'
      )
    )
  : [];

const packageRoots = [
  path.join(__dirname, '..', 'node_modules', 'expo-modules-jsi'),
  path.join(__dirname, '..', '..', 'node_modules', 'expo-modules-jsi'),
  ...bunPackageRoots,
];
const expoWidgetsBunPackageRoots = fs.existsSync(bunModulesDir)
  ? fs
    .readdirSync(bunModulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('expo-widgets@'))
    .map((entry) =>
      path.join(
        __dirname,
        '..',
        '..',
        'node_modules',
        '.bun',
        entry.name,
        'node_modules',
        'expo-widgets'
      )
    )
  : [];
const expoWidgetsPackageRoots = [
  path.join(__dirname, '..', 'node_modules', 'expo-widgets'),
  path.join(__dirname, '..', '..', 'node_modules', 'expo-widgets'),
  ...expoWidgetsBunPackageRoots,
];
const files = [
  'apple/Sources/ExpoModulesJSI/Contexts/HostFunctionContext.swift',
  'apple/Sources/ExpoModulesJSI/Contexts/HostObjectContext.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/JavaScriptActor.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/JavaScriptPropNameID.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptArray.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptArrayBuffer.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptBigInt.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptError.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptFunction.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptPromise.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptTypedArray.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptValue.swift',
  'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptWeakObject.swift',
];

let patched = 0;

for (const packageRoot of packageRoots) {
  if (!fs.existsSync(packageRoot)) {
    continue;
  }

  for (const relativePath of files) {
    const filePath = path.join(packageRoot, relativePath);
    if (!fs.existsSync(filePath)) {
      continue;
    }

    const source = fs.readFileSync(filePath, 'utf8');
    const next = source.replace(/\bweak let runtime:/g, 'weak var runtime:');

    if (next !== source) {
      fs.writeFileSync(filePath, next);
      patched += 1;
    }
  }

const uncheckedSendableReplacements = new Map([
  [
    'apple/Sources/ExpoModulesJSI/Contexts/HostFunctionContext.swift',
    [
      [
        'internal final class HostFunctionContext: Sendable {',
        'internal final class HostFunctionContext: @unchecked Sendable {',
      ],
    ],
  ],
  [
    'apple/Sources/ExpoModulesJSI/Contexts/HostObjectContext.swift',
    [
      [
        'internal final class HostObjectContext: Sendable {',
        'internal final class HostObjectContext: @unchecked Sendable {',
      ],
    ],
  ],
  [
    'apple/Sources/ExpoModulesJSI/Runtime/JavaScriptPropNameID.swift',
    [
      [
        'public final class JavaScriptPropNameID: JavaScriptType {',
        'public final class JavaScriptPropNameID: JavaScriptType, @unchecked Sendable {',
      ],
    ],
  ],
  [
    'apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptValue.swift',
    [
      [
        'public final class JavaScriptValue: JavaScriptType, Equatable, Escapable, Error {',
        'public final class JavaScriptValue: JavaScriptType, Equatable, Escapable, Error, @unchecked Sendable {',
      ],
    ],
  ],
]);

  for (const [relativePath, replacements] of uncheckedSendableReplacements) {
    const filePath = path.join(packageRoot, relativePath);
    if (!fs.existsSync(filePath)) {
      continue;
    }

    let source = fs.readFileSync(filePath, 'utf8');
    let next = source;

    for (const [from, to] of replacements) {
      next = next.replace(from, to);
    }

    if (next !== source) {
      fs.writeFileSync(filePath, next);
      patched += 1;
    }
  }
}

if (patched > 0) {
  console.log(`Patched expo-modules-jsi Swift 6.2 compatibility in ${patched} files.`);
}

let widgetPatches = 0;

for (const packageRoot of expoWidgetsPackageRoots) {
  if (!fs.existsSync(packageRoot)) {
    continue;
  }

  for (const relativePath of [
    'plugin/src/ios/withWidgetSourceFiles.ts',
    'plugin/build/ios/withWidgetSourceFiles.js',
  ]) {
    const filePath = path.join(packageRoot, relativePath);
    if (!fs.existsSync(filePath)) {
      continue;
    }

    const source = fs.readFileSync(filePath, 'utf8');
    const from = `    StaticConfiguration(kind: name, provider: WidgetsTimelineProvider(name: name)) { entry in
      WidgetsEntryView(entry: entry)
    }`;
    const to = `    StaticConfiguration(kind: name, provider: WidgetsTimelineProvider(name: name)) { entry in
      if #available(iOSApplicationExtension 17.0, *) {
        WidgetsEntryView(entry: entry)
          .containerBackground(for: .widget) {
            Color.white
          }
      } else {
        WidgetsEntryView(entry: entry)
          .background(Color.white)
      }
    }`;
    const next = source.replace(from, to);

    if (next !== source) {
      fs.writeFileSync(filePath, next);
      widgetPatches += 1;
    }
  }
}

if (widgetPatches > 0) {
  console.log(`Patched expo-widgets WidgetKit container background in ${widgetPatches} files.`);
}
