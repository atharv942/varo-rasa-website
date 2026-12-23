document.addEventListener('DOMContentLoaded', () => {
  const routes = {
    home: '/index.html',
    menu: '/menu.html',
    reserve: '/reserve.html',
    delivery: '/delivery.html',
    catering: '/catering.html',
    review: '/review.html',
    contact: '/contact.html',
    admin: '/admin.html'
  };

  document.querySelectorAll('[data-page]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const target = el.getAttribute('data-page').toLowerCase();
      if (routes[target]) {
        window.location.href = routes[target];
      }
    });
  });

  const currentPath = window.location.pathname;
  document.querySelectorAll('nav a').forEach((link) => {
    if (link.getAttribute('href') === currentPath || (currentPath === '/' && link.getAttribute('href') === '/index.html')) {
      link.classList.add('active');
    }
  });

  function getCustomerKey() {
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

  function bindForm(formId, endpoint, statusId) {
    const form = document.getElementById(formId);
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      const payload = Object.fromEntries(formData.entries());
      if (['/api/bookings', '/api/orders', '/api/catering'].includes(endpoint)) payload.customerKey = getCustomerKey();
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
          document.getElementById(statusId).textContent = 'Submitted successfully! Thank you.';
          form.reset();
          if (typeof loadReviews === 'function') loadReviews();
        }
      } catch (err) {
        document.getElementById(statusId).textContent = 'Error submitting form. Please try again.';
      }
    });
  }

  bindForm('reserveForm', '/api/bookings', 'reserveStatus');
  bindForm('deliveryForm', '/api/orders', 'deliveryStatus');
  bindForm('cateringForm', '/api/catering', 'cateringStatus');
  bindForm('reviewForm', '/api/reviews', 'reviewStatus');
  bindForm('contactForm', '/api/contacts', 'contactStatus');

  async function loadReviews() {
    const container = document.getElementById('reviewsList');
    if (!container) return;
    const res = await fetch('/api/reviews');
    const reviews = await res.json();
    if (!reviews.length) {
      container.innerHTML = '<div class="card"><p>No reviews yet. Be the first to share your experience!</p></div>';
      return;
    }
    container.innerHTML = reviews.map(r => `
      <div class="card">
        <h3>${r.name || 'Guest'} (${r.rating || '5'} ★)</h3>
        <p>${r.comment || ''}</p>
        <small>${r.createdAt || ''}</small>
      </div>
    `).join('');
  }
  loadReviews();
});
