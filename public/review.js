const seedReviews = [
  {
    id: 'REV-101',
    name: 'Sneha Kulkarni',
    visitType: 'Family Dinner',
    rating: 5,
    dish: 'Paneer Tikka Masala & Butter Naan',
    comment: 'Delicious pure veg food and calm AC dining hall. Very hygienic and courteous staff!',
    date: '2026-12-10'
  },
  {
    id: 'REV-102',
    name: 'Rohan Deshmukh',
    visitType: 'Tourist Group',
    rating: 5,
    dish: 'Mahabaleshwar Special Veg Thali',
    comment: 'Best pure vegetarian restaurant near Metgutad. Freshly cooked food and quick service.',
    date: '2026-12-14'
  },
  {
    id: 'REV-103',
    name: 'Priya Joshi',
    visitType: 'Home Delivery',
    rating: 5,
    dish: 'Veg Kolhapuri & Jeera Rice',
    comment: 'Hot and neatly packed delivery by Swami Caterers. Authentic taste!',
    date: '2026-12-17'
  }
];

let allReviews = [];

document.addEventListener('DOMContentLoaded', async () => {
  const starSpans = document.querySelectorAll('#starPicker span');
  const ratingInput = document.getElementById('ratingValue');
  const filterSelect = document.getElementById('ratingFilter');
  const form = document.getElementById('reviewForm');
  const toast = document.getElementById('reviewToast');

  starSpans.forEach((star) => {
    star.addEventListener('click', () => {
      const val = Number(star.dataset.val);
      ratingInput.value = val;
      starSpans.forEach((s) => {
        s.classList.toggle('active', Number(s.dataset.val) <= val);
      });
    });
  });

  await loadReviews();

  filterSelect.addEventListener('change', () => renderReviews());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('reviewerName').value.trim(),
      visitType: document.getElementById('visitType').value,
      rating: Number(ratingInput.value),
      dish: document.getElementById('favoriteDish').value.trim() || 'Pure Veg Meal',
      comment: document.getElementById('reviewComment').value.trim()
    };

    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        allReviews.unshift(data.review);
        renderReviews();
        resetForm();
        return;
      }
    } catch (err) {
      // Fallback for VS Code Live Server (5500/5501)
    }

    const localNew = {
      id: 'REV-' + Date.now().toString().slice(-5),
      ...payload,
      date: new Date().toISOString().split('T')[0]
    };
    const stored = JSON.parse(localStorage.getItem('varoRasaReviews') || '[]');
    stored.unshift(localNew);
    localStorage.setItem('varoRasaReviews', JSON.stringify(stored));
    allReviews.unshift(localNew);
    renderReviews();
    resetForm();
  });

  function resetForm() {
    form.reset();
    ratingInput.value = 5;
    starSpans.forEach((s) => s.classList.add('active'));
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3500);
  }
});

async function loadReviews() {
  try {
    const res = await fetch('/api/reviews');
    if (res.ok) {
      allReviews = await res.json();
      renderReviews();
      return;
    }
  } catch (err) {
    // Fallback to localStorage + seed data
  }
  const stored = JSON.parse(localStorage.getItem('varoRasaReviews') || '[]');
  allReviews = [...stored, ...seedReviews];
  renderReviews();
}

function renderReviews() {
  const list = document.getElementById('reviewsList');
  const filter = document.getElementById('ratingFilter').value;

  const filtered = allReviews.filter((r) => {
    if (filter === '5') return r.rating === 5;
    if (filter === '4') return r.rating >= 4;
    return true;
  });

  const avg = allReviews.length
    ? (allReviews.reduce((sum, r) => sum + Number(r.rating), 0) / allReviews.length).toFixed(1)
    : '5.0';
  document.getElementById('avgScore').textContent = avg;
  document.getElementById('totalReviewsText').textContent = `Based on ${allReviews.length} guest reviews`;

  list.innerHTML = filtered
    .map(
      (r) => `
      <div class="review-card">
        <div class="review-header">
          <div class="reviewer-info">
            <h4>${escapeHtml(r.name)}</h4>
            <span class="visit-tag">${escapeHtml(r.visitType)}</span>
          </div>
          <div class="card-stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
        </div>
        <p class="review-comment">${escapeHtml(r.comment)}</p>
        <div class="review-footer">
          <span>Ordered: <strong>${escapeHtml(r.dish)}</strong></span>
          <span>${escapeHtml(r.date)}</span>
        </div>
      </div>
    `
    )
    .join('');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
