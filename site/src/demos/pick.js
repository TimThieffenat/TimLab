// A row of choices (.pick in controls.css), read and set like a menu.
export const pickOf = (fieldset) => ({
  get value() { return fieldset.querySelector(':checked').value; },
  set value(value) { fieldset.querySelector(`[value="${value}"]`).checked = true; },
  set disabled(off) { fieldset.disabled = off; },
  onChange: (action) => fieldset.addEventListener('change', action),
});
