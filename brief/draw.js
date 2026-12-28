// Draws the research brief on a canvas: 1080 by 1350 units (a 4:5 portrait), at twice that many pixels.
// Everything is drawn from numbers and words, so the picture can always be saved as an image.
export const W = 1080, H = 1350;
const SERIF = '"Source Serif 4", Georgia, serif', SANS = '"Brief Sans", Arial, sans-serif';
// The colours of the site's light theme (site.css), so a brief looks like it came from this site: paper, ink, the two grays, the hairline and the orange.
const INK = "#0e0e0e", GRAY = "#5a5750", RULE = "#d4cfc2", BAR = "#f68212", PAPER = "#f7f5f1", BODY = "#3b3934", LABEL = "#3b3934";
const FACES = ['400 20px "Source Serif 4"', 'italic 400 20px "Source Serif 4"', '700 20px "Source Serif 4"', '400 20px "Brief Sans"', 'italic 400 20px "Brief Sans"', '500 20px "Brief Sans"', '600 20px "Brief Sans"', '700 20px "Brief Sans"'];
export async function fontsReady(sample = "") {
  if (!document.fonts) return;
  await Promise.all(FACES.map(f => document.fonts.load(f, "Aa " + sample).catch(() => null)));
}
const font = (weight, size, family, italic) => `${italic ? "italic " : ""}${weight} ${size}px ${family}`;

// Text is a list of runs, each with its own font and colour, wrapped to a width.
function wrap(ctx, runs, width) {
  const lines = [[]]; let x = 0;
  for (const run of runs) {
    ctx.font = run.font;
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { if (x > 0) { const w = ctx.measureText(" ").width; lines[lines.length - 1].push({ ...run, text: " ", w }); x += w; } continue; }
      let w = ctx.measureText(part).width;
      if (x + w > width && x > 0) { const last = lines[lines.length - 1]; while (last.length && last[last.length - 1].text === " ") last.pop(); lines.push([]); x = 0; }
      if (w > width) {                               // one very long word, such as a web address: broken where it must be
        let piece = "";
        for (const ch of part) {
          if (ctx.measureText(piece + ch).width > width - x && piece) { lines[lines.length - 1].push({ ...run, text: piece, w: ctx.measureText(piece).width }); lines.push([]); x = 0; piece = ch; }
          else piece += ch;
        }
        w = ctx.measureText(piece).width; lines[lines.length - 1].push({ ...run, text: piece, w }); x += w;
      } else { lines[lines.length - 1].push({ ...run, text: part, w }); x += w; }
    }
  }
  return lines;
}
function block(ctx, runs, width, size, lh) { const lines = wrap(ctx, runs, width); return { lines, size, lh: size * lh, h: lines.length * size * lh }; }
function paint(ctx, b, x, y) {
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  b.lines.forEach((line, i) => {
    let cx = x; const base = y + i * b.lh + (b.lh - b.size) / 2 + b.size * 0.8;
    line.forEach(p => { ctx.font = p.font; ctx.fillStyle = p.color; ctx.fillText(p.text, cx, base); cx += p.w; });
  });
}
function fitText(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let t = text; while (t.length > 1 && ctx.measureText(t + "…").width > width) t = t.slice(0, -1);
  return t.replace(/[\s,]+$/, "") + "…";
}

