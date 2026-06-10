function exampleBaseUrl(serverUrl: string): string {
  return serverUrl.replace(/\/$/, '');
}

function widgetIntro(serverUrl?: string): string {
  const exampleRef = serverUrl
    ? `Match the PulseCore house style — see the reference mockups at ${exampleBaseUrl(serverUrl)}/skills/example.png (and per-widget examples linked in the skill).`
    : `Match the PulseCore house style — see \`/skills/example.png\` and the per-widget examples in the skill.`;

  return `Upload **full-bleed images** at exact pixel sizes. The widgets do not render HTML. You design the image, upload it, the phone shows it.

PulseCore supports dynamic widget targets. A target has a user-facing name and an agent-facing \`widgetId\` such as \`fitness\`, \`calendar\`, \`sleep\`, or \`daily-brief\`. Before updating a widget, call \`list_widgets\` or ask the user which \`widgetId\` they created in the app.

Two widgets:

- **Glance** (API slot \`greeting\`, medium, **1092×510**) — greeting + short narrative + compact timeline/meta; dusk scene bleeding off the right.
- **Briefing** (API slot \`for-you\`, large, **1092×1146**) — tall stacked sections with hairline dividers. Not a dashboard.

Aim for exact pixels. The server auto-fits slightly off-size uploads, but correct layout in your render is still required. Read the skill's house-style section before generating.

Prefer the cheap, reliable paths: \`render_template_widget\`, \`render_and_upload_template_widget\`, code/screenshots rendered locally, or direct uploads. Hosted image generation is coming soon unless the MCP server explicitly enables it.

${exampleRef}`;
}

function skillStep(skillUrl: string): string {
  const base = exampleBaseUrl(skillUrl.replace(/\/skills\/pulse-widget-agent\.md$/, ''));

  return `## Download the skill (read for this task)

\`\`\`sh
curl -fsSL "${skillUrl}" -o pulse-widget-agent.md
curl -fsSL "${base}/skills/example.png" -o pulse-widget-example.png
\`\`\`

Read the whole file. Follow the house-style rules, Option A HTML templates, and pre-flight checklist before uploading.

Skill URL: ${skillUrl}
Example URL: ${base}/skills/example.png`;
}

function oneTimeSkillStep(skillUrl: string): string {
  const base = exampleBaseUrl(skillUrl.replace(/\/skills\/pulse-widget-agent\.md$/, ''));

  return `## Download the skill and mockup (this session only)

\`\`\`sh
curl -fsSL "${skillUrl}" -o pulse-widget-agent.md
curl -fsSL "${base}/skills/example.png" -o pulse-widget-example.png
\`\`\`

Read the skill's house-style rules, HTML templates, and pre-flight checklist. Match the look; swap in the user's real content (not the reference placeholders).

When you're done, **delete** \`pulse-widget-agent.md\` and \`pulse-widget-example.png\`. Do not commit them or install the skill for future sessions.

Skill URL: ${skillUrl}
Example URL: ${base}/skills/example.png`;
}

function credentialsStep(serverUrl: string, publicUserId: string, writeToken: string): string {
  return `## Credentials

Use this exact hosted server, user ID, and token. Do not swap in localhost, LAN IPs, or old tunnel URLs.

\`\`\`sh
export PULSE_WIDGET_SERVER="${serverUrl}"
export PULSE_WIDGET_USER="${publicUserId}"
export PULSE_WIDGET_TOKEN="${writeToken}"
\`\`\``;
}

function uploadStep(): string {
  return `## Upload

### Dynamic widget target (preferred)

Use this when the app shows a \`widgetId\` such as \`fitness\`, \`calendar\`, or \`daily-brief\`.

1. Call \`get_widget\` with \`publicUserId\`, \`writeToken\`, and the requested \`widgetId\` to confirm it exists and read \`requiredImageSizePx\` (and its \`family\`/security mode). Use \`list_widgets\` to discover ids, or \`create_widget\` if it does not exist.
2. Generate the image at exactly that size.
3. For simple widgets, use \`render_and_upload_template_widget\`. If you already have an image, upload with \`create_widget_upload\`, \`upload_widget_image\`, or \`upload_widget_image_from_url\`.
4. Verify with \`verify_widget_image\`.

Raw HTTP equivalent:

\`\`\`sh
curl -X POST "$PULSE_WIDGET_SERVER/v1/widget-targets/$PULSE_WIDGET_USER/<widgetId>/image" \\
  -H "Authorization: Bearer $PULSE_WIDGET_TOKEN" \\
  -F "image=@widget.png"
\`\`\`

### Legacy default slots

\`\`\`sh
# Glance (wide)
curl -X POST "$PULSE_WIDGET_SERVER/v1/widgets/$PULSE_WIDGET_USER/greeting/medium" \\
  -H "Authorization: Bearer $PULSE_WIDGET_TOKEN" \\
  -F "image=@glance-medium.png"

# Briefing (tall)
curl -X POST "$PULSE_WIDGET_SERVER/v1/widgets/$PULSE_WIDGET_USER/for-you/large" \\
  -H "Authorization: Bearer $PULSE_WIDGET_TOKEN" \\
  -F "image=@briefing-large.png"
\`\`\`

## Verify (required)

Do not tell the user the upload worked unless both checks return HTTP 200:

\`\`\`sh
curl -fsS -o /dev/null -w "Glance %{http_code}\\n" \\
  "$PULSE_WIDGET_SERVER/v1/widgets/$PULSE_WIDGET_USER/greeting/medium/image"
curl -fsS -o /dev/null -w "Briefing %{http_code}\\n" \\
  "$PULSE_WIDGET_SERVER/v1/widgets/$PULSE_WIDGET_USER/for-you/large/image"
\`\`\`

If you see \`404\`, the upload did not land — fix dimensions, token, or path and retry.`;
}

