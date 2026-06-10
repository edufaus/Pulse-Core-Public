import type { WidgetFamily } from '@pulsecore/contracts/widgets';

import type { GenerationPreference, SecurityMode } from './widget-targets';

export const widgetFamilyOptions = ['small', 'medium', 'large'] as const satisfies readonly WidgetFamily[];

export const securityOptions = ['public-readable', 'encrypted'] as const satisfies readonly SecurityMode[];

export const createSecurityOptions = ['encrypted', 'public-readable'] as const satisfies readonly SecurityMode[];

export const generationOptions = [
  'template',
  'code-screenshot',
  'direct-image',
  'hosted-image'
] as const satisfies readonly GenerationPreference[];

export const familyLabels: Record<WidgetFamily, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large'
};

export const generationLabels: Record<GenerationPreference, string> = {
  template: 'Template',
  'code-screenshot': 'Code',
  'direct-image': 'Image',
  'hosted-image': 'AI soon'
};

export const securityLabels: Record<SecurityMode, string> = {
  encrypted: 'Encrypted',
  'public-readable': 'Fast mode'
};
