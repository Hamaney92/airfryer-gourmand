export function initSiteNavigation(root = document) {
  const button = root.querySelector('[aria-controls="primary-navigation"]');
  const navigation = root.querySelector('#primary-navigation');
  if (!button || !navigation) return;
  const groups = [...navigation.querySelectorAll('details')];
  function closeGroups(except) {
    for (const group of groups) if (group !== except) group.open = false;
  }
  function setOpen(open) {
    if (!open) closeGroups();
    navigation.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  }
  button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
  for (const group of groups) {
    group.addEventListener('toggle', () => { if (group.open) closeGroups(group); });
  }
  navigation.addEventListener('click', event => {
    if (event.target.closest('a')) setOpen(false);
  });
  const outside = event => {
    if (!navigation.contains(event.target) && !button.contains(event.target)) setOpen(false);
  };
  root.addEventListener('click', outside);
  root.addEventListener('focusin', event => {
    outside(event);
    if (navigation.contains(event.target)) closeGroups(event.target.closest('details'));
  });
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const active = groups.find(group => group.open);
    if (active) {
      active.open = false;
      active.querySelector('summary').focus();
    } else if (button.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      button.focus();
    }
  });
  root.defaultView.matchMedia('(max-width: 1100px)').addEventListener('change', () => setOpen(false));
  setOpen(false);
}
