import type {
  GenerationPreference,
  SecurityMode,
  WidgetListResponse,
  WidgetTarget
} from './widget-targets';

type WidgetApiCredentials = {
  serverUrl: string;
  publicUserId: string;
  authToken: string;
  fetcher?: typeof fetch;
};

export type CreateWidgetTargetInput = {
  displayName: string;
  widgetId: string;
  family: WidgetTarget['family'];
  securityMode: SecurityMode;
  generationPreference: GenerationPreference;
};

export type UpdateWidgetTargetInput = Partial<
  Pick<WidgetTarget, 'family' | 'securityMode' | 'generationPreference' | 'displayName'>
>;

function widgetTargetsUrl(serverUrl: string, publicUserId: string) {
  return `${serverUrl.replace(/\/$/, '')}/v1/users/${publicUserId}/widgets`;
}

function userUrl(serverUrl: string, publicUserId: string) {
  return `${serverUrl.replace(/\/$/, '')}/v1/users/${publicUserId}`;
}

function widgetTargetUrl(serverUrl: string, publicUserId: string, widgetId: string) {
  return `${widgetTargetsUrl(serverUrl, publicUserId)}/${widgetId}`;
}

async function parseError(response: Response, fallback: string) {
  const details = await response.json().catch(() => null);
  if (details && typeof details.error === 'string') {
    return details.error;
  }
  return fallback;
}

function authHeaders(authToken: string) {
  return { authorization: `Bearer ${authToken}` };
}

export async function listWidgetTargets({
  serverUrl,
  publicUserId,
  authToken,
  fetcher = fetch
}: WidgetApiCredentials) {
  const response = await fetcher(widgetTargetsUrl(serverUrl, publicUserId), {
    headers: authHeaders(authToken)
  });

  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not load your widgets.'));
  }

  const data = (await response.json()) as WidgetListResponse;
  return data.widgets;
}

export async function createWidgetTarget({
  serverUrl,
  publicUserId,
  authToken,
  input,
  fetcher = fetch
}: WidgetApiCredentials & { input: CreateWidgetTargetInput }) {
  const response = await fetcher(widgetTargetsUrl(serverUrl, publicUserId), {
    method: 'POST',
    headers: {
      ...authHeaders(authToken),
      'content-type': 'application/json'
    },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not create widget.'));
  }

  return (await response.json()) as { widget: WidgetTarget };
}

export async function updateWidgetTarget({
  serverUrl,
  publicUserId,
  authToken,
  widgetId,
  updates,
  fetcher = fetch
}: WidgetApiCredentials & { widgetId: string; updates: UpdateWidgetTargetInput }) {
  const response = await fetcher(widgetTargetUrl(serverUrl, publicUserId, widgetId), {
    method: 'PATCH',
    headers: {
      ...authHeaders(authToken),
      'content-type': 'application/json'
    },
    body: JSON.stringify(updates)
  });

  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not update widget.'));
  }

  return (await response.json()) as { widget: WidgetTarget };
}

export async function archiveWidgetTarget({
  serverUrl,
  publicUserId,
  authToken,
  widgetId,
  fetcher = fetch
}: WidgetApiCredentials & { widgetId: string }) {
  const response = await fetcher(widgetTargetUrl(serverUrl, publicUserId, widgetId), {
    method: 'DELETE',
    headers: authHeaders(authToken)
  });

  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not delete widget.'));
  }

  return response.json().catch(() => ({ ok: true })) as Promise<{ ok: boolean }>;
}

export async function deleteUserData({
  serverUrl,
  publicUserId,
  authToken,
  fetcher = fetch
}: WidgetApiCredentials) {
  const response = await fetcher(userUrl(serverUrl, publicUserId), {
    method: 'DELETE',
    headers: authHeaders(authToken)
  });

  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not delete account data.'));
  }

  return response.json().catch(() => ({ ok: true })) as Promise<{
    ok: boolean;
    publicUserId?: string;
    deletion?: {
      deletedUsers: number;
      deletedWidgets: number;
      deletedImages: number;
    };
  }>;
}
