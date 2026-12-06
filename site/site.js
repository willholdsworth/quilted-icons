const main = document.querySelector('.gallery-main');
const thumbs = [...document.querySelectorAll('.thumb')];

thumbs.forEach((thumb) => {
  thumb.addEventListener('click', () => {
    const swap = (value) => value.replace(/\/\d+-(720|1440)\.webp/g, `/${thumb.dataset.n}-$1.webp`);
    main.srcset = swap(main.srcset);
    main.src = swap(main.getAttribute('src'));
    thumbs.forEach((t) => t.removeAttribute('aria-current'));
    thumb.setAttribute('aria-current', 'true');
  });
});

const form = document.querySelector('.form');

if (form) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const order = (data.get('order') || '').trim();
    const subject = order ? `Order ${order}` : 'Quilt enquiry';
    const body = `${data.get('message')}\n\n${data.get('name')}`;
    location.href = `mailto:${form.dataset.mail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });
}

const thanks = document.querySelector('[data-thanks]');

if (thanks) {
  const names = JSON.parse(thanks.dataset.thanks);
  const name = names[new URLSearchParams(location.search).get('quilt')];
  if (name) thanks.querySelector('[data-thanks-name]').textContent = name;
}

const blocks = [...document.querySelectorAll('.block')];

if ('IntersectionObserver' in window) {
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.remove('sew-wait');
      seen.unobserve(entry.target);
    });
  }, { threshold: 0.25 });
  blocks.forEach((el) => {
    el.classList.add('sew-wait');
    seen.observe(el);
  });
}

const toggle = document.querySelector('.menu-toggle');
const menu = document.querySelector('.menu');

if (toggle && menu) {
  const setMenu = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
    menu.classList.toggle('is-open', open);
    document.body.classList.toggle('menu-open', open);
  };
  toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMenu(false);
  });
}
