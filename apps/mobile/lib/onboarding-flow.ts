export const onboardingSteps = ['intro', 'agent', 'widgets'] as const;

export type OnboardingStep = (typeof onboardingSteps)[number];
export type AppStep = OnboardingStep | 'dashboard';

export function onboardingStepIndex(step: AppStep) {
  return onboardingSteps.includes(step as OnboardingStep)
    ? onboardingSteps.indexOf(step as OnboardingStep)
    : -1;
}

export function nextOnboardingStep(step: AppStep): AppStep {
  if (step === 'intro') {
    return 'agent';
  }

  if (step === 'agent') {
    return 'widgets';
  }

  return step;
}

export function previousOnboardingStep(step: AppStep): AppStep {
  if (step === 'agent') {
    return 'intro';
  }

  if (step === 'widgets') {
    return 'agent';
  }

  return step;
}
