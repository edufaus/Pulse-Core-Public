import {
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native';

import { onboardingSteps, type AppStep } from '../lib/onboarding-flow';
import { tokenPreview } from '../lib/registration-session';
import type { RegisterResponse } from '../lib/widget-targets';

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

type OnboardingFlowProps = {
  step: AppStep;
  stepIndex: number;
  serverUrl: string;
  registration: RegisterResponse | null;
  setupPrompt: string;
  oneTimePrompt: string;
  error: string | null;
  isDiscovering: boolean;
  isRegistering: boolean;
  isRefreshing: boolean;
  isRefreshingCredentials: boolean;
  copiedSetup: boolean;
  copiedOneTime: boolean;
  onCopySetupPrompt: () => void;
  onCopyOneTimePrompt: () => void;
  onRefreshCredentials: () => void;
  onRefreshWidgets: () => void;
  onRegisterDevice: () => void;
  onNext: () => void;
  onBack: () => void;
};

export function OnboardingFlow({
  step,
  stepIndex,
  serverUrl,
  registration,
  setupPrompt,
  oneTimePrompt,
  error,
  isDiscovering,
  isRegistering,
  isRefreshing,
  isRefreshingCredentials,
  copiedSetup,
  copiedOneTime,
  onCopySetupPrompt,
  onCopyOneTimePrompt,
  onRefreshCredentials,
  onRefreshWidgets,
  onRegisterDevice,
  onNext,
  onBack
}: OnboardingFlowProps) {
  return (
    <View style={styles.shell}>
      <View style={styles.header}>
        <Text style={styles.brand}>PulseCore</Text>
        {step !== 'intro' ? (
          <View style={styles.progress}>
            {onboardingSteps.slice(1).map((s, i) => (
              <View
                key={s}
                style={[styles.progressDot, i <= stepIndex - 1 && styles.progressDotActive]}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        {step === 'intro' ? <IntroStep error={error} /> : null}
        {step === 'agent' ? (
          <AgentStep
            registration={registration}
            serverUrl={serverUrl}
            setupPrompt={setupPrompt}
            oneTimePrompt={oneTimePrompt}
            copiedSetup={copiedSetup}
            copiedOneTime={copiedOneTime}
            isRefreshingCredentials={isRefreshingCredentials}
            onCopySetupPrompt={onCopySetupPrompt}
            onCopyOneTimePrompt={onCopyOneTimePrompt}
            onRefreshCredentials={onRefreshCredentials}
          />
        ) : null}
        {step === 'widgets' ? (
          <WidgetsStep
            error={error}
            isRefreshing={isRefreshing}
            onRefreshWidgets={onRefreshWidgets}
          />
        ) : null}
      </View>

      <View style={styles.footer}>
        {step !== 'intro' ? (
          <Pressable onPress={onBack} style={styles.ghostButton}>
            <Text style={styles.ghostButtonText}>Back</Text>
          </Pressable>
        ) : (
          <View style={styles.footerSpacer} />
        )}

        {step === 'intro' ? (
          <Pressable
            disabled={isRegistering || isDiscovering}
            onPress={onRegisterDevice}
            style={[
              styles.primaryButton,
              (isRegistering || isDiscovering) && styles.buttonDisabled
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {isRegistering || isDiscovering ? 'Preparing...' : 'Continue'}
            </Text>
          </Pressable>
        ) : null}

        {step === 'agent' ? (
          <Pressable onPress={onNext} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Next</Text>
          </Pressable>
        ) : null}

        {step === 'widgets' ? <View style={styles.footerSpacer} /> : null}
      </View>
    </View>
  );
}

function IntroStep({ error }: { error: string | null }) {
  return (
    <>
      <Text style={styles.eyebrow}>PulseCore</Text>
      <Text style={styles.heading}>Home screen widgets, designed by your agent</Text>
      <Text style={styles.lead}>
        Sign in, create a widget, tell your AI what you want, and it keeps your iPhone home
        screen fresh.
      </Text>

      <View style={styles.widgetList}>
        {howItWorks.map((item) => (
          <View key={item.step} style={styles.widgetCard}>
            <View style={styles.stepRow}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>{item.step}</Text>
              </View>
              <Text style={styles.widgetName}>{item.name}</Text>
            </View>
            <Text style={styles.widgetDesc}>{item.description}</Text>
          </View>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </>
  );
}

function AgentStep({
  registration,
  serverUrl,
  setupPrompt,
  oneTimePrompt,
  copiedSetup,
  copiedOneTime,
  isRefreshingCredentials,
  onCopySetupPrompt,
  onCopyOneTimePrompt,
  onRefreshCredentials
}: Pick<
  OnboardingFlowProps,
  | 'registration'
  | 'serverUrl'
  | 'setupPrompt'
  | 'oneTimePrompt'
  | 'copiedSetup'
  | 'copiedOneTime'
  | 'isRefreshingCredentials'
  | 'onCopySetupPrompt'
  | 'onCopyOneTimePrompt'
  | 'onRefreshCredentials'
>) {
  return (
    <>
      <Text style={styles.heading}>Connect your agent</Text>
      <Text style={styles.lead}>
        Paste into Cursor, Claude, or your agent. Both messages use the hosted Railway server.
        Pick setup for future updates, or one-time test for a single upload.
      </Text>

      {registration?.publicUserId ? (
        <Text style={styles.idHint}>
          Phone ID: {registration.publicUserId}
          {'\n'}
          Server: {serverUrl}
          {'\n'}
          Token: {tokenPreview(registration.writeToken)}
          {'\n'}
          Your agent must use this exact ID, token, and server.
        </Text>
      ) : null}

      <View style={styles.copyStack}>
        <Pressable
          disabled={!setupPrompt}
          onPress={onCopySetupPrompt}
          style={[styles.primaryButton, !setupPrompt && styles.buttonDisabled]}
        >
          <Text style={styles.primaryButtonText}>
            {copiedSetup ? 'Copied!' : 'Copy setup message'}
          </Text>
        </Pressable>
        <Text style={styles.copyHint}>Saves the skill, credentials, and ongoing widget updates.</Text>

        <Pressable
          disabled={!oneTimePrompt}
          onPress={onCopyOneTimePrompt}
          style={[styles.secondaryButton, !oneTimePrompt && styles.buttonDisabled]}
        >
          <Text style={styles.secondaryButtonText}>
            {copiedOneTime ? 'Copied!' : 'Copy one-time test'}
          </Text>
        </Pressable>
        <Text style={styles.copyHint}>
          One upload only. Tells the agent not to save the skill, tokens, or anything to memory.
        </Text>

        <Pressable
          disabled={!registration || isRefreshingCredentials}
          onPress={onRefreshCredentials}
          style={[
            styles.secondaryButton,
            (!registration || isRefreshingCredentials) && styles.buttonDisabled
          ]}
        >
          <Text style={styles.secondaryButtonText}>
            {isRefreshingCredentials ? 'Rotating...' : 'Rotate credentials'}
          </Text>
        </Pressable>
        <Text style={styles.copyHint}>
          Use this if an agent gets 401. Then copy a new setup or one-time message.
        </Text>
      </View>
    </>
  );
}

function WidgetsStep({
  error,
  isRefreshing,
  onRefreshWidgets
}: Pick<OnboardingFlowProps, 'error' | 'isRefreshing' | 'onRefreshWidgets'>) {
  return (
    <>
      <Text style={styles.heading}>Add widgets to your home screen</Text>
      <View style={styles.instructionList}>
        <Text style={styles.instruction}>1. Long-press your home screen, tap the + button</Text>
        <Text style={styles.instruction}>2. Search for PulseCore, add any size</Text>
        <Text style={styles.instruction}>3. Long-press the widget → Edit Widget</Text>
        <Text style={styles.instruction}>4. Type the Widget ID you created (e.g. daily-brief)</Text>
      </View>
      <Text style={styles.lead}>
        Tap a widget any time to refresh it now — or add the “Refresh PulseCore” widget. They also
        update on their own.
      </Text>

      <Pressable
        disabled={isRefreshing}
        onPress={onRefreshWidgets}
        style={[styles.secondaryButton, isRefreshing && styles.buttonDisabled]}
      >
        <Text style={styles.secondaryButtonText}>
          {isRefreshing ? 'Refreshing...' : 'Refresh widgets'}
        </Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 16
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
    marginBottom: 8
  },
  brand: {
    color: '#1a1a1e',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0
  },
  progress: {
    flexDirection: 'row',
    gap: 6
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#e0dbd2'
  },
  progressDotActive: {
    backgroundColor: '#c45c4a'
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: 20
  },
  eyebrow: {
    color: '#a99bf0',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 2
  },
  heading: {
    color: '#1a1a1e',
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 36
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#15161c',
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepBadgeText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800'
  },
  lead: {
    color: '#5f5c57',
    fontSize: 17,
    lineHeight: 26
  },
  widgetList: {
    gap: 12,
    marginTop: 4
  },
  widgetCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    gap: 6,
    borderWidth: 1,
    borderColor: '#ebe6dd'
  },
  widgetSize: {
    color: '#9a9690',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  widgetName: {
    color: '#1a1a1e',
    fontSize: 18,
    fontWeight: '800'
  },
  widgetDesc: {
    color: '#5f5c57',
    fontSize: 15,
    lineHeight: 22
  },
  copyStack: {
    gap: 10
  },
  copyHint: {
    color: '#9a9690',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 6
  },
  idHint: {
    color: '#6b6862',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
    fontFamily: 'Menlo'
  },
  instructionList: {
    gap: 10
  },
  instruction: {
    color: '#1a1a1e',
    fontSize: 17,
    lineHeight: 24
  },
  error: {
    color: '#b42318',
    fontSize: 14,
    lineHeight: 20
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 8
  },
  footerSpacer: {
    width: 72
  },
  primaryButton: {
    minHeight: 52,
    flex: 1,
    alignSelf: 'stretch',
    paddingHorizontal: 24,
    borderRadius: 14,
    backgroundColor: '#1a1a1e',
    alignItems: 'center',
    justifyContent: 'center'
  },
  secondaryButton: {
    minHeight: 52,
    alignSelf: 'stretch',
    paddingHorizontal: 24,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    borderColor: '#e0dbd2',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ghostButton: {
    minHeight: 52,
    minWidth: 72,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonDisabled: {
    opacity: 0.5
  },
  primaryButtonText: {
    color: '#f7f6f2',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center'
  },
  secondaryButtonText: {
    color: '#1a1a1e',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center'
  },
  ghostButtonText: {
    color: '#7a7670',
    fontSize: 16,
    fontWeight: '600'
  }
});
