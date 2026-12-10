import { colors } from './colors';

describe('stage colors', () => {
  test('uses the theme B light navy palette (decision 66)', () => {
    expect(colors.background).toBe('#3B5176');
    expect(colors.card).toBe('#4A6290');
    expect(colors.text).toBe('#FAF6EE');
    expect(colors.muted).toBe('#E1E7F0');
    expect(colors.gold).toBe('#FFC928');
    expect(colors.ink).toBe('#1E1A12');
    expect(colors.like).toBe('#A6F5D6');
    expect(colors.unlike).toBe('#FFDFDA');
    expect(colors.badgeBg).toBe('#FF6B6B');
    expect(colors.focus).toBe('#FFC928');
    expect(colors.stage.goldOutline).toBe('#FFE9B0');
  });
});
