import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tokenPreview } from '../lib/registration-session';
import type { GenerationPreference, RegisterResponse, SecurityMode, WidgetTarget } from '../lib/widget-targets';
import { CreateWidgetForm } from './CreateWidgetForm';
import { DashboardTargetCard } from './DashboardTargetCard';
import type { WidgetFamily } from '@pulsecore/contracts/widgets';

type WidgetTargetUpdates = Partial<
  Pick<WidgetTarget, 'family' | 'securityMode' | 'generationPreference' | 'displayName'>
>;

type DashboardScreenProps = {
  serverUrl: string;
  registration: RegisterResponse | null;
  deviceKeyId: string | null;
  widgetTargets: WidgetTarget[];
  isLoadingWidgets: boolean;
  isCreatingWidget: boolean;
  isRefreshing: boolean;
  isRefreshingCredentials: boolean;
  isDeletingAccount: boolean;
  showCreateWidget: boolean;
  copiedSetup: boolean;
  copiedWidgetId: string | null;
  updatingWidgetId: string | null;
  newWidgetName: string;
  newWidgetFamily: WidgetFamily;
  newSecurityMode: SecurityMode;
  newGenerationPreference: GenerationPreference;
  error: string | null;
  onRefreshTargets: () => void;
  onShowCreateWidget: () => void;
  onCloseCreateWidget: () => void;
  onChangeNewWidgetName: (name: string) => void;
  onChangeNewWidgetFamily: (family: WidgetFamily) => void;
  onChangeNewSecurityMode: (mode: SecurityMode) => void;
  onChangeNewGenerationPreference: (preference: GenerationPreference) => void;
  onCreateWidget: () => void;
  onCopySetupPrompt: () => void;
  onCopyWidgetPrompt: (widget: WidgetTarget) => void;
  onDeleteWidget: (widgetId: string) => void;
  onUpdateWidget: (widgetId: string, updates: WidgetTargetUpdates) => void;
  onRefreshWidgets: () => void;
  onRefreshCredentials: () => void;
  onDeleteAccount: () => void;
  onSignOut?: () => void;
};

