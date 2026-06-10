import PulseCoreReloadWidget from '../widgets/reload-widget';
import PulseCoreWidget from '../widgets/pulsecore-widget';

const hourMs = 60 * 60 * 1000;
const hoursAhead = 24;

// Legacy shape kept only for status/messaging helpers that still reference
// the old default slots. The native widget no longer uses it.
export type WidgetUrlMap = {
  greeting: { small: string; medium: string; large: string };
  'for-you': { small: string; medium: string; large: string };
};

export type PulseCoreWidgetSnapshot = {
  // file:// directory in the shared App Group container holding `<widgetId>.png`.
  dir: string;
};

export function scheduleHourlyWidgetRefresh(dir: string) {
  const now = Date.now();

  PulseCoreWidget.updateTimeline(
    Array.from({ length: hoursAhead }, (_, index) => ({
      date: new Date(now + index * hourMs),
      props: { dir }
    }))
  );
}

export function refreshWidgetsNow(dir: string) {
  PulseCoreWidget.updateSnapshot({ dir });
  PulseCoreWidget.reload();
  // The Reload widget renders static content; give it an entry so it shows.
  PulseCoreReloadWidget.updateSnapshot({});
  PulseCoreReloadWidget.reload();
}
