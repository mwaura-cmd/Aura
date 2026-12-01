(() => {
  const dialog = document.getElementById('work-booking-dialog');
  const form = document.getElementById('work-booking-form');
  const email = form.elements.email;
  const submit = form.querySelector('button[type="submit"]');
  const look = document.getElementById('work-booking-look');
  const price = document.getElementById('work-booking-price');
  const deposit = document.getElementById('work-booking-deposit');
  const status = document.getElementById('work-booking-status');
  const contact = document.getElementById('work-booking-contact');
  const receipt = document.getElementById('work-booking-receipt');
  const referenceLabel = document.getElementById('work-booking-reference');
  const sendReference = document.getElementById('work-booking-send-reference');
  const title = document.getElementById('work-booking-title');
  const references = new Map();
  let paystackReady;
  let booking;
  let activePayment;

  const findSet = id => window.__allSetsRef.find(set => set.id === id && !set.isEditorial);
  const money = amount => `Ksh ${amount.toLocaleString('en-KE')}`;

  function setStatus(message = '') {
    status.textContent = message;
    status.hidden = !message;
  }

  function loadPaystack() {
    if (!paystackReady) {
      paystackReady = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const fail = () => {
          clearTimeout(timeout);
          script.remove();
          reject(new Error('Paystack did not load'));
        };
        const timeout = setTimeout(fail, 10000);
        script.src = 'https://js.paystack.co/v2/inline.js';
        script.addEventListener('load', () => {
          if (typeof window.PaystackPop !== 'function') return fail();
          clearTimeout(timeout);
          resolve(window.PaystackPop);
        });
        script.addEventListener('error', fail);
        document.head.append(script);
      }).catch(error => {
        paystackReady = null;
        throw error;
      });
    }
    return paystackReady;
  }

  function renderQuote(set) {
    booking.price = set.price;
    booking.deposit = workDepositAmount(set);
    look.textContent = set.title;
    price.textContent = workPriceLabel(set);
    deposit.textContent = booking.deposit ? money(booking.deposit) : 'On request';
    contact.href = getWhatsAppBookingLink(set);
    contact.textContent = 'Ask about availability';
    return Number.isSafeInteger(booking.deposit * 100) && booking.deposit >= 3;
  }

  async function prepareCheckout(current) {
    setStatus('Loading Paystack…');
    try {
      const env = window.envLoader;
      await env.ready;
      const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      const key = env.getPublished('PAYSTACK_PUBLIC_KEY');
      const expectedKey = isLocal ? /^pk_test_[a-z0-9]+$/i : /^pk_live_[a-z0-9]+$/i;
      if (!expectedKey.test(key)) throw new Error('Paystack key unavailable');
      const Checkout = await loadPaystack();
      if (booking !== current || !dialog.open) return;
      current.key = key;
      current.Checkout = Checkout;
      submit.disabled = false;
      setStatus();
    } catch {
      if (booking === current) setStatus('Paystack is unavailable. Contact the studio on WhatsApp to book.');
    }
  }

  function referenceLink(set, message) {
    const url = new URL(getWhatsAppBookingLink(set));
    url.searchParams.set('text', message);
    return url.href;
  }

  function showReference(payment) {
    title.textContent = 'Payment pending verification';
    look.textContent = payment.look;
    form.reset();
    form.hidden = true;
    receipt.hidden = false;
    referenceLabel.textContent = payment.reference;
    document.getElementById('work-booking-reference-status').textContent = payment.message;
    sendReference.href = payment.url;
    dialog.showModal();
    sendReference.focus();
  }

  document.addEventListener('click', event => {
    const action = event.target.closest('[data-work-book-set]');
    if (!action) return;
    event.preventDefault();
    if (activePayment || dialog.open) return;
    const set = findSet(action.dataset.workBookSet);
    if (!set) return;

    document.getElementById('work-lightbox').close();
    const previous = references.get(set.id);
    if (previous) return showReference(previous);
    booking = { id: set.id };
    form.reset();
    form.hidden = false;
    receipt.hidden = true;
    title.textContent = 'Book this look';
    submit.disabled = true;
    const canPay = renderQuote(set);
    dialog.showModal();
    if (canPay) prepareCheckout(booking);
    else setStatus('Contact the studio on WhatsApp to book this look.');
  });

  document.getElementById('work-booking-close').addEventListener('click', () => dialog.close());

  form.addEventListener('submit', event => {
    event.preventDefault();
    const current = booking;
    if (!current?.Checkout || !dialog.open || submit.disabled || activePayment || !form.reportValidity()) return;
    const set = findSet(current.id);
    if (!set) {
      submit.disabled = true;
      setStatus('This look is no longer available for checkout.');
      return;
    }
    if (set.price !== current.price) {
      const canPay = renderQuote(set);
      submit.disabled = !canPay;
      setStatus(canPay ? 'The price changed. Review the updated deposit before continuing.' : 'Contact the studio on WhatsApp to book this look.');
      return;
    }

    const reference = `aura-${crypto.randomUUID()}`;
    activePayment = reference;
    submit.disabled = true;
    dialog.close();

    function retry(message) {
      if (activePayment !== reference) return;
      activePayment = null;
      submit.disabled = false;
      dialog.showModal();
      setStatus(message);
    }

    function handOffForVerification(message) {
      if (activePayment !== reference) return;
      activePayment = null;
      const request = `Hi Aura Nails Hub! Please verify this Paystack reference for “${set.title}”. Expected deposit: ${money(current.deposit)}. Reference: ${reference}.`;
      const payment = { reference, look: set.title, message, url: referenceLink(set, request) };
      references.set(set.id, payment);
      showReference(payment);
    }

    const checkBeforeRetrying = 'Checkout could not confirm the result. If you were charged, ask the studio to check this reference before paying again.';

    try {
      new current.Checkout().newTransaction({
        key: current.key,
        email: email.value.trim(),
        amount: current.deposit * 100,
        currency: 'KES',
        reference,
        metadata: { custom_fields: [
          { display_name: 'Nail look', variable_name: 'nail_look', value: set.title },
          { display_name: 'Look ID', variable_name: 'look_id', value: set.id }
        ] },
        onCancel: () => retry('Checkout was closed. You can reopen it when ready.'),
        onError: () => handOffForVerification(checkBeforeRetrying),
        onSuccess: transaction => {
          const returnedReference = transaction?.reference || transaction?.trxref;
          handOffForVerification(returnedReference === reference
            ? 'Send this reference to the studio so they can verify your deposit and confirm an appointment.'
            : checkBeforeRetrying);
        }
      });
    } catch {
      handOffForVerification(checkBeforeRetrying);
    }
  });
})();
