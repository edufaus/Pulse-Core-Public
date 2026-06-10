import { Image, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  padding,
  resizable,
  widgetURL
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

type PulseCoreWidgetProps = {
  // Absolute file:// directory in the shared App Group container where the app
  // caches one PNG per widget target, named `<widgetId>.png`.
  dir: string;
};

type PulseCoreWidgetConfig = {
  // The widget ID the user typed in iOS "Edit Widget".
  target: string;
};

function PulseCoreWidget(
  props: PulseCoreWidgetProps,
  environment: WidgetEnvironment<PulseCoreWidgetConfig>
) {
  'widget';

  // IMPORTANT: the 'widget' function runs in an isolated runtime. It can only
  // reference its own params and locally-declared values — NOT module-scope
  // constants. Referencing an outer const here throws "Can't find variable"
  // at render time and the widget shows a red error box. Inline literals only.
  const bg = '#0b0f20';

  // Normalize the typed Widget ID the same way the app normalizes IDs on
  // creation, so "Daily Brief", "daily_brief", "DAILY-BRIEF" all match.
  const raw = environment.configuration.target || '';
  const target = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  // Tapping the widget opens the app, which re-pulls fresh images and reloads
  // all widgets — a user-initiated refresh that bypasses iOS's timeline budget.
  const openUrl = 'pulsecore://refresh?w=' + target;

  if (!target) {
    return (
      <VStack
        spacing={6}
        modifiers={[
          frame({ maxWidth: Infinity, maxHeight: Infinity }),
          containerBackground(bg, 'widget'),
          padding({ all: 16 }),
          widgetURL('pulsecore://refresh')
        ]}
      >
        <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle('#a99bf0')]}>
          PulseCore
        </Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle('#e7e7ea')]}>
          Long-press → Edit Widget, then type a Widget ID.
        </Text>
      </VStack>
    );
  }

  const imageUrl = props.dir + target + '.png';

  return (
    <VStack
      spacing={0}
      modifiers={[
        frame({ maxWidth: Infinity, maxHeight: Infinity }),
        containerBackground(bg, 'widget'),
        widgetURL(openUrl)
      ]}
    >
      <Image
        uiImage={imageUrl}
        modifiers={[resizable(), frame({ maxWidth: Infinity, maxHeight: Infinity })]}
      />
    </VStack>
  );
}

export default createWidget<PulseCoreWidgetProps, PulseCoreWidgetConfig>(
  'PulseCoreWidget',
  PulseCoreWidget
);
