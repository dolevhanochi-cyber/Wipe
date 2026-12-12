// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { photoScrim, photoScrimPanel, photoScrimPill, swipeLabelFill, swipeLabelPill } from './photo-scrim';

type Rgb = [number, number, number];

function hex(value: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(value);
  if (!m) throw new Error(`not a #rrggbb colour: ${value}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(value: string): { rgb: Rgb; a: number } {
  const m = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(value);
  if (!m) throw new Error(`not an rgba() colour: ${value}`);
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: Number(m[4]) };
}

function over(top: { rgb: Rgb; a: number }, under: Rgb): Rgb {
  return top.rgb.map((c, i) => Math.round(c * top.a + under[i] * (1 - top.a))) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const MID_GREY: Rgb = [128, 128, 128];

describe('B-1 like count on a photo tile', () => {
  test('the reported problem: the old cream count on a white photo is about 1.1:1', () => {
    expect(contrast(hex('#F7F2E8'), WHITE)).toBeLessThan(1.2);
  });

  test.each([
    ['a white photo (worst case)', WHITE],
    ['a mid grey photo', MID_GREY],
    ['a black photo', BLACK],
  ])('the count reaches 4.5:1 (WCAG AA) on %s', (_name, photo) => {
    const pill = over(rgba(photoScrim.background), photo);
    expect(contrast(hex(photoScrim.text), pill)).toBeGreaterThanOrEqual(4.5);
  });

  test('on white the margin is comfortable (at least 7:1), so a small change cannot drop it under 4.5', () => {
    const pill = over(rgba(photoScrim.background), WHITE);
    expect(contrast(hex(photoScrim.text), pill)).toBeGreaterThanOrEqual(7);
  });

  test('the pill style carries both colours', () => {
    expect(photoScrimPill.backgroundColor).toBe(photoScrim.background);
    expect(photoScrimPill.color).toBe(photoScrim.text);
  });

  // v7.8a: the profile gallery tile moved to components/profile/parts.tsx (shared with /u/[username]).
  test.each(['../components/profile/parts.tsx', '../app/(app)/(tabs)/stars.tsx'])('%s draws the tile count with the pill and no colour of its own', (file) => {
    const source = readFileSync(join(__dirname, file), 'utf8');
    const block = /tileLikes: \{([\s\S]*?)\n  \},/.exec(source)?.[1] ?? '';
    expect(block).toContain('...photoScrimPill');
    expect(block).not.toMatch(/\bcolor:|backgroundColor:/);
    expect(source).toContain("from '@/constants/photo-scrim'");
  });

  test('the pill colours are fixed, not theme tokens (a theme cannot make it light-on-light)', () => {
    const source = readFileSync(join(__dirname, 'photo-scrim.ts'), 'utf8');
    expect(source).not.toMatch(/from '\.\/colors'|from '@\/constants\/(colors|theme)'/);
  });
});

const styleBlock = (source: string, name: string) => new RegExp(`\\b${name}: \\{([\\s\\S]*?)\\n  \\},`).exec(source)?.[1] ?? '';

describe('B-2 photo of the week: name, handle and likes on a photo', () => {
  const source = readFileSync(join(__dirname, '../app/(app)/(tabs)/stars.tsx'), 'utf8');

  test('the reported problem: cream / muted text straight on a white photo is under 1.2:1', () => {
    expect(contrast(hex('#FAF6EE'), WHITE)).toBeLessThan(1.2);
  });

  test.each([
    ['name', photoScrim.text],
    ['likes', photoScrim.text],
    ['handle', photoScrim.textMuted],
  ])('%s reaches 4.5:1 on the scrim over white, grey and black photos', (_name, text) => {
    for (const photo of [WHITE, MID_GREY, BLACK]) {
      expect(contrast(hex(text), over(rgba(photoScrimPanel.backgroundColor), photo))).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('the footer row carries the scrim and the three texts use the scrim colours', () => {
    expect(styleBlock(source, 'heroFoot')).toContain('...photoScrimPanel');
    expect(styleBlock(source, 'heroName')).toContain('color: photoScrim.text');
    expect(styleBlock(source, 'heroLikes')).toContain('color: photoScrim.text');
    expect(styleBlock(source, 'heroHandle')).toContain('color: photoScrim.textMuted');
    expect(source).toMatch(/style=\{styles\.heroFoot\}[\s\S]*heroName[\s\S]*heroHandle[\s\S]*heroLikes/);
  });
});

describe('swipe labels on a photo have an opaque fill', () => {
  test.each([
    ['up', swipeLabelFill.up],
    ['down', swipeLabelFill.down],
  ])('%s: white on the fill is at least 4.5:1 (the photo cannot show through)', (_dir, fill) => {
    expect(contrast(hex(swipeLabelFill.text), hex(fill))).toBeGreaterThanOrEqual(4.5);
    expect(fill).toMatch(/^#[0-9A-F]{6}$/i);
  });

  test('PhotoCard and BinCard use the pill and a fill for each direction', () => {
    const card = readFileSync(join(__dirname, '../components/feed/PhotoCard.tsx'), 'utf8');
    expect(styleBlock(card, 'swipeLabel')).toContain('...swipeLabelPill');
    expect(styleBlock(card, 'swipeLabel')).toContain('backgroundColor: swipeLabelFill.up');
    expect(styleBlock(card, 'swipeLabelLeft')).toContain('backgroundColor: swipeLabelFill.down');
    const bin = readFileSync(join(__dirname, '../components/bin/BinCard.tsx'), 'utf8');
    expect(styleBlock(bin, 'swipeLabel')).toContain('...swipeLabelPill');
    expect(bin).toContain('swipeRescue: { right: 20, backgroundColor: swipeLabelFill.up }');
    expect(bin).toContain('swipeSkip: { left: 20, backgroundColor: swipeLabelFill.down }');
    expect(swipeLabelPill.color).toBe(swipeLabelFill.text);
  });
});
