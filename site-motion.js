(() => {
  const html = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  html.classList.add('motion-ready');

  if (document.querySelector('.v2-lightbox')) {
    const dialogStyles = document.createElement('link');
    dialogStyles.rel = 'stylesheet';
    dialogStyles.href = 'dialogs-v2.css?v=20260907b';
    document.head.appendChild(dialogStyles);
  }

  const transition = document.createElement('div');
  transition.className = 'page-transition';
  transition.setAttribute('aria-hidden', 'true');
  document.body.appendChild(transition);

  const ready = () => requestAnimationFrame(() => html.classList.add('is-loaded'));
  if (document.fonts?.ready) {
    Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 420))]).then(ready);
  } else {
    setTimeout(ready, 80);
  }

  window.addEventListener('pageshow', () => {
    html.classList.remove('is-leaving');
    requestAnimationFrame(() => html.classList.add('is-loaded'));
  });

  const header = document.querySelector('.site-header');
  const updateHeader = () => header?.classList.toggle('is-scrolled', window.scrollY > 18);
  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });

  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: .12, rootMargin: '0px 0px -7% 0px' });

  function observeReveal(root = document) {
    const nodes = [...root.querySelectorAll('[data-reveal], .aura-work-page .gallery-card:not([data-motion]), .aura-reference-page .inspo-card:not([data-motion])')];
    nodes.forEach((el, index) => {
      if (el.dataset.motion === '1') return;
      el.dataset.motion = '1';
      if (!el.style.getPropertyValue('--delay')) el.style.setProperty('--delay', `${Math.min(index % 6, 5) * 55}ms`);
      if (reduced) el.classList.add('is-visible');
      else revealObserver.observe(el);
    });
  }

  function polishDynamicWork() {
    document.querySelectorAll('.aura-work-page .gallery-card').forEach(card => {
      if (card.dataset.v2Polished === '1') return;
      card.dataset.v2Polished = '1';

      const wa = card.querySelector('.card-footer-btns a[href*="wa.me"]');
      const button = card.querySelector('button.btn-book-look');
      if (button && wa) {
        button.innerHTML = 'Book this look <span aria-hidden="true">↗</span>';
        button.onclick = e => {
          e.preventDefault();
          e.stopPropagation();
          window.open(wa.href, '_blank', 'noopener');
        };
      }

      [...card.querySelectorAll('.card-content > div')].forEach(el => {
        if (/30% Deposit/i.test(el.textContent)) el.remove();
      });
    });
  }

  observeReveal();
  polishDynamicWork();

  const mutation = new MutationObserver(mutations => {
    if (!mutations.some(m => m.addedNodes.length)) return;
    polishDynamicWork();
    observeReveal();
  });
  mutation.observe(document.body, { childList: true, subtree: true });

  function updateObsession() {
    const title = document.getElementById('obsession-title');
    const cat = document.getElementById('obsession-category');
    const link = document.querySelector('.obsession a[href]');
    if (!title) return;
    try {
      const data = JSON.parse(localStorage.getItem('aura-notw') || 'null');
      if (data?.title) title.textContent = data.title;
      if (cat && data?.category) cat.textContent = data.category;
    } catch (_) {}
    if (link) link.href = `work.html?focus=${encodeURIComponent(title.textContent.trim())}`;
  }
  updateObsession();

  function applyWorkFocus() {
    if (!document.body.classList.contains('aura-work-page')) return;
    const focus = new URLSearchParams(location.search).get('focus');
    if (!focus) return;
    const input = document.getElementById('gallery-search');
    if (!input) return;

    let tries = 0;
    const apply = () => {
      tries += 1;
      const cards = [...document.querySelectorAll('.gallery-card')];
      if (!cards.length && tries < 18) return setTimeout(apply, 120);
      input.value = focus;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      setTimeout(() => document.getElementById('gallery-grid')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }), 120);
    };
    setTimeout(apply, 120);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyWorkFocus, { once: true });
  else applyWorkFocus();

  document.querySelectorAll('img').forEach(img => {
    if (img.complete) img.classList.add('is-loaded-media');
    else img.addEventListener('load', () => img.classList.add('is-loaded-media'), { once: true });
  });

  const workDialog = document.getElementById('work-lightbox');
  const workVideo = workDialog?.querySelector('video');
  const workImage = workDialog?.querySelector('.v2-lightbox-media img');
  const workMediaNav = workDialog?.querySelector('.work-media-navigation');
  const workMediaAdmin = workDialog?.querySelector('.work-media-admin');
  const workMediaStatus = document.getElementById('work-media-status');
  const previousMedia = document.getElementById('work-media-previous');
  const nextMedia = document.getElementById('work-media-next');
  const mediaPosition = document.getElementById('work-media-position');
  let workMedia = [];
  let workMediaIndex = 0;
  let workMediaTitle = '';
  let workMediaCover = '';
  let workSetId = '';
  let workPhotoRequest = 0;

  function visibleWorkMedia(items) {
    const path = /^(?:media\/)?[a-z0-9_.-]+\.(?:jpe?g|png|webp|mp4|webm)$/i;
    return items.filter(item => {
      if (!['photo', 'video'].includes(item?.type)) return false;
      if (item.type === 'photo' && typeof item.photoId === 'string') return /^[\w-]+$/.test(item.photoId);
      if (typeof item.url !== 'string') return false;
      return path.test(item.url) || /^https:\/\//i.test(item.url)
        || (item.type === 'photo' && item.url.startsWith('data:image/jpeg;base64,'));
    });
  }

  function setWorkMediaStatus(message) {
    workMediaStatus.textContent = message;
    workMediaStatus.hidden = !message;
  }

  function stopWorkVideo() {
    if (!workVideo?.hasAttribute('src')) return;
    workVideo.pause();
    workVideo.removeAttribute('src');
    workVideo.load();
  }

  function showWorkMedia(index, play = false) {
    const item = workMedia[index];
    if (!item) return;
    const request = ++workPhotoRequest;
    stopWorkVideo();
    setWorkMediaStatus('');
    workMediaIndex = index;
    const video = item.type === 'video';
    workImage.hidden = video || Boolean(item.photoId);
    workVideo.hidden = !video;
    if (video) {
      workVideo.src = item.url;
      workVideo.poster = item.poster || workMediaCover;
      workVideo.setAttribute('aria-label', item.label || workMediaTitle);
      if (play) workVideo.play().catch(() => {});
    } else if (item.photoId) {
      setWorkMediaStatus('Loading photo…');
      window.firebaseManager.getSetPhoto(workSetId, item.photoId).then(url => {
        if (!workDialog.open || request !== workPhotoRequest) return;
        workImage.src = url;
        workImage.alt = item.label || workMediaTitle;
        workImage.hidden = false;
        setWorkMediaStatus('');
      }).catch(() => {
        if (workDialog.open && request === workPhotoRequest) setWorkMediaStatus('This photo could not load.');
      });
    } else {
      workImage.src = item.url;
      workImage.alt = item.label || workMediaTitle;
    }
    workMediaNav.hidden = workMedia.length < 2;
    mediaPosition.textContent = `${index + 1} of ${workMedia.length}${item.label ? ` · ${item.label}` : ''}`;
    previousMedia.disabled = index === 0;
    nextMedia.disabled = index === workMedia.length - 1;
  }

  function openWorkLightbox(card) {
    if (!workDialog || !card) return;
    const source = card.querySelector('.card-image-wrap img');
    const set = window.__allSetsRef?.find(item => item.id === card.dataset.id);
    const title = set?.title || 'Aura set';
    const style = set?.description || set?.style || 'Nail artistry by Denis';
    const wa = card.querySelector('.card-footer-btns a[href*="wa.me"]')?.href || 'https://wa.me/254741959888';
    workSetId = set?.id || '';
    workMediaAdmin.hidden = !persistedSetIds.has(workSetId);
    workMedia = set ? visibleWorkMedia(portfolioMediaItems(set)) : [];
    if (!workMedia.length) {
      workMedia = [{ type: 'photo', url: source?.src }];
    }
    workMediaTitle = title;
    workMediaCover = source?.src || '';
    workDialog.toggleAttribute('data-work-media', Boolean(Array.isArray(set?.media) && set.media.length));
    const heading = workDialog.querySelector('.v2-lightbox-copy h2');
    const paragraph = workDialog.querySelector('.v2-lightbox-copy p');
    const action = workDialog.querySelector('.v2-lightbox-copy .button');
    if (heading) heading.textContent = title;
    if (paragraph) paragraph.textContent = style;
    if (action) {
      action.hidden = set?.isEditorial === true;
      action.href = wa;
    }
    workDialog.showModal();
    showWorkMedia(0, workMedia.length === 1);
  }

  function openReferenceLightbox(card) {
    const dialog = document.getElementById('reference-lightbox');
    if (!dialog || !card) return;
    const source = card.querySelector('.inspo-img-wrap img');
    const category = card.querySelector('.inspo-category')?.textContent?.trim() || 'Reference';
    const style = card.querySelector('.inspo-style')?.textContent?.trim() || 'Nail direction';
    const image = dialog.querySelector('.v2-lightbox-media img');
    if (image && source) { image.src = source.src; image.alt = source.alt || style; }
    const heading = dialog.querySelector('.v2-lightbox-copy h2');
    const action = dialog.querySelector('.v2-lightbox-copy .button');
    if (heading) heading.textContent = style;
    if (action) {
      const msg = encodeURIComponent(`Hi Denis — I found the reference “${style}” (${category}) on the Aura site and I'd like to use it as a starting point.`);
      action.href = `https://wa.me/254741959888?text=${msg}`;
    }
    dialog.showModal();
  }

  document.querySelectorAll('.v2-lightbox').forEach(dialog => {
    dialog.querySelector('.v2-lightbox-close')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', e => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const outside = e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
      if (outside) dialog.close();
    });
  });

  previousMedia?.addEventListener('click', () => showWorkMedia(workMediaIndex - 1));
  nextMedia?.addEventListener('click', () => showWorkMedia(workMediaIndex + 1));
  workDialog?.addEventListener('close', () => {
    workPhotoRequest++;
    stopWorkVideo();
  });
  workMediaAdmin?.addEventListener('click', event => {
    const button = event.target.closest('[data-add-media]');
    const current = workMedia[workMediaIndex];
    const setId = workSetId;
    if (!button || !current || !persistedSetIds.has(setId)
      || !document.body.hasAttribute('data-portfolio-admin')) return;
    window.dispatchEvent(new CustomEvent('aura:edit-work-media', { detail: {
      setId, anchor: portfolioMediaKey(current), position: button.dataset.addMedia, label: current.label,
      onSaved({ items, item }) {
        if (!workDialog.open || workSetId !== setId) return;
        workMedia = visibleWorkMedia(items);
        workDialog.setAttribute('data-work-media', '');
        showWorkMedia(workMedia.findIndex(entry => entry.id === item.id));
      }
    } }));
  });

  document.addEventListener('click', e => {
    const workImage = e.target.closest('.aura-work-page .card-image-wrap');
    if (workImage) {
      e.preventDefault();
      e.stopPropagation();
      openWorkLightbox(workImage.closest('.gallery-card'));
      return;
    }

    const refCard = e.target.closest('.aura-reference-page .inspo-card');
    if (refCard) {
      e.preventDefault();
      e.stopPropagation();
      openReferenceLightbox(refCard);
      return;
    }
  }, true);

  if (!reduced && window.matchMedia('(pointer:fine)').matches) {
    let ticking = false;
    const driftEls = [...document.querySelectorAll('[data-drift]')];
    const drift = () => {
      const vh = window.innerHeight;
      driftEls.forEach(el => {
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > vh) return;
        const center = rect.top + rect.height / 2;
        const amount = ((center - vh / 2) / vh) * -16;
        el.style.transform = `translate3d(0, ${amount.toFixed(2)}px, 0)`;
      });
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(drift);
    }, { passive: true });
    drift();
  }

  document.addEventListener('click', e => {
    const link = e.target.closest('a[href]');
    if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (link.target === '_blank' || link.hasAttribute('download')) return;

    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;

    const url = new URL(link.href, window.location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.hash) return;
    if (document.startViewTransition) return;

    e.preventDefault();
    html.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, reduced ? 0 : 520);
  });
})();
