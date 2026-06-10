import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  SafeAreaView,
  StyleSheet,
  Text,
  View
} from 'react-native';

import { buildAgentPrompt, buildOneTimeAgentPrompt } from '@pulsecore/agent-skill/prompts';

import { DashboardScreen } from './components/DashboardScreen';
import { OnboardingFlow } from './components/OnboardingFlow';
import { normalizePromptUrls } from './lib/prompt-urls';
import {
  nextOnboardingStep,
  onboardingStepIndex,
  previousOnboardingStep,
  type AppStep
} from './lib/onboarding-flow';
import {
  applyOneTimePromptCopied,
  applySetupPromptCopied,
  applyWidgetPromptCopied,
  type PromptCopyState
} from './lib/prompt-copy-state';
import {
  loadSavedRegistrationFromStorage,
  normalizeServerUrl,
  refreshAndSaveRegistration,
  registrationStorageKey,
  resumeSavedRegistrationFromStorage,
  shouldUseHostedServer,
  type SavedRegistration
} from './lib/registration-session';
import {
  DEFAULT_PUBLIC_SERVER_URL,
  discoverServerUrl,
  getDefaultServerUrl
} from './lib/server-url';
import { getOrCreateWidgetRootKey, widgetEncryptionKeyId, widgetRootKeyStorageKey } from './lib/widget-keys';
import {
  createWidgetInputFromDraft,
  defaultWidgetDraft,
  resetWidgetDraft
} from './lib/widget-draft';
import { refreshWidgetsNow } from './lib/widget-sync';
import { refreshNativeWidgetsFromTargets } from './lib/widget-native-refresh';
import {
  archiveWidgetTarget,
  createWidgetTarget as createWidgetTargetRequest,
  deleteUserData,
  listWidgetTargets,
  updateWidgetTarget as updateWidgetTargetRequest
} from './lib/widget-target-api';
import {
  buildWidgetScopedPrompt,
  type RegisterResponse,
  type WidgetTarget
} from './lib/widget-targets';

const initialPromptCopyState: PromptCopyState = {
  copiedSetup: false,
  copiedOneTime: false,
  copiedWidgetId: null
};

async function loadSavedRegistration() {
  return resumeSavedRegistrationFromStorage(SecureStore);
}

