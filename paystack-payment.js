/**
 * Payment and reference handoff for the legacy studio page.
 */
class PaystackPaymentEngine {
 constructor() {
  this.currentBooking = null;
  this.checkoutPending = null;
 }

 async openPaymentModal(set) {
  await window.envLoader.ready;
  const modal = document.getElementById('payment-modal');
  if (!modal || this.checkoutPending) return;

  const percentage = Number(window.envLoader.getPublished('DEPOSIT_PERCENTAGE'));
  const total = Number(set.price);
  const deposit = Math.ceil(total * (percentage / 100));
  if (percentage <= 0 || percentage > 100 || deposit < 3 || !Number.isSafeInteger(deposit * 100)) {
   window.showToast?.('Contact the studio for a payment quote.');
   return;
  }

  this.currentBooking = {
   reference: 'aura-' + crypto.randomUUID(),
   title: set.title || 'Custom nail set',
   category: set.category || 'Nail art',
   deposit,
   balance: total - deposit
  };
  document.getElementById('booking-payment-form').reset();
  document.getElementById('pay-set-title').textContent = this.currentBooking.title;
  document.getElementById('pay-set-category').textContent = this.currentBooking.category;
  document.getElementById('pay-full-price').textContent = this.money(total);
  document.getElementById('pay-deposit-price').textContent = this.money(deposit);
  document.getElementById('pay-balance-price').textContent = this.money(total - deposit);
  document.getElementById('paystack-bank-name').textContent = window.envLoader.getPublished('PAYSTACK_BANK_NAME');
  document.getElementById('paystack-acc-num').textContent = window.envLoader.getPublished('PAYSTACK_ACC_NAME');
  document.getElementById('paystack-bank-acc').textContent = window.envLoader.getPublished('PAYSTACK_ACC_NUMBER');
  this.showStep('form');
  modal.classList.add('active');
 }

 money(amount) {
  return 'Ksh ' + amount.toLocaleString('en-KE');
 }

 showStep(step) {
  document.getElementById('payment-form-step').style.display = step === 'form' ? 'block' : 'none';
  document.getElementById('payment-processing-step').style.display = step === 'processing' ? 'flex' : 'none';
  document.getElementById('payment-receipt-step').style.display = step === 'reference' ? 'block' : 'none';
 }

 async triggerPaystackPopup(email, clientName, dateTime, location) {
  const booking = this.currentBooking;
  if (!booking || this.checkoutPending) return;
  const key = window.envLoader.getPublished('PAYSTACK_PUBLIC_KEY');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const expectedKey = local ? /^pk_test_[a-z0-9]+$/i : /^pk_live_[a-z0-9]+$/i;
  if (!expectedKey.test(key)) {
   window.showToast?.('Payment is unavailable. Contact the studio to book.');
   return;
  }

  const reference = 'aura-' + crypto.randomUUID();
  this.checkoutPending = reference;
  this.showStep('processing');
  const finish = () => {
   if (this.checkoutPending !== reference) return;
   this.checkoutPending = null;
   this.showReference(reference, 'Paystack', clientName, dateTime, location);
  };
  try {
   await this.loadPaystack();
   window.PaystackPop.setup({
    key,
    email,
    amount: booking.deposit * 100,
    currency: 'KES',
    ref: reference,
    metadata: { custom_fields: [{ display_name: 'Nail look', variable_name: 'nail_look', value: booking.title }] },
    onClose: () => {
     if (this.checkoutPending !== reference) return;
     this.checkoutPending = null;
     this.showStep('form');
    },
    callback: finish
   }).openIframe();
  } catch {
   finish();
  }
 }

 loadPaystack() {
  if (window.PaystackPop?.setup) return Promise.resolve();
  return new Promise((resolve, reject) => {
   const script = document.createElement('script');
   script.src = 'https://js.paystack.co/v1/inline.js';
   const fail = () => {
    clearTimeout(timeout);
    script.remove();
    reject(new Error('Paystack did not load'));
   };
   const timeout = setTimeout(fail, 10000);
   script.onload = () => {
    if (!window.PaystackPop?.setup) return fail();
    clearTimeout(timeout);
    resolve();
   };
   script.onerror = fail;
   document.head.appendChild(script);
  });
 }

 completeManualTransfer(reference, clientName, dateTime, location) {
  if (!this.currentBooking || this.checkoutPending) return;
  if (!/^[a-z0-9. =-]{3,100}$/i.test(reference)) {
   window.showToast?.('Enter the reference from your bank transfer.');
   return;
  }
  this.showReference(reference, 'Bank transfer', clientName, dateTime, location);
 }

 showReference(reference, method, clientName, dateTime, location) {
  const booking = this.currentBooking;
  document.getElementById('booking-payment-form').reset();
  document.getElementById('receipt-ref').textContent = booking.reference;
  document.getElementById('receipt-tx-code').textContent = reference;
  document.getElementById('receipt-payment-method').textContent = method;
  document.getElementById('receipt-deposit-quote').textContent = this.money(booking.deposit);
  document.getElementById('receipt-balance-due').textContent = this.money(booking.balance);
  document.getElementById('receipt-client-name').textContent = clientName;
  document.getElementById('receipt-date-time').textContent = dateTime;
  document.getElementById('receipt-location').textContent = location;

  const phone = window.envLoader.getPublished('PHONE_NUMBER');
  const url = new URL('https://wa.me/' + phone);
  url.searchParams.set('text', 'Hi Aura Nails Hub! Please verify my ' + method + ' reference for “' +
   booking.title + '”. Expected deposit: ' + this.money(booking.deposit) + '. Reference: ' + reference + '.');
  document.getElementById('receipt-wa-confirm-btn').href = url.href;
  this.showStep('reference');
 }

 copyText(text, label) {
  navigator.clipboard.writeText(text);
  window.showToast?.(label + ' copied to clipboard.');
 }
}

window.paystackPayment = new PaystackPaymentEngine();
window.equityPayment = window.paystackPayment;
