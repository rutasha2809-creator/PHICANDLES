// PWA: регистрация service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const CATALOG_PATH = document.body.dataset.catalogPath || './data/catalog.json';
const STORAGE_KEY = 'phicandles-cart-v1';
const CLIENT_ID_STORAGE_KEY = 'phicandles-client-id';
const CLIENT_ID_COOKIE_NAME = 'phicid';

/** Адрес главной страницы без index.html (чтобы не плодить дубли в поиске). */
function homePageUrl(suffix = '') {
  const root = document.body.dataset.rootPath || './';
  return `${root}${suffix}`;
}

async function loadCatalog() {
  const inlineCatalog = document.querySelector('#phicandles-catalog-json');
  if (inlineCatalog?.textContent) {
    try {
      return JSON.parse(inlineCatalog.textContent);
    } catch {
      // Если встроенный JSON битый, пробуем fetch как запасной вариант.
    }
  }
  const response = await fetch(CATALOG_PATH, { cache: 'no-store' });
  if (!response.ok) throw new Error('Не удалось загрузить каталог');
  return response.json();
}

function formatPrice(price) {
  // Единый формат цены для всего интерфейса.
  return new Intl.NumberFormat('ru-RU').format(price) + ' ₽';
}

/** id аромата → отображаемое имя (как в catalog.aromas). */
function buildAromaMap(catalog) {
  const map = new Map();
  const list = catalog?.aromas;
  if (!Array.isArray(list)) return map;
  for (const a of list) {
    if (a && a.id != null) map.set(String(a.id).trim(), a.name != null ? String(a.name) : String(a.id));
  }
  return map;
}

/** По id из корзины/опций; если id неизвестен — возвращаем строку как есть (старые данные). */
function aromaDisplayName(aromaMap, storedValue) {
  const key = String(storedValue ?? '').trim();
  if (!key) return '';
  if (aromaMap.has(key)) return aromaMap.get(key);
  return key;
}

function getProductGalleryImages(product) {
  const fallback = 'assets/img/image-placeholder.svg';
  const base = ((product.image || '') || fallback).replace(/^\.\//, '');
  const extra = Array.isArray(product.gallery) ? product.gallery : [];
  const all = [base, ...extra].filter(Boolean);
  const uniq = [...new Set(all)];
  return uniq.map((rel) => `./${rel.replace(/^\.\//, '')}`);
}

function currentPrice(product) {
  const salePrice = Number(product?.salePrice);
  const basePrice = Number(product?.price) || 0;
  return Number.isFinite(salePrice) && salePrice > 0 && salePrice < basePrice ? salePrice : basePrice;
}

function renderPriceHtml(product, options = {}) {
  const basePrice = Number(product?.price) || 0;
  const salePrice = Number(product?.salePrice);
  const current = currentPrice(product);
  if (Number.isFinite(salePrice) && salePrice > 0 && salePrice < basePrice) {
    const oldClass = options.oldClass || 'price-old';
    const currentClass = options.currentClass || 'price-current';
    return `<span class="${oldClass}">${formatPrice(basePrice)}</span><span class="${currentClass}">${formatPrice(current)}</span>`;
  }
  return `<span class="${options.currentClass || ''}">${formatPrice(current)}</span>`;
}

/** Слово перед «:» в начале сегмента — с заглавной буквы (например «диаметр» → «Диаметр»). */
function capitalizeDimensionLabel(segment) {
  const t = segment.trim();
  const prefix = segment.slice(0, segment.length - t.length);
  const m = t.match(/^([а-яёa-zё]+)(\s*:)(.*)$/i);
  if (!m) return segment;
  const word = m[1];
  const label = word.charAt(0).toLocaleUpperCase('ru-RU') + word.slice(1).toLowerCase();
  return prefix + label + m[2] + m[3];
}

/** Несколько параметров (Высота…, Диаметр…) — с новой строки; запятая в числах вроде «6,6 см» не режется. */
function formatDimensionsLines(dimensions) {
  if (!dimensions || typeof dimensions !== 'string') return '';
  const re = /\s*,\s*(?=(?:высота|диаметр|ширина|глубина|длина|вес|объем|объём|размер|набор)\s*:)/i;
  const raw = dimensions.split(re).map((s) => s.trim()).filter(Boolean);
  const parts = raw.map((s) => capitalizeDimensionLabel(s));
  if (parts.length > 1) return parts.join('\n');
  return capitalizeDimensionLabel(dimensions.trim());
}

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  // Единая точка записи корзины + уведомление подписчиков интерфейса.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
  updateCartCount();
  document.dispatchEvent(new CustomEvent('phicandles-cart-changed'));
}

