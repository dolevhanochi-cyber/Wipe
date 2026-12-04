import { colors } from './colors';

describe('stage colors', () => {
  test('uses the v4 navy palette', () => {
    expect(colors.background).toBe('#0B1424');
    expect(colors.card).toBe('#162033');
    expect(colors.text).toBe('#F7F2E8');
    expect(colors.muted).toBe('#A8B4C8');
    expect(colors.gold).toBe('#FFC928');
    expect(colors.ink).toBe('#1E1A12');
    expect(colors.like).toBe('#4ADEA8');
    expect(colors.unlike).toBe('#FF6B6B');
    expect(colors.focus).toBe('#FFC928');
    expect(colors.stage.goldOutline).toBe('#FFE9B0');
  });
});
