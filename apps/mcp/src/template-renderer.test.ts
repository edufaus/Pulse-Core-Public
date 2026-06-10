import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';

import { renderTemplateWidget } from './template-renderer';

describe('template renderer', () => {
  test('renders a medium headline widget at exact widget pixels', async () => {
    const png = await renderTemplateWidget({
      family: 'medium',
      template: 'headline',
      title: 'Free until noon',
      subtitle: 'Then focus block and gym',
      accent: 'Today'
    });

    const metadata = await sharp(png).metadata();
    expect(metadata.format).toBe('png');
    expect(metadata.width).toBe(1092);
    expect(metadata.height).toBe(510);
  });

  test('renders a large briefing list widget at exact widget pixels', async () => {
    const png = await renderTemplateWidget({
      family: 'large',
      template: 'briefing-list',
      title: 'Daily brief',
      subtitle: 'Three things worth your attention',
      items: ['Review launch copy', 'Send investor update', 'Walk after lunch']
    });

    const metadata = await sharp(png).metadata();
    expect(metadata.format).toBe('png');
    expect(metadata.width).toBe(1092);
    expect(metadata.height).toBe(1146);
  });
});
