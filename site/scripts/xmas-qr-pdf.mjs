// Writes apps/xmas/qr-sheet.pdf: the same sheet the editor's "Print QR sheet"
// button shows, as a US Letter PDF. Only needs re-running if the sheet layout
// changes (the slugs never do).
//
//   node site/scripts/xmas-qr-pdf.mjs
//
// Needs Playwright with Chromium available to `require` (it is not a
// dependency of this repo): npm i -g playwright && npx playwright install chromium
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { TEAMS, SITE_ORIGIN } from '../../apps/xmas/xmas.config.mjs';
import { sheetMarkup, SHEET_CSS } from '../../apps/xmas/qr-sheet.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('../../apps/xmas/qr-sheet.pdf', import.meta.url));

const teams = TEAMS.map(({ team, slug }) => ({ team, url: `${SITE_ORIGIN}/xmas/${slug}` }));
const html = `<!doctype html><meta charset="utf-8"><title>Escape room QR cards</title><style>body{margin:0}${SHEET_CSS}</style>${await sheetMarkup(teams, QRCode)}`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html);
await page.pdf({ path: out, format: 'Letter', printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log(`wrote ${out}`);
