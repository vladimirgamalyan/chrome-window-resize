// Renders the extension icon from the SVG below into the PNG files Chrome needs.
// Run: npm run icons
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ICONS = fileURLToPath(new URL('../extension/icons/', import.meta.url));
const SIZES = [16, 32, 48, 128];

// A browser window whose page area has a "resize" arrow in it.
const svg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <rect x="6" y="14" width="116" height="100" rx="16" fill="#1a73e8"/>
  <rect x="16" y="34" width="96" height="70" rx="6" fill="#fff"/>
  <g fill="none" stroke="#1a73e8" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
    <path d="M43 90 L85 48"/>
    <path d="M63 48 H85 V70"/>
    <path d="M43 68 V90 H65"/>
  </g>
</svg>`;

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
for (const size of SIZES) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size)}</body>`);
  await page.screenshot({ path: `${ICONS}icon${size}.png`, omitBackground: true });
}
await browser.close();
console.log(`Icons written to ${ICONS}`);
