import { widgetSizes, type WidgetFamily } from '@pulsecore/contracts/widgets';

import { normalizePromptUrls } from './prompt-urls';
import type { WidgetUrlMap } from './widget-sync';

export const defaultWidgetUrls: WidgetUrlMap = {
  greeting: {
    small: 'https://placehold.co/510x510/f7f6f2/1a1a1e.png?text=PulseCore',
    medium:
      'https://placehold.co/1092x510/f7f6f2/1a1a1e.png?text=Good+afternoon+%E2%80%A2+PulseCore',
    large: 'https://placehold.co/1092x1146/f7f6f2/1a1a1e.png?text=Greeting'
  },
  'for-you': {
    small: 'https://placehold.co/510x510/f7f6f2/1a1a1e.png?text=For+you',
    medium: 'https://placehold.co/1092x510/f7f6f2/1a1a1e.png?text=For+you',
    large:
      'https://placehold.co/1092x1146/f7f6f2/1a1a1e.png?text=For+you+%E2%80%A2+Agent+cards'
  }
};

export type RegisterResponse = {
  publicUserId: string;
  writeToken: string;
  agentPrompt: string;
  oneTimeAgentPrompt?: string;
  command?: string;
  urls: WidgetUrlMap;
};

export type SecurityMode = 'encrypted' | 'public-readable';
export type GenerationPreference = 'template' | 'code-screenshot' | 'direct-image' | 'hosted-image';

export type WidgetTarget = {
  publicUserId: string;
  widgetId: string;
  displayName: string;
  family: WidgetFamily;
  securityMode: SecurityMode;
  generationPreference: GenerationPreference;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
};

export type WidgetListResponse = {
  widgets: WidgetTarget[];
};

export function dynamicWidgetImageUrl(serverUrl: string, publicUserId: string, widgetId: string) {
  return `${serverUrl.replace(/\/$/, '')}/v1/widget-targets/${publicUserId}/${widgetId}/image`;
}

export function urlsFromWidgetTargets(
  serverUrl: string,
  registration: RegisterResponse | null,
  targets: WidgetTarget[]
): WidgetUrlMap {
  const urls = registration?.urls ?? defaultWidgetUrls;
  if (!registration?.publicUserId) {
    return urls;
  }

  const visibleTargets = targets.filter((target) => target.securityMode === 'public-readable');
  const firstSmall = visibleTargets.find((target) => target.family === 'small');
  const firstMedium = visibleTargets.find((target) => target.family === 'medium');
  const firstLarge = visibleTargets.find((target) => target.family === 'large');

  return {
    greeting: {
      small: firstSmall
        ? dynamicWidgetImageUrl(serverUrl, registration.publicUserId, firstSmall.widgetId)
        : urls.greeting.small,
      medium: firstMedium
        ? dynamicWidgetImageUrl(serverUrl, registration.publicUserId, firstMedium.widgetId)
        : urls.greeting.medium,
      large: urls.greeting.large
    },
    'for-you': {
      small: urls['for-you'].small,
      medium: urls['for-you'].medium,
      large: firstLarge
        ? dynamicWidgetImageUrl(serverUrl, registration.publicUserId, firstLarge.widgetId)
        : urls['for-you'].large
    }
  };
}

export function buildWidgetScopedPrompt({
  serverUrl,
  registration,
  widget,
  deviceKeyId,
  deviceEncryptionKey
}: {
  serverUrl: string;
  registration: RegisterResponse | null;
  widget: WidgetTarget;
  deviceKeyId?: string | null;
  deviceEncryptionKey?: string | null;
}) {
  if (!registration?.publicUserId || !registration.writeToken) {
    return '';
  }

  const normalizedServerUrl = serverUrl.replace(/\/$/, '');
  const size = widgetSizes[widget.family];
  return normalizePromptUrls(
    `You are updating one PulseCore widget target.

Use this exact server and credentials:

\`\`\`sh
export PULSE_WIDGET_SERVER="${normalizedServerUrl}"
export PULSE_WIDGET_USER="${registration.publicUserId}"
export PULSE_WIDGET_TOKEN="${registration.writeToken}"
\`\`\`

Target widget:
- widgetId: ${widget.widgetId}
- display name: ${widget.displayName}
- family: ${widget.family}
- exact pixels: ${size.width}x${size.height}
- safety mode: ${widget.securityMode}
- preferred generation path: ${widget.generationPreference}
${deviceKeyId ? `- device encryption key ID: ${deviceKeyId}` : ''}
${widget.securityMode === 'encrypted' && deviceEncryptionKey ? `- device encryption key: ${deviceEncryptionKey}` : ''}

**First, ask the user — do not generate anything yet.** This is "${widget.displayName}". Ask:
1. What should this widget show? (the actual content/data — e.g. today's schedule, a habit streak, a quote, a metric)
2. What vibe? (minimal & elegant, data-dense, bold, playful, calm)
3. Any specific sources, numbers, or text to include — and anything to leave out?

Wait for their answer. Do **not** invent a random design or ship placeholder content. Design to what they asked for. If they say "you choose", pick one clear idea that fits a ${widget.family} widget and confirm briefly before generating.

Then call \`list_widgets\` if MCP tools are available and confirm this widget exists. Generate a full-bleed image at the exact pixel size above. Prefer cheap reliable paths: template rendering, code screenshot, direct image upload, or raw upload ticket. Hosted image generation is coming soon unless the MCP server explicitly enables it.

${widget.securityMode === 'encrypted' ? 'This target is encrypted. Encrypt the exact-size PNG/JPEG/WebP bytes before upload with AES-256-GCM. Use the device encryption key above as base64url-encoded 32-byte key material, generate a fresh base64url 12-byte nonce for every upload, upload ciphertext with the 16-byte GCM auth tag appended, and set x-postcore-encrypted: 1, x-postcore-encryption-scheme: aes-256-gcm, x-postcore-key-id, x-postcore-nonce, and x-postcore-content-sha256 where the hash is SHA-256 of the encrypted bytes. Do not send plaintext image bytes to the server for this target.' : 'This target is in Fast mode, so upload a normal PNG/JPEG/WebP image.'}

Upload using \`create_widget_upload\`, \`upload_widget_image\`, or this HTTP endpoint:

\`\`\`sh
curl -X POST "$PULSE_WIDGET_SERVER/v1/widget-targets/$PULSE_WIDGET_USER/${widget.widgetId}/image" \\
  -H "Authorization: Bearer $PULSE_WIDGET_TOKEN" \\
  -F "image=@widget.png"
\`\`\`

Verify with \`verify_widget_image\` or:

\`\`\`sh
curl -fsS -o /dev/null -w "Widget %{http_code}\\n" \\
  "$PULSE_WIDGET_SERVER/v1/widget-targets/$PULSE_WIDGET_USER/${widget.widgetId}/image"
\`\`\`

Do not claim success unless verification returns HTTP 200.`,
    normalizedServerUrl
  );
}
