import { describe, expect, test } from 'bun:test';

import { onboardingStepIndex, previousOnboardingStep, nextOnboardingStep } from './onboarding-flow';

describe('onboarding flow', () => {
  test('moves forward through setup steps without leaving dashboard state', () => {
    expect(nextOnboardingStep('intro')).toBe('agent');
    expect(nextOnboardingStep('agent')).toBe('widgets');
    expect(nextOnboardingStep('widgets')).toBe('widgets');
    expect(nextOnboardingStep('dashboard')).toBe('dashboard');
  });

  test('moves backward through setup steps and keeps intro/dashboard stable', () => {
    expect(previousOnboardingStep('agent')).toBe('intro');
    expect(previousOnboardingStep('widgets')).toBe('agent');
    expect(previousOnboardingStep('intro')).toBe('intro');
    expect(previousOnboardingStep('dashboard')).toBe('dashboard');
  });

  test('returns progress indexes only for onboarding steps', () => {
    expect(onboardingStepIndex('intro')).toBe(0);
    expect(onboardingStepIndex('agent')).toBe(1);
    expect(onboardingStepIndex('dashboard')).toBe(-1);
  });
});
