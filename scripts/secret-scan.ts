import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

type Finding = {
  file: string;
  pattern: string;
  match: string;
};

const root = new URL('..', import.meta.url).pathname;
const ignoredDirs = new Set([
  '.git',
  '.convex',
  '.expo',
  'node_modules',
  'ios',
  'android',
  'dist',
  'web-build'
]);
const ignoredFiles = new Set(['.env', '.env.local']);
const ignoredExtensions = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.pdf',
  '.zip',
  '.gz',
  '.tgz',
  '.lock'
]);

const allowedFragments = [
  '<FETCH_MCP_TOKEN>',
  '<WIDGET_MCP_TOKEN>',
  '<random secret>',
  '<random-token>',
  '<same-token-set-on-convex>',
  '<token>',
  '<redacted>',
  'Bearer ${',
  'Bearer <',
  'OPENAI_API_KEY=sk-...',
  'CONVEX_URL=https://your-convex-deployment.convex.cloud',
  'https://example.convex.cloud',
  'replace-with-random-token',
  'replace-with-random-maintenance-token',
  'your-convex-deployment.convex.cloud'
];

const patterns: Array<{ name: string; regex: RegExp }> = [
  {
    name: 'OpenAI API key',
    regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g
  },
  {
    name: 'Bearer token literal',
    regex: /Bearer\s+(?!<|\$\{)[A-Za-z0-9._~+/=-]{16,}/g
  },
  {
    name: 'Private Convex URL',
    regex: /CONVEX_URL=https:\/\/(?!your-convex-deployment\.convex\.cloud\b)[^\s"'`]+/g
  },
  {
    name: 'Known private Convex deployment',
    regex: /friendly-fish-\d+\.convex\.cloud/gi
  },
  {
    name: 'Known private Railway service',
    regex: /pc-efg-widgets-[a-z0-9-]+/gi
  },
  {
    name: 'App Store Connect private key',
    regex: new RegExp('-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----', 'g')
  }
];

function hasIgnoredExtension(path: string) {
  return [...ignoredExtensions].some((extension) => path.endsWith(extension));
}

function walk(dir: string, results: string[] = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stats = statSync(path);

    if (stats.isDirectory()) {
      if (!ignoredDirs.has(entry)) {
        walk(path, results);
      }
      continue;
    }

    if (!ignoredFiles.has(entry) && !hasIgnoredExtension(path)) {
      results.push(path);
    }
  }

  return results;
}

function allowed(match: string) {
  return allowedFragments.some((fragment) => match.includes(fragment));
}

const findings: Finding[] = [];

for (const file of walk(root)) {
  if (!existsSync(file)) {
    continue;
  }

  const relativeFile = relative(root, file);
  const body = readFileSync(file, 'utf8');

  for (const pattern of patterns) {
    for (const match of body.matchAll(pattern.regex)) {
      const value = match[0];
      if (!allowed(value)) {
        findings.push({
          file: relativeFile,
          pattern: pattern.name,
          match: value.length > 120 ? `${value.slice(0, 117)}...` : value
        });
      }
    }
  }
}

if (findings.length > 0) {
  console.error('Secret scan failed:');
  for (const finding of findings) {
    console.error(`- ${finding.file}: ${finding.pattern}: ${finding.match}`);
  }
  process.exit(1);
}

console.log('Secret scan passed.');
