import sharp from 'sharp';

const sourcePath = new URL('../docs/assets/examples/source-example.png', import.meta.url);
const outDir = new URL('../packages/agent-skill/', import.meta.url);

const glanceTarget = { width: 1092, height: 510 };
const briefingTarget = { width: 1092, height: 1146 };

const glanceBox = { left: 44, top: 282, width: 748, height: 568 };
const briefingBox = { left: 800, top: 88, width: 634, height: 964 };

async function sampleBackground(crop: Buffer): Promise<string> {
  const { data } = await sharp(crop)
    .extract({ left: 0, top: 0, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return `rgb(${data[0]}, ${data[1]}, ${data[2]})`;
}

async function fitCardInside(
  source: Buffer,
  box: { left: number; top: number; width: number; height: number },
  target: { width: number; height: number }
) {
  const crop = await sharp(source).extract(box).toBuffer();
  const background = await sampleBackground(crop);
  const fitted = await sharp(crop)
    .resize(target.width, target.height, { fit: 'inside' })
    .toBuffer();
  const { width = target.width, height = target.height } = await sharp(fitted).metadata();

  const left = Math.round((target.width - width) / 2);
  const top = Math.round((target.height - height) / 2);

  return sharp({
    create: {
      width: target.width,
      height: target.height,
      channels: 3,
      background
    }
  }).composite([{ input: fitted, left, top }]);
}

const source = Buffer.from(await Bun.file(sourcePath).arrayBuffer());

const glance = await fitCardInside(source, glanceBox, glanceTarget).then((img) =>
  img.png().toBuffer()
);
const briefing = await fitCardInside(source, briefingBox, briefingTarget).then((img) =>
  img.png().toBuffer()
);

await Bun.write(new URL('example-glance-medium.png', outDir), glance);
await Bun.write(new URL('example-briefing-large.png', outDir), briefing);

const padding = 48;
const gap = 40;
const canvasWidth = padding * 2 + glanceTarget.width + gap + briefingTarget.width;
const canvasHeight = padding * 2 + briefingTarget.height;

const composite = await sharp({
  create: {
    width: canvasWidth,
    height: canvasHeight,
    channels: 3,
    background: '#f3efe6'
  }
})
  .composite([
    {
      input: glance,
      left: padding,
      top: padding + Math.round((briefingTarget.height - glanceTarget.height) / 2)
    },
    {
      input: briefing,
      left: padding + glanceTarget.width + gap,
      top: padding
    }
  ])
  .png()
  .toBuffer();

await Bun.write(new URL('example.png', outDir), composite);

const glanceMeta = await sharp(glance).metadata();
const briefingMeta = await sharp(briefing).metadata();
const compositeMeta = await sharp(composite).metadata();

console.log('Wrote packages/agent-skill/example-glance-medium.png', glanceMeta.width, glanceMeta.height);
console.log(
  'Wrote packages/agent-skill/example-briefing-large.png',
  briefingMeta.width,
  briefingMeta.height
);
console.log('Wrote packages/agent-skill/example.png', compositeMeta.width, compositeMeta.height);
