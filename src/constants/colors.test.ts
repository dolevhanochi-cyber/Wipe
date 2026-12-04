import { colors } from './colors';

describe('stage colors', () => {
  test('keeps the spec palette: white, gray, silver, gold, bright yellow, and red only for danger', () => {
    expect(colors.background).toBe('#FFFFFF');
    expect(colors.stage.fresh).toBe('#9A9A9A');
    expect(colors.stage.silver).toBe('#C0C0C0');
    expect(colors.stage.gold).toBe('#D4AF37');
    expect(colors.stage.star).toBe('#FFE500');
    expect(colors.danger).toBe('#E03131');
  });
});
