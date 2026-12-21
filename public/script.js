const menuData = [
    {
        category: "breakfast",
        title: "All-Day Breakfast",
        items: [
            { name: "Poha", price: "Rs 80" },
            { name: "Upma", price: "Rs 90" },
            { name: "Idli Sambar", price: "Rs 130" },
            { name: "Aloo Paratha", price: "Rs 140" },
            { name: "Medu Wada Sambar", price: "Rs 140" },
            { name: "Puri Bhaji", price: "Rs 150" },
            { name: "Fry Idli", price: "Rs 150" },
            { name: "Paneer Paratha", price: "Rs 160" }
        ]
    },
    {
        category: "breakfast",
        title: "Dosas & Uttapas",
        items: [
            { name: "Sada Dosa", price: "Rs 140" },
            { name: "Mysore Sada Dosa", price: "Rs 150" },
            { name: "Butter Dosa", price: "Rs 150" },
            { name: "Plain Uttapa", price: "Rs 150" },
            { name: "Masala Dosa", price: "Rs 160" },
            { name: "Onion Uttapa / Tomato Uttapa", price: "Rs 160" },
            { name: "Mysore Masala Dosa", price: "Rs 170" },
            { name: "Paneer Masala Dosa", price: "Rs 180" },
            { name: "Rawa Masala Dosa / Benne Dosa", price: "Rs 180" },
            { name: "Appe Dosa", price: "Rs 190" }
        ]
    },
    {
        category: "snacks",
        title: "Pav Bhaji & Snacks",
        items: [
            { name: "Amul Pav Bhaji", price: "Rs 160" },
            { name: "Cheese Pav Bhaji", price: "Rs 170" },
            { name: "Extra Pav Jodi / Single Pav", price: "Rs 40 / 20" },
            { name: "Bread Butter / Toast / Jam Toast", price: "Rs 60 / 80 / 100" },
            { name: "Potato Pakoda / Onion Pakoda", price: "Rs 120 / 140" },
            { name: "Paneer Pakoda", price: "Rs 150" },
            { name: "Veg Sandwich with Fries", price: "Rs 150" },
            { name: "Veg Cheese Grilled Sandwich with Fries", price: "Rs 250" }
        ]
    },
    {
        category: "starters",
        title: "Soups & Starters",
        items: [
            { name: "Tomato / Lemon Coriander Soup", price: "Rs 180" },
            { name: "Veg Manchow / Noodles Clear Soup", price: "Rs 180" },
            { name: "French Fries / Peri Peri", price: "Rs 180 / 200" },
            { name: "Garlic Fry / Fried Momos", price: "Rs 180" },
            { name: "Manchurian Dry / Gravy", price: "Rs 280" },
            { name: "Cheese Ball / Chana Koliwada", price: "Rs 300" },
            { name: "Paneer Crispy", price: "Rs 300" },
            { name: "Paneer 65 / Paneer Chilly Dry or Gravy", price: "Rs 320" },
            { name: "Mushroom Chilly Dry / Gravy", price: "Rs 320" }
        ]
    },
    {
        category: "mains",
        title: "Thalis & Paneer Mains",
        items: [
            { name: "Maharashtrian Thali", price: "Rs 270" },
            { name: "Punjabi Thali", price: "Rs 320" },
            { name: "Paneer Burji", price: "Rs 250" },
            { name: "Paneer Tikka Masala / Butter Masala", price: "Rs 350" },
            { name: "Paneer Masala / Paneer Chatpata", price: "Rs 350" },
            { name: "Kaju Paneer Masala", price: "Rs 380" },
            { name: "Paneer Handi", price: "Rs 390" }
        ]
    },
    {
        category: "mains",
        title: "House & Veg Curries",
        items: [
            { name: "VaRo Rasa Special", price: "Special" },
            { name: "Veg Handi / Veg Kadai / Veg Jaipuri", price: "Special" },
            { name: "Veg Kolhapuri / Mix Veg", price: "Classic" },
            { name: "Mushroom Masala", price: "Classic" },
            { name: "Sev Bhaji / Sev Tamatar Raswala", price: "Local Special" },
            { name: "Aloo Raswala", price: "Home Style" }
        ]
    },
    {
        category: "rice",
        title: "Dal, Rice & Biryani",
        items: [
            { name: "Dal Fry / Dal Tadka / Dal Kolhapuri", price: "Rs 200 / 220 / 240" },
            { name: "Steam Rice / Curd Rice", price: "Rs 150" },
            { name: "Jeera Rice", price: "Rs 180" },
            { name: "Lemon Rice", price: "Rs 250" },
            { name: "Dal Khichadi / Green Peas Pulav", price: "Rs 280" },
            { name: "Veg Pulav / Kashmiri Pulav", price: "Rs 300 / 340" },
            { name: "Veg Biryani / Veg Matka Biryani", price: "Rs 350 / 400" }
        ]
    },
    {
        category: "rice",
        title: "Chinese Wok",
        items: [
            { name: "Veg Fried Rice", price: "Rs 280" },
            { name: "Veg Hakka Noodles", price: "Rs 290" },
            { name: "Veg Schezwan Fried Rice / Noodles", price: "Rs 310" },
            { name: "Triple Fried Rice", price: "Rs 350" }
        ]
    },
    {
        category: "beverages",
        title: "Indian Breads & Accompaniments",
        items: [
            { name: "Chapati / Butter Chapati", price: "Rs 30 / 35" },
            { name: "Roti / Butter Roti", price: "Rs 35 / 40" },
            { name: "Bhakri", price: "Rs 45" },
            { name: "Naan / Butter Naan", price: "Rs 50 / 65" },
            { name: "Butter Garlic Naan", price: "Rs 100" },
            { name: "Roasted / Fried Papad", price: "Rs 50" },
            { name: "Masala Papad / Green Salad", price: "Rs 70 / 100" },
            { name: "Vegetable Raita / Curd", price: "Rs 120 / 70" }
        ]
    },
    {
        category: "beverages",
        title: "Desserts & Beverages",
        items: [
            { name: "Gulab Jamun / Rabdi / Sevai Kheer / Gajar Halwa", price: "Fresh Daily" },
            { name: "Tea / Black Tea / Soda", price: "Rs 40" },
            { name: "Coffee / Black Coffee", price: "Rs 50" },
            { name: "Hot Chocolate / Milk", price: "Rs 60" },
            { name: "Buttermilk / Masala Buttermilk", price: "Rs 60" },
            { name: "Fresh Lime Soda / Water", price: "Rs 70" }
        ]
    }
];

