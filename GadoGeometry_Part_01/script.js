// GadoGeometry: search and filter the game library.
const search = document.getElementById('search');
const cards = [...document.querySelectorAll('.game')];
const filters = [...document.querySelectorAll('[data-filter]')];
let category = 'all';
function updateLibrary() {
  const query = search.value.trim().toLowerCase();
  let visible = 0;
  for (const card of cards) {
    const matchesCategory = category === 'all' || card.dataset.category === category;
    const matchesSearch = card.dataset.name.includes(query);
    card.hidden = !(matchesCategory && matchesSearch);
    if (!card.hidden) visible++;
  }
  document.getElementById('count').textContent = `${visible} ${visible === 1 ? 'game' : 'games'}`;
  document.getElementById('empty').hidden = visible !== 0;
}
search.addEventListener('input', updateLibrary);
for (const button of filters) {
  button.addEventListener('click', () => {
    category = button.dataset.filter;
    for (const filter of filters) {
      const selected = filter === button;
      filter.classList.toggle('active', selected);
      filter.setAttribute('aria-pressed', String(selected));
    }
    updateLibrary();
  });
}
updateLibrary();
