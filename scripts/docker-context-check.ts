const proc = Bun.spawn(['git', 'check-ignore', '-v', '--stdin'], {
  stdout: 'pipe',
  stderr: 'pipe',
  stdin: 'pipe'
});

const paths = [
  '.env.local',
  'apps/mobile/ios/PulseCore.xcodeproj/project.pbxproj',
  'apps/mobile/android/build.gradle',
  'apps/mobile/.expo/settings.json',
  'docs/superpowers/internal-plan.md',
  'AuthKey_TEST.p8',
  'Certificates.p12',
  'profile.mobileprovision',
  'credentials.json',
  'node_modules/example/index.js'
];

proc.stdin.write(paths.join('\n'));
proc.stdin.end();

const [stdout, stderr, code] = await Promise.all([
  new Response(proc.stdout).text(),
  new Response(proc.stderr).text(),
  proc.exited
]);

if (code !== 0) {
  console.error(stderr || stdout || 'git check-ignore failed.');
  process.exit(code ?? 1);
}

const missing = paths.filter((path) => !stdout.includes(`\t${path}`));
if (missing.length > 0) {
  console.error('Docker context check failed; these paths are not ignored:');
  for (const path of missing) {
    console.error(`- ${path}`);
  }
  process.exit(1);
}

console.log('Docker context check passed.');
