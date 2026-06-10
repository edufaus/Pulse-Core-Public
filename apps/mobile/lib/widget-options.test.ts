import { describe, expect, test } from 'bun:test';

import {
  familyLabels,
  generationLabels,
  generationOptions,
  securityLabels,
  securityOptions,
  widgetFamilyOptions
} from './widget-options';

describe('widget options', () => {
  test('exposes ordered family labels for create and edit controls', () => {
    expect(widgetFamilyOptions).toEqual(['small', 'medium', 'large']);
    expect(widgetFamilyOptions.map((family) => familyLabels[family])).toEqual([
      'Small',
      'Medium',
      'Large'
    ]);
  });

  test('keeps fast mode first when editing safety settings', () => {
    expect(securityOptions).toEqual(['public-readable', 'encrypted']);
    expect(securityLabels['public-readable']).toBe('Fast mode');
    expect(securityLabels.encrypted).toBe('Encrypted');
  });

  test('labels all generation paths with hosted generation marked as later', () => {
    expect(generationOptions).toEqual([
      'template',
      'code-screenshot',
      'direct-image',
      'hosted-image'
    ]);
    expect(generationLabels['hosted-image']).toBe('AI soon');
  });
});
