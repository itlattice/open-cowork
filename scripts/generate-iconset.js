'use strict';

// Usage: npx electron scripts/generate-iconset.js [input.png] [output-directory]
const { app, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const input = path.resolve(process.argv[2] || path.join(root, 'resources', 'icon.png'));
const output = path.resolve(process.argv[3] || path.join(root, 'resources', 'icon.iconset'));

app.whenReady().then(() => {
  const image = nativeImage.createFromPath(input);
  if (image.isEmpty()) throw new Error(`无法读取图片: ${input}`);

  const { width, height } = image.getSize();
  if (width !== height) throw new Error(`源图片必须为正方形，实际尺寸: ${width}x${height}`);

  fs.mkdirSync(output, { recursive: true });
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = size * scale;
      const filename = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
      const png = image.resize({ width: pixels, height: pixels, quality: 'best' }).toPNG();
      fs.writeFileSync(path.join(output, filename), png);
      console.log(`${filename}: ${pixels}x${pixels}`);
    }
  }
  app.exit(0);
}).catch((error) => {
  console.error(error.message);
  app.exit(1);
});