function getCartCount() {
  return getCart().reduce((sum, item) => sum + item.quantity, 0);
}

function getProductCountInCart(productId) {
  return getCart()
    .filter((item) => item.productId === productId)
    .reduce((sum, item) => sum + item.quantity, 0);
}

function updateCartCount() {
  document.querySelectorAll('[data-cart-count]').forEach((node) => {
    node.textContent = getCartCount();
  });
}

function cartItemKey(productId, options) {
  // Ключ зависит от товара и набора опций (цвет/аромат и т.д.).
  const normalized = Object.entries(options || {})
    .filter(([, value]) => value)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([productId, normalized]);
}

function addToCart(product, selectedOptions = {}) {
  const cart = getCart();
  const key = cartItemKey(product.id, selectedOptions);
  const unitPrice = currentPrice(product);
  const found = cart.find((item) => item.key === key);
  if (found) {
    found.quantity += 1;
    found.price = unitPrice;
  } else {
    cart.push({
      key,
      productId: product.id,
      slug: product.slug,
      name: product.name,
      price: unitPrice,
      image: product.image,
      quantity: 1,
      selectedOptions,
    });
  }
  saveCart(cart);
  showToast(`Добавлено: ${product.name}`);
}

function updateCartItemQuantity(key, quantity) {
  const cart = getCart();
  const item = cart.find((entry) => entry.key === key);
  if (!item) return;
  item.quantity = Math.max(1, quantity);
  saveCart(cart);
}

function removeCartItem(key) {
  saveCart(getCart().filter((item) => item.key !== key));
}

function clearCart() {
  if (!getCart().length) return;
  saveCart([]);
  showToast('Корзина очищена');
}

function getCategoryMap(catalog) {
  return new Map((catalog.categories || []).map((category) => [category.id, category]));
}

function averageRating(product) {
  const reviews = product.reviews || [];
  if (!reviews.length) return null;
  const total = reviews.reduce((sum, review) => sum + (review.rating || 0), 0);
  return Math.round((total / reviews.length) * 10) / 10;
}

function renderRating(product) {
  const reviews = product.reviews || [];
  if (!reviews.length) return '';
  const avg = averageRating(product);
  return `★ ${avg} · ${reviews.length} отзыв${declension(reviews.length, ['','а','ов'])}`;
}

/** Для карточки товара: число и текст отзывов отдельно от звёзд. */
function getRatingSummary(product) {
  const reviews = product.reviews || [];
  if (!reviews.length) return null;
  return {
    avg: averageRating(product),
    count: reviews.length,
    reviewsLabel: `${reviews.length} отзыв${declension(reviews.length, ['', 'а', 'ов'])}`,
  };
}

function declension(number, forms) {
  const n = Math.abs(number) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (n1 > 1 && n1 < 5) return forms[1];
  if (n1 === 1) return forms[0];
  return forms[2];
}

function cardThumb(src) {
  return String(src || '').replace(/(assets\/img\/products\/)([^\/]+?)\.jpe?g$/i, '$1thumbs/$2.webp');
}

function cardImgTag(src, alt, cls, extra, placeholder) {
  const thumb = cardThumb(src);
  const fb = thumb !== src
    ? `if(!this.dataset.f){this.dataset.f=1;this.src='${src}';}else{this.onerror=null;this.src='${placeholder}';}`
    : `this.onerror=null;this.src='${placeholder}';`;
  return `<img loading="lazy" src="${thumb}" alt="${alt}" class="${cls}"${extra} onerror="${fb}">`;
}

