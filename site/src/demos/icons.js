// Small drawings for the menus of the games, as SVG text. They take the color of the words next to them.
const svg = (width, inside) =>
  `<svg class="icon" viewBox="0 0 ${width} 20" width="${width}" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${inside}</svg>`;

// A network with its hidden layers, given by their number of neurons: more dots for more neurons.
export function networkIcon(hidden) {
  const columns = [3, ...hidden.map((size) => Math.max(2, Math.min(5, Math.log2(size) - 1))), 2].map(Math.round);
  const at = (c, i) => [3 + c * 11, 10 + (i - (columns[c] - 1) / 2) * 4.2];
  const dots = columns.flatMap((count, c) => Array.from({ length: count }, (_, i) => at(c, i)));
  const lines = columns.slice(1).flatMap((count, c) => Array.from({ length: count * columns[c] }, (_, n) => [...at(c, n % columns[c]), ...at(c + 1, Math.floor(n / columns[c]))]));
  return svg(columns.length * 11 - 5, `<path stroke-width=".5" opacity=".6" d="${lines.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('')}"/>${
    dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="currentColor" stroke="none"/>`).join('')}`);
}

// Lines of sight around a car. None: a closed eye.
export function sightIcon(count) {
  if (!count) return svg(26, '<path d="M3 8q10 9 20 0M7 11l-2 3M13 12.500v3.500M19 11l2 3"/>');
  const ends = Array.from({ length: count }, (_, n) => [13 + 12 * Math.cos((n / count) * 2 * Math.PI), 10 + 9 * Math.sin((n / count) * 2 * Math.PI)]);
  return svg(26, `<path stroke-width=".8" d="${ends.map(([x, y]) => `M13 10L${x.toFixed(1)} ${y.toFixed(1)}`).join('')}"/>`);
}

export const speedIcon = (arrows) => svg(26, `<path stroke-width="2" d="${Array.from({ length: arrows }, (_, n) => `M${2 + n * 6} 5l5 5-5 5`).join('')}"/>`);

// How strong an AI is, from 0 to 1.
export const levelIcon = (share) =>
  svg(40, `<path stroke-width="6" opacity=".25" d="M0 10h40"/><path stroke-width="6" d="M0 10h${Math.round(share * 40)}"/>`);
