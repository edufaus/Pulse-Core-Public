import { Pressable, StyleSheet, Text, View } from 'react-native';

const howItWorks = [
  {
    step: '1',
    name: 'Create a widget',
    description: 'Name it anything — fitness, daily-brief, sleep. Choose a size.'
  },
  {
    step: '2',
    name: 'Add it to your home screen',
    description: 'Drop a PulseCore widget, then pick which one it shows.'
  },
  {
    step: '3',
    name: 'Your agent designs it',
    description: 'Paste one message. It asks what you want, then keeps it fresh.'
  }
] as const;

// Shown to signed-out users BEFORE the sign-in screen: explains the app, then
// hands off to Clerk sign-in.
export function OnboardingIntro({ onContinue }: { onContinue: () => void }) {
  return (
    <View style={styles.shell}>
      <View style={styles.body}>
        <Text style={styles.brand}>PulseCore</Text>
        <Text style={styles.eyebrow}>PulseCore</Text>
        <Text style={styles.heading}>Home screen widgets, designed by your agent</Text>
        <Text style={styles.lead}>
          Create a widget, tell your AI what you want, and it keeps your iPhone home screen fresh.
        </Text>

        <View style={styles.steps}>
          {howItWorks.map((item) => (
            <View key={item.step} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.step}</Text>
                </View>
                <Text style={styles.cardTitle}>{item.name}</Text>
              </View>
              <Text style={styles.cardBody}>{item.description}</Text>
            </View>
          ))}
        </View>
      </View>

      <Pressable onPress={onContinue} style={styles.primaryButton}>
        <Text style={styles.primaryButtonText}>Get started</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, paddingHorizontal: 24, paddingBottom: 28, backgroundColor: '#f7f6f2' },
  body: { flex: 1, justifyContent: 'center', gap: 12 },
  brand: { color: '#1a1a1e', fontSize: 18, fontWeight: '800' },
  eyebrow: {
    color: '#a99bf0',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 8
  },
  heading: { color: '#1a1a1e', fontSize: 32, fontWeight: '800', lineHeight: 38 },
  lead: { color: '#5f5c57', fontSize: 17, lineHeight: 26, marginBottom: 8 },
  steps: { gap: 12 },
  card: {
    backgroundColor: '#ffffff',
    borderColor: '#ece8e0',
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 8
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#1a1a1e',
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeText: { color: '#f7f6f2', fontSize: 15, fontWeight: '800' },
  cardTitle: { color: '#1a1a1e', fontSize: 18, fontWeight: '700' },
  cardBody: { color: '#5f5c57', fontSize: 15, lineHeight: 22 },
  primaryButton: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: '#1a1a1e',
    alignItems: 'center',
    justifyContent: 'center'
  },
  primaryButtonText: { color: '#f7f6f2', fontSize: 17, fontWeight: '800' }
});
