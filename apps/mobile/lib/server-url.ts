import Constants from 'expo-constants';

const defaultPort = 3001;

export const DEFAULT_PUBLIC_SERVER_URL = 'https://pulsecore-server-production.up.railway.app';

function hostFromExpo() {
  const hostUri = Constants.expoConfig?.hostUri;
  if (!hostUri) {
    return null;
  }

  const host = hostUri.split(':')[0];
  return host && host !== 'localhost' ? host : null;
}

export function getDefaultServerUrl() {
  return DEFAULT_PUBLIC_SERVER_URL;
}

export async function discoverServerUrl(port = defaultPort) {
  const lanHost = hostFromExpo();
  const candidates = [
    DEFAULT_PUBLIC_SERVER_URL,
    ...(lanHost ? [`http://${lanHost}:${port}`] : []),
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`
  ];

  for (const candidate of [...new Set(candidates)]) {
    try {
      const response = await fetch(`${candidate}/v1/info`, { method: 'GET' });
      if (!response.ok) {
        continue;
      }

      const info = (await response.json()) as {
        publicUrl?: string;
        tunnel?: boolean;
        urls?: { network?: string[] };
      };
      if (info.tunnel && info.publicUrl) {
        return info.publicUrl;
      }
      return info.publicUrl ?? info.urls?.network?.[0] ?? candidate;
    } catch {
      continue;
    }
  }

  return DEFAULT_PUBLIC_SERVER_URL;
}
