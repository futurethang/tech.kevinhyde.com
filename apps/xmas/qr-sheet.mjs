// The printable QR sheet: four cards on one US Letter page.
// Used by the editor in the browser and by site/scripts/xmas-qr-pdf.mjs.
// Takes the teams as an argument so it never has to import the slug list.

export const SHEET_CSS = `
@page { size: letter portrait; margin: 0.45in; }
.qr-sheet { display: grid; grid-template-columns: 3.7in 3.7in; grid-auto-rows: 4.95in; gap: 0.1in; justify-content: center; font-family: Helvetica, Arial, sans-serif; color: #000; background: #fff; }
.qr-card { border: 1px dashed #999; border-radius: 0.12in; padding: 0.2in 0.22in 0.2in; display: flex; flex-direction: column; align-items: center; break-inside: avoid; overflow: hidden; }
.qr-team { font-size: 11pt; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; line-height: 1; }
.qr-letter { font-size: 50pt; font-weight: 900; line-height: 1; margin: 0.02in 0 0.06in; }
.qr-code { width: 2in; height: 2in; flex: none; }
.qr-code svg { display: block; width: 100%; height: 100%; }
.qr-url { font-family: 'Courier New', Courier, monospace; font-size: 10.5pt; font-weight: 700; margin-top: 0.06in; white-space: nowrap; }
/* Left empty on purpose: room to stick on the hidden-message panel. */
.qr-blank { flex: 1; align-self: stretch; margin-top: 0.14in; min-height: 1.1in; border: 1px dotted #ccc; border-radius: 0.06in; }
`;

/**
 * @param {{team:string, url:string}[]} teams
 * @param {{toString:Function}} QRCode  the `qrcode` package
 */
export async function sheetMarkup(teams, QRCode) {
  const cards = await Promise.all(
    teams.map(async ({ team, url }) => {
      // Error correction Q (25%), pure black on white, 4-module quiet zone.
      const svg = await QRCode.toString(`${url}/`, {
        type: 'svg',
        errorCorrectionLevel: 'Q',
        margin: 4,
        color: { dark: '#000000', light: '#ffffff' },
      });
      const short = url.replace(/^https?:\/\//, '');
      return `<section class="qr-card"><div class="qr-team">Team</div><div class="qr-letter">${team}</div><div class="qr-code">${svg}</div><div class="qr-url">${short}</div><div class="qr-blank"></div></section>`;
    }),
  );
  return `<div class="qr-sheet">${cards.join('')}</div>`;
}