export function DashboardScreen({
  serverUrl,
  registration,
  deviceKeyId,
  widgetTargets,
  isLoadingWidgets,
  isCreatingWidget,
  isRefreshing,
  isRefreshingCredentials,
  isDeletingAccount,
  showCreateWidget,
  copiedSetup,
  copiedWidgetId,
  updatingWidgetId,
  newWidgetName,
  newWidgetFamily,
  newSecurityMode,
  newGenerationPreference,
  error,
  onRefreshTargets,
  onShowCreateWidget,
  onCloseCreateWidget,
  onChangeNewWidgetName,
  onChangeNewWidgetFamily,
  onChangeNewSecurityMode,
  onChangeNewGenerationPreference,
  onCreateWidget,
  onCopySetupPrompt,
  onCopyWidgetPrompt,
  onDeleteWidget,
  onUpdateWidget,
  onRefreshWidgets,
  onRefreshCredentials,
  onDeleteAccount,
  onSignOut
}: DashboardScreenProps) {
  return (
    <ScrollView contentContainerStyle={styles.dashboardShell}>
      <View style={styles.dashboardHeader}>
        <View>
          <Text style={styles.brand}>PulseCore</Text>
          <Text style={styles.dashboardTitle}>Widgets</Text>
        </View>
        <Pressable
          onPress={onRefreshTargets}
          disabled={isLoadingWidgets}
          style={[styles.iconButton, isLoadingWidgets && styles.buttonDisabled]}
        >
          <Text style={styles.iconButtonText}>{isLoadingWidgets ? '...' : 'R'}</Text>
        </Pressable>
      </View>

      <View style={styles.statusPanel}>
        <Text style={styles.statusLabel}>Account ID</Text>
        <Text style={styles.statusValue}>{registration?.publicUserId ?? 'Not connected'}</Text>
        <Text style={styles.statusMeta}>
          Token {tokenPreview(registration?.writeToken)} - {serverUrl}
        </Text>
        <Text style={styles.statusMeta}>Device key {deviceKeyId ?? 'Preparing...'}</Text>
      </View>

      <View style={styles.dashboardActions}>
        <Pressable onPress={onShowCreateWidget} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>New widget</Text>
        </Pressable>
        <Pressable onPress={onCopySetupPrompt} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>
            {copiedSetup ? 'Copied setup' : 'Copy setup'}
          </Text>
        </Pressable>
      </View>

      {showCreateWidget ? (
        <CreateWidgetForm
          name={newWidgetName}
          family={newWidgetFamily}
          securityMode={newSecurityMode}
          generationPreference={newGenerationPreference}
          isCreating={isCreatingWidget}
          onChangeName={onChangeNewWidgetName}
          onChangeFamily={onChangeNewWidgetFamily}
          onChangeSecurityMode={onChangeNewSecurityMode}
          onChangeGenerationPreference={onChangeNewGenerationPreference}
          onClose={onCloseCreateWidget}
          onSubmit={onCreateWidget}
        />
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Active targets</Text>
        <Text style={styles.sectionCount}>{widgetTargets.length}</Text>
      </View>

      {widgetTargets.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No widgets yet</Text>
          <Text style={styles.emptyText}>
            Create a target like fitness or daily-brief, then copy its prompt into your agent.
          </Text>
        </View>
      ) : (
        <View style={styles.targetList}>
          {widgetTargets.map((widget) => (
            <DashboardTargetCard
              key={widget.widgetId}
              widget={widget}
              copied={copiedWidgetId === widget.widgetId}
              disabled={updatingWidgetId === widget.widgetId}
              onCopyPrompt={onCopyWidgetPrompt}
              onDelete={onDeleteWidget}
              onUpdate={onUpdateWidget}
            />
          ))}
        </View>
      )}

      <View style={styles.dashboardActions}>
        <Pressable
          disabled={isRefreshing}
          onPress={onRefreshWidgets}
          style={[styles.secondaryButton, isRefreshing && styles.buttonDisabled]}
        >
          <Text style={styles.secondaryButtonText}>
            {isRefreshing ? 'Refreshing...' : 'Refresh widgets'}
          </Text>
        </Pressable>
        <Pressable
          disabled={isRefreshingCredentials}
          onPress={onRefreshCredentials}
          style={[styles.secondaryButton, isRefreshingCredentials && styles.buttonDisabled]}
        >
          <Text style={styles.secondaryButtonText}>
            {isRefreshingCredentials ? 'Rotating...' : 'Rotate credentials'}
          </Text>
        </Pressable>
        {onSignOut ? (
          <Pressable onPress={onSignOut} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Sign out</Text>
          </Pressable>
        ) : null}
        <Pressable
          disabled={isDeletingAccount}
          onPress={onDeleteAccount}
          style={[styles.dangerButton, isDeletingAccount && styles.buttonDisabled]}
        >
          <Text style={styles.dangerButtonText}>
            {isDeletingAccount ? 'Deleting...' : 'Delete account data'}
          </Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dashboardShell: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 18
  },
  brand: {
    color: '#1a1a1e',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0
  },
  dashboardHeader: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  dashboardTitle: {
    color: '#1a1a1e',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800'
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e0dbd2',
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconButtonText: {
    color: '#1a1a1e',
    fontSize: 22,
    fontWeight: '700'
  },
  statusPanel: {
    backgroundColor: '#1a1a1e',
    borderRadius: 8,
    padding: 16,
    gap: 4
  },
  statusLabel: {
    color: '#b9b5ad',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  statusValue: {
    color: '#ffffff',
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'Menlo'
  },
  statusMeta: {
    color: '#d7d0c5',
    fontSize: 12,
    lineHeight: 18
  },
  dashboardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2
  },
  sectionTitle: {
    color: '#1a1a1e',
    fontSize: 18,
    fontWeight: '800'
  },
  sectionCount: {
    color: '#7a7670',
    fontSize: 14,
    fontWeight: '700'
  },
  emptyState: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 18,
    borderWidth: 1,
    borderColor: '#ebe6dd',
    gap: 6
  },
  emptyTitle: {
    color: '#1a1a1e',
    fontSize: 17,
    fontWeight: '800'
  },
  emptyText: {
    color: '#5f5c57',
    fontSize: 14,
    lineHeight: 21
  },
  targetList: {
    gap: 12
  },
  error: {
    color: '#b42318',
    fontSize: 14,
    lineHeight: 20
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
    flexGrow: 1,
    alignSelf: 'stretch',
    paddingHorizontal: 24,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    borderColor: '#e0dbd2',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dangerButton: {
    minHeight: 52,
    flexGrow: 1,
    alignSelf: 'stretch',
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: '#fff7f6',
    borderColor: '#f2b8b5',
    borderWidth: 1,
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
  dangerButtonText: {
    color: '#b42318',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center'
  }
});