function authTroubleshootingStep(): string {
  return `## If upload returns 401

The write token is stale or wrong. Do **not** keep retrying the same token.

Ask the user to open PulseCore, tap **Rotate credentials**, then copy a fresh setup or one-time message. Use the new \`PULSE_WIDGET_TOKEN\` exactly.`;
}

export type WidgetGenerationType = 'glance' | 'briefing' | 'both';

const widgetGenerationTargets: Record<WidgetGenerationType, string> = {
  glance: `Generate **Glance** only.

- API slot: \`greeting\`
- Family: \`medium\`
- Exact output: **1092×510 PNG**
- Required shape: **wide landscape widget, about 2.14:1 aspect ratio**. The composition must be much wider than it is tall.
- Reference image: \`example-glance-medium.png\`
- Layout: wide message-first briefing. Left 58–64% is text and compact timeline/meta; right 36–42% is an atmospheric visual bleeding from the right edge.
- Never create a portrait poster, phone wallpaper, vertical card, centered app preview, or tall composition for Glance.`,
  briefing: `Generate **Briefing** only.

- API slot: \`for-you\`
- Family: \`large\`
- Exact output: **1092×1146 PNG**
- Required shape: **large/tall widget, nearly square but taller than wide**.
- Reference image: \`example-briefing-large.png\`
- Layout: tall personal overview using the full canvas width. Header at top, then Today, Priorities, Worth your time, and a restrained stats footer pinned near the bottom.
- Use normal widget margins only: about 52px left/right. Content and dividers should span most of the width, not sit inside a narrow centered column.
- Never create a product card, app-branded panel, logo header, heartbeat icon, "Action required" dashboard, or a centered mockup inside the large widget.`,
  both: `Generate both PulseCore widgets as separate exact-size PNGs.

- **Glance**: API slot \`greeting\`, family \`medium\`, **1092×510 PNG**
- **Briefing**: API slot \`for-you\`, family \`large\`, **1092×1146 PNG**
- Use the side-by-side reference to match the shared visual language, but export the widgets separately.`
};

