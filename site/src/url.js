// Address of a page or a file of this website, also when it is published in a sub-folder, as on GitHub Pages.
export const url = (path) => import.meta.env.BASE_URL.replace(/\/$/, '') + path;
