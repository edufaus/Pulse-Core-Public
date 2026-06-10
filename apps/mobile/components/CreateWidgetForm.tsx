import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { normalizeWidgetId, type WidgetFamily } from '@pulsecore/contracts/widgets';

import {
  createSecurityOptions,
  familyLabels,
  generationLabels,
  generationOptions,
  securityLabels,
  widgetFamilyOptions
} from '../lib/widget-options';
import type { GenerationPreference, SecurityMode } from '../lib/widget-targets';

type CreateWidgetFormProps = {
  name: string;
  family: WidgetFamily;
  securityMode: SecurityMode;
  generationPreference: GenerationPreference;
  isCreating: boolean;
  onChangeName: (name: string) => void;
  onChangeFamily: (family: WidgetFamily) => void;
  onChangeSecurityMode: (mode: SecurityMode) => void;
  onChangeGenerationPreference: (preference: GenerationPreference) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export function CreateWidgetForm({
  name,
  family,
  securityMode,
  generationPreference,
  isCreating,
  onChangeName,
  onChangeFamily,
  onChangeSecurityMode,
  onChangeGenerationPreference,
  onClose,
  onSubmit
}: CreateWidgetFormProps) {
  return (
    <View style={styles.createPanel}>
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>Create widget</Text>
        <Pressable onPress={onClose} style={styles.smallGhostButton}>
          <Text style={styles.smallGhostText}>Close</Text>
        </Pressable>
      </View>

      <Text style={styles.fieldLabel}>Name</Text>
      <TextInput
        value={name}
        onChangeText={onChangeName}
        autoCapitalize="words"
        autoCorrect={false}
        placeholder="Fitness"
        placeholderTextColor="#9a9690"
        style={styles.input}
      />
      <Text style={styles.finePrint}>Agent ID: {normalizeWidgetId(name) || 'widget-id'}</Text>

      <Text style={styles.fieldLabel}>Size</Text>
      <View style={styles.segmentRow}>
        {widgetFamilyOptions.map((option) => (
          <Pressable
            key={option}
            onPress={() => onChangeFamily(option)}
            style={[styles.segment, family === option && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, family === option && styles.segmentTextActive]}>
              {familyLabels[option]}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>Safety</Text>
      <Text style={styles.finePrint}>
        Fast mode displays immediately. Encrypted mode is the production privacy path and will
        require local decryption support before it can render on the widget.
      </Text>
      <View style={styles.segmentRow}>
        {createSecurityOptions.map((option) => (
          <Pressable
            key={option}
            onPress={() => onChangeSecurityMode(option)}
            style={[styles.segment, securityMode === option && styles.segmentActive]}
          >
            <Text
              style={[styles.segmentText, securityMode === option && styles.segmentTextActive]}
            >
              {securityLabels[option]}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>Generation</Text>
      <View style={styles.segmentGrid}>
        {generationOptions.map((option) => (
          <Pressable
            key={option}
            onPress={() => onChangeGenerationPreference(option)}
            style={[styles.segment, generationPreference === option && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                generationPreference === option && styles.segmentTextActive
              ]}
            >
              {generationLabels[option]}
            </Text>
          </Pressable>
        ))}
      </View>

      <Pressable
        disabled={isCreating}
        onPress={onSubmit}
        style={[styles.primaryButton, isCreating && styles.buttonDisabled]}
      >
        <Text style={styles.primaryButtonText}>
          {isCreating ? 'Creating...' : 'Create widget'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  createPanel: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ebe6dd',
    padding: 16,
    gap: 12
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  sectionTitle: {
    color: '#1a1a1e',
    fontSize: 18,
    fontWeight: '800'
  },
  smallGhostButton: {
    minHeight: 34,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  smallGhostText: {
    color: '#7a7670',
    fontSize: 13,
    fontWeight: '700'
  },
  fieldLabel: {
    color: '#7a7670',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  input: {
    backgroundColor: '#ffffff',
    borderColor: '#e0dbd2',
    borderWidth: 1,
    borderRadius: 12,
    color: '#1a1a1e',
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16
  },
  finePrint: {
    color: '#9a9690',
    fontSize: 14,
    lineHeight: 20
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8
  },
  segmentGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  segment: {
    minHeight: 38,
    minWidth: 86,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0dbd2',
    backgroundColor: '#fbfaf7',
    alignItems: 'center',
    justifyContent: 'center'
  },
  segmentActive: {
    backgroundColor: '#1a1a1e',
    borderColor: '#1a1a1e'
  },
  segmentText: {
    color: '#5f5c57',
    fontSize: 13,
    fontWeight: '700'
  },
  segmentTextActive: {
    color: '#ffffff'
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
  primaryButtonText: {
    color: '#f7f6f2',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center'
  },
  buttonDisabled: {
    opacity: 0.5
  }
});
