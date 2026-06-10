import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { widgetSizes } from '@pulsecore/contracts/widgets';

import {
  familyLabels,
  generationLabels,
  generationOptions,
  securityLabels,
  securityOptions,
  widgetFamilyOptions
} from '../lib/widget-options';
import type { WidgetTarget } from '../lib/widget-targets';

type WidgetTargetUpdates = Partial<
  Pick<WidgetTarget, 'family' | 'securityMode' | 'generationPreference' | 'displayName'>
>;

type DashboardTargetCardProps = {
  widget: WidgetTarget;
  copied: boolean;
  disabled: boolean;
  onCopyPrompt: (widget: WidgetTarget) => void;
  onDelete: (widgetId: string) => void;
  onUpdate: (widgetId: string, updates: WidgetTargetUpdates) => void;
};

export function DashboardTargetCard({
  widget,
  copied,
  disabled,
  onCopyPrompt,
  onDelete,
  onUpdate
}: DashboardTargetCardProps) {
  const size = widgetSizes[widget.family];
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.targetCard}>
      <Pressable style={styles.rowBetween} onPress={() => setExpanded((value) => !value)}>
        <View style={styles.targetTitleBlock}>
          <Text style={styles.targetName}>{widget.displayName}</Text>
          <Text style={styles.targetId}>{widget.widgetId}</Text>
        </View>
        <Text style={styles.familyBadge}>{familyLabels[widget.family]}</Text>
        <Text style={styles.chevron}>{expanded ? '⌄' : '›'}</Text>
      </Pressable>

      <View style={styles.hintRow}>
        <Text style={styles.hintText}>
          On your home screen, add a <Text style={styles.hintStrong}>PulseCore</Text> widget →
          Edit Widget → type{' '}
          <Text style={styles.hintCode}>{widget.widgetId}</Text>
        </Text>
      </View>

      <View style={styles.cardActions}>
        <Pressable onPress={() => onCopyPrompt(widget)} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>{copied ? 'Copied' : 'Copy prompt'}</Text>
        </Pressable>
        <Pressable onPress={() => setExpanded((value) => !value)} style={styles.editButton}>
          <Text style={styles.editButtonText}>{expanded ? 'Done' : 'Edit'}</Text>
        </Pressable>
      </View>

      {!expanded ? null : (
        <>
          <View style={styles.previewFrame}>
        <View
          style={[
            styles.previewShape,
            widget.family === 'small' && styles.previewSmall,
            widget.family === 'medium' && styles.previewMedium,
            widget.family === 'large' && styles.previewLarge
          ]}
        >
          <Text style={styles.previewText}>{widget.widgetId}</Text>
        </View>
      </View>

      <View style={styles.metaGrid}>
        <Text style={styles.metaItem}>
          {size.width}x{size.height}
        </Text>
        <Text style={styles.metaItem}>{securityLabels[widget.securityMode]}</Text>
        <Text style={styles.metaItem}>{generationLabels[widget.generationPreference]}</Text>
      </View>

      <View style={styles.cardSettings}>
        <Text style={styles.cardSettingsLabel}>Size</Text>
        <View style={styles.segmentRow}>
          {widgetFamilyOptions.map((family) => (
            <Pressable
              key={family}
              disabled={disabled}
              onPress={() => onUpdate(widget.widgetId, { family })}
              style={[
                styles.segment,
                styles.cardSegment,
                widget.family === family && styles.segmentActive,
                disabled && styles.buttonDisabled
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  widget.family === family && styles.segmentTextActive
                ]}
              >
                {familyLabels[family]}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.cardSettingsLabel}>Safety</Text>
        <View style={styles.segmentRow}>
          {securityOptions.map((securityMode) => (
            <Pressable
              key={securityMode}
              disabled={disabled}
              onPress={() => onUpdate(widget.widgetId, { securityMode })}
              style={[
                styles.segment,
                styles.cardSegment,
                widget.securityMode === securityMode && styles.segmentActive,
                disabled && styles.buttonDisabled
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  widget.securityMode === securityMode && styles.segmentTextActive
                ]}
              >
                {securityLabels[securityMode]}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.cardSettingsLabel}>Generation</Text>
        <View style={styles.segmentGrid}>
          {generationOptions.map((generationPreference) => (
            <Pressable
              key={generationPreference}
              disabled={disabled}
              onPress={() => onUpdate(widget.widgetId, { generationPreference })}
              style={[
                styles.segment,
                styles.cardSegment,
                widget.generationPreference === generationPreference && styles.segmentActive,
                disabled && styles.buttonDisabled
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  widget.generationPreference === generationPreference && styles.segmentTextActive
                ]}
              >
                {generationLabels[generationPreference]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

          <Pressable
            onPress={() => onDelete(widget.widgetId)}
            style={styles.dangerButton}
          >
            <Text style={styles.dangerButtonText}>Delete widget</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  targetCard: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ebe6dd',
    gap: 12
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  chevron: {
    color: '#b3afa6',
    fontSize: 22,
    fontWeight: '700',
    marginLeft: 2,
    width: 16,
    textAlign: 'center'
  },
  hintRow: {
    backgroundColor: '#fbfaf7',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  hintText: {
    color: '#6f6b64',
    fontSize: 13,
    lineHeight: 19
  },
  hintStrong: {
    color: '#1a1a1e',
    fontWeight: '800'
  },
  hintCode: {
    color: '#1a1a1e',
    fontFamily: 'Menlo',
    fontWeight: '700'
  },
  editButton: {
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: '#f4f1ea',
    alignItems: 'center',
    justifyContent: 'center'
  },
  editButtonText: {
    color: '#1a1a1e',
    fontSize: 15,
    fontWeight: '700'
  },
  targetTitleBlock: {
    flex: 1,
    gap: 2
  },
  targetName: {
    color: '#1a1a1e',
    fontSize: 18,
    fontWeight: '800'
  },
  targetId: {
    color: '#7a7670',
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Menlo'
  },
  familyBadge: {
    color: '#1a1a1e',
    backgroundColor: '#f0ece4',
    overflow: 'hidden',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontWeight: '800'
  },
  previewFrame: {
    minHeight: 118,
    borderRadius: 8,
    backgroundColor: '#f7f6f2',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12
  },
  previewShape: {
    backgroundColor: '#0d1226',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  previewSmall: {
    width: 84,
    height: 84
  },
  previewMedium: {
    width: 174,
    height: 82
  },
  previewLarge: {
    width: 112,
    height: 118
  },
  previewText: {
    color: '#eef0f7',
    fontSize: 12,
    fontFamily: 'Menlo'
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  metaItem: {
    color: '#5f5c57',
    backgroundColor: '#fbfaf7',
    overflow: 'hidden',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontWeight: '700'
  },
  cardSettings: {
    gap: 8,
    paddingTop: 4
  },
  cardSettingsLabel: {
    color: '#7a7670',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase'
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
  cardSegment: {
    minWidth: 74,
    minHeight: 34,
    paddingHorizontal: 10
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
  cardActions: {
    flexDirection: 'row',
    gap: 10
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
  secondaryButtonText: {
    color: '#1a1a1e',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center'
  },
  dangerButton: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#fff5f3',
    borderWidth: 1,
    borderColor: '#f4c7bf',
    alignItems: 'center',
    justifyContent: 'center'
  },
  dangerButtonText: {
    color: '#b42318',
    fontSize: 15,
    fontWeight: '800'
  },
  buttonDisabled: {
    opacity: 0.5
  }
});
