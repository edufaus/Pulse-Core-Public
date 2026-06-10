import {
  dynamicWidgetImageUrl,
  type RegisterResponse,
  type WidgetTarget
} from './widget-targets';

type CachePublicImages = (args: {
  targets: Array<{
    publicUserId: string;
    widgetId: string;
    family: WidgetTarget['family'];
    imageUrl: string;
    securityMode: WidgetTarget['securityMode'];
  }>;
}) => Promise<string | null>;

async function cachePublicImagesToSharedContainer(args: Parameters<CachePublicImages>[0]) {
  const { cachePublicWidgetImagesToSharedContainer } = await import('./widget-files');
  return cachePublicWidgetImagesToSharedContainer(args);
}

function scheduleHourlyRefresh(dir: string) {
  void import('./widget-sync').then(({ scheduleHourlyWidgetRefresh }) =>
    scheduleHourlyWidgetRefresh(dir)
  );
}

function refreshNow(dir: string) {
  void import('./widget-sync').then(({ refreshWidgetsNow }) => refreshWidgetsNow(dir));
}

export async function refreshNativeWidgetsFromTargets({
  serverUrl,
  registration,
  targets,
  cachePublicImages = cachePublicImagesToSharedContainer,
  scheduleHourlyRefresh: scheduleRefresh = scheduleHourlyRefresh,
  refreshNow: reloadWidgets = refreshNow
}: {
  serverUrl: string;
  registration: RegisterResponse | null;
  targets: WidgetTarget[];
  cachePublicImages?: CachePublicImages;
  scheduleHourlyRefresh?: (dir: string) => void;
  refreshNow?: (dir: string) => void;
}): Promise<string | null> {
  if (!registration?.publicUserId) {
    return null;
  }

  const targetInputs = targets.map((target) => ({
    publicUserId: registration.publicUserId,
    widgetId: target.widgetId,
    family: target.family,
    securityMode: target.securityMode,
    imageUrl: dynamicWidgetImageUrl(serverUrl, registration.publicUserId, target.widgetId)
  }));

  const dir = await cachePublicImages({ targets: targetInputs });
  if (dir) {
    // This is the exact `dir` prop the native widget receives. The widget then
    // loads `dir + <typed widget id> + '.png'`. Log it so we can compare against
    // the paths the cache step actually wrote to.
    console.log(
      `[pulsecore][refresh] dir prop sent to widget=${dir} expecting: ${targetInputs
        .map((t) => `${dir}${t.widgetId}.png`)
        .join(', ')}`
    );
    scheduleRefresh(dir);
    reloadWidgets(dir);
  } else {
    console.warn('[pulsecore][refresh] cache returned no dir; widgets not reloaded');
  }
  return dir;
}
