import { normalizeWidgetId, type WidgetFamily } from '@pulsecore/contracts/widgets';

import type { CreateWidgetTargetInput } from './widget-target-api';
import type { GenerationPreference, SecurityMode } from './widget-targets';

export type WidgetDraft = {
  name: string;
  family: WidgetFamily;
  securityMode: SecurityMode;
  generationPreference: GenerationPreference;
};

export const defaultWidgetDraft: WidgetDraft = {
  name: 'Daily brief',
  family: 'medium',
  securityMode: 'public-readable',
  generationPreference: 'template'
};

export function resetWidgetDraft(_draft: WidgetDraft): WidgetDraft {
  return { ...defaultWidgetDraft };
}

export function createWidgetInputFromDraft(draft: WidgetDraft): CreateWidgetTargetInput {
  const displayName = draft.name.trim();
  return {
    displayName,
    widgetId: normalizeWidgetId(displayName),
    family: draft.family,
    securityMode: draft.securityMode,
    generationPreference: draft.generationPreference
  };
}
