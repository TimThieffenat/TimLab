// The translations of french.js in the browser, for texts that change while the page is open. Only French pages load them.
// In .astro templates, use language.js, which works the same way.
import { fill, number as write } from './format.js';

const lang = globalThis.document?.documentElement.lang === 'fr' ? 'fr' : 'en';
const french = lang === 'fr' ? (await import('./french.js')).default : {};

export const t = (text, values) => fill(french[text] ?? text, values);
export const number = (value, digits) => write(lang, value, digits);