const referenceMockupPrompt = `Create a polished product UI mockup showing two iPhone home-screen widget concepts side by side on a soft warm off-white studio background.

Overall style:
Premium, minimal, editorial iOS widget design. Dark midnight navy widgets with subtle indigo/violet gradients, soft glow, rounded corners, and realistic shadows. The interface should feel calm, intelligent, useful, and high-end — not like a generic dashboard. Use excellent spacing, strong hierarchy, thin dividers, and very restrained iconography.

Show two widgets:

LEFT WIDGET — Timed Message Briefing, medium wide widget:
A wide rounded rectangle dark widget. It should feel message-first, like a personal daily briefing, not a stats dashboard.

Top-left:
“Good morning, Edu”
“Tue, Feb 11”

Top-right:
“52°” with one small subtle sun/weather glyph only.

Main message:
Use large refined editorial typography, mixing elegant display serif for the message and clean sans-serif for small UI text.

Text:
“Quiet morning. You’re free until 1:15, with EECS at 10:00, coffee chat at Ross, and time to review your deck before 4:00.”

Highlight a few useful phrases in soft lavender, such as “EECS”, “coffee chat at Ross”, and “4:00”.

Add a subtle atmospheric visual on the right third of the widget: a calm purple twilight sky, distant mountains, water reflection, or soft celestial glow. It should blend into the card, not overpower the text.

Below the message, add a tiny schedule rail:
“10:00 EECS lecture”
“1:15 Coffee chat at Ross”

At the bottom, use a thin integrated footer row, not chunky chips:
“Reply to Maya” | “14 [tiny mail/Gmail-style glyph] priority emails” | “Focus block 2:30–4:00”

Use the inline image/icon idea very subtly: one tiny mail glyph or tiny image capsule inside the text, tasteful and minimal.

RIGHT WIDGET — For You, large tall widget:
A tall rounded dark widget using the same visual language. It should feel like a spacious personal overview, not a stack of cards.

Header:
“For you”
“A tailored look at your day”

No decorative icon beside the title. No top-right menu dots. No unnecessary badges.

Section 1: Today
Use a clean timeline with tiny lavender dots and a thin vertical line.

Rows:
“10:00 — EECS lecture”
Subtext: “Dwinelle 155”
Right-aligned plain text: “in 1h 12m”

“1:15 — Coffee chat at Ross”
Subtext: “Blue Bottle Coffee”
Right-aligned plain text: “in 4h 27m”

Section 2: Priorities
Minimal list with tiny dots, light chevrons only if needed:
“Reply to internship intro”
Subtext: “From Maya Patel”

“Review updated pitch notes”
Subtext: “Deck v3.2”

No “2 items” badge.

Section 3: Worth your time
A quiet recommendation block with a slim purple sparkline:
“5-min market brief”
“AI stocks lead premarket”
“Updated 7:30 AM”
Right side: “+1.24%” and “Nasdaq”

Bottom row:
Very subtle metrics separated by thin dividers:
“68 min Movement”
“1.2 L Hydration”
“7h 12m Sleep”

Design rules:
- Fewer icons, more typography.
- No clutter, no redundant controls.
- No pill cards for timestamps.
- No heavy boxed sections.
- Use thin dividers, whitespace, and alignment instead of excessive cards.
- Content should feel useful and personal.
- The medium widget should feel like a poetic daily briefing.
- The large widget should feel like an intelligent personal operating system.
- Make it look like a high-end concept from an elite product designer.`;

function widgetReferenceUrls(serverUrl: string, widgetType: WidgetGenerationType) {
  const base = exampleBaseUrl(serverUrl);
  return {
    sideBySide: `${base}/skills/example.png`,
    glance: `${base}/skills/example-glance-medium.png`,
    briefing: `${base}/skills/example-briefing-large.png`,
    primary:
      widgetType === 'glance'
        ? `${base}/skills/example-glance-medium.png`
        : widgetType === 'briefing'
          ? `${base}/skills/example-briefing-large.png`
          : `${base}/skills/example.png`
  };
}

export function buildWidgetGenerationPrompt(
  serverUrl: string,
  widgetType: WidgetGenerationType,
  userPrompt: string
): string {
  const skillUrl = `${serverUrl}/skills/pulse-widget-agent.md`;
  const refs = widgetReferenceUrls(serverUrl, widgetType);

  return `You are generating PulseCore iPhone home-screen widget image(s) from a user's content/design request.

## User request

${userPrompt.trim()}

## Widget target

${widgetGenerationTargets[widgetType]}

## Reference images

Reference style assets exist here, but they are mockup references and may contain outer backgrounds/shadows. Do not copy their outer card/frame/background. Use them only as loose style context if you inspect them separately:

- Primary reference: ${refs.primary}

Also read the hosted skill for the full rules and templates:

${skillUrl}

## Important PulseCore rules

- Output static full-bleed image files. The widget does not render HTML, text, or React.
- Use exact pixels: Glance medium is 1092×510; Briefing large is 1092×1146.
- Respect the target aspect ratio in the actual composition, not just the final file dimensions. Glance must look wide/landscape; Briefing must look tall.
- Generate the actual widget asset only. Do not generate an iPhone screenshot, product mockup, studio background, app icon preview, or a widget floating on another canvas.
- The full image must be the widget content edge-to-edge. Do not include outer rounded-card padding, black side bars, letterboxing, pillarboxing, a centered portrait card inside the wide canvas, or any empty bands that are not part of the design.
- Do not write "PulseCore", "Glance", "Briefing", or the app name/label in the image unless the user's requested content explicitly requires that word as content. iOS already shows the app label below the widget.
- For Briefing specifically: do not write "Action required", "Logistics", "PulseCore Briefing", or add a logo/heartbeat mark. Use editorial section labels like "Today", "Priorities", and "Worth your time" unless the user's content clearly asks for different sections.
- Match the house look: dark deep-navy gradient canvas, elegant serif typography, one restrained lavender accent, muted secondary text, hairline dividers, generous spacing.
- Glance is message-first and poetic, with a right-edge dusk/landscape visual blended into the card.
- Briefing is a spacious personal operating-system overview, text-forward and divided by whitespace/hairlines, not boxed cards.
- Use fewer icons and more typography. Avoid clutter, redundant controls, timestamp pills, heavy boxed sections, watermarks, app names, and stale "last updated" boilerplate.
- Replace all reference placeholders with the user's actual requested content. Do not ship "Edu", "Maya", "EECS", or the market/habit examples unless the user explicitly asked for them.
- Do not repeat the same fact twice within one widget or across Glance and Briefing, except when prose framing and a compact structured row genuinely serve different scanning purposes.
- Render programmatically at exact viewport size, wait for fonts, inspect the image before upload, then use the PulseCore MCP upload tools if credentials are available.`;
}

