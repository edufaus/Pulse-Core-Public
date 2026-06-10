import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type HeaderSource = {
  headers: {
    get(name: string): string | null | undefined;
  };
};

function isPrivateLanAddress(address: string) {
  const parts = address.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [first, second] = parts;
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

function isLocalHost(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
}

export function getLanAddresses() {
  const addresses: string[] = [];

  try {
    for (const interfaces of Object.values(networkInterfaces())) {
      for (const net of interfaces ?? []) {
        if (net.family === 'IPv4' && !net.internal && isPrivateLanAddress(net.address)) {
          addresses.push(net.address);
        }
      }
    }
  } catch {
    return [];
  }

  return [...new Set(addresses)];
}

function urlFromRequest(request: HeaderSource, port: number) {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = forwardedHost ?? request.headers.get('host');
  if (!host) {
    return null;
  }

  const hostname = host.split(':')[0];
  if (isLocalHost(hostname)) {
    return null;
  }

  const forwardedProto = request.headers.get('x-forwarded-proto');
  const isTunnel =
    hostname.includes('ngrok') ||
    hostname.endsWith('.trycloudflare.com') ||
    hostname.endsWith('.loca.lt') ||
    Boolean(forwardedHost);

  if (isTunnel) {
    const proto = forwardedProto ?? 'https';
    return `${proto}://${host.split(',')[0].trim()}`.replace(/\/$/, '');
  }

  if (host.includes(':')) {
    return `http://${host}`.replace(/\/$/, '');
  }

  return `http://${hostname}:${port}`;
}

const defaultPublicAppUrl = 'https://pulsecore-eduard.loca.lt';
const envLocalPath = join(import.meta.dir, '..', '..', '..', '.env.local');

function configuredPublicAppUrl() {
  const fromEnv = Bun.env.PUBLIC_APP_URL?.replace(/\/$/, '');
  if (Bun.env.NODE_ENV === 'production') {
    return fromEnv;
  }

  try {
    const contents = readFileSync(envLocalPath, 'utf8');
    const match = contents.match(/^PUBLIC_APP_URL=(.+)$/m);
    return match?.[1]?.trim().replace(/\/$/, '') || fromEnv;
  } catch {
    return fromEnv;
  }
}

export function resolvePublicAppUrl(port: number, request?: HeaderSource) {
  if (request) {
    const fromRequest = urlFromRequest(request, port);
    if (fromRequest) {
      return fromRequest;
    }
  }

  const configured = configuredPublicAppUrl();
  if (configured) {
    return configured;
  }

  if (Bun.env.NODE_ENV !== 'production') {
    return defaultPublicAppUrl;
  }

  const lanAddress = getLanAddresses()[0];
  if (lanAddress) {
    return `http://${lanAddress}:${port}`;
  }

  return `http://localhost:${port}`;
}

export function serverInfo(port: number, request?: HeaderSource) {
  const publicUrl = resolvePublicAppUrl(port, request);
  const lanAddresses = getLanAddresses();

  return {
    port,
    host: Bun.env.HOST ?? '0.0.0.0',
    publicUrl,
    tunnel: publicUrl.startsWith('https://'),
    urls: {
      localhost: `http://localhost:${port}`,
      network: lanAddresses.map((address) => `http://${address}:${port}`)
    }
  };
}
