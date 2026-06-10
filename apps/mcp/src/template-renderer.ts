import sharp from 'sharp';
import { widgetSizes, type WidgetFamily } from '@pulsecore/contracts/widgets';

export const templateNames = ['headline', 'timeline', 'metric', 'briefing-list'] as const;
export type TemplateName = (typeof templateNames)[number];

export type TemplateWidgetInput = {
  family: WidgetFamily;
  template: TemplateName;
  title: string;
  subtitle?: string;
  accent?: string;
  items?: string[];
  metricValue?: string;
  metricLabel?: string;
};

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clampText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function text({
  x,
  y,
  value,
  size,
  fill = '#eef0f7',
  weight = 500,
  anchor = 'start'
}: {
  x: number;
  y: number;
  value: string;
  size: number;
  fill?: string;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
}) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
}

function baseSvg(width: number, height: number, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d1226"/>
      <stop offset="100%" stop-color="#090d1e"/>
    </linearGradient>
    <radialGradient id="glow" cx="84%" cy="18%" r="58%">
      <stop offset="0%" stop-color="#a99bf0" stop-opacity=".24"/>
      <stop offset="100%" stop-color="#a99bf0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect width="100%" height="100%" fill="url(#glow)"/>
  <g font-family="Georgia, 'Times New Roman', serif">${body}</g>
</svg>`;
}

function renderHeadline(input: TemplateWidgetInput, width: number, height: number) {
  const margin = width < 700 ? 42 : 56;
  const accent = input.accent ?? 'Now';
  const titleSize = height > 700 ? 68 : width < 700 ? 48 : 58;
  const subtitleSize = height > 700 ? 34 : 30;
  return [
    text({ x: margin, y: margin + 18, value: clampText(accent, 26), size: 30, fill: '#a99bf0', weight: 400 }),
    text({
      x: margin,
      y: Math.round(height * 0.48),
      value: clampText(input.title, width < 700 ? 24 : 42),
      size: titleSize,
      weight: 500
    }),
    input.subtitle
      ? text({
          x: margin,
          y: Math.round(height * 0.48) + subtitleSize + 22,
          value: clampText(input.subtitle, width < 700 ? 32 : 58),
          size: subtitleSize,
          fill: '#b7bccd',
          weight: 300
        })
      : '',
    `<line x1="${margin}" y1="${height - margin - 28}" x2="${width - margin}" y2="${height - margin - 28}" stroke="rgba(255,255,255,.11)" stroke-width="1"/>`
  ].join('');
}

function renderTimeline(input: TemplateWidgetInput, width: number, height: number) {
  const margin = width < 700 ? 38 : 56;
  const items = (input.items?.length ? input.items : ['Plan the next move', 'Ship the update', 'Verify the result']).slice(0, 4);
  const top = height > 700 ? 220 : 168;
  const gap = height > 700 ? 128 : 72;
  return [
    text({ x: margin, y: margin + 18, value: clampText(input.title, 34), size: 46, weight: 500 }),
    input.subtitle
      ? text({ x: margin, y: margin + 60, value: clampText(input.subtitle, 54), size: 30, fill: '#b7bccd', weight: 300 })
      : '',
    ...items.map((item, index) => {
      const y = top + index * gap;
      return `<circle cx="${margin + 12}" cy="${y - 10}" r="9" fill="#a99bf0"/>
        ${text({ x: margin + 42, y, value: clampText(item, 52), size: 34, weight: 400 })}
        ${index < items.length - 1 ? `<line x1="${margin + 12}" y1="${y + 10}" x2="${margin + 12}" y2="${y + gap - 34}" stroke="rgba(169,155,240,.34)" stroke-width="2"/>` : ''}`;
    })
  ].join('');
}

function renderMetric(input: TemplateWidgetInput, width: number, height: number) {
  const margin = width < 700 ? 42 : 56;
  const value = input.metricValue ?? input.title;
  const label = input.metricLabel ?? input.subtitle ?? 'Current';
  return [
    text({ x: margin, y: margin + 18, value: clampText(input.accent ?? 'Metric', 24), size: 30, fill: '#a99bf0', weight: 400 }),
    text({
      x: margin,
      y: Math.round(height * 0.56),
      value: clampText(value, 14),
      size: height > 700 ? 104 : width < 700 ? 76 : 92,
      weight: 500
    }),
    text({
      x: margin,
      y: Math.round(height * 0.56) + 46,
      value: clampText(label, 42),
      size: 34,
      fill: '#b7bccd',
      weight: 300
    })
  ].join('');
}

function renderBriefingList(input: TemplateWidgetInput, width: number, height: number) {
  const margin = width < 700 ? 38 : 56;
  const items = (input.items?.length ? input.items : [input.subtitle ?? 'Ready for the day']).slice(0, height > 700 ? 5 : 3);
  const top = height > 700 ? 248 : 172;
  const gap = height > 700 ? 116 : 76;
  return [
    text({ x: margin, y: margin + 22, value: clampText(input.title, 32), size: 52, weight: 500 }),
    input.subtitle
      ? text({ x: margin, y: margin + 68, value: clampText(input.subtitle, 56), size: 30, fill: '#b7bccd', weight: 300 })
      : '',
    `<line x1="${margin}" y1="${top - 48}" x2="${width - margin}" y2="${top - 48}" stroke="rgba(255,255,255,.1)" stroke-width="1"/>`,
    ...items.map((item, index) => {
      const y = top + index * gap;
      return `${text({ x: margin, y, value: `0${index + 1}`, size: 28, fill: '#a99bf0', weight: 400 })}
        ${text({ x: margin + 72, y, value: clampText(item, 46), size: 36, weight: 400 })}
        <line x1="${margin + 72}" y1="${y + 34}" x2="${width - margin}" y2="${y + 34}" stroke="rgba(255,255,255,.08)" stroke-width="1"/>`;
    })
  ].join('');
}

export async function renderTemplateWidget(input: TemplateWidgetInput) {
  const size = widgetSizes[input.family];
  const body =
    input.template === 'timeline'
      ? renderTimeline(input, size.width, size.height)
      : input.template === 'metric'
        ? renderMetric(input, size.width, size.height)
        : input.template === 'briefing-list'
          ? renderBriefingList(input, size.width, size.height)
          : renderHeadline(input, size.width, size.height);

  return sharp(Buffer.from(baseSvg(size.width, size.height, body))).png().toBuffer();
}
