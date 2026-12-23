import { BAR_STYLE, PLATE_STYLE } from "../constants.js";
import { fmt, plainSide } from "../calculator.js";

function plateMarkup(x, y, plate, label, delayMs, fromLeft) {
  const animClass = fromLeft ? "plate-anim from-left" : "plate-anim";
  return (
    `<g transform="translate(${x},${y})">` +
    `<g class="${animClass}" style="animation-delay:${delayMs}ms">` +
    `<rect width="${plate.w}" height="${plate.h}" rx="9" fill="${plate.fill}"/>` +
    `<rect x="4" y="6" width="${plate.w - 8}" height="${plate.h - 12}" rx="6" fill="none" stroke="rgba(34,31,34,0.28)" stroke-width="2"/>` +
    `<text x="${plate.w / 2}" y="${plate.h / 2}" fill="${plate.text}" font-family="Barlow Condensed, sans-serif" font-size="${plate.font}" font-weight="700" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ${plate.w / 2} ${plate.h / 2})">${label}</text>` +
    `</g></g>`
  );
}

export function drawBarbell(svgEl, mount) {
  const bs = BAR_STYLE[mount.bar];
  const cy = 120;
  const gap = 5;
  const collarW = 16;

  const platesWidth =
    mount.side.reduce((acc, w) => acc + PLATE_STYLE[String(w)].w, 0) +
    gap * Math.max(0, mount.side.length - 1);

  const halfNeeded = bs.inner + collarW + gap + platesWidth + 14 + 12;
  const center = Math.max(380, halfNeeded);

  svgEl.setAttribute("viewBox", `0 0 ${center * 2} 240`);

  let markup = "";
  markup += `<ellipse cx="${center}" cy="216" rx="${bs.half - 62}" ry="10" fill="rgba(0,0,0,0.30)"/>`;
  markup += `<rect x="${center - bs.half}" y="${cy - bs.shaft / 2}" width="${bs.half * 2}" height="${bs.shaft}" rx="${bs.shaft / 2}" fill="var(--bar)"/>`;

  for (let i = 0; i < 9; i++) {
    const gx = center - 120 + i * 30;
    markup += `<rect x="${gx}" y="${cy - bs.shaft / 2}" width="3" height="${bs.shaft}" fill="var(--bar-dark)" opacity="0.65"/>`;
  }

  const innerR = center + bs.inner;
  const innerL = center - bs.inner;
  markup += `<rect x="${innerR}" y="${cy - bs.collar / 2}" width="${collarW}" height="${bs.collar}" rx="5" fill="var(--bar-dark)"/>`;
  markup += `<rect x="${innerL - collarW}" y="${cy - bs.collar / 2}" width="${collarW}" height="${bs.collar}" rx="5" fill="var(--bar-dark)"/>`;

  let xR = innerR + collarW + gap;
  let xL = innerL - collarW - gap;

  mount.side.forEach((w, idx) => {
    const plate = PLATE_STYLE[String(w)];
    const y = cy - plate.h / 2;
    const label = fmt(w);
    const delay = idx * 70;

    markup += plateMarkup(xR, y, plate, label, delay, false);
    xR += plate.w + gap;

    xL -= plate.w;
    markup += plateMarkup(xL, y, plate, label, delay, true);
    xL -= gap;
  });

  markup += `<rect x="${xR + 2}" y="${cy - 20}" width="12" height="40" rx="4" fill="var(--bar-dark)"/>`;
  markup += `<rect x="${xL - 14}" y="${cy - 20}" width="12" height="40" rx="4" fill="var(--bar-dark)"/>`;
  markup +=
    `<rect x="${center - 44}" y="${cy - 13}" width="88" height="26" rx="13" fill="var(--surface-2)" stroke="var(--line)"/>` +
    `<text x="${center}" y="${cy + 1}" fill="var(--ink)" font-family="Barlow, sans-serif" font-size="14" font-weight="700" text-anchor="middle" dominant-baseline="central">barra ${mount.bar} kg</text>`;

  svgEl.innerHTML = markup;
  svgEl.setAttribute(
    "aria-label",
    mount.side.length
      ? `Barra de ${mount.bar} kg com ${plainSide(mount.side)} de cada lado`
      : `Barra de ${mount.bar} kg sem anilhas`
  );
}
