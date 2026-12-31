import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const css = readFileSync('tokens.css', 'utf8');
const token = (name: string, theme: number) => css.match(new RegExp(`--${name}: light-dark\\((#\\w{6}), (#\\w{6})\\)`))![theme + 1]!;
const luminance = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);

for (const [theme, label] of ['világos', 'sötét'].entries()) {
  test(`${label} téma: a szövegszínek kontrasztja legalább 4,5`, () => {
    for (const text of ['ink', 'soft', 'accent', 'ok']) for (const ground of ['paper', 'raised', 'tint']) {
      const [a, b] = [luminance(token(text, theme)), luminance(token(ground, theme))].sort((x, y) => y - x) as [number, number];
      expect((a + 0.05) / (b + 0.05), `--${text} a --${ground} színen`).toBeGreaterThanOrEqual(4.5);
    }
    // A főoldal fejrészének --rule színű pixelei a szöveg mögé is kerülhetnek.
    for (const text of ['ink', 'soft', 'accent']) {
      const [a, b] = [luminance(token(text, theme)), luminance(token('rule', theme))].sort((x, y) => y - x) as [number, number];
      expect((a + 0.05) / (b + 0.05), `--${text} a --rule színen`).toBeGreaterThanOrEqual(4.5);
    }
  });
}
