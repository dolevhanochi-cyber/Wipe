// @ts-nocheck
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { photoScrim, photoScrimPill } from './photo-scrim';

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

  test.each(['profile.tsx', 'stars.tsx'])('%s draws the tile count with the pill and no colour of its own', (file) => {
    const source = readFileSync(join(__dirname, '../app/(app)/(tabs)', file), 'utf8');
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
