import { Image, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  padding,
  widgetURL
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

// A small, self-contained tile whose only job is to refresh the home screen.
// Tapping it opens the app, which re-pulls the latest images and reloads every
// PulseCore widget — a user-initiated refresh that bypasses iOS's timeline budget.
function PulseCoreReloadWidget() {
  'widget';

  return (
    <VStack
      spacing={10}
      modifiers={[
        frame({ maxWidth: Infinity, maxHeight: Infinity }),
        containerBackground('#0b0f20', 'widget'),
        padding({ all: 20 }),
        widgetURL('pulsecore://refresh')
      ]}
    >
      <Image systemName="arrow.clockwise" size={34} color="#a99bf0" />
      <Text modifiers={[font({ size: 15, weight: 'semibold' })]}>Refresh widgets</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#8a8f9c')]}>Tap to update now</Text>
    </VStack>
  );
}

export default createWidget('PulseCoreReloadWidget', PulseCoreReloadWidget);
