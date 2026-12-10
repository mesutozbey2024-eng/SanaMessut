// SanaMessut simgesi: mavi zemin üzerine açık kitap + Fin çaprazı temalı basit logo.
// SVG kaynağından tüm gerekli boyutlar üretilir.
const sharp = require('sharp');
const fs = require('fs');

const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#2563eb"/>
  <g transform="translate(96,118)">
    <path d="M0 40 C60 8 130 8 160 40 L160 220 C130 188 60 188 0 220 Z" fill="#ffffff" opacity="0.95"/>
    <path d="M320 40 C260 8 190 8 160 40 L160 220 C190 188 260 188 320 220 Z" fill="#dbeafe"/>
    <rect x="156" y="36" width="8" height="188" rx="4" fill="#1e40af"/>
    <rect x="30" y="106" width="100" height="20" rx="6" fill="#2563eb"/>
    <rect x="62" y="74" width="20" height="84" rx="6" fill="#2563eb"/>
  </g>
</svg>`;

async function main() {
  const outDir = '/home/project/public/icons';
  fs.mkdirSync(outDir, { recursive: true });
  for (const size of [192, 512]) {
    await sharp(Buffer.from(svg(size))).resize(size, size).png().toFile(`${outDir}/icon-${size}.png`);
    console.log(`icon-${size}.png written`);
  }
  const androidRes = '/home/project/android/app/src/main/res';
  const densities = [
    ['mipmap-mdpi', 48],
    ['mipmap-hdpi', 72],
    ['mipmap-xhdpi', 96],
    ['mipmap-xxhdpi', 144],
    ['mipmap-xxxhdpi', 192],
  ];
  for (const [dir, size] of densities) {
    await sharp(Buffer.from(svg(size))).resize(size, size).png().toFile(`${androidRes}/${dir}/ic_launcher.png`);
    await sharp(Buffer.from(svg(size))).resize(size, size).png().toFile(`${androidRes}/${dir}/ic_launcher_round.png`);
    await sharp(Buffer.from(svg(size))).resize(size, size).png().toFile(`${androidRes}/${dir}/ic_launcher_foreground.png`);
    console.log(`${dir} done`);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
