// What both languages need to write a text, on the server (language.js) and in the browser (translate.js).

// Puts values in a text: fill('{n} games', { n: 5 }) is '5 games'.
export const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);

// 10,000 and 1.76 in English, 10 000 and 1,76 in French. With digits, always as many after the point.
export function number(lang, value, digits) {
  const text = digits === undefined ? value.toLocaleString(lang) : value.toFixed(digits);
  return lang === 'fr' ? text.replaceAll('\u202f', '\u00a0').replace('.', ',') : text;
}
