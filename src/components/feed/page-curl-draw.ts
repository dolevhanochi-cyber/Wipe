/**
 * Canvas 2D drawing for the page curl (decision 54). No React here so it can be
 * exercised in tests and in the design harness. Geometry comes from lib/page-curl.
 */
import { feedSep } from '@/constants/feed-sep';
import { PAGE_CURL, type CurlGeometry, type Point } from '@/lib/page-curl';

export type PhotoRect = { x: number; y: number; width: number; height: number };

function hexRgb(hex: string): [number, number, number] {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function shade(hex: string, light: number, spec = 0): string {
  const [r, g, b] = hexRgb(hex);
  const k = Math.max(0, light);
  const add = spec * 255;
  const c = (v: number) => Math.min(255, Math.max(0, Math.round(v * k + add)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function path(ctx: CanvasRenderingContext2D, poly: Point[]) {
  ctx.beginPath();
  poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

function linePoint(g: CurlGeometry, u: number): Point {
  return { x: g.normal.x * (g.s + u), y: g.normal.y * (g.s + u) };
}

/** Draws the bend, the folded flap, its shadow on the page and the curl's shadow on the underlay. */
export function drawCurl(
  ctx: CanvasRenderingContext2D,
  g: CurlGeometry,
  opts: {
    width: number;
    height: number;
    alpha: number;
    flatFold: boolean;
    photo: HTMLImageElement | null;
    photoRect: PhotoRect | null;
  },
) {
  if (g.flat) return;
  const { width, height } = opts;
  ctx.save();
  ctx.globalAlpha = opts.alpha;
  const page: Point[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  // 1. Shadow the curl casts on the revealed card underneath (engine: 0.55 exp(-(-u - 0.6R) / (0.55R + 7))).
  const fall = 0.55 * g.radius + 7;
  const a = linePoint(g, 0);
  const startU = -0.6 * g.radius;
  const b = linePoint(g, startU - 4 * fall);
  const total = 4 * fall - startU;
  const shadow = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
  shadow.addColorStop(0, 'rgba(8,14,30,0.55)');
  shadow.addColorStop(Math.min(1, -startU / total), 'rgba(8,14,30,0.55)');
  for (const k of [1, 2, 3]) {
    shadow.addColorStop(Math.min(1, (-startU + k * fall) / total), `rgba(8,14,30,${(0.55 * Math.exp(-k)).toFixed(3)})`);
  }
  shadow.addColorStop(1, 'rgba(8,14,30,0)');
  ctx.save();
  path(ctx, clipToLifted(page, g));
  ctx.fillStyle = shadow;
  ctx.fill();
  ctx.restore();
  // 2. The rounded bend: front face rolling in, then the page back on top.
  for (const strip of g.strips) {
    path(ctx, strip.poly);
    ctx.fillStyle = shade(strip.face === 'front' ? feedSep.card.surfaceTop : PAGE_CURL.backColor, strip.light, strip.spec);
    ctx.fill();
  }
  // 3. The folded flap: soft shadow on the flat page, back colour lighter near the fold, photo through at 12%.
  if (g.flap.length >= 3) {
    const near = linePoint(g, 0);
    const far = linePoint(g, 0.8 * width);
    const fill = ctx.createLinearGradient(near.x, near.y, far.x, far.y);
    fill.addColorStop(0, shade(PAGE_CURL.backColor, opts.flatFold ? 1 : 1.12));
    fill.addColorStop(1, shade(PAGE_CURL.backColor, opts.flatFold ? 1 : 0.94));
    ctx.save();
    if (opts.flatFold) {
      ctx.save();
      ctx.translate(g.normal.x * 4, 5);
      path(ctx, g.flap);
      ctx.fillStyle = 'rgba(8,14,30,0.35)';
      ctx.fill();
      ctx.restore();
    } else {
      ctx.shadowColor = 'rgba(8,14,30,0.5)';
      ctx.shadowBlur = 21;
      ctx.shadowOffsetX = g.normal.x * 3.8;
      ctx.shadowOffsetY = 5.4;
    }
    path(ctx, g.flap);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
    if (!opts.flatFold && opts.photo && opts.photo.complete && opts.photo.naturalWidth > 0 && opts.photoRect) {
      // Back of the page: BACK x 0.88 + photo x 0.12, mirrored as a real page would be.
      ctx.save();
      path(ctx, g.flap);
      ctx.clip();
      ctx.transform(...g.flapTransform);
      ctx.globalAlpha = opts.alpha * PAGE_CURL.backPhotoMix;
      drawCover(ctx, opts.photo, opts.photoRect);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** The part of the card that has left the flat page (u < 0): where the underlay shows. */
function clipToLifted(page: Point[], g: CurlGeometry): Point[] {
  const out: Point[] = [];
  const u = (p: Point) => -(p.x * g.normal.x + p.y * g.normal.y - g.s);
  for (let i = 0; i < page.length; i += 1) {
    const a = page[i];
    const b = page[(i + 1) % page.length];
    const va = u(a);
    const vb = u(b);
    if (va >= 0) out.push(a);
    if ((va >= 0) !== (vb >= 0)) {
      const t = va / (va - vb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, r: PhotoRect) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const scale = Math.max(r.width / iw, r.height / ih);
  const sw = r.width / scale;
  const sh = r.height / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, r.x, r.y, r.width, r.height);
}


/** Sizes the canvas for the card plus its margins (the flap may cross the tabs above), clears it and draws. */
export function paintCurl(
  canvas: HTMLCanvasElement,
  opts: {
    dpr: number;
    padX: number;
    padTop: number;
    padBottom: number;
    geometry: CurlGeometry | null;
    width: number;
    height: number;
    alpha: number;
    flatFold: boolean;
    photo: HTMLImageElement | null;
    photoRect: PhotoRect | null;
  },
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { dpr } = opts;
  const cw = Math.round((opts.width + opts.padX * 2) * dpr);
  const ch = Math.round((opts.height + opts.padTop + opts.padBottom) * dpr);
  if (canvas.width !== cw) canvas.width = cw;
  if (canvas.height !== ch) canvas.height = ch;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!opts.geometry) return;
  ctx.setTransform(dpr, 0, 0, dpr, opts.padX * dpr, opts.padTop * dpr);
  drawCurl(ctx, opts.geometry, opts);
}
