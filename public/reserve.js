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
      notes: document.getElementById('notes').value.trim()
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
      // Fallback if opened via Live Server (5500) without Node backend running
    }

    const fallbackBooking = {
      id: 'VR-' + Date.now().toString().slice(-6),
      ...payload
    };
    const saved = JSON.parse(localStorage.getItem('varoRasaBookings') || '[]');
    saved.push(fallbackBooking);
    localStorage.setItem('varoRasaBookings', JSON.stringify(saved));
    showSuccess(fallbackBooking);
    form.reset();
    dateInput.value = today;
  });

  function showSuccess(booking) {
    confirmationBox.classList.remove('hidden');
    confirmationBox.innerHTML = `
      <strong>Table Reserved! (Booking ID: ${booking.id})</strong><br/>
      Thank you, <b>${booking.name}</b>. Your table for <b>${booking.guests}</b> in the <b>${booking.seating}</b> is confirmed for <b>${booking.date}</b> at <b>${booking.time}</b>.
    `;
  }
});
