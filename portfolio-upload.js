(() => {
  const manager = window.firebaseManager;
  const signIn = document.getElementById('portfolio-sign-in');
  const upload = document.getElementById('portfolio-upload');
  const dialog = document.getElementById('portfolio-upload-dialog');
  const form = document.getElementById('portfolio-upload-form');
  const workDetails = document.getElementById('portfolio-work-details');
  const pageStatus = document.getElementById('portfolio-status');
  const formStatus = document.getElementById('portfolio-upload-status');
  const submit = form.querySelector('button[type="submit"]');
  const close = document.getElementById('portfolio-close');
  const signOut = document.getElementById('portfolio-sign-out');
  const priceDialog = document.getElementById('portfolio-price-dialog');
  const priceForm = document.getElementById('portfolio-price-form');
  const priceInput = priceForm.elements.price;
  const priceStatus = document.getElementById('portfolio-price-status');
  const priceClose = document.getElementById('portfolio-price-close');
  const priceSubmit = priceForm.querySelector('button[type="submit"]');
  let admin = false;

  function showStatus(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  function setAdmin(enabled) {
    admin = enabled;
    signIn.hidden = enabled;
    upload.hidden = !enabled;
    document.body.toggleAttribute('data-portfolio-admin', enabled);
    if (!enabled && dialog.open) dialog.close();
    if (!enabled && priceDialog.open) priceDialog.close();
    window.dispatchEvent(new Event('aura:portfolio-admin-changed'));
  }

  function updateDestination() {
    const isWork = form.elements.destination.value === 'work';
    workDetails.disabled = !isWork;
    workDetails.hidden = !isWork;
  }

  signIn.addEventListener('click', async () => {
    signIn.disabled = true;
    showStatus(pageStatus, '');
    try {
      await manager.initialize();
      await manager.signInAsStudioAdmin();
      setAdmin(true);
      upload.focus();
    } catch (error) {
      const messages = {
        'auth/popup-blocked': 'Allow pop-ups to sign in with Google.',
        'auth/popup-closed-by-user': '',
        'auth/unauthorized-domain': 'This site needs to be added to Firebase’s authorized domains.',
        'auth/operation-not-allowed': 'Google sign-in needs to be enabled in Firebase.'
      };
      showStatus(pageStatus, error.code ? (messages[error.code] ?? 'Google sign-in failed. Try again.') : error.message);
    } finally {
      signIn.disabled = false;
    }
  });

  upload.addEventListener('click', () => {
    if (!admin) return;
    showStatus(pageStatus, '');
    dialog.showModal();
  });

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {
    if (submit.disabled) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    form.reset();
    updateDestination();
    showStatus(formStatus, '');
  });
  form.addEventListener('change', updateDestination);

  document.getElementById('gallery-grid').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-price]');
    if (!admin || !button) return;
    const set = window.__allSetsRef.find(item => item.id === button.dataset.editPrice);
    if (!set) return;
    priceDialog.dataset.setId = set.id;
    document.getElementById('portfolio-price-set').textContent = set.title;
    priceInput.value = set.price ?? '';
    showStatus(priceStatus, '');
    priceDialog.showModal();
    priceInput.focus();
  });

  priceClose.addEventListener('click', () => priceDialog.close());
  priceDialog.addEventListener('cancel', event => {
    if (priceSubmit.disabled) event.preventDefault();
  });
  priceForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!admin || priceSubmit.disabled) return;
    priceInput.disabled = priceClose.disabled = priceSubmit.disabled = true;
    showStatus(priceStatus, 'Saving price…');
    try {
      await manager.updateSetPrice(priceDialog.dataset.setId, priceInput.value);
      priceDialog.close();
      showStatus(pageStatus, 'Price saved.');
    } catch (error) {
      showStatus(priceStatus, error.code ? 'Could not save the price. Try again.' : error.message);
    } finally {
      priceInput.disabled = priceClose.disabled = priceSubmit.disabled = false;
    }
  });

  signOut.addEventListener('click', async () => {
    try {
      await window.firebaseAuth.signOut(manager.getAdminAuth());
      setAdmin(false);
      signIn.focus();
    } catch {
      showStatus(formStatus, 'Could not sign out. Try again.');
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!admin || submit.disabled) return;

    const fields = new FormData(form);
    const destination = fields.get('destination');
    const isWork = destination === 'work';
    const title = fields.get('title').trim();
    const style = isWork ? fields.get('style').trim() : title;
    if (!title || !style) {
      showStatus(formStatus, isWork ? 'Enter a title and style.' : 'Enter a title.');
      return;
    }

    submit.disabled = close.disabled = signOut.disabled = true;
    showStatus(formStatus, 'Publishing photo…');
    try {
      const imageUrl = await preparePortfolioPhoto(fields.get('photo'));
      const item = await manager.uploadSet({
        destination, title, style, imageUrl,
        category: fields.get('category'),
        price: fields.get('price'),
        tags: fields.get('tags')
      });
      dialog.close();
      const section = isWork ? 'Work' : 'Inspo';
      const link = document.createElement('a');
      link.textContent = `View in ${section}`;
      link.href = isWork ? `work.html?set=${item.id}` : `inspo.html?look=${item.id}`;
      showStatus(pageStatus, `Photo published to ${section}. `);
      pageStatus.append(link);
    } catch (error) {
      const message = error.code === 'permission-denied'
        ? 'Firebase denied access. Check the studio account and publishing rules.'
        : error.code ? 'Could not publish the photo. Try again.' : error.message;
      showStatus(formStatus, message);
    } finally {
      submit.disabled = close.disabled = signOut.disabled = false;
    }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await manager.initialize();
      const auth = manager.getAdminAuth();
      window.firebaseAuth.onIdTokenChanged(auth, async user => {
        const enabled = await manager.isStudioAdmin(user).catch(() => false);
        if (auth.currentUser === user) setAdmin(enabled);
      });
    } catch {
      setAdmin(false);
    }
  }, { once: true });
})();
