export function normalizePromptUrls(prompt: string, serverUrl: string) {
  const base = serverUrl.replace(/\/$/, '');
  if (!prompt || !base) {
    return prompt;
  }

  return prompt
    .replace(/PULSE_WIDGET_SERVER="https?:\/\/[^"']+"/g, `PULSE_WIDGET_SERVER="${base}"`)
    .replace(/https?:\/\/[^\s"']+\/skills\/pulse-widget-agent\.md/g, `${base}/skills/pulse-widget-agent.md`)
    .replace(/https?:\/\/[^\s"']+\/skills\/example\.png/g, `${base}/skills/example.png`)
    .replace(/https?:\/\/[^\s"']+:3001/g, base);
}
