export type PromptCopyState = {
  copiedSetup: boolean;
  copiedOneTime: boolean;
  copiedWidgetId: string | null;
};

export function applySetupPromptCopied(_state: PromptCopyState): PromptCopyState {
  return {
    copiedSetup: true,
    copiedOneTime: false,
    copiedWidgetId: null
  };
}

export function applyOneTimePromptCopied(_state: PromptCopyState): PromptCopyState {
  return {
    copiedSetup: false,
    copiedOneTime: true,
    copiedWidgetId: null
  };
}

export function applyWidgetPromptCopied(
  _state: PromptCopyState,
  widgetId: string
): PromptCopyState {
  return {
    copiedSetup: false,
    copiedOneTime: false,
    copiedWidgetId: widgetId
  };
}