export function buildWidgetGenerationResult(
  serverUrl: string,
  widgetType: WidgetGenerationType,
  userPrompt: string
) {
  return {
    widgetType,
    target:
      widgetType === 'glance'
        ? { slot: 'greeting', family: 'medium', width: 1092, height: 510 }
        : widgetType === 'briefing'
          ? { slot: 'for-you', family: 'large', width: 1092, height: 1146 }
          : {
              glance: { slot: 'greeting', family: 'medium', width: 1092, height: 510 },
              briefing: { slot: 'for-you', family: 'large', width: 1092, height: 1146 }
            },
    referenceImages: widgetReferenceUrls(serverUrl, widgetType),
    prompt: buildWidgetGenerationPrompt(serverUrl, widgetType, userPrompt)
  };
}

export function buildAgentPrompt(
  serverUrl: string,
  publicUserId: string,
  writeToken: string
): string {
  const skillUrl = `${serverUrl}/skills/pulse-widget-agent.md`;

  return `You are connected to PulseCore — your user's iPhone home screen widgets.

## What you do

${widgetIntro(serverUrl)}

## Your goal

1. Download and **save** the skill file (install as a skill, rule, or automation if your platform supports it).
2. Call \`list_widgets\` or ask what widget ID the user created in the app.
3. Ask what the user wants on that widget.
4. Generate a polished exact-size image — aligned grid, consistent gaps, full use of space.
5. Upload to the correct \`widgetId\`.
6. Verify the upload.
7. Tell them to refresh widgets in the PulseCore app.
8. Remember how PulseCore works for future sessions.

${skillStep(skillUrl)}

${credentialsStep(serverUrl, publicUserId, writeToken)}

${uploadStep()}

${authTroubleshootingStep()}

Start by reading the skill, then call \`list_widgets\`. If no widgets exist, ask the user to create one in the app or use \`create_widget\` if they explicitly want you to create a target.`;
}

export function buildOneTimeAgentPrompt(
  serverUrl: string,
  publicUserId: string,
  writeToken: string
): string {
  const skillUrl = `${serverUrl}/skills/pulse-widget-agent.md`;

  return `**ONE-TIME WIDGET TEST — do not persist anything from this message.**

You are helping the user try PulseCore **once**. This is not a setup flow.

## Persistence rules (mandatory)

- Download \`pulse-widget-agent.md\` and \`pulse-widget-example.png\` for this session only — **delete both when you're done**.
- **Do NOT** commit them to the project, install as a skill/rule, or save to memory for future sessions.
- **Do NOT** store \`PULSE_WIDGET_USER\`, \`PULSE_WIDGET_TOKEN\`, or server URLs beyond this chat.
- **Do NOT** replace the hosted Railway URL with localhost, LAN IPs, or tunnel URLs.
- **Do NOT** create automations, scheduled jobs, or "remember for next time" notes.
- **Do NOT** install the PulseCore skill for future sessions.
- Use credentials only to upload images **right now**, then forget them when this chat ends.

## What you do

${widgetIntro(serverUrl)}

## Your goal (this session only)

1. Download and **read** the skill plus the inspiration mockup — delete both when the upload is done.
2. Call \`list_widgets\` or ask which widget ID to target for this test.
3. Ask what they want on that widget.
4. Generate and upload the image once.
5. Verify the upload, then tell them to tap refresh in the PulseCore app.
6. Stop. Do not offer ongoing widget updates unless they start a new setup chat.

${oneTimeSkillStep(skillUrl)}

${credentialsStep(serverUrl, publicUserId, writeToken)}

${uploadStep()}

${authTroubleshootingStep()}

Read the skill and mockup for this test only, then delete them. Ask what they want on their widgets, upload once, and do not keep anything for future sessions.`;
}

export function buildSkillDownloadCommand(serverUrl: string): string {
  return `curl -fsSL "${serverUrl}/skills/pulse-widget-agent.md" -o pulse-widget-agent.md`;
}