function renderProductCard(product, categoryName = '', opts = {}) {
  const rp = opts.rootPath || './';
  const ratingBlock = '';
  const featuredBadge = product.featured ? '<span class="badge">Хит</span>' : '';
  const categoryBadge = categoryName ? `<span class="badge">${categoryName}</span>` : '';
  const gallery = getProductGalleryImages(product).map((g) => (rp !== './' ? g.replace(/^\.\//, rp) : g));
  const hasGallery = gallery.length > 1;
  const placeholder = `${rp}assets/img/image-placeholder.svg`;
  const altText = product.imageAlt || product.name;
  const imagesHtml = hasGallery
    ? gallery.map((src, index) => cardImgTag(src, altText, index === 0 ? 'is-active' : '', ` data-card-gallery-img="${index}"`, placeholder)).join('')
    : cardImgTag(gallery[0] || placeholder, altText, 'is-active', '', placeholder);
  return `
    <article class="product-card">
      <a class="product-card-media" href="${rp}products/${product.slug}/" aria-label="Перейти к товару ${product.name}" data-card-gallery="${hasGallery ? gallery.length : 1}">
        ${imagesHtml}
        ${hasGallery ? `
        <div class="card-gallery-dots" aria-hidden="true">
          ${gallery.map((_, i) => `
            <button type="button" class="card-gallery-dot${i === 0 ? ' is-active' : ''}" data-card-gallery-index="${i}"></button>
          `).join('')}
        </div>` : ''}
      </a>
      <div class="product-card-body">
        <div class="badge-row">${featuredBadge}${categoryBadge}</div>
        <h3><a href="${rp}products/${product.slug}/">${product.name}</a></h3>
        <div class="card-price">${renderPriceHtml(product)}</div>
        <div class="card-dims muted">${formatDimensionsLines((product.dimensions || '').replace(/,?\s*Вес:[^,]*/gi, '').trim().replace(/,\s*$/, ''))}</div>
        <div class="card-actions">
          <a class="button-secondary" href="${rp}products/${product.slug}/">Подробнее</a>
          <button class="button" type="button" data-add-to-cart="${product.id}">В корзину</button>
        </div>
      </div>
    </article>
  `;
}

function bindCardGalleries() {
  document.querySelectorAll('[data-card-gallery]').forEach((host) => {
    if (host.dataset.galleryBound === '1') return;
    host.dataset.galleryBound = '1';
    const imgs = host.querySelectorAll('[data-card-gallery-img]');
    if (!imgs.length) return;
    let index = 0;
    const size = imgs.length;
    const show = (i) => {
      index = (i + size) % size;
      imgs.forEach((img, j) => {
        img.classList.toggle('is-active', j === index);
      });
    };
    host.querySelectorAll('.card-gallery-dot').forEach((dot) => {
      const i = Number(dot.dataset.cardGalleryIndex);
      if (Number.isNaN(i)) return;
      dot.addEventListener('click', (event) => {
        event.preventDefault();
        show(i);
      });
      dot.addEventListener('mouseenter', () => {
        show(i);
      });
    });
  });
}

function showToast(message) {
  let toast = document.querySelector('[data-toast]');
  if (!toast) {
    toast = document.createElement('div');
    toast.dataset.toast = 'true';
    toast.style.position = 'fixed';
    toast.style.right = '16px';
    toast.style.bottom = '16px';
    toast.style.padding = '12px 16px';
    toast.style.borderRadius = '14px';
    toast.style.background = '#2c201d';
    toast.style.color = '#fff';
    toast.style.zIndex = '999';
    toast.style.boxShadow = '0 10px 25px rgba(0,0,0,0.18)';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toast.hidden = true; }, 1800);
}

function bindQuickAdd(catalog) {
  const map = new Map(catalog.products.map((product) => [product.id, product]));

  // Синхронизация текста кнопок на карточках с текущей корзиной.
  const syncButtons = () => {
    document.querySelectorAll('[data-add-to-cart]').forEach((button) => {
      const productId = button.dataset.addToCart;
      const count = getProductCountInCart(productId);
      button.textContent = count > 0 ? `В корзине: ${count}` : 'В корзину';
    });
  };

  document.querySelectorAll('[data-add-to-cart]').forEach((button) => {
    // Защита от повторного addEventListener после перерисовок.
    if (button.dataset.quickAddBound === '1') return;
    button.dataset.quickAddBound = '1';
    button.addEventListener('click', () => {
      const product = map.get(button.dataset.addToCart);
      if (!product) return;
      const selectedOptions = {};
      if ((product.options?.aroma || []).length) selectedOptions.aroma = product.options.aroma[0];
      if ((product.options?.color || []).length) selectedOptions.color = product.options.color[0];
      if ((product.variants || []).length) selectedOptions.size = product.variants[0].label;
      addToCart(product, selectedOptions);
    });
  });

  if (document._phicandlesSyncAddButtons) {
    document.removeEventListener('phicandles-cart-changed', document._phicandlesSyncAddButtons);
  }
  document._phicandlesSyncAddButtons = syncButtons;
  document.addEventListener('phicandles-cart-changed', document._phicandlesSyncAddButtons);
  syncButtons();
}

function bindGlobalCartLink() {
  document.querySelectorAll('[data-cart-link]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      // Уже на странице корзины — ничего не делаем
      if (window.location.pathname.includes('/cart')) return;
      const cartSection = document.querySelector('#cart');
      if (cartSection) {
        cartSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.location.href = homePageUrl('#cart');
      }
    });
  });
}

