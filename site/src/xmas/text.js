// Clue text is plain text. The only formatting is **bold**; line breaks are
// kept by CSS (white-space: pre-wrap). Built with DOM nodes, never innerHTML.
export function renderRich(el, text) {
  el.textContent = '';
  const parts = String(text).split(/\*\*([^*\n][^*]*?)\*\*/g);
  parts.forEach((part, i) => {
    if (!part) return;
    if (i % 2) {
      const strong = document.createElement('strong');
      strong.textContent = part;
      el.append(strong);
    } else {
      el.append(document.createTextNode(part));
    }
  });
}


/**
 * Draws what the shaders need to know about the page into one canvas:
 *   red   = the clue text exactly where the DOM laid it out
 *   green = unused
 *   blue  = the clue text, blurred (scorch halo round the ink)
 * and, in a second canvas, the clue photo where the DOM put it (transparent
 * elsewhere), so water can bend it and the candle can brown it in.
 */
export function buildAux(stage, clue) {
  const box = stage.getBoundingClientRect();
  const scale = Math.min(2, window.devicePixelRatio || 1, 2048 / Math.max(box.width, box.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(box.width * scale));
  canvas.height = Math.max(2, Math.round(box.height * scale));
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'lighter';
  g.textBaseline = 'alphabetic';

  // Every word of the clue, at the position the browser gave it.
  const words = [];
  const walker = document.createTreeWalker(clue, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const style = getComputedStyle(node.parentElement);
    if (style.visibility === 'hidden' && !clue.contains(node.parentElement)) continue;
    const font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rect = range.getClientRects()[0];
      if (rect && rect.width) words.push({ text: match[0], font, x: (rect.left - box.left) * scale, top: (rect.top - box.top) * scale, h: rect.height * scale });
    }
  }
  const drawWords = (dx) => {
    for (const w of words) {
      g.font = w.font;
      const m = g.measureText(w.text);
      const ascent = m.fontBoundingBoxAscent ?? w.h * 0.8;
      const descent = m.fontBoundingBoxDescent ?? w.h * 0.2;
      g.fillText(w.text, w.x + dx, w.top + (w.h - ascent - descent) / 2 + ascent);
    }
  };

  g.fillStyle = '#f00';
  drawWords(0);

  // Blur without ctx.filter (Safari lacks it): draw off-canvas, keep only the shadow.
  const FAR = 20000;
  g.shadowColor = '#00f';
  g.shadowBlur = 7 * scale;
  g.shadowOffsetX = FAR;
  drawWords(-FAR);
  drawWords(-FAR);


  const photo = document.createElement('canvas');
  photo.width = canvas.width;
  photo.height = canvas.height;
  const img = clue.querySelector('img');
  if (img && img.complete && img.naturalWidth) {
    const r = img.getBoundingClientRect();
    photo.getContext('2d').drawImage(img, (r.left - box.left) * scale, (r.top - box.top) * scale, r.width * scale, r.height * scale);
  }
  return { aux: canvas, photo };
}
