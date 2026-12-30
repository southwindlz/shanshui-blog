(() => {
  const el = s => document.querySelector(s), all = s => Array.from(document.querySelectorAll(s));
  // Fit custom names to the open sky, including after the brush font loads.
  const name = el('#blog-name');
  if (name) {
    const text = name.querySelector('span');
    function fitName() {
      name.style.fontSize = '';
      if (text.scrollWidth > text.clientWidth) {
        const size = parseFloat(getComputedStyle(name).fontSize);
        name.style.fontSize = Math.max(18, size * (text.clientWidth - 2) / text.scrollWidth) + 'px';
      }
    }
    new ResizeObserver(fitName).observe(el('.hero'));
    document.fonts.ready.then(fitName);
  }
  const panel = el('#panel'), setting = el('#setting'), menu = el('.hamburger'), nav = el('#navigation');
  function togglePanel(value) {
    setting.setAttribute('aria-expanded', value);
    panel.hidden = !value;
  }
  function toggleNav(value) {
    menu.setAttribute('aria-expanded', value);
    nav.classList.toggle('expanded', value);
  }
  setting.onclick = () => { toggleNav(false); togglePanel(panel.hidden); };
  menu.onclick = () => { togglePanel(false); toggleNav(!nav.classList.contains('expanded')); };
  document.addEventListener('click', e => {
    if (!panel.contains(e.target) && !setting.contains(e.target)) togglePanel(false);
    if (!menu.contains(e.target)) toggleNav(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!panel.hidden) { togglePanel(false); setting.focus(); }
      if (nav.classList.contains('expanded')) { toggleNav(false); menu.focus(); }
    }
    if (e.key === '/' && !e.altKey && !e.ctrlKey && !e.metaKey && !el('dialog[open]') &&
        !e.target.closest('input,textarea,[contenteditable]')) {
      e.preventDefault();
      el('#find').click();
    }
  });
  all('dialog').forEach(dialog => {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('click', e => {
      const r = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right ||
        e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
    });
  });
  const search = el('#search'), input = el('#search input');
  function results() {
    const words = input.value.toLowerCase().trim().split(/\s+/);
    const ranked = all('[data-search]').map((a, i) => {
      const title = a.querySelector('strong').textContent.toLowerCase();
      const category = a.querySelector('span').textContent.toLowerCase();
      a.hidden = !words.every(w => a.dataset.search.includes(w));
      const score = words.reduce((n, word) => n + (title.includes(word) ? 2 : category.includes(word) ? 1 : 0), 0);
      if (!a.dataset.ordinal) a.dataset.ordinal = String(i);
      return { a, score, order: Number(a.dataset.ordinal) };
    });
    ranked.sort((a,b) => b.score - a.score || a.order - b.order);
    const container = el('.results');
    container.replaceChildren(...ranked.map(r => r.a));
    container.scrollTop = 0;
    const count = ranked.filter(r => !r.a.hidden).length;
    el('.result-hint').textContent = count ? '共 '+count+' 篇文章' : '没有找到相关文章，换个词试试。';
  }
  input.oninput = results;
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) el('[data-search]:not([hidden])')?.click();
  };
  el('#find').onclick = () => { results(); search.showModal(); input.focus(); input.select(); };
  all('[data-filter]').forEach(b => b.onclick = () => {
    let count = 0;
    all('[data-filter]').forEach(other => other.setAttribute('aria-pressed', b === other));
    all('[data-category]').forEach(card => {
      card.hidden = !!b.dataset.filter && b.dataset.filter !== card.dataset.category;
      if (!card.hidden) count++;
    });
    el('#filtered').textContent = b.textContent + '，共 ' +count+ ' 篇文章';
  });
  const viewer = el('#viewer'), art = all('[data-art]');
  let current = 0;
  function view(index) {
    current = (index + art.length) % art.length;
    const img = art[current].querySelector('img');
    el('#viewer h2').textContent = img.alt;
    el('#big-frame').dataset.paint = art[current].dataset.art;
    el('#big-art').src = img.src;
    el('#big-art').alt = img.alt;
    if (!viewer.open) viewer.showModal();
  }
  art.forEach((a,i) => a.onclick = () => view(i));
  all('[data-step]').forEach(b => b.onclick = () => view(current + Number(b.dataset.step)));
  viewer?.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') view(current-1);
    if (e.key === 'ArrowRight') view(current+1);
  });
  const up = el('.backtop');
  function updateTop() { up.hidden = scrollY < 540; }
  up.onclick = () => window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  window.addEventListener('scroll', updateTop, {passive:true});
  updateTop();
})();