export default function App({
  clerkEmail = null,
  onSignOut,
  getToken
}: {
  clerkEmail?: string | null;
  onSignOut?: () => void;
  getToken?: () => Promise<string | null>;
} = {}) {
  const [step, setStep] = useState<AppStep>('intro');
  const [serverUrl, setServerUrl] = useState(getDefaultServerUrl());
  const [registration, setRegistration] = useState<RegisterResponse | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRefreshingCredentials, setIsRefreshingCredentials] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(true);
  const [isLoadingWidgets, setIsLoadingWidgets] = useState(false);
  const [isCreatingWidget, setIsCreatingWidget] = useState(false);
  const [updatingWidgetId, setUpdatingWidgetId] = useState<string | null>(null);
  const [promptCopyState, setPromptCopyState] = useState<PromptCopyState>(initialPromptCopyState);
  const [showCreateWidget, setShowCreateWidget] = useState(false);
  const [widgetTargets, setWidgetTargets] = useState<WidgetTarget[]>([]);
  const [deviceKeyId, setDeviceKeyId] = useState<string | null>(null);
  const [deviceEncryptionKey, setDeviceEncryptionKey] = useState<string | null>(null);
  const [widgetDraft, setWidgetDraft] = useState(defaultWidgetDraft);
  const [error, setError] = useState<string | null>(null);

  const stepIndex = onboardingStepIndex(step);

  const setupPrompt = useMemo(() => {
    if (!registration?.publicUserId || !registration.writeToken) {
      return '';
    }

    return normalizePromptUrls(
      buildAgentPrompt(serverUrl, registration.publicUserId, registration.writeToken),
      serverUrl
    );
  }, [registration, serverUrl]);

  const oneTimePrompt = useMemo(() => {
    if (!registration?.publicUserId || !registration.writeToken) {
      return '';
    }

    return normalizePromptUrls(
      buildOneTimeAgentPrompt(serverUrl, registration.publicUserId, registration.writeToken),
      serverUrl
    );
  }, [registration, serverUrl]);

  useEffect(() => {
    let cancelled = false;

    async function connect() {
      setIsDiscovering(true);
      try {
        const saved = await loadSavedRegistration();
        const discovered = shouldUseHostedServer(saved?.serverUrl)
          ? DEFAULT_PUBLIC_SERVER_URL
          : (saved?.serverUrl ?? (await discoverServerUrl()));
        const base = normalizeServerUrl(discovered);

        if (cancelled) {
          return;
        }

        setServerUrl(base);
        if (saved) {
          setRegistration(saved);
          await prepareDeviceKey(saved.publicUserId);
          setStep('dashboard');
          await loadWidgetTargets(base, saved);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load saved credentials.');
        }
      } finally {
        if (!cancelled) {
          setIsDiscovering(false);
        }
      }
    }

    void connect();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void refreshNativeWidgetsFromTargets({ serverUrl, registration, targets: widgetTargets });
  }, [registration, serverUrl, widgetTargets]);

  // Tapping any widget opens the app via the `pulsecore://` scheme. Whenever the
  // app becomes active, re-pull the latest images and reload widgets so a tap is
  // an instant, user-initiated refresh that bypasses iOS's timeline budget.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && registration?.publicUserId) {
        void loadWidgetTargets();
      }
    });
    return () => subscription.remove();
  }, [registration, serverUrl]);

  // When signed in with Clerk, load or create the user's PulseCore account from
  // the verified session. There is no separate link-by-email step.
  const autoRegisteredRef = useRef(false);
  useEffect(() => {
    if (
      getToken &&
      !registration &&
      !isDiscovering &&
      !isRegistering &&
      !autoRegisteredRef.current
    ) {
      autoRegisteredRef.current = true;
      void registerDevice();
    }
  }, [getToken, registration, isDiscovering, isRegistering]);

  // Bearer used for all app user/data API calls. Agents use the separate write
  // token in copied prompts; the app itself uses Clerk.
  async function authBearer(current = registration): Promise<string> {
    const token = getToken ? await getToken() : null;
    if (token) {
      return token;
    }
    // If the Clerk token is momentarily unavailable (e.g. mid-refresh), fall back
    // to the owner's write token so data calls don't spuriously fail.
    if (current?.writeToken) {
      return current.writeToken;
    }
    throw new Error('Sign in required.');
  }

  async function refreshRegistrationFromServer(
    current: SavedRegistration | null,
    base: string,
    rotateWriteToken: boolean
  ) {
    const clerkToken = await authBearer(current);
    const result = await refreshAndSaveRegistration({
      storage: SecureStore,
      baseUrl: base,
      clerkToken,
      email: clerkEmail ?? undefined,
      current,
      rotateWriteToken
    });

    setRegistration(result.registration);
    setServerUrl(base);
    return result.registration;
  }

  async function prepareDeviceKey(publicUserId: string) {
    setDeviceEncryptionKey(await getOrCreateWidgetRootKey(publicUserId));
    setDeviceKeyId(await widgetEncryptionKeyId(publicUserId));
  }

  async function loadWidgetTargets(base = serverUrl, current = registration) {
    if (!current?.publicUserId) {
      return;
    }

    setIsLoadingWidgets(true);
    try {
      const widgets = await listWidgetTargets({
        serverUrl: base,
        publicUserId: current.publicUserId,
        authToken: await authBearer(current)
      });
      setWidgetTargets(widgets);
      await refreshNativeWidgetsFromTargets({
        serverUrl: base,
        registration: current,
        targets: widgets
      });
    } finally {
      setIsLoadingWidgets(false);
    }
  }

  async function createWidgetTarget() {
    if (!registration?.publicUserId) {
      setError('Sign in first.');
      return;
    }

    const input = createWidgetInputFromDraft(widgetDraft);
    if (!input.displayName) {
      setError('Name the widget first.');
      return;
    }

    setIsCreatingWidget(true);
    setError(null);

    try {
      await createWidgetTargetRequest({
        serverUrl,
        publicUserId: registration.publicUserId,
        authToken: await authBearer(registration),
        input
      });

      setShowCreateWidget(false);
      setWidgetDraft((current) => resetWidgetDraft(current));
      await loadWidgetTargets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create widget.');
    } finally {
      setIsCreatingWidget(false);
    }
  }

  async function deleteWidgetTarget(widgetId: string) {
    if (!registration?.publicUserId) {
      return;
    }

    setError(null);
    try {
      await archiveWidgetTarget({
        serverUrl,
        publicUserId: registration.publicUserId,
        authToken: await authBearer(registration),
        widgetId
      });

      setWidgetTargets((current) => current.filter((widget) => widget.widgetId !== widgetId));
      const remaining = widgetTargets.filter((widget) => widget.widgetId !== widgetId);
      await refreshNativeWidgetsFromTargets({ serverUrl, registration, targets: remaining });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete widget.');
    }
  }

  async function updateWidgetTarget(
    widgetId: string,
    updates: Partial<
      Pick<WidgetTarget, 'family' | 'securityMode' | 'generationPreference' | 'displayName'>
    >
  ) {
    if (!registration?.publicUserId) {
      return;
    }

    setUpdatingWidgetId(widgetId);
    setError(null);

    try {
      await updateWidgetTargetRequest({
        serverUrl,
        publicUserId: registration.publicUserId,
        authToken: await authBearer(registration),
        widgetId,
        updates
      });

      const nextTargets = widgetTargets.map((widget) =>
        widget.widgetId === widgetId
          ? { ...widget, ...updates, updatedAt: Date.now() }
          : widget
      );
      setWidgetTargets(nextTargets);
      await refreshNativeWidgetsFromTargets({ serverUrl, registration, targets: nextTargets });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update widget.');
    } finally {
      setUpdatingWidgetId(null);
    }
  }

  async function registerDevice() {
    setIsRegistering(true);
    setError(null);

    try {
      const base = normalizeServerUrl(serverUrl);
      // If this device has no write token yet (e.g. a returning user signing in
      // on a fresh install), mint one now so the agent prompt works immediately
      // without the user having to tap "Rotate credentials".
      const needsWriteToken = !registration?.writeToken;
      const data = await refreshRegistrationFromServer(registration, base, needsWriteToken);
      await prepareDeviceKey(data.publicUserId);
      await loadWidgetTargets(base, data);
      setStep('dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setIsRegistering(false);
    }
  }

  async function refreshCredentials() {
    setIsRefreshingCredentials(true);
    setError(null);

    try {
      const base = normalizeServerUrl(serverUrl);
      await refreshRegistrationFromServer(registration, base, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh credentials.');
    } finally {
      setIsRefreshingCredentials(false);
    }
  }

  async function deleteAccountData() {
    if (!registration?.publicUserId) {
      setError('Sign in first.');
      return;
    }

    setIsDeletingAccount(true);
    setError(null);

    try {
      const publicUserId = registration.publicUserId;
      await deleteUserData({
        serverUrl,
        publicUserId,
        authToken: await authBearer(registration)
      });
      await SecureStore.deleteItemAsync(registrationStorageKey);
      await SecureStore.deleteItemAsync(widgetRootKeyStorageKey(publicUserId));

      setRegistration(null);
      setWidgetTargets([]);
      setDeviceKeyId(null);
      setDeviceEncryptionKey(null);
      setPromptCopyState(initialPromptCopyState);
      setWidgetDraft(defaultWidgetDraft);
      setShowCreateWidget(false);
      refreshWidgetsNow('');
      setStep('intro');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete account data.');
    } finally {
      setIsDeletingAccount(false);
    }
  }

  function confirmDeleteAccountData() {
    Alert.alert(
      'Delete account data?',
      'This removes your hosted widget records, stored widget images, saved credentials, and local encrypted-widget key for this phone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void deleteAccountData()
        }
      ]
    );
  }

  async function copySetupPrompt() {
    if (!setupPrompt) {
      return;
    }
    await Clipboard.setStringAsync(setupPrompt);
    setPromptCopyState((current) => applySetupPromptCopied(current));
    setTimeout(
      () => setPromptCopyState((current) => ({ ...current, copiedSetup: false })),
      2500
    );
  }

  async function copyOneTimePrompt() {
    if (!oneTimePrompt) {
      return;
    }
    await Clipboard.setStringAsync(oneTimePrompt);
    setPromptCopyState((current) => applyOneTimePromptCopied(current));
    setTimeout(
      () => setPromptCopyState((current) => ({ ...current, copiedOneTime: false })),
      2500
    );
  }

  async function writeWidgetPromptToClipboard(widget: WidgetTarget, includeSetup: boolean) {
    const scoped = buildWidgetScopedPrompt({
      serverUrl,
      registration,
      widget,
      deviceKeyId,
      deviceEncryptionKey
    });
    if (!scoped) {
      return;
    }

    const prompt = includeSetup && setupPrompt ? `${setupPrompt}\n\n---\n\n${scoped}` : scoped;
    await Clipboard.setStringAsync(prompt);
    setPromptCopyState((current) => applyWidgetPromptCopied(current, widget.widgetId));
    setTimeout(
      () => setPromptCopyState((current) => ({ ...current, copiedWidgetId: null })),
      2500
    );
  }

  function copyWidgetPrompt(widget: WidgetTarget) {
    if (!registration?.publicUserId || !registration.writeToken) {
      return;
    }

    Alert.alert(
      `Copy prompt for ${widget.displayName}`,
      'Add full setup instructions (use this the first time you connect an agent), or just the command to update this one widget?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Widget only',
          onPress: () => void writeWidgetPromptToClipboard(widget, false)
        },
        {
          text: 'Setup + widget',
          onPress: () => void writeWidgetPromptToClipboard(widget, true)
        }
      ]
    );
  }

  async function refreshWidgets() {
    if (!registration?.publicUserId) {
      setError('Sign in first.');
      return;
    }

    setIsRefreshing(true);
    setError(null);

    try {
      // Re-list the user's dynamic widget targets, then re-download and cache each
      // target's latest image and reload the native widgets. (The old Glance/Briefing
      // slot check does not apply to dynamic widgets and must not block this.)
      const widgets = await listWidgetTargets({
        serverUrl,
        publicUserId: registration.publicUserId,
        authToken: await authBearer()
      });
      setWidgetTargets(widgets);
      await refreshNativeWidgetsFromTargets({ serverUrl, registration, targets: widgets });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed.');
    } finally {
      setIsRefreshing(false);
    }
  }

  function goNext() {
    setStep(nextOnboardingStep(step));
  }

  function goBack() {
    setStep(previousOnboardingStep(step));
  }

  if (step === 'dashboard') {
    return (
      <SafeAreaView style={styles.screen}>
        <DashboardScreen
          serverUrl={serverUrl}
          registration={registration}
          deviceKeyId={deviceKeyId}
          widgetTargets={widgetTargets}
          isLoadingWidgets={isLoadingWidgets}
          isCreatingWidget={isCreatingWidget}
          isRefreshing={isRefreshing}
          isRefreshingCredentials={isRefreshingCredentials}
          isDeletingAccount={isDeletingAccount}
          showCreateWidget={showCreateWidget}
          copiedSetup={promptCopyState.copiedSetup}
          copiedWidgetId={promptCopyState.copiedWidgetId}
          updatingWidgetId={updatingWidgetId}
          newWidgetName={widgetDraft.name}
          newWidgetFamily={widgetDraft.family}
          newSecurityMode={widgetDraft.securityMode}
          newGenerationPreference={widgetDraft.generationPreference}
          error={error}
          onRefreshTargets={() => void loadWidgetTargets()}
          onShowCreateWidget={() => setShowCreateWidget(true)}
          onCloseCreateWidget={() => setShowCreateWidget(false)}
          onChangeNewWidgetName={(name) =>
            setWidgetDraft((current) => ({ ...current, name }))
          }
          onChangeNewWidgetFamily={(family) =>
            setWidgetDraft((current) => ({ ...current, family }))
          }
          onChangeNewSecurityMode={(securityMode) =>
            setWidgetDraft((current) => ({ ...current, securityMode }))
          }
          onChangeNewGenerationPreference={(generationPreference) =>
            setWidgetDraft((current) => ({ ...current, generationPreference }))
          }
          onCreateWidget={createWidgetTarget}
          onCopySetupPrompt={copySetupPrompt}
          onCopyWidgetPrompt={copyWidgetPrompt}
          onDeleteWidget={(widgetId) => void deleteWidgetTarget(widgetId)}
          onUpdateWidget={(widgetId, updates) => void updateWidgetTarget(widgetId, updates)}
          onRefreshWidgets={refreshWidgets}
          onRefreshCredentials={refreshCredentials}
          onDeleteAccount={confirmDeleteAccountData}
          onSignOut={onSignOut}
        />
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  // Signed-in users already saw the explainer (pre-sign-in) and authenticated.
  // Never show the marketing onboarding again — show a brief loading state while
  // the account/widgets finish loading, then the dashboard.
  if (getToken) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.loading}>
          <ActivityIndicator color="#a99bf0" />
          <Text style={styles.loadingText}>Setting up your widgets…</Text>
        </View>
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <OnboardingFlow
        step={step}
        stepIndex={stepIndex}
        serverUrl={serverUrl}
        registration={registration}
        setupPrompt={setupPrompt}
        oneTimePrompt={oneTimePrompt}
        error={error}
        isDiscovering={isDiscovering}
        isRegistering={isRegistering}
        isRefreshing={isRefreshing}
        isRefreshingCredentials={isRefreshingCredentials}
        copiedSetup={promptCopyState.copiedSetup}
        copiedOneTime={promptCopyState.copiedOneTime}
        onCopySetupPrompt={copySetupPrompt}
        onCopyOneTimePrompt={copyOneTimePrompt}
        onRefreshCredentials={refreshCredentials}
        onRefreshWidgets={refreshWidgets}
        onRegisterDevice={registerDevice}
        onNext={goNext}
        onBack={goBack}
      />
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f7f6f2'
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  loadingText: {
    color: '#7a7670',
    fontSize: 16
  }
});
