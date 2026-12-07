import { contrastRatio, parseHexColor } from './contrast';

describe('contrast', () => {
  it('parses short and long hex colours', () => {
    expect(parseHexColor('#fff')).toEqual([255, 255, 255]);
    expect(parseHexColor('#A6a6A6')).toEqual([166, 166, 166]);
    expect(parseHexColor('red')).toBeNull();
  });

  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#000', '#000')).toBe(1);
  });

  it('rejects non-hex input', () => {
    expect(() => contrastRatio('rgb(0,0,0)', '#000')).toThrow(/Not a hex colour/);
  });
});