export function draw(canvas, model, words, scale = 2) {
  canvas.width = W * scale; canvas.height = H * scale;
  const ctx = canvas.getContext("2d"); ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  const L = 58, CW = W - 2 * L, bars = model.bars, rows = Math.max(bars.length, 1);
  const spacing = v => { try { ctx.letterSpacing = v; } catch (e) { /* older browsers draw without it */ } };

  // The layout is tried from roomy to tight until the page fits.
  let lay;
  for (let tight = 0; tight <= 6; tight++) {
    const h1Sizes = [57, 53, 49, 45, 41, 37].slice(Math.min(tight, 3));
    let h1; for (const sz of h1Sizes) { spacing("-0.01em"); h1 = block(ctx, [{ text: words.headline, font: font(700, sz, SERIF), color: INK }], CW, sz, 1.1); if (h1.lines.length <= 3) break; }
    spacing("0px");
    const sub = block(ctx, [{ text: words.sub, font: font(400, 29 - Math.min(tight, 3), SERIF, true), color: GRAY }], CW, 29 - Math.min(tight, 3), 1.3);
    const fSize = tight >= 2 ? 21.5 : 23.5, colW = CW / 3, fN = words.findings.length;
    const finds = words.findings.map((f, i) => ({ n: f.n, body: block(ctx, [{ text: f.t, font: font(400, fSize, SANS), color: BODY }], (fN ? CW / fN : colW) - (i === 0 ? 20 : 40), fSize, 1.28) }));
    const findH = fN ? 14 + 50 + 8 + Math.max(...finds.map(f => f.body.h)) + 15 : 0;
    const limSize = tight >= 4 ? 25 : 28;
    const lim = words.limitations ? block(ctx, [{ text: "Limitations. ", font: font(700, limSize, SERIF), color: INK }, { text: words.limitations, font: font(400, limSize, SERIF), color: INK }], CW, limSize, 1.32) : null;
    const nSize = [20.5, 20.5, 19.5, 19, 18, 17, 16][tight];
    const para = (label, runs) => block(ctx, [{ text: label + " ", font: font(600, nSize, SANS), color: LABEL }, ...runs.map(r => ({ text: r.text, font: font(400, nSize, SANS, r.italic), color: GRAY }))], CW, nSize, 1.38);
    const notes = [];
    if (words.note) notes.push(para("Note:", [{ text: words.note }]));
    if (words.source) notes.push(para("Source:", [{ text: words.source }]));
    if (words.cite) notes.push(para("Cite as:", [{ text: words.cite.before }, { text: words.cite.title, italic: true }, { text: words.cite.after }]));
    const noteH = notes.reduce((a, b) => a + b.h, 0) + 7 * Math.max(notes.length - 1, 0);
    const fixed = 46 + 5 + 14 + 26 + 20 + h1.h + 14 + sub.h + 18 + (fN ? 16 + findH : 0) + (lim ? 14 + lim.h : 0) + 30 + noteH;
    const minRow = [48, 44, 42, 40, 38, 36, 34][tight], room = H - fixed - 22;
    lay = { h1, sub, finds, findH, lim, notes, noteH, fSize, fN, room, rows, rowH: Math.min(rows <= 4 ? 74 : 60, Math.floor(room / rows)) };
    if (room >= rows * minRow) break;
    lay.rowH = Math.max(26, Math.floor(room / rows));
  }
  const { h1, sub, finds, findH, lim, notes, noteH, fN } = lay;
  const rowH = lay.rowH, slack = Math.max(0, lay.room - rows * rowH), extra = Math.min(30, slack / 4);

  // top rule and the two labels
  let y = 46; ctx.fillStyle = INK; ctx.fillRect(L, y, CW, 5); y += 5 + 14;
  spacing("0.14em"); ctx.font = font(600, 21, SANS); ctx.fillStyle = GRAY; ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left"; ctx.fillText(words.kickerLeft, L, y + 20);
  ctx.textAlign = "right"; ctx.fillText(words.kicker, L + CW + 21 * 0.14, y + 20); ctx.textAlign = "left";
  y += 26 + 20;
  spacing("-0.01em"); paint(ctx, h1, L, y); spacing("0px"); y += h1.h + 14;
  paint(ctx, sub, L, y); y += sub.h + 18 + extra;

  // the bars
  const fs = Math.min(31, Math.max(19, rowH * 0.62)), labelFont = font(500, fs, SANS), valFont = font(700, fs, SANS), pctFont = font(400, fs, SANS);
  ctx.font = labelFont; const widest = Math.max(...bars.map(b => ctx.measureText(b.label).width), 60), labelW = Math.min(widest + 22, 400);
  ctx.font = valFont; const valW = bars.map(b => ctx.measureText(b.count.toLocaleString("en-US")).width);
  ctx.font = pctFont; const pctW = bars.map(b => ctx.measureText(b.pctText).width);
  const tail = Math.max(...bars.map((b, i) => 12 + valW[i] + 8 + pctW[i]), 0), maxBar = CW - labelW - 2 - tail - 4, big = Math.max(...bars.map(b => b.count), 1);
  const barH = Math.round(rowH * 2 / 3);
  bars.forEach((b, i) => {
    const top = y + i * rowH, mid = top + rowH / 2, base = mid + fs * 0.35;
    ctx.font = labelFont; ctx.fillStyle = INK; ctx.fillText(fitText(ctx, b.label, labelW - 14), L, base);
    const w = b.count ? Math.max(2, maxBar * b.count / big) : 0;
    ctx.fillStyle = BAR; ctx.fillRect(L + labelW + 2, mid - barH / 2, w, barH);
    let x = L + labelW + 2 + w + 12;
    ctx.font = valFont; ctx.fillStyle = INK; ctx.fillText(b.count.toLocaleString("en-US"), x, base); x += valW[i] + 8;
    ctx.font = pctFont; ctx.fillStyle = GRAY; ctx.fillText(b.pctText, x, base);
  });
  ctx.fillStyle = INK; ctx.fillRect(L + labelW, y, 2, rows * rowH);
  y += rows * rowH;

  // three findings side by side
  if (fN) {
    y += 16 + extra; const colW = CW / fN;
    ctx.fillStyle = RULE; ctx.fillRect(L, y, CW, 1); ctx.fillRect(L, y + findH - 1, CW, 1);
    finds.forEach((f, i) => {
      const x = L + i * colW + (i ? 20 : 0);
      if (i) { ctx.fillStyle = RULE; ctx.fillRect(L + i * colW, y, 1, findH); }
      ctx.font = font(700, 50, SERIF); ctx.fillStyle = INK; ctx.fillText(fitText(ctx, f.n, colW - 40), x, y + 14 + 42);
      paint(ctx, f.body, x, y + 14 + 50 + 8);
    });
    y += findH;
  }
  if (lim) { y += 14 + extra; paint(ctx, lim, L, y); y += lim.h; }

  // note, source and citation sit at the foot of the page
  let ny = H - 30 - noteH; const overlap = ny < y + 8;
  notes.forEach(b => { paint(ctx, b, L, ny); ny += b.h + 7; });
  ctx.font = font(700, 50, SERIF); const numsCut = fN ? words.findings.filter(f => ctx.measureText(f.n).width > CW / fN - 40).length : 0;
  return { overlap, rowH, numsCut, labelsCut: bars.filter(b => { ctx.font = labelFont; return ctx.measureText(b.label).width > labelW - 14; }).length };
}
