import type { WidgetUrlMap } from './widget-sync';

export type WidgetSlotStatus = {
  glance: boolean;
  briefing: boolean;
};

type UploadStatusResponse = {
  publicUserId: string;
  uploads: WidgetSlotStatus;
};

type UserUrlsResponse = {
  urls: WidgetUrlMap;
};

export async function fetchFreshWidgetUrls(serverUrl: string, publicUserId: string) {
  const response = await fetch(`${serverUrl}/v1/users/${publicUserId}`);
  if (!response.ok) {
    throw new Error('Could not load widget URLs for this phone.');
  }

  const data = (await response.json()) as UserUrlsResponse;
  return data.urls;
}

export async function checkWidgetUploadStatus(
  serverUrl: string,
  publicUserId: string
): Promise<WidgetSlotStatus> {
  try {
    const response = await fetch(`${serverUrl}/v1/users/${publicUserId}/status`);
    if (!response.ok) {
      return { glance: false, briefing: false };
    }

    const data = (await response.json()) as UploadStatusResponse;
    return data.uploads;
  } catch {
    return { glance: false, briefing: false };
  }
}

export function missingUploadMessage(status: WidgetSlotStatus, publicUserId: string) {
  const missing: string[] = [];
  if (!status.glance) {
    missing.push('Glance');
  }
  if (!status.briefing) {
    missing.push('Briefing');
  }

  if (missing.length === 0) {
    return null;
  }

  const base = `No uploads for phone ID ${publicUserId}.`;

  if (missing.length === 2) {
    return `${base} Your agent may have uploaded to a different ID. Re-copy the prompt and try again.`;
  }

  return `${base} ${missing.join(' and ')} missing. Re-copy the agent prompt for this exact ID.`;
}
