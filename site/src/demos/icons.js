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
