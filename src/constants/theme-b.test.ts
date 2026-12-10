// @ts-nocheck
import fs from 'node:fs';
import path from 'node:path';

import { colors } from './colors';
import { feedSep } from './feed-sep';
import { PAGE_CURL } from '@/lib/page-curl';

import contrastPairs from './__fixtures__/theme-b-contrast.json';


const round2 = (x: number) => Math.round(x * 100) / 100;

/** Decision 66: the old dark palette must not come back in any component. */
const OLD_DARK_HEXES = ['#0B1424', '#162033', '#18233A', '#152033', '#1C2A40', '#A8B4C8', '#24324B', '#2C3D59'];
/** The only allowed place: the theme_b token on_badge (#0B1424, dark digits on the red badge). */
const ALLOWED = new Set([path.join('src', 'constants', 'colors.ts')]);

const ROOT = path.resolve(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__fixtures__' || entry.name === 'test' ? [] : sourceFiles(full);
    if (!/\.(tsx?|css|js)$/.test(entry.name) || /\.test\./.test(entry.name)) return [];
    return [full];
  });
}

function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function ratio(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('theme B (decision 66)', () => {
  test('no old dark hex in src components', () => {
    const hits: string[] = [];
    for (const file of sourceFiles(path.join(ROOT, 'src'))) {
      const rel = path.relative(ROOT, file);
      if (ALLOWED.has(rel)) continue;
      const text = fs.readFileSync(file, 'utf8').toUpperCase();
      for (const hex of OLD_DARK_HEXES) if (text.includes(hex)) hits.push(`${rel}: ${hex}`);
    }
    expect(hits).toEqual([]);
  });

  test('colors.ts keeps #0B1424 only as on_badge', () => {
    const text = fs.readFileSync(path.join(ROOT, 'src', 'constants', 'colors.ts'), 'utf8').toUpperCase();
    for (const hex of OLD_DARK_HEXES) {
      const count = text.split(hex).length - 1;
      expect(count).toBe(hex === '#0B1424' ? 1 : 0);
    }
    expect(colors.onBadge).toBe('#0B1424');
  });

  test('the PWA shell uses the theme B background', () => {
    const files = ['app.json', 'public/manifest.json', 'public/manifest.webmanifest', 'public/index.html', 'public/expo-reset.css', 'src/global.css'];
    for (const file of files) {
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8').toUpperCase();
      expect(text).not.toContain('#0B1424');
      expect(text).toContain('#3B5176');
    }
  });

  test('single mode: nothing reads prefers-color-scheme or the device scheme', () => {
    for (const file of sourceFiles(path.join(ROOT, 'src'))) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text).not.toMatch(/prefers-color-scheme|useColorScheme|Appearance\./);
    }
  });

  test('all 105 contrast pairs pass', () => {
    expect(contrastPairs).toHaveLength(105);
    for (const pair of contrastPairs) {
      expect(ratio(pair.fg, pair.bg)).toBeGreaterThanOrEqual(pair.min - 0.005);
    }
  });

  test('the palette in code matches the contrast table colors', () => {
    expect(colors.background).toBe('#3B5176');
    expect(colors.card).toBe('#4A6290');
    expect(colors.text).toBe('#FAF6EE');
    expect(colors.muted).toBe('#E1E7F0');
    expect(colors.link).toBe('#FFE07A');
    expect(colors.like).toBe('#A6F5D6');
    expect(colors.unlike).toBe('#FFDFDA');
    expect(colors.danger).toBe('#FFDFDA');
    expect(colors.inputBorder).toBe('#B3C1DA');
    expect(colors.sunken).toBe('#324766');
    expect(colors.textPlaceholder).toBe('#D3DBE8');
    // Code pairs that the table relies on.
    expect(ratio(colors.link, colors.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.gold, colors.card)).toBeLessThan(4.5); // why gold text uses link
    expect(ratio(colors.like, colors.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.unlike, colors.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.muted, colors.card)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.textPlaceholder, colors.sunken)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.inputBorder, colors.sunken)).toBeGreaterThanOrEqual(3);
  });
});


describe('theme B: chips and inactive tabs (Wipe approved #324766, 18:44)', () => {
  const { sunken, bg } = colors;
  test('chips, inactive home tabs and elevated wells use sunken #324766', () => {
    expect(sunken).toBe('#324766');
    expect(colors.elevated).toBe(sunken);
    expect(feedSep.sectionHeaderCompact.chipBg).toBe(sunken);
  });

  test('text on sunken chips passes AA', () => {
    const pairs: [string, string, number, string][] = [
      [colors.text, sunken, 4.5, 'inactive home tab label / chip text'],
      [colors.muted, sunken, 4.5, 'secondary text on a chip'],
      [colors.link, sunken, 4.5, 'link or gold text on a chip'],
      [colors.upText, sunken, 4.5, 'green text on a chip'],
      [colors.downText, sunken, 4.5, 'red text on a chip'],
    ];
    for (const [fg, bgc, min, name] of pairs) {
      expect({ name, ok: ratio(fg, bgc) >= min }).toEqual({ name, ok: true });
    }
    // The active home tab is gold with on_gold text.
    expect(ratio(colors.ink, colors.gold)).toBeGreaterThanOrEqual(4.5);
  });

  test('record: the sunken fill itself against the page and the card (not a text pair, no WCAG minimum)', () => {
    // 1.18:1 vs page #3B5176, 1.54:1 vs card #4A6290.
    expect(round2(ratio(sunken, bg))).toBe(1.18);
    expect(round2(ratio(sunken, colors.card))).toBe(1.54);
  });
});

describe('theme B: page curl colors', () => {
  test('back of the page is the card surface, the underlay dims toward sunken', () => {
    expect(PAGE_CURL.backColor).toBe(colors.cardTop);
    expect(PAGE_CURL.backColor).toBe('#4A6290');
    expect(PAGE_CURL.underlayDimColor).toBe(colors.sunken);
    expect(PAGE_CURL.underlayDimColor).toBe('#324766');
    expect(PAGE_CURL.haloGold).toBe('#FFC928');
  });
});