function readCookie(name) {
  return document.cookie
    .split(';')
    .map((c) => c.trim())
    .filter(Boolean)
    .reduce((acc, pair) => {
      if (acc) return acc;
      const idx = pair.indexOf('=');
      if (idx === -1) return acc;
      const key = decodeURIComponent(pair.slice(0, idx));
      if (key !== name) return acc;
      return decodeURIComponent(pair.slice(idx + 1));
    }, '');
}

function writeCookie(name, value, days = 365) {
  const expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toUTCString();
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/`;
}

function generateClientId(now = Date.now()) {
  // Простейший хеш с 4 цифрами от timestamp.
  let hash = 0;
  const src = String(now);
  for (let i = 0; i < src.length; i += 1) {
    hash = (hash * 31 + src.charCodeAt(i)) >>> 0;
  }
  const four = String(hash % 10000).padStart(4, '0');
  const randSuffix = `${Math.floor(Math.random() * 10)}${Math.floor(Math.random() * 10)}`;
  return `${four}${randSuffix}`;
}

function ensureClientId() {
  try {
    const cookieVal = readCookie(CLIENT_ID_COOKIE_NAME) || '';
    const lsVal = localStorage.getItem(CLIENT_ID_STORAGE_KEY) || '';

    let id = cookieVal || lsVal;
    if (!id) {
      id = generateClientId();
    }

    // Синхронизируем во все источники, если хоть где-то есть или только что сгенерировали.
    if (localStorage.getItem(CLIENT_ID_STORAGE_KEY) !== id) {
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, id);
    }
    if ((readCookie(CLIENT_ID_COOKIE_NAME) || '') !== id) {
      writeCookie(CLIENT_ID_COOKIE_NAME, id);
    }

    return id;
  } catch {
    // В режиме без localStorage/куки просто тихо выходим.
    return null;
  }
}

function initCookieBanner() {
  // Используем localStorage — согласие сохраняется навсегда, а не только на сессию.
  const CONSENT_KEY = 'phicandles-cookie-consent';
  if (localStorage.getItem(CONSENT_KEY)) {
    // Согласие уже было дано ранее — сразу инициализируем clientId.
    ensureClientId();
    return;
  }

  const banner = document.createElement('div');
  banner.id = 'cookie-banner';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-label', 'Уведомление о cookie');
  banner.innerHTML = `
    <p class="cookie-banner__text">
      Мы используем cookie-файлы для корректной работы сайта и корзины.
      <a href="https://phicandles.ru/privacy/" class="cookie-banner__link" target="_blank">Политика конфиденциальности</a>
    </p>
    <button class="cookie-banner__btn" type="button" aria-label="Принять и закрыть">Принять</button>
  `;

  const style = document.createElement('style');
  style.textContent = `
    #cookie-banner {
      position: fixed;
      bottom: 0; left: 0; right: 0;
      z-index: 999;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      padding: 18px 32px;
      background: #fff;
      border-top: 1px solid #e4e0da;
      box-shadow: 0 -4px 24px rgba(0,0,0,0.06);
      font-family: 'Jost', sans-serif;
      font-size: 0.87rem;
      color: #7a746e;
      line-height: 1.6;
      animation: cookie-slide-up 0.3s ease;
    }
    @keyframes cookie-slide-up {
      from { transform: translateY(100%); opacity: 0; }
      to   { transform: translateY(0);    opacity: 1; }
    }
    .cookie-banner__text { margin: 0; flex: 1; }
    .cookie-banner__link {
      color: #1a1714;
      text-decoration: underline;
      text-underline-offset: 3px;
      white-space: nowrap;
    }
    .cookie-banner__link:hover { color: #7a746e; }
    .cookie-banner__btn {
      flex-shrink: 0;
      padding: 10px 28px;
      background: #1a1714;
      color: #fff;
      border: 1px solid #1a1714;
      font-family: 'Jost', sans-serif;
      font-size: 0.76rem;
      font-weight: 400;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      cursor: pointer;
      transition: background 0.2s, color 0.2s;
    }
    .cookie-banner__btn:hover { background: #2d2a27; border-color: #2d2a27; }
    @media (max-width: 600px) {
      #cookie-banner { flex-direction: column; align-items: flex-start; padding: 20px 20px 24px; }
      .cookie-banner__btn { width: 100%; text-align: center; }
    }
  `;

  document.head.appendChild(style);
  document.body.appendChild(banner);
  // Согласие НЕ записываем здесь — только после явного нажатия кнопки.

  banner.querySelector('.cookie-banner__btn').addEventListener('click', () => {
    // Фиксируем согласие в localStorage с датой принятия.
    localStorage.setItem(CONSENT_KEY, new Date().toISOString());
    // Только теперь устанавливаем clientId cookie.
    ensureClientId();
    banner.style.animation = 'none';
    banner.style.transition = 'opacity 0.25s, transform 0.25s';
    banner.style.opacity = '0';
    banner.style.transform = 'translateY(100%)';
    setTimeout(() => banner.remove(), 300);
  });
}

/* ——— АНИМАЦИЯ КАРТОЧЕК ——— */
function initCardAnimations() {
  if (!('IntersectionObserver' in window)) {
    // Старые браузеры — просто показываем все карточки
    document.querySelectorAll('.product-card').forEach(c => c.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry, i) => {
      if (entry.isIntersecting) {
        // Небольшая задержка для каждой карточки в ряду — эффект волны
        const card = entry.target;
        const delay = (Array.from(card.parentElement.children).indexOf(card) % 4) * 80;
        setTimeout(() => card.classList.add('is-visible'), delay);
        observer.unobserve(card);
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

  document.querySelectorAll('.product-card').forEach(card => observer.observe(card));
  return observer;
}

// Экспортируем для вызова после динамической загрузки карточек
function animateNewCards() {
  if (!('IntersectionObserver' in window)) return;
  initCardAnimations();
}

/* ——— ФОРМА ОБРАТНОЙ СВЯЗИ ——— */
function initContactForm() {
  const form = document.getElementById('contact-form');
  if (!form) return;
  const status = document.getElementById('contact-status');
  const btn = form.querySelector('.contact-form__submit');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name    = form.name.value.trim();
    const email   = form.email.value.trim();
    const message = form.message.value.trim();

    if (!name || !email || !message) {
      status.textContent = 'Пожалуйста, заполните все поля.';
      status.className = 'contact-form__status contact-form__status--error';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Отправляем…';
    status.textContent = '';
    status.className = 'contact-form__status';

    try {
      const res = await fetch('https://api.phicandles.ru/send-contact.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message }),
      });
      const json = await res.json();
      if (json.ok) {
        status.textContent = 'Сообщение отправлено! Ответим вам в течение дня.';
        status.className = 'contact-form__status contact-form__status--ok';
        form.reset();
      } else {
        throw new Error(json.error || 'Ошибка');
      }
    } catch {
      status.textContent = 'Не удалось отправить. Напишите нам на orders@phicandles.ru';
      status.className = 'contact-form__status contact-form__status--error';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Отправить';
    }
  });
}

/* ——— МОБИЛЬНОЕ МЕНЮ ——— */
function initMobileNav() {
  const siteHeader  = document.querySelector('.site-header');
  const headerInner = document.querySelector('.header-inner');
  const actions     = document.querySelector('.header-actions');
  if (!siteHeader || !headerInner || !actions) return;

  const root = document.body.dataset.rootPath || './';

  // Контейнер справа: ссылка на корзину + гамбургер
  const mobileGroup = document.createElement('div');
  mobileGroup.className = 'header-mobile-actions';

  // Ссылка на корзину (всегда видна)
  const cartMobile = document.createElement('a');
  cartMobile.className = 'nav-cart-mobile';
  cartMobile.href = root + 'cart/';
  cartMobile.innerHTML = 'Корзина&nbsp;·&nbsp;<span data-cart-count>0</span>';
  mobileGroup.appendChild(cartMobile);

  // Гамбургер
  const burger = document.createElement('button');
  burger.type = 'button';
  burger.className = 'nav-burger';
  burger.setAttribute('aria-label', 'Меню');
  burger.setAttribute('aria-expanded', 'false');
  if (!actions.id) actions.id = 'header-navigation';
  burger.setAttribute('aria-controls', actions.id);
  burger.innerHTML =
    '<span class="nav-burger__line"></span>' +
    '<span class="nav-burger__line"></span>' +
    '<span class="nav-burger__line"></span>';
  mobileGroup.appendChild(burger);

  headerInner.appendChild(mobileGroup);
  headerInner.classList.add('has-mobile-nav');

  function setMenuOpen(open) {
    actions.classList.toggle('nav-open', open);
    burger.classList.toggle('nav-burger--open', open);
    burger.setAttribute('aria-expanded', String(open));
  }
  burger.addEventListener('click', () => {
    setMenuOpen(!actions.classList.contains('nav-open'));
  });
  document.addEventListener('click', (event) => {
    if (!headerInner.contains(event.target)) setMenuOpen(false);
  });
  actions.addEventListener('click', () => setMenuOpen(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && actions.classList.contains('nav-open')) {
      setMenuOpen(false);
      if (burger.getClientRects().length) burger.focus();
    }
  });
}

/* ——— iOS PWA БАННЕР ——— */
function initIosPwaBanner() {
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.navigator.standalone === true;
  const dismissed = localStorage.getItem('phi-pwa-banner');
  if (!isIos || isStandalone || dismissed) return;

  const banner = document.createElement('div');
  banner.className = 'pwa-banner';
  banner.innerHTML = `
    <div class="pwa-banner__arrow"></div>
    <div class="pwa-banner__top">
      <img src="/assets/img/icon-192.png" alt="PHICANDLES" class="pwa-banner__icon">
      <div class="pwa-banner__info">
        <strong>PHICANDLES</strong>
        <span>phicandles.ru</span>
      </div>
      <button class="pwa-banner__close" aria-label="Закрыть">✕</button>
    </div>
    <p class="pwa-banner__text">Добавьте приложение на экран: так удобнее, чем каждый раз открывать браузер</p>
    <p class="pwa-banner__hint">Нажмите <span class="pwa-banner__share-icon">⎙</span> затем «На экран Домой»</p>
  `;
  document.body.appendChild(banner);

  setTimeout(() => banner.classList.add('pwa-banner--visible'), 300);

  function dismiss() {
    banner.classList.remove('pwa-banner--visible');
    localStorage.setItem('phi-pwa-banner', '1');
    setTimeout(() => banner.remove(), 400);
  }

  banner.querySelector('.pwa-banner__close').addEventListener('click', dismiss);
}

document.addEventListener('DOMContentLoaded', () => {
  updateCartCount();
  bindGlobalCartLink();
  bindCardGalleries();
  initCardAnimations();
  initMobileNav();
  initContactForm();
  initIosPwaBanner();
  // ensureClientId вызывается внутри initCookieBanner — после получения согласия.
  initCookieBanner();
});
