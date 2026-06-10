export const pulseCoreRelease = '0.1.0-testflight';

export function runtimeRelease(envValue: string | undefined) {
  return envValue?.trim() || pulseCoreRelease;
}
