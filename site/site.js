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

const filters = [...document.querySelectorAll('.filter button')];

filters.forEach((button) => {
  button.addEventListener('click', () => {
    filters.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    document.querySelectorAll('.mix [data-status]').forEach((tile) => {
      tile.hidden = button.dataset.show !== 'all' && tile.dataset.status !== button.dataset.show;
    });
  });
});

const opener = document.querySelector('.zoom-open');

if (main && opener) {
  const numberOf = (src) => (src.match(/\/(\d+)-(?:720|1440)\.webp/) || [])[1];
  const photos = thumbs.length ? thumbs.map((thumb) => thumb.dataset.n) : [numberOf(main.getAttribute('src'))];
  const fullUrl = (n) => main.getAttribute('src').replace(/\/\d+-(?:720|1440)\.webp/, `/${n}-full.webp`);
  let box;
  let pan;
  let image;
  let index = 0;
  let start = null;
  let moved = false;
  let returnTo = null;

  const show = (next) => {
    index = (next + photos.length) % photos.length;
    pan.classList.remove('is-zoomed');
    image.style.width = '';
    image.src = fullUrl(photos[index]);
  };

  const close = () => {
    box.classList.remove('is-open');
    document.body.classList.remove('zoom-lock');
    if (returnTo) returnTo.focus();
  };

  const build = () => {
    box = document.createElement('div');
    box.className = 'zoom';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Photo viewer');
    box.innerHTML = '<div class="zoom-pan"><img alt="" draggable="false"></div>'
      + '<button class="zoom-close" type="button" aria-label="Close"><span></span><span></span></button>'
      + (photos.length > 1 ? '<button class="zoom-prev" type="button" aria-label="Previous photo"></button><button class="zoom-next" type="button" aria-label="Next photo"></button>' : '');
    document.body.append(box);
    pan = box.querySelector('.zoom-pan');
    image = pan.querySelector('img');
    box.querySelector('.zoom-close').addEventListener('click', close);
    if (photos.length > 1) {
      box.querySelector('.zoom-prev').addEventListener('click', () => show(index - 1));
      box.querySelector('.zoom-next').addEventListener('click', () => show(index + 1));
    }
    pan.addEventListener('pointerdown', (event) => {
      start = { x: event.clientX, y: event.clientY, left: pan.scrollLeft, top: pan.scrollTop };
      moved = false;
    });
    pan.addEventListener('pointermove', (event) => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (event.pointerType === 'mouse' && pan.classList.contains('is-zoomed')) {
        pan.scrollLeft = start.left - dx;
        pan.scrollTop = start.top - dy;
      }
    });
    window.addEventListener('pointerup', () => {
      start = null;
    });
    pan.addEventListener('click', (event) => {
      if (moved) return;
      if (pan.classList.contains('is-zoomed')) {
        pan.classList.remove('is-zoomed');
        image.style.width = '';
        return;
      }
      const fitted = image.getBoundingClientRect();
      const fx = (event.clientX - fitted.left) / fitted.width;
      const fy = (event.clientY - fitted.top) / fitted.height;
      const width = Math.max(image.naturalWidth, fitted.width * 1.8);
      pan.classList.add('is-zoomed');
      image.style.width = `${width}px`;
      pan.scrollLeft = fx * width - pan.clientWidth / 2;
      pan.scrollTop = fy * width * (fitted.height / fitted.width) - pan.clientHeight / 2;
    });
    document.addEventListener('keydown', (event) => {
      if (!box.classList.contains('is-open')) return;
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') show(index - 1);
      if (event.key === 'ArrowRight') show(index + 1);
    });
  };

  const open = (trigger) => {
    if (!box) build();
    returnTo = trigger;
    const current = thumbs.findIndex((thumb) => thumb.hasAttribute('aria-current'));
    box.classList.add('is-open');
    document.body.classList.add('zoom-lock');
    show(current > -1 ? current : 0);
    box.querySelector('.zoom-close').focus();
  };

  opener.addEventListener('click', () => open(opener));
  main.addEventListener('click', () => open(opener));
}

const hero = document.querySelector('[data-banner]');

if (hero) {
  const slides = [...hero.querySelectorAll('.banner-slide')];
  const pieces = [...hero.querySelectorAll('.banner-piece')];
  const dots = [...hero.querySelectorAll('.banner-dots button')];
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let at = 0;
  let timer = null;
  let held = false;

  const go = (next) => {
    at = (next + slides.length) % slides.length;
    [slides, pieces].forEach((set) => set.forEach((el, i) => el.classList.toggle('is-on', i === at)));
    dots.forEach((dot, i) => dot.setAttribute('aria-pressed', String(i === at)));
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
  };
  const play = () => {
    if (still || held || timer || document.hidden) return;
    timer = setInterval(() => go(at + 1), 7000);
  };

  dots.forEach((dot, i) => {
    dot.addEventListener('click', () => {
      held = true;
      stop();
      go(i);
    });
  });
  hero.addEventListener('pointerenter', stop);
  hero.addEventListener('pointerleave', play);
  hero.addEventListener('focusin', stop);
  hero.addEventListener('focusout', play);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : play()));
  play();
}
