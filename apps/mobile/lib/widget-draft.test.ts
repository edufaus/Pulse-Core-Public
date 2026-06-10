import { describe, expect, test } from 'bun:test';

import { createWidgetInputFromDraft, defaultWidgetDraft, resetWidgetDraft } from './widget-draft';

describe('widget draft', () => {
  test('defines the default widget draft used after successful creation', () => {
    expect(defaultWidgetDraft).toEqual({
      name: 'Daily brief',
      family: 'medium',
      securityMode: 'public-readable',
      generationPreference: 'template'
    });
  });

  test('resets any draft back to defaults', () => {
    expect(
      resetWidgetDraft({
        name: 'Fitness',
        family: 'large',
        securityMode: 'encrypted',
        generationPreference: 'direct-image'
      })
    ).toEqual(defaultWidgetDraft);
  });

  test('builds normalized create-widget input from a draft', () => {
    expect(
      createWidgetInputFromDraft({
        name: '  Fitness Score  ',
        family: 'small',
        securityMode: 'encrypted',
        generationPreference: 'code-screenshot'
      })
    ).toEqual({
      displayName: 'Fitness Score',
      widgetId: 'fitness-score',
      family: 'small',
      securityMode: 'encrypted',
      generationPreference: 'code-screenshot'
    });
  });
});
