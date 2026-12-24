// − and +, and the lists that open (Choice.astro). The radio buttons inside keep the choice: the games only listen to them.
const close = (menu) => {
  menu.classList.remove('opened');
  menu.querySelector('.open').setAttribute('aria-expanded', 'false');
};

document.addEventListener('click', ({ target }) => {
  const opened = document.querySelector('.menu.opened');
  if (opened && !target.closest('.opened label')) close(opened);

  const button = target.closest('.pick .values > button');
  if (!button) return;
  const pick = button.closest('.pick');
  const options = [...pick.querySelectorAll('input')].filter((input) => !input.disabled && !input.closest('label').hidden);
  const chosen = options.findIndex((input) => input.checked);
  if (!button.matches('.open')) options[chosen + (button.matches('.more') ? 1 : -1)]?.click();
  else if (pick !== opened) {
    pick.querySelectorAll('label:not([hidden])').forEach((label, n) => label.style.setProperty('--row', n + 1));
    button.dataset.chosen = options[chosen]?.closest('label').textContent.trim() ?? '';
    pick.classList.add('opened');
    button.setAttribute('aria-expanded', 'true');
    options[chosen]?.focus({ preventScroll: true });
  }
});

// A click on a name chooses it and closes the list. The arrows only move the choice: they also make clicks, without a pointer.
document.addEventListener('pointerup', ({ target }) => {
  const menu = target.closest('.opened label')?.closest('.menu');
  if (menu) setTimeout(() => close(menu));
});
document.addEventListener('keydown', (event) => {
  const menu = document.querySelector('.menu.opened');
  if (!menu || !['Enter', 'Escape', 'Tab', ' '].includes(event.key)) return;
  if (event.key !== 'Tab') event.preventDefault();
  close(menu);
  if (event.key !== 'Tab') menu.querySelector('.open').focus();
});

// How many values there are between − and +, and the place of each (controls.css draws the squares). A game can hide some of them.
for (const values of document.querySelectorAll('.steps .values')) {
  const count = () => {
    const shown = [...values.querySelectorAll('label:not([hidden])')];
    values.style.setProperty('--count', shown.length);
    shown.forEach((label, n) => label.style.setProperty('--n', n));
  };
  count();
  new MutationObserver(count).observe(values, { subtree: true, attributeFilter: ['hidden'] });
}
