(() => {
  const admin = () => document.body.hasAttribute('data-portfolio-admin');
  const manager = window.firebaseManager;
  const pageStatus = document.getElementById('portfolio-status');

  function showStatus(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  function editor(id, save) {
    const dialog = document.getElementById(id);
    const form = dialog.querySelector('form');
    const status = dialog.querySelector('[role="status"]');
    const close = dialog.querySelector('[data-close-editor]');
    const submit = form.querySelector('button[type="submit"]');
    let selection;

    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', event => {
      if (submit.disabled) event.preventDefault();
    });
    window.addEventListener('aura:portfolio-admin-changed', () => {
      if (!admin() && dialog.open) dialog.close();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!admin() || submit.disabled) return;
      submit.disabled = close.disabled = true;
      showStatus(status, 'Saving…');
      try {
        await save(selection, Object.fromEntries(new FormData(form)), dialog);
        dialog.close();
      } catch (error) {
        showStatus(status, error.code ? 'Could not save. Try again.' : error.message);
      } finally {
        submit.disabled = close.disabled = false;
      }
    });
    return {
      form,
      open(context, populate) {
        if (!admin() || dialog.open) return;
        selection = context;
        form.reset();
        populate(form);
        showStatus(status, '');
        dialog.showModal();
      }
    };
  }

  const details = editor('portfolio-details-dialog', async (setId, fields) => {
    await manager.updateSetDetails(setId, fields);
    showStatus(pageStatus, 'Set details saved.');
  });
  document.getElementById('gallery-grid').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-details]');
    if (!button || !admin()) return;
    const set = window.__allSetsRef.find(item => item.id === button.dataset.editDetails);
    if (!set) return;
    details.open(set.id, form => {
      for (const key of ['title', 'category', 'style', 'description']) {
        form.elements[key].value = set[key] || '';
      }
      form.elements.tags.value = (set.tags || []).join(', ');
    });
  });

  const media = editor('portfolio-media-dialog', async (context, fields) => {
    if (fields.type === 'photo') fields.imageUrl = await preparePortfolioPhoto(fields.photo);
    const result = await manager.insertSetMedia(context.setId, context.anchor, context.position, fields);
    context.onSaved(result);
  });
  const photoField = document.getElementById('portfolio-media-photo');
  const videoField = document.getElementById('portfolio-media-video');

  function updateMediaFields() {
    const video = media.form.elements.type.value === 'video';
    photoField.hidden = media.form.elements.photo.disabled = video;
    videoField.hidden = media.form.elements.url.disabled = !video;
  }

  media.form.elements.type.addEventListener('change', updateMediaFields);
  window.addEventListener('aura:edit-work-media', event => {
    const { position, label } = event.detail;
    media.open(event.detail, () => {
      document.getElementById('portfolio-media-placement').textContent =
        `Add ${position} ${label ? `“${label}”` : 'the current slide'}.`;
      const clips = new Map();
      for (const set of window.__allSetsRef) {
        for (const item of portfolioMediaItems(set)) {
          if (item?.type === 'video' && typeof item.url === 'string') clips.set(item.url, item.label || set.title);
        }
      }
      document.getElementById('portfolio-existing-clips').replaceChildren(
        ...Array.from(clips, ([url, label]) => new Option(label, url))
      );
      updateMediaFields();
    });
  });
})();