const menuGrid = document.getElementById('menuGrid');
const tabBtns = document.querySelectorAll('.tab-btn');
const searchInput = document.getElementById('menuSearch');
let currentCategory = 'all';

function renderMenu() {
    const query = searchInput ? searchInput.value.toLowerCase() : '';
    menuGrid.innerHTML = '';

    const filtered = menuData.filter(sec => currentCategory === 'all' || sec.category === currentCategory);

    filtered.forEach(section => {
        const matchedItems = section.items.filter(item => item.name.toLowerCase().includes(query));
        if (matchedItems.length > 0) {
            const card = document.createElement('div');
            card.className = 'menu-category-card';
            const itemsHtml = matchedItems.map(item => `
                <div class="menu-item">
                    <span>${item.name}</span>
                    <span class="price">${item.price}</span>
                </div>
            `).join('');

            card.innerHTML = `<h3>${section.title}</h3>${itemsHtml}`;
            menuGrid.appendChild(card);
        }
    });
}

tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        tabBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentCategory = btn.dataset.category;
        renderMenu();
    });
});

if (searchInput) {
    searchInput.addEventListener('input', renderMenu);
}

renderMenu();

const reservationForm = document.getElementById('reservationForm');
const formMessage = document.getElementById('formMessage');
const whatsappBtn = document.getElementById('whatsappBtn');

reservationForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    formMessage.textContent = 'Submitting request...';
    formMessage.style.color = '#333';

    const payload = {
        bookingType: document.getElementById('bookingType').value,
        name: document.getElementById('name').value,
        phone: document.getElementById('phone').value,
        date: document.getElementById('date').value,
        time: document.getElementById('time').value,
        guests: document.getElementById('guests').value,
        notes: document.getElementById('notes').value
    };

    try {
        const response = await fetch('/api/reserve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

        if (data.success) {
            formMessage.textContent = data.message;
            formMessage.style.color = 'green';
            reservationForm.reset();
        } else {
            formMessage.textContent = data.message;
            formMessage.style.color = 'red';
        }
    } catch (error) {
        formMessage.textContent = 'Server not running. Click "Send via WhatsApp" or call +91 84591 45996.';
        formMessage.style.color = '#a67f43';
    }
});

whatsappBtn.addEventListener('click', () => {
    const type = document.getElementById('bookingType').value;
    const name = document.getElementById('name').value || 'Guest';
    const date = document.getElementById('date').value || 'Today';
    const time = document.getElementById('time').value || 'ASAP';
    const guests = document.getElementById('guests').value || 'Not specified';
    const notes = document.getElementById('notes').value || 'None';

    const msg = `Hello VaRo RaSa Family Restaurant,%0A*Request:* ${type}%0A*Name:* ${name}%0A*Date & Time:* ${date} at ${time}%0A*Guests:* ${guests}%0A*Notes:* ${notes}`;
    window.open(`https://wa.me/918459145996?text=${msg}`, '_blank');
});
