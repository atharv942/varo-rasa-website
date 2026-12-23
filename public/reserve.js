function getVaRoCustomerKey() {
  const storageKey = 'varoCustomerKey';
  let key = localStorage.getItem(storageKey);
  if (!/^[a-f0-9-]{36}$/i.test(key || '')) {
    key = (window.crypto && typeof window.crypto.randomUUID === 'function')
      ? window.crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
          const r = Math.random() * 16 | 0;
          return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        });
    localStorage.setItem(storageKey, key);
  }
  return key.toLowerCase();
}

document.addEventListener('DOMContentLoaded', () => {
  const dateInput = document.getElementById('date');
  const today = new Date().toISOString().split('T')[0];
  dateInput.min = today;
  dateInput.value = today;

  const form = document.getElementById('reservationForm');
  const confirmationBox = document.getElementById('confirmationBox');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const payload = {
      name: document.getElementById('name').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      date: document.getElementById('date').value,
      time: document.getElementById('time').value,
      guests: document.getElementById('guests').value,
      seating: document.getElementById('seating').value,
      notes: document.getElementById('notes').value.trim(),
      customerKey: getVaRoCustomerKey()
    };

    try {
      const response = await fetch('/api/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const result = await response.json();
        showSuccess(result.booking);
        form.reset();
        dateInput.value = today;
        return;
      }
    } catch (err) {
      confirmationBox.classList.remove('hidden');
      confirmationBox.textContent = 'Server connection failed. Your reservation was not saved. Please try again or call the restaurant.';
      return;
    }

    confirmationBox.classList.remove('hidden');
    confirmationBox.textContent = 'Reservation could not be saved. Please check the details and try again.';
  });

  function showSuccess(booking) {
    confirmationBox.classList.remove('hidden');
    confirmationBox.innerHTML = `
      <strong>Table Reserved! (Booking ID: ${booking.id})</strong><br/>
      Thank you, <b>${booking.name}</b>. Your table for <b>${booking.guests}</b> in the <b>${booking.seating}</b> is confirmed for <b>${booking.date}</b> at <b>${booking.time}</b>.
    `;
  }
});
