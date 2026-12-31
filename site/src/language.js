// The website in two languages. English is written in the pages, at the usual addresses. French is the same pages under /fr/,
// with the translations of french.js. In a page or a component:
//   const { t, url, number } = language(Astro);
//   t('Say hello')                // the text in the language of the page, or in English if french.js does not have it yet: the build names it
//   t('{n} games', { n: 5 })      // with values inside
//   url('/about/')                // the address of the page in the same language
//   number(10000), number(1.76, 1)
import { fill, number } from './format.js';
import french from './french.js';
import { url as address } from './url.js';

// What exists in French: each one has its file in pages/fr/.
const inFrench = (path) => ['/', '/sandbox/', '/scores/', '/engine-room/', '/about/'].includes(path) || path.startsWith('/projects/');

export function language({ currentLocale, url: { pathname } }) {
  const lang = currentLocale === 'fr' ? 'fr' : 'en';
  const isFrench = lang === 'fr';
  const page = `/${pathname.slice(address(isFrench ? '/fr/' : '/').length)}`;
  return {
    lang,
    url: (path) => address(isFrench && inFrench(path.split('#')[0]) ? `/fr${path}` : path),
    t: (text, values) => {
      if (isFrench && !french[text] && /[a-z%]/i.test(text)) console.warn(`Not in french.js yet: ${text}`);
      return fill((isFrench && french[text]) || text, values);
    },
    number: (value, digits) => number(lang, value, digits),
    // The addresses of this page in both languages, when it has both.
    both: inFrench(page) && { en: address(page), fr: address(`/fr${page}`) },
  };
}
