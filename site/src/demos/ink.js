// The colors and the fonts of global.css, to draw in a flat canvas. In 3D, use color() of scene.js.
//   const [sun, text] = inks('--sun', '--text');
export function inks(...names) {
  const css = getComputedStyle(document.documentElement);
  return names.map((name) => css.getPropertyValue(name).trim());
}

// Writes in a flat canvas: write(words, x, y, { size, weight, font, align, shade, max }).
export const writer = (ctx, text, color) => (words, x, y, { size = 15, weight = 500, font = text, align = 'left', shade = color, max } = {}) => {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.fillStyle = shade;
  ctx.fillText(words, x, y, max);
};

export const mix = (a, b, share) => `color-mix(in oklab, ${b} ${Math.round(share * 100)}%, ${a})`;

// count + 1 colors computed once, from color(0) to color(1).
export const shades = (count, color) => Array.from({ length: count + 1 }, (_, n) => color(n / count));

// How bright a neuron is: from nothing to a lot, through green.
export const glow = (count, night, green, sun) => shades(count, (v) => (v < 0.6 ? mix(night, green, v / 0.6) : mix(green, sun, (v - 0.6) / 0.4)));
