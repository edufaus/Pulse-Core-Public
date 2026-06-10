import { describe, expect, test } from 'bun:test';

import {
  applyOneTimePromptCopied,
  applySetupPromptCopied,
  applyWidgetPromptCopied,
  type PromptCopyState
} from './prompt-copy-state';

function initialState(): PromptCopyState {
  return {
    copiedSetup: false,
    copiedOneTime: false,
    copiedWidgetId: null
  };
}

describe('prompt copy state', () => {
  test('marks setup prompt copied and clears one-time/widget copy state', () => {
    expect(
      applySetupPromptCopied({
        copiedSetup: false,
        copiedOneTime: true,
        copiedWidgetId: 'fitness'
      })
    ).toEqual({
      copiedSetup: true,
      copiedOneTime: false,
      copiedWidgetId: null
    });
  });

  test('marks one-time prompt copied and clears setup/widget copy state', () => {
    expect(
      applyOneTimePromptCopied({
        copiedSetup: true,
        copiedOneTime: false,
        copiedWidgetId: 'fitness'
      })
    ).toEqual({
      copiedSetup: false,
      copiedOneTime: true,
      copiedWidgetId: null
    });
  });

  test('marks widget prompt copied and clears setup and one-time copy state', () => {
    expect(applyWidgetPromptCopied(initialState(), 'fitness')).toEqual({
      copiedSetup: false,
      copiedOneTime: false,
      copiedWidgetId: 'fitness'
    });
  });
});
