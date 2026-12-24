require('dotenv').config();

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Open the public restaurant homepage directly. Retire the customer
// registration/login pages while keeping existing profile and logout support.
app.use((req, res, next) => {
  if (req.path === '/regist.html' || req.path === '/customer-login.html') {
    return res.redirect('/index.html');
  }
  next();
});

app.get('/waiter-order.html', (req, res) => {
  const session = getSession(req);
  if (!session || session.role !== 'waiter') return res.redirect('/waiter-login.html');
  return res.sendFile(path.join(__dirname, 'public', 'waiter-order.html'));
});
app.use(express.static(path.join(__dirname, 'public')));

// Keep database credentials in your hosting provider's Environment Variables.
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  connectTimeout: 20000,
  dateStrings: true
});

const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const validMobile = (v) => /^\d{10}$/.test(String(v || '').trim());
const clientIp = (req) => String(req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '').slice(0, 45);
const first = (...values) => values.find(has);
const nowIso = () => new Date().toISOString();

// Short-lived server-side sessions. The browser receives only an HttpOnly cookie.
const sessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
function readSessionToken(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)varo_session=([a-f0-9]{64})(?:;|$)/);
  return match ? match[1] : null;
}
function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `varo_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`);
}
function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `varo_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}
function readCustomerKey(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)varo_customer=([a-f0-9-]{36})(?:;|$)/i);
  return match ? match[1].toLowerCase() : null;
}
function getOrCreateCustomerKey(req, res) {
  const existing = readCustomerKey(req);
  if (existing) return existing;
  const key = crypto.randomUUID().toLowerCase();
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append('Set-Cookie', `varo_customer=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${secure}`);
  return key;
}
function clearCustomerCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append('Set-Cookie', `varo_customer=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}
function createSession(role, userId = null) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { role, userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}
function getSession(req) {
  const token = readSessionToken(req);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) { sessions.delete(token); return null; }
  return session;
}
function requireAdmin(req, res, next) {
  const session = getSession(req);
  if (!session || session.role !== 'admin') return res.status(401).json({ success: false, message: 'Admin login required.' });
  req.authSession = session;
  next();
}
function requireWaiter(req, res, next) {
  const session = getSession(req);
  if (!session || session.role !== 'waiter') return res.status(401).json({ success: false, message: 'Waiter login required.' });
  req.authSession = session;
  next();
}
function requireCustomer(req, res, next) {
  const session = getSession(req);
  if (!session || session.role !== 'customer') return res.status(401).json({ success: false, message: 'Customer login required.' });
  req.authSession = session;
  next();
}

function parsePriceOptions(priceText) {
  return String(priceText || '').match(/\d+(?:\.\d{1,2})?/g)?.map(Number).filter(Number.isFinite) || [];
}
const safeNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

function sendDbError(res, error) {
  console.error('Database/API error:', error);
  return res.status(500).json({ success: false, message: 'Something went wrong. Please try again later.' });
}

function mapBooking(row) {
  return {
    ...row,
    name: row.customer_name,
    date: row.booking_date,
    time: row.booking_time,
    guests: row.guests,
    createdAt: row.created_at
  };
}
function mapOrder(row) {
  const match = String(row.address || '').match(/^Dine-in \| Table (\d+)$/);
  return { ...row, name: row.customer_name, tableNumber: match ? match[1] : null, createdAt: row.created_at };
}
function mapCatering(row) {
  return {
    ...row,
    name: row.customer_name,
    eventDate: row.event_date,
    eventType: row.details,
    createdAt: row.created_at
  };
}

function formatOrderItems(items) {
  let parsed = items;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch (_) { return String(items || ''); }
  }
  if (!Array.isArray(parsed)) return String(items || '');
  return parsed.map(item => {
    if (typeof item === 'string') return '• ' + item;
    const name = String(item.name || item.item_name || 'Menu item');
    const quantity = Number(item.quantity || 1);
    const notes = String(item.specialInstructions || '').trim();
    return '• ' + name + ' × ' + quantity + (notes ? ' (Note: ' + notes + ')' : '');
  }).join('\n');
}

function formatNotificationDetails(details) {
  const text = String(details || '').replace(/&#91;/g, '[').replace(/&#93;/g, ']')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return text.replace(/Items:\s*(\[[\s\S]*?\])(?=\n|$)/i, (match, json) => {
    try { return 'Items:\n' + formatOrderItems(JSON.parse(json)); }
    catch (_) { return 'Items: ' + json; }
  });
}

async function createAdminNotification(type, title, details, referenceId = null) {
  try {
    await pool.execute(
      'INSERT INTO admin_notifications (type, title, details, reference_id) VALUES (?, ?, ?, ?)',
      [String(type).slice(0, 40), String(title).slice(0, 160), String(details || '').slice(0, 5000), referenceId]
    );
  } catch (error) {
    // A notification failure must never block saving a customer's order/request.
    console.error('Admin notification could not be saved:', error.message);
  }
}

async function ensureMenuTable() {
  await pool.query(`CREATE TABLE IF NOT EXISTS menu_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    category VARCHAR(60) NOT NULL,
    section_name VARCHAR(120) NOT NULL,
    item_name VARCHAR(180) NOT NULL,
    price VARCHAR(80) NOT NULL,
    description VARCHAR(500) NULL,
    is_available TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL,
    INDEX idx_menu_category_available (category, is_available)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [countRows] = await pool.query('SELECT COUNT(*) AS total FROM menu_items');
  if (Number(countRows[0].total) === 0) {
    const seedItems = [
      ["breakfast", "BREAKFAST", "Poha", "Rs 60"],
      ["breakfast", "BREAKFAST", "Upma", "Rs 70"],
      ["breakfast", "BREAKFAST", "Puri Bhaji", "Rs 130"],
      ["breakfast", "BREAKFAST", "Aloo Paratha", "Rs 120"],
      ["breakfast", "BREAKFAST", "Green Peas Poha", "Rs 80"],
      ["breakfast", "BREAKFAST", "Paneer Paratha", "Rs 140"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Masala Dosa", "Rs 140"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Sada Dosa", "Rs 120"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Mysore Dosa", "Rs 150"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Mysore Masala Dosa", "Rs 160"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Butter Dosa", "Rs 130"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Onion Uttappa", "Rs 140"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Plain Uttappa", "Rs 120"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Tomato Omlet", "Rs 140"],
      ["breakfast", "SOUTH INDIAN BREAKFAST", "Idli Sambar", "Rs 120"],
      ["breakfast", "SNACKS", "Bread Butter", "Rs 40"],
      ["breakfast", "SNACKS", "Bread Butter Jam", "Rs 50"],
      ["breakfast", "SNACKS", "Bread Butter Toast", "Rs 60"],
      ["breakfast", "SNACKS", "Bread Butter Toast Jam", "Rs 80"],
      ["breakfast", "SNACKS", "Onion Pakoda", "Rs 140"],
      ["breakfast", "SNACKS", "Potato Pakoda", "Rs 140"],
      ["breakfast", "SNACKS", "Paneer Pakoda", "Rs 150"],
      ["breakfast", "SNACKS", "Mix Pakoda", "Rs 160"],
      ["breakfast", "SNACKS", "Maggi / Masala Maggi", "Rs 60 / 90"],
      ["starters", "SOUP", "Veg Manchow Soup", "Rs 160"],
      ["starters", "SOUP", "Tomato Soup", "Rs 160"],
      ["starters", "SOUP", "Hot and Sour Soup", "Rs 170"],
      ["starters", "STARTERS", "Paneer Chilly Dry / Gravy", "Rs 250 / 260"],
      ["starters", "STARTERS", "Manchurian Chilly", "Rs 210 / 230"],
      ["starters", "STARTERS", "Paneer Crispy", "Rs 260"],
      ["starters", "STARTERS", "Gobi Manchurian", "Rs 230"],
      ["starters", "STARTERS", "Paneer 65", "Rs 260"],
      ["starters", "STARTERS", "Garlic Fry", "Rs 150"],
      ["mains", "ACCOMPANIMENTS", "Fried Papad", "Rs 40"],
      ["mains", "ACCOMPANIMENTS", "Roasted Papad", "Rs 30"],
      ["mains", "ACCOMPANIMENTS", "Masala Papad", "Rs 60"],
      ["mains", "ACCOMPANIMENTS", "Vegetable Raita", "Rs 100"],
      ["mains", "ACCOMPANIMENTS", "Curd", "Rs 70"],
      ["mains", "THALI (NO SHARING)", "Punjabi Thali", "Rs 250"],
      ["mains", "THALI (NO SHARING)", "Maharashtrian Thali", "Rs 230"],
      ["mains", "THALI (NO SHARING)", "Pithal Bhakari", "Rs 210"],
      ["mains", "DAL", "Dal Fry", "Rs 200"],
      ["mains", "DAL", "Dal Tadka", "Rs 220"],
      ["mains", "DAL", "Plain Dal", "Rs 140"],
      ["mains", "DAL", "Dal Kolhapuri", "Rs 240"],
      ["mains", "PANEER SPECIAL", "Paneer Masala", "Rs 250"],
      ["mains", "PANEER SPECIAL", "Paneer Mutter Masala", "Rs 240"],
      ["mains", "PANEER SPECIAL", "Paneer Butter Masala", "Rs 270"],
      ["mains", "PANEER SPECIAL", "Paneer Tikka Masala", "Rs 280"],
      ["mains", "PANEER SPECIAL", "Paneer Handi", "Rs 330"],
      ["mains", "PANEER SPECIAL", "Paneer Kolhapuri", "Rs 280"],
      ["mains", "PANEER SPECIAL", "Kaju Paneer Masala", "Rs 280"],
      ["mains", "PANEER SPECIAL", "Paneer Bhurji", "Rs 250"],
      ["mains", "PANEER SPECIAL", "Paneer Kadai", "Rs 240"],
      ["mains", "CURRIES", "Veg Kadai", "Rs 250"],
      ["mains", "CURRIES", "Veg Kolhapuri", "Rs 250"],
      ["mains", "CURRIES", "Veg Handi", "Rs 370"],
      ["mains", "CURRIES", "Mix Veg", "Rs 230"],
      ["mains", "CURRIES", "Veg Kofta", "Rs 250"],
      ["mains", "CURRIES", "Bhendi Masala", "Rs 240"],
      ["mains", "CURRIES", "Bhendi Fry", "Rs 210"],
      ["mains", "CURRIES", "Baigan Masala", "Rs 230"],
      ["mains", "CURRIES", "Aloo Jeera", "Rs 210"],
      ["mains", "CURRIES", "Kaju Masala", "Rs 290"],
      ["mains", "CURRIES", "Kaju Curry", "Rs 290"],
      ["mains", "CURRIES", "Veg Makhanwala", "Rs 260"],
      ["mains", "CURRIES", "Aloo Mutter", "Rs 260"],
      ["mains", "CURRIES", "Sev Bhaji", "Rs 270"],
      ["mains", "CURRIES", "Veg Pahadi", "Rs 320"],
      ["mains", "CURRIES", "Green Peas Masala", "Rs 210"],
      ["rice-breads", "RICE AND BIRYANI", "Jeera Rice Half / Full", "Rs 120 / 130"],
      ["rice-breads", "RICE AND BIRYANI", "Steam Rice Half / Full", "Rs 110 / 140"],
      ["rice-breads", "RICE AND BIRYANI", "Veg Pulav", "Rs 240"],
      ["rice-breads", "RICE AND BIRYANI", "Paneer Pulav", "Rs 250"],
      ["rice-breads", "RICE AND BIRYANI", "Veg Biryani", "Rs 270"],
      ["rice-breads", "RICE AND BIRYANI", "Dal Khichadi", "Rs 150"],
      ["rice-breads", "RICE AND BIRYANI", "Curd Rice", "Rs 200"],
      ["rice-breads", "RICE AND BIRYANI", "Lemon Rice", "Rs 200"],
      ["rice-breads", "CHINESE", "Veg Fried Rice", "Rs 240"],
      ["rice-breads", "CHINESE", "Veg Schezwan Fried Rice", "Rs 250"],
      ["rice-breads", "CHINESE", "Veg Triple Fried Rice", "Rs 280"],
      ["rice-breads", "CHINESE", "Veg Hakka Noodles", "Rs 240"],
      ["rice-breads", "CHINESE", "Veg Schezwan Noodles", "Rs 250"],
      ["rice-breads", "INDIAN BREADS", "Tawa Paratha", "Rs 40"],
      ["rice-breads", "INDIAN BREADS", "Chapati", "Rs 30"],
      ["rice-breads", "INDIAN BREADS", "Butter Chapati", "Rs 35"],
      ["rice-breads", "INDIAN BREADS", "Roti", "Rs 35"],
      ["rice-breads", "INDIAN BREADS", "Butter Roti", "Rs 40"],
      ["rice-breads", "INDIAN BREADS", "Naan", "Rs 60"],
      ["rice-breads", "INDIAN BREADS", "Butter Naan", "Rs 80"],
      ["rice-breads", "INDIAN BREADS", "Butter Garlic Naan", "Rs 100"],
      ["rice-breads", "INDIAN BREADS", "Bhakari", "Rs 45"],
      ["desserts-drinks", "DESSERTS", "Gulab Jamun", "Rs 80"],
      ["desserts-drinks", "DESSERTS", "Sevai Kheer", "Rs 90"],
      ["desserts-drinks", "BEVERAGES", "Tea", "Rs 40"],
      ["desserts-drinks", "BEVERAGES", "Coffee", "Rs 50"],
      ["desserts-drinks", "BEVERAGES", "Black Tea", "Rs 30"],
      ["desserts-drinks", "BEVERAGES", "Black Coffee", "Rs 40"],
      ["desserts-drinks", "BEVERAGES", "Hot Chocolate", "Rs 70"],
      ["desserts-drinks", "BEVERAGES", "Buttermilk", "Rs 60"],
      ["desserts-drinks", "BEVERAGES", "Masala Buttermilk", "Rs 80"],
      ["desserts-drinks", "BEVERAGES", "Lassi", "Rs 80"],
      ["desserts-drinks", "BEVERAGES", "Fresh Lime Soda", "Rs 70"],
      ["desserts-drinks", "BEVERAGES", "Fresh Lime Water", "Rs 50"],
      ["desserts-drinks", "BEVERAGES", "Soda", "Rs 40"],
      ["desserts-drinks", "BEVERAGES", "Aerated Soft Drink", "Rs 50"],
      ["desserts-drinks", "BEVERAGES", "Packaged Drinking Water", "Rs 20"]
    ];
    await pool.query('INSERT INTO menu_items (category, section_name, item_name, price) VALUES ?', [seedItems]);
  }
}

async function ensureGuestTrackingColumns() {
  const columns = [
    ['bookings', 'customer_key', 'CHAR(36) NULL'], ['bookings', 'customer_ip', 'VARCHAR(45) NULL'],
    ['orders', 'customer_key', 'CHAR(36) NULL'], ['orders', 'customer_ip', 'VARCHAR(45) NULL'],
    ['catering', 'customer_key', 'CHAR(36) NULL'], ['catering', 'customer_ip', 'VARCHAR(45) NULL']
  ];
  for (const [table, column, definition] of columns) {
    const [found] = await pool.execute('SELECT COUNT(*) AS total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, column]);
    if (Number(found[0].total) === 0) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function ensureSupportTables() {
  await pool.query(`CREATE TABLE IF NOT EXISTS admin_notifications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(160) NOT NULL,
    details TEXT NULL,
    reference_id BIGINT UNSIGNED NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_admin_notifications_read_created (is_read, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await pool.query(`CREATE TABLE IF NOT EXISTS waiter_order_requests (
    request_key CHAR(36) NOT NULL PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_waiter_order_request_order (order_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  // These extra tables support the existing contact, review and customer pages.
  await pool.query(`CREATE TABLE IF NOT EXISTS contacts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    customer_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending',
    customer_key CHAR(36) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_contacts_customer_key (customer_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  for (const [column, definition] of [['status', "VARCHAR(20) NOT NULL DEFAULT 'Pending'"], ['customer_key', 'CHAR(36) NULL']]) {
    const [found] = await pool.execute('SELECT COUNT(*) AS total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', ['contacts', column]);
    if (Number(found[0].total) === 0) await pool.query(`ALTER TABLE contacts ADD COLUMN ${column} ${definition}`);
  }

  await pool.query(`CREATE TABLE IF NOT EXISTS reviews (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    customer_name VARCHAR(150) NOT NULL,
    comment TEXT NOT NULL,
    rating TINYINT UNSIGNED NOT NULL DEFAULT 5,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await pool.query(`CREATE TABLE IF NOT EXISTS customers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    mobile VARCHAR(10) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

// PUBLIC MENU AND ADMIN MENU MANAGEMENT.
app.get('/api/menu', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, category, section_name AS section, item_name AS name, price, description FROM menu_items WHERE is_available = 1 ORDER BY category, section_name, id');
    return res.json(rows);
  } catch (error) { return sendDbError(res, error); }
});
app.get('/api/admin/menu', requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, category, section_name AS section, item_name AS name, price, description, is_available AS available FROM menu_items ORDER BY category, section_name, id');
    return res.json(rows);
  } catch (error) { return sendDbError(res, error); }
});
function validateMenuItem(body) {
  const category = String(body.category || '').trim();
  const section = String(body.section || '').trim();
  const name = String(body.name || '').trim();
  const price = String(body.price || '').trim();
  const description = String(body.description || '').trim();
  const categories = ['breakfast', 'starters', 'mains', 'rice-breads', 'desserts-drinks'];
  if (!categories.includes(category) || !section || section.length > 120 || !name || name.length > 180 || !price || price.length > 80 || description.length > 500) return null;
  return { category, section, name, price, description };
}
app.post('/api/admin/menu', requireAdmin, async (req, res) => {
  try {
    const item = validateMenuItem(req.body || {});
    if (!item) return res.status(400).json({ success: false, message: 'Please enter valid menu details.' });
    const [result] = await pool.execute('INSERT INTO menu_items (category, section_name, item_name, price, description, is_available) VALUES (?, ?, ?, ?, ?, 1)', [item.category, item.section, item.name, item.price, item.description || null]);
    return res.status(201).json({ success: true, id: result.insertId, message: 'Menu item added.' });
  } catch (error) { return sendDbError(res, error); }
});
app.put('/api/admin/menu/:id', requireAdmin, async (req, res) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) return res.status(400).json({ success: false, message: 'Invalid menu item ID.' });
    const item = validateMenuItem(req.body || {});
    if (!item) return res.status(400).json({ success: false, message: 'Please enter valid menu details.' });
    const [result] = await pool.execute('UPDATE menu_items SET category = ?, section_name = ?, item_name = ?, price = ?, description = ? WHERE id = ?', [item.category, item.section, item.name, item.price, item.description || null, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Menu item not found.' });
    return res.json({ success: true, message: 'Menu item updated.' });
  } catch (error) { return sendDbError(res, error); }
});
app.delete('/api/admin/menu/:id', requireAdmin, async (req, res) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) return res.status(400).json({ success: false, message: 'Invalid menu item ID.' });
    const [result] = await pool.execute('DELETE FROM menu_items WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Menu item not found.' });
    return res.json({ success: true, message: 'Menu item deleted.' });
  } catch (error) { return sendDbError(res, error); }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// TABLE BOOKINGS: supports both current /api/bookings and older /api/reserve forms.
async function createBooking(req, res) {
  try {
    const b = req.body || {};
    const name = first(b.name, b.customerName, b.customer_name);
    const phone = first(b.phone);
    if (!name || !validMobile(phone)) return res.status(400).json({ success: false, message: 'Please enter your name and a valid 10-digit mobile number.' });

    const date = first(b.date, b.booking_date, b.bookingDate) || null;
    const time = first(b.time, b.booking_time, b.bookingTime) || null;
    const guests = safeNumber(first(b.guests, b.guest_id), 1);
    const notes = [first(b.seating), first(b.notes), first(b.message)].filter(Boolean).join(' | ');
    const customerKey = getOrCreateCustomerKey(req, res);
    const ip = clientIp(req);
    const [result] = await pool.execute(
      `INSERT INTO bookings (booking_date, booking_time, customer_name, guests, message, phone, status, customer_key, customer_ip)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      [date, time, String(name).trim(), guests, notes || null, String(phone).trim(), customerKey, ip]
    );
    const [rows] = await pool.execute('SELECT * FROM bookings WHERE id = ?', [result.insertId]);
    const booking = mapBooking(rows[0]);
    await createAdminNotification('booking', 'New Table Booking', 'Customer: ' + booking.name + '\nPhone: ' + booking.phone + '\nDate: ' + booking.date + '\nTime: ' + booking.time + '\nGuests: ' + booking.guests, booking.id);
    return res.status(201).json({ success: true, message: 'Table booking submitted successfully!', booking });
  } catch (error) { return sendDbError(res, error); }
}
app.post(['/api/bookings', '/api/reserve'], createBooking);

// WAITER LOGIN AND DINE-IN ORDER TAKING.
app.post('/api/waiter/login', (req, res) => {
  const username = process.env.WAITER_USER;
  const password = process.env.WAITER_PASSWORD;
  if (!username || !password) return res.status(503).json({ success: false, message: 'Waiter login is not configured yet. Ask the administrator to set WAITER_USER and WAITER_PASSWORD.' });
  const body = req.body || {};
  const suppliedUser = Buffer.from(String(body.username || ''));
  const expectedUser = Buffer.from(username);
  const suppliedPassword = Buffer.from(String(body.password || ''));
  const expectedPassword = Buffer.from(password);
  const userOk = suppliedUser.length === expectedUser.length && crypto.timingSafeEqual(suppliedUser, expectedUser);
  const passwordOk = suppliedPassword.length === expectedPassword.length && crypto.timingSafeEqual(suppliedPassword, expectedPassword);
  if (!userOk || !passwordOk) return res.status(401).json({ success: false, message: 'Invalid waiter username or password.' });
  setSessionCookie(res, createSession('waiter'));
  return res.json({ success: true, message: 'Waiter login successful.' });
});
app.get('/api/waiter/session', requireWaiter, (req, res) => res.json({ success: true, authenticated: true }));
app.post('/api/waiter/logout', (req, res) => {
  const token = readSessionToken(req);
  if (token) sessions.delete(token);
  clearSessionCookie(res);
  return res.json({ success: true, message: 'Logout successful.' });
});
app.get('/api/waiter/recent-orders', requireWaiter, async (req, res) => {
  try {
    // Waiters see every active dine-in order shown in the Admin → Waiter Orders table.
    // Completed orders are intentionally excluded so they disappear from the waiter screen.
    const [rows] = await pool.query("SELECT * FROM orders WHERE address LIKE 'Dine-in | Table %' AND UPPER(TRIM(COALESCE(status, 'Pending'))) IN ('PENDING', 'CONFIRMED') ORDER BY id DESC");
    return res.json(rows.map(mapOrder));
  } catch (error) { return sendDbError(res, error); }
});
app.get('/api/waiter/menu', requireWaiter, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, category, section_name AS section, item_name AS name, price, description FROM menu_items WHERE is_available = 1 ORDER BY category, section_name, id');
    return res.json(rows);
  } catch (error) { return sendDbError(res, error); }
});
app.post('/api/waiter/orders', requireWaiter, async (req, res) => {
  const body = req.body || {};
  const tableNumber = String(body.tableNumber || '').trim();
  const requestKey = String(body.requestKey || '').trim();
  if (!/^\d{1,3}$/.test(tableNumber) || Number(tableNumber) < 1) return res.status(400).json({ success: false, message: 'Please select a valid table number.' });
  if (!/^[0-9a-f-]{36}$/i.test(requestKey)) return res.status(400).json({ success: false, message: 'Invalid order request. Please try again.' });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return res.status(400).json({ success: false, message: 'Please add at least one menu item.' });

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [prior] = await connection.execute('SELECT order_id FROM waiter_order_requests WHERE request_key = ? LIMIT 1', [requestKey]);
    if (prior.length) {
      await connection.commit();
      const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ?', [prior[0].order_id]);
      if (!saved.length) return res.status(409).json({ success: false, message: 'Previous order record could not be found. Please contact the administrator.' });
      return res.status(200).json({ success: true, duplicate: true, message: 'This order was already saved.', order: mapOrder(saved[0]) });
    }
    const normalized = [];
    let total = 0;
    for (const entry of body.items) {
      const id = Number(entry.menuItemId);
      const quantity = Number(entry.quantity);
      const unitPrice = Number(entry.unitPrice);
      const notes = String(entry.specialInstructions || '').trim();
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || !Number.isFinite(unitPrice) || unitPrice < 0 || notes.length > 250) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: 'One of the selected items has invalid details.' });
      }
      const [menuRows] = await connection.execute('SELECT id, item_name, price FROM menu_items WHERE id = ? AND is_available = 1 LIMIT 1', [id]);
      if (!menuRows.length || !parsePriceOptions(menuRows[0].price).some(price => Math.abs(price - unitPrice) < 0.001)) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: 'A selected menu item or price is no longer available. Refresh the menu and try again.' });
      }
      total += unitPrice * quantity;
      normalized.push({ name: menuRows[0].item_name, quantity, unitPrice, specialInstructions: notes });
    }
    const address = 'Dine-in | Table ' + tableNumber;
    const [inserted] = await connection.execute(
      "INSERT INTO orders (address, customer_name, items, phone, status, total, customer_key, customer_ip) VALUES (?, ?, ?, ?, 'Pending', ?, NULL, ?)",
      [address, 'Table ' + tableNumber, JSON.stringify(normalized), 'N/A', Number(total.toFixed(2)), clientIp(req)]
    );
    await connection.execute('INSERT INTO waiter_order_requests (request_key, order_id) VALUES (?, ?)', [requestKey, inserted.insertId]);
    await connection.commit();
    const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ?', [inserted.insertId]);
    if (!saved.length) return res.status(500).json({ success: false, message: 'Order save could not be confirmed. Please retry using the same order screen.' });
    const savedOrder = mapOrder(saved[0]);
    await createAdminNotification('waiter-order', 'New Waiter Order', 'Order: #' + savedOrder.id + '\nTable: ' + tableNumber + '\nItems:\n' + formatOrderItems(savedOrder.items) + '\nTotal: ₹' + savedOrder.total, savedOrder.id);
    return res.status(201).json({ success: true, message: 'Order saved successfully.', order: savedOrder });
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_) {} }
    if (error.code === 'ER_DUP_ENTRY') {
      try {
        const [prior] = await pool.execute('SELECT order_id FROM waiter_order_requests WHERE request_key = ? LIMIT 1', [requestKey]);
        if (prior.length) {
          const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ?', [prior[0].order_id]);
          if (saved.length) return res.status(200).json({ success: true, duplicate: true, message: 'This order was already saved.', order: mapOrder(saved[0]) });
        }
      } catch (lookupError) { return sendDbError(res, lookupError); }
    }
    return sendDbError(res, error);
  } finally { if (connection) connection.release(); }
});

app.put('/api/waiter/orders/:id', requireWaiter, async (req, res) => {
  const id = Number(req.params.id);
  const body = req.body || {};
  const tableNumber = String(body.tableNumber || '').trim();
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  if (!/^\d{1,3}$/.test(tableNumber) || Number(tableNumber) < 1) return res.status(400).json({ success: false, message: 'Please select a valid table number.' });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return res.status(400).json({ success: false, message: 'Please add at least one menu item.' });
  try {
    const [existing] = await pool.execute("SELECT id, status FROM orders WHERE id = ? AND address LIKE 'Dine-in | Table %' LIMIT 1", [id]);
    if (!existing.length) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (!['PENDING', 'CONFIRMED'].includes(String(existing[0].status || 'Pending').trim().toUpperCase())) return res.status(409).json({ success: false, message: 'Only Pending or Confirmed orders can be edited.' });
    const normalized = [];
    let total = 0;
    for (const entry of body.items) {
      const menuId = Number(entry.menuItemId), quantity = Number(entry.quantity), unitPrice = Number(entry.unitPrice);
      const notes = String(entry.specialInstructions || '').trim();
      if (!Number.isSafeInteger(menuId) || menuId < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || !Number.isFinite(unitPrice) || unitPrice < 0 || notes.length > 250) return res.status(400).json({ success: false, message: 'One of the selected dishes has invalid details.' });
      const [menuRows] = await pool.execute('SELECT item_name, price FROM menu_items WHERE id = ? AND is_available = 1 LIMIT 1', [menuId]);
      if (!menuRows.length || !parsePriceOptions(menuRows[0].price).some(price => Math.abs(price - unitPrice) < 0.001)) return res.status(400).json({ success: false, message: 'A selected dish or price is no longer available. Refresh the menu.' });
      total += unitPrice * quantity;
      normalized.push({ name: menuRows[0].item_name, quantity, unitPrice, specialInstructions: notes });
    }
    const address = 'Dine-in | Table ' + tableNumber;
    await pool.execute('UPDATE orders SET address = ?, customer_name = ?, items = ?, total = ? WHERE id = ? AND address LIKE \'Dine-in | Table %\'', [address, 'Table ' + tableNumber, JSON.stringify(normalized), Number(total.toFixed(2)), id]);
    const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [id]);
    return res.json({ success: true, message: 'Order updated successfully.', order: mapOrder(saved[0]) });
  } catch (error) { return sendDbError(res, error); }
});

// CUSTOMER TABLE ORDERS: public dine-in ordering linked to the customer's profile.
app.get('/api/table-orders/recent', async (req, res) => {
  try {
    const customerKey = readCustomerKey(req);
    if (!customerKey) return res.json([]);
    const [rows] = await pool.execute("SELECT * FROM orders WHERE customer_key = ? AND address LIKE 'Dine-in | Table %' AND LOWER(TRIM(COALESCE(status, 'Pending'))) <> 'completed' ORDER BY id DESC LIMIT 8", [customerKey]);
    return res.json(rows.map(mapOrder));
  } catch (error) { return sendDbError(res, error); }
});
app.put('/api/table-orders/:id', async (req, res) => {
  const id = Number(req.params.id);
  const body = req.body || {};
  const tableNumber = String(body.tableNumber || '').trim();
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  if (!/^\d{1,3}$/.test(tableNumber) || Number(tableNumber) < 1) return res.status(400).json({ success: false, message: 'Please enter a valid table number.' });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return res.status(400).json({ success: false, message: 'Please add at least one new menu item.' });
  try {
    const customerKey = readCustomerKey(req);
    if (!customerKey) return res.status(401).json({ success: false, message: 'Customer session not found. Please reload the page and try again.' });
    const [existingRows] = await pool.execute("SELECT * FROM orders WHERE id = ? AND customer_key = ? AND address LIKE 'Dine-in | Table %' LIMIT 1", [id, customerKey]);
    if (!existingRows.length) return res.status(404).json({ success: false, message: 'Your table order was not found.' });
    const existing = existingRows[0];
    if (!['PENDING', 'CONFIRMED'].includes(String(existing.status || 'Pending').trim().toUpperCase())) return res.status(409).json({ success: false, message: 'This order can no longer be edited.' });
    const oldTable = (String(existing.address || '').match(/Dine-in\s*\|\s*Table\s*(\d+)/i) || [])[1];
    if (oldTable && oldTable !== tableNumber) return res.status(400).json({ success: false, message: 'The original table number cannot be changed while adding items.' });
    let oldItems = [];
    try { oldItems = JSON.parse(existing.items || '[]'); } catch (_) {}
    if (!Array.isArray(oldItems)) oldItems = [];
    const additions = [];
    let addedTotal = 0;
    for (const entry of body.items) {
      const menuId = Number(entry.menuItemId), quantity = Number(entry.quantity), unitPrice = Number(entry.unitPrice);
      const notes = String(entry.specialInstructions || '').trim();
      if (!Number.isSafeInteger(menuId) || menuId < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || !Number.isFinite(unitPrice) || unitPrice < 0 || notes.length > 250) return res.status(400).json({ success: false, message: 'One of the new dishes has invalid details.' });
      const [menuRows] = await pool.execute('SELECT id, item_name, price FROM menu_items WHERE id = ? AND is_available = 1 LIMIT 1', [menuId]);
      if (!menuRows.length || !parsePriceOptions(menuRows[0].price).some(price => Math.abs(price - unitPrice) < 0.001)) return res.status(400).json({ success: false, message: 'A selected new dish or price is no longer available. Refresh the menu.' });
      addedTotal += unitPrice * quantity;
      additions.push({ menuItemId:menuId, name:menuRows[0].item_name, quantity, unitPrice, specialInstructions:notes });
    }
    const combinedItems = oldItems.concat(additions);
    const total = Number((Number(existing.total || 0) + addedTotal).toFixed(2));
    await pool.execute('UPDATE orders SET items = ?, total = ? WHERE id = ? AND customer_key = ?', [JSON.stringify(combinedItems), total, id, customerKey]);
    const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [id]);
    return res.json({ success: true, message: 'New items added to the existing table order.', order: mapOrder(saved[0]) });
  } catch (error) { return sendDbError(res, error); }
});

app.post('/api/table-orders', async (req, res) => {
  const body = req.body || {};
  const tableNumber = String(body.tableNumber || '').trim();
  const requestKey = String(body.requestKey || '').trim();
  if (!/^\d{1,3}$/.test(tableNumber) || Number(tableNumber) < 1) return res.status(400).json({ success: false, message: 'Please enter a valid table number.' });
  if (!/^[0-9a-f-]{36}$/i.test(requestKey)) return res.status(400).json({ success: false, message: 'Invalid order request. Please try again.' });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return res.status(400).json({ success: false, message: 'Please add at least one menu item.' });
  let connection;
  try {
    const customerKey = getOrCreateCustomerKey(req, res);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [prior] = await connection.execute('SELECT order_id FROM waiter_order_requests WHERE request_key = ? LIMIT 1', [requestKey]);
    if (prior.length) {
      await connection.commit();
      const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ?', [prior[0].order_id]);
      if (!saved.length) return res.status(409).json({ success: false, message: 'Previous order could not be found. Please retry.' });
      return res.status(200).json({ success: true, duplicate: true, message: 'This order was already saved.', order: mapOrder(saved[0]) });
    }
    const normalized = [];
    let total = 0;
    for (const entry of body.items) {
      const id = Number(entry.menuItemId), quantity = Number(entry.quantity), unitPrice = Number(entry.unitPrice);
      const notes = String(entry.specialInstructions || '').trim();
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || !Number.isFinite(unitPrice) || unitPrice < 0 || notes.length > 250) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: 'One of the selected items has invalid details.' });
      }
      const [menuRows] = await connection.execute('SELECT id, item_name, price FROM menu_items WHERE id = ? AND is_available = 1 LIMIT 1', [id]);
      if (!menuRows.length || !parsePriceOptions(menuRows[0].price).some(price => Math.abs(price - unitPrice) < 0.001)) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: 'A selected menu item or price is no longer available. Refresh the menu and try again.' });
      }
      total += unitPrice * quantity;
      normalized.push({ menuItemId:id, name:menuRows[0].item_name, quantity, unitPrice, specialInstructions:notes });
    }
    const address = 'Dine-in | Table ' + tableNumber;
    const [inserted] = await connection.execute(
      "INSERT INTO orders (address, customer_name, items, phone, status, total, customer_key, customer_ip) VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?)",
      [address, 'Table ' + tableNumber, JSON.stringify(normalized), 'N/A', Number(total.toFixed(2)), customerKey, clientIp(req)]
    );
    await connection.execute('INSERT INTO waiter_order_requests (request_key, order_id) VALUES (?, ?)', [requestKey, inserted.insertId]);
    await connection.commit();
    const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ?', [inserted.insertId]);
    const savedOrder = mapOrder(saved[0]);
    await createAdminNotification('table-order', 'New Order From Table', 'Order: #' + savedOrder.id + '\nTable: ' + tableNumber + '\nItems:\n' + formatOrderItems(savedOrder.items) + '\nTotal: ₹' + savedOrder.total, savedOrder.id);
    return res.status(201).json({ success: true, message: 'Table order submitted successfully.', order: savedOrder });
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_) {} }
    if (error.code === 'ER_DUP_ENTRY') {
      try {
        const [prior] = await pool.execute('SELECT order_id FROM waiter_order_requests WHERE request_key = ? LIMIT 1', [requestKey]);
        if (prior.length) {
          const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ?', [prior[0].order_id]);
          if (saved.length) return res.status(200).json({ success: true, duplicate: true, message: 'This order was already saved.', order: mapOrder(saved[0]) });
        }
      } catch (lookupError) { return sendDbError(res, lookupError); }
    }
    return sendDbError(res, error);
  } finally { if (connection) connection.release(); }
});

// DELIVERY ORDERS: supports /api/orders and the older /api/delivery-order form.
async function createOrder(req, res) {
  try {
    const b = req.body || {};
    const name = first(b.name, b.customerName, b.customer_name);
    const phone = first(b.phone);
    const address = first(b.address, b.area, b.orderType) || 'Pickup / address not provided';
    const items = first(b.items, b.orderItems, b.notes) || '';
    if (!name || !validMobile(phone) || !items) {
      return res.status(400).json({ success: false, message: 'Please enter your name, valid 10-digit mobile number and order items.' });
    }
    const total = safeNumber(first(b.total, b.amount), 0);
    const fullAddress = [address, first(b.area), first(b.orderType)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' | ');
    const customerKey = getOrCreateCustomerKey(req, res);
    const ip = clientIp(req);
    const [result] = await pool.execute(
      `INSERT INTO orders (address, customer_name, items, phone, status, total, customer_key, customer_ip)
       VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?)`,
      [fullAddress, String(name).trim(), String(items), String(phone).trim(), total, customerKey, ip]
    );
    const [rows] = await pool.execute('SELECT * FROM orders WHERE id = ?', [result.insertId]);
    const savedOrder = mapOrder(rows[0]);
    await createAdminNotification('delivery-order', 'New Delivery / Food Order', 'Order: #' + savedOrder.id + '\nCustomer: ' + savedOrder.name + '\nPhone: ' + savedOrder.phone + '\nItems:\n' + formatOrderItems(savedOrder.items) + '\nTotal: ₹' + savedOrder.total + '\nAddress: ' + savedOrder.address, savedOrder.id);
    return res.status(201).json({ success: true, message: 'Delivery order submitted successfully!', order: savedOrder });
  } catch (error) { return sendDbError(res, error); }
}
app.post(['/api/orders', '/api/delivery-order'], createOrder);

// CATERING INQUIRIES.
app.post('/api/catering', async (req, res) => {
  try {
    const b = req.body || {};
    const name = first(b.name, b.customerName, b.customer_name);
    const phone = first(b.phone);
    if (!name || !validMobile(phone)) return res.status(400).json({ success: false, message: 'Please enter your name and a valid 10-digit mobile number.' });
    const details = [first(b.eventType), first(b.details), first(b.event), first(b.message)].filter(Boolean).join(' | ') || null;
    const eventDate = first(b.eventDate, b.event_date, b.date) || null;
    const guests = safeNumber(first(b.guests, b.guestCount), 0);
    const customerKey = getOrCreateCustomerKey(req, res);
    const ip = clientIp(req);
    const [result] = await pool.execute(
      `INSERT INTO catering (customer_name, phone, details, event_date, guests, status, customer_key, customer_ip)
       VALUES (?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      [String(name).trim(), String(phone).trim(), details, eventDate, guests, customerKey, ip]
    );
    const [rows] = await pool.execute('SELECT * FROM catering WHERE id = ?', [result.insertId]);
    const inquiry = mapCatering(rows[0]);
    await createAdminNotification('catering', 'New Catering Inquiry', 'Customer: ' + inquiry.name + '\nPhone: ' + inquiry.phone + '\nEvent: ' + inquiry.eventType + '\nDate: ' + inquiry.eventDate + '\nGuests: ' + inquiry.guests, inquiry.id);
    return res.status(201).json({ success: true, message: 'Catering inquiry submitted!', inquiry });
  } catch (error) { return sendDbError(res, error); }
});

// CONTACT FORM.
async function createContact(req, res) {
  try {
    const b = req.body || {};
    const name = first(b.name, b.customerName, b.customer_name);
    const phone = first(b.phone);
    const message = first(b.message);
    if (!name || !validMobile(phone) || !message) return res.status(400).json({ success: false, message: 'Please enter your name, a valid 10-digit mobile number and message.' });
    const customerKey = getOrCreateCustomerKey(req, res);
    const [saved] = await pool.execute("INSERT INTO contacts (customer_name, phone, message, status, customer_key) VALUES (?, ?, ?, 'Pending', ?)", [name, phone, message, customerKey]);
    await createAdminNotification('contact', 'New Customer Message', 'Customer: ' + name + '\nPhone: ' + phone + '\nMessage: ' + message, saved.insertId);
    return res.status(201).json({ success: true, message: 'Your message has been submitted!' });
  } catch (error) { return sendDbError(res, error); }
}
app.post(['/api/contacts', '/api/contact'], createContact);

// CUSTOMER REVIEWS.
app.get('/api/reviews', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, customer_name AS name, comment, rating, created_at AS createdAt FROM reviews ORDER BY id DESC');
    return res.json(rows);
  } catch (error) { return sendDbError(res, error); }
});
app.post('/api/reviews', async (req, res) => {
  try {
    const b = req.body || {};
    if (!has(b.name) || !has(b.comment)) return res.status(400).json({ success: false, message: 'Name and comment are required.' });
    const rating = safeNumber(b.rating, 5);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5.' });
    const [saved] = await pool.execute('INSERT INTO reviews (customer_name, comment, rating) VALUES (?, ?, ?)', [b.name, b.comment, rating]);
    await createAdminNotification('review', 'New Customer Review', 'Customer: ' + b.name + '\nRating: ' + rating + '/5\nReview: ' + b.comment, saved.insertId);
    return res.status(201).json({ success: true, message: 'Review submitted successfully!' });
  } catch (error) { return sendDbError(res, error); }
});

// CUSTOMER REGISTRATION AND LOGIN.
app.post('/api/customer/register', async (req, res) => {
  try {
    const { fullName, mobile, password } = req.body || {};
    if (!has(fullName) || !/^\d{10}$/.test(mobile || '') || !has(password) || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Please enter valid registration details.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    const passwordHash = `${salt}:${derived}`;
    await pool.execute('INSERT INTO customers (full_name, mobile, password_hash) VALUES (?, ?, ?)', [fullName, mobile, passwordHash]);
    return res.status(201).json({ success: true, message: 'Registration successful!' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, message: 'Mobile number already registered.' });
    return sendDbError(res, error);
  }
});
app.post('/api/customer/login', async (req, res) => {
  try {
    const { mobile, password } = req.body || {};
    const [rows] = await pool.execute('SELECT id, full_name, mobile, password_hash FROM customers WHERE mobile = ?', [mobile || '']);
    if (!rows.length || !has(password)) return res.status(401).json({ success: false, message: 'Invalid mobile number or password.' });
    const [salt, stored] = rows[0].password_hash.split(':');
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(stored, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      return res.status(401).json({ success: false, message: 'Invalid mobile number or password.' });
    }
    const token = createSession('customer', rows[0].id);
    setSessionCookie(res, token);
    return res.json({ success: true, message: 'Login successful!', customer: { id: rows[0].id, fullName: rows[0].full_name, mobile: rows[0].mobile } });
  } catch (error) { return sendDbError(res, error); }
});

// ADMIN LOGIN. Configure ADMIN_USER and ADMIN_PASSWORD in hosting environment variables.
app.post('/api/admin/login', (req, res) => {
  const username = process.env.ADMIN_USER || 'admin';
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return res.status(503).json({ success: false, message: 'Configure ADMIN_PASSWORD in hosting Environment Variables.' });
  const body = req.body || {};
  const suppliedUser = String(body.username || '');
  const suppliedPassword = String(body.password || '');
  const expected = Buffer.from(password);
  const supplied = Buffer.from(suppliedPassword);
  const passwordOk = expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
  if (suppliedUser === username && passwordOk) {
    const token = createSession('admin');
    setSessionCookie(res, token);
    return res.json({ success: true, message: 'Admin login successful!' });
  }
  return res.status(401).json({ success: false, message: 'Invalid admin credentials.' });
});
app.get('/api/admin/session', requireAdmin, (req, res) => res.json({ success: true, authenticated: true }));
app.get('/api/admin/notifications', requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, type, title, details, reference_id AS referenceId, is_read AS isRead, created_at AS createdAt FROM admin_notifications ORDER BY id DESC LIMIT 75');
    const ownerNumber = String(process.env.OWNER_WHATSAPP_NUMBER || '').replace(/\D/g, '');
    const notifications = rows.map(row => {
      const cleanDetails = formatNotificationDetails(row.details);
      const message = [
        'VaRo RaSa - ' + row.title,
        cleanDetails,
        'Time: ' + row.createdAt,
        row.referenceId ? 'Reference: #' + row.referenceId : ''
      ].filter(Boolean).join('\\n');
      return {
        ...row,
        details: cleanDetails,
        whatsappUrl: /^\\d{10,15}$/.test(ownerNumber)
          ? 'https://wa.me/' + ownerNumber + '?text=' + encodeURIComponent(message)
          : null
      };
    });
    return res.json({ success: true, notifications, unreadCount: notifications.filter(item => !item.isRead).length });
  } catch (error) { return sendDbError(res, error); }
});
app.put('/api/admin/notifications/:id/read', requireAdmin, async (req, res) => {
  try {
    if (!/^\\d+$/.test(String(req.params.id))) return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    await pool.execute('UPDATE admin_notifications SET is_read = 1 WHERE id = ?', [req.params.id]);
    return res.json({ success: true });
  } catch (error) { return sendDbError(res, error); }
});
app.put('/api/admin/notifications/read-all', requireAdmin, async (req, res) => {
  try {
    await pool.query('UPDATE admin_notifications SET is_read = 1 WHERE is_read = 0');
    return res.json({ success: true });
  } catch (error) { return sendDbError(res, error); }
});
app.get('/api/customer/session', requireCustomer, (req, res) => res.json({ success: true, authenticated: true, customerId: req.authSession.userId }));
app.get('/api/customer/profile', async (req, res) => {
  try {
    const customerKey = getOrCreateCustomerKey(req, res);
    const [bookings] = await pool.execute('SELECT id, customer_name AS name, booking_date AS date, booking_time AS time, guests, status, created_at AS createdAt FROM bookings WHERE customer_key = ? ORDER BY id DESC', [customerKey]);
    const [orders] = await pool.execute('SELECT id, customer_name AS name, items, address, total, status, created_at AS createdAt FROM orders WHERE customer_key = ? ORDER BY id DESC', [customerKey]);
    const [catering] = await pool.execute('SELECT id, customer_name AS name, details, event_date AS eventDate, guests, status, created_at AS createdAt FROM catering WHERE customer_key = ? ORDER BY id DESC', [customerKey]);
    const [contacts] = await pool.execute('SELECT id, customer_name AS name, phone, message, status, created_at AS createdAt FROM contacts WHERE customer_key = ? ORDER BY id DESC', [customerKey]);
    const all = [...bookings, ...orders, ...catering, ...contacts].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({
      success: true,
      customer: { id: customerKey.slice(0, 8).toUpperCase(), fullName: all[0]?.name || 'Customer' },
      requests: {
        bookings: bookings.map(row => ({ ...row, type: 'Table Booking' })),
        orders: orders.map(row => ({ ...row, type: 'Food Order' })),
        catering: catering.map(row => ({ ...row, type: 'Catering Inquiry' })),
        contacts: contacts.map(row => ({ ...row, type: 'Contact Inquiry' }))
      },
      totalRequests: all.length
    });
  } catch (error) { return sendDbError(res, error); }
});
app.post('/api/customer/logout', (req, res) => {
  const token = readSessionToken(req);
  if (token) sessions.delete(token);
  clearSessionCookie(res);
  // Keep the anonymous browser customer ID so returning to the profile
  // continues to show requests made from this browser.
  return res.json({ success: true, message: 'Logout successful.' });
});

// ADMIN DASHBOARD DATA.
app.get('/api/bookings', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT * FROM bookings ORDER BY id DESC'); return res.json(rows.map(mapBooking)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/orders', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query("SELECT * FROM orders WHERE address NOT LIKE 'Dine-in | Table %' ORDER BY id DESC"); return res.json(rows.map(mapOrder)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/waiter-orders', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query("SELECT * FROM orders WHERE address LIKE 'Dine-in | Table %' ORDER BY id DESC"); return res.json(rows.map(mapOrder)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/catering', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT * FROM catering ORDER BY id DESC'); return res.json(rows.map(mapCatering)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/contacts', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT id, customer_name AS name, phone, message, status, created_at AS createdAt FROM contacts ORDER BY id DESC'); return res.json(rows); }
  catch (error) { return sendDbError(res, error); }
});

app.put('/api/admin/waiter-orders/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const items = req.body && req.body.items;
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ success:false, message:'Invalid order ID.' });
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) return res.status(400).json({ success:false, message:'Order must contain at least one item.' });
  try {
    const [existing] = await pool.execute("SELECT id, status, address FROM orders WHERE id = ? AND address LIKE 'Dine-in | Table %' LIMIT 1", [id]);
    if (!existing.length) return res.status(404).json({success:false,message:'Dine-in order not found.'});
    if (!['PENDING','CONFIRMED'].includes(String(existing[0].status || 'Pending').trim().toUpperCase())) return res.status(409).json({success:false,message:'Only Pending or Confirmed orders can be edited.'});
    const normalized = [];
    let total = 0;
    for (const entry of items) {
      const name = String(entry.name || '').trim();
      const quantity = Number(entry.quantity);
      const unitPrice = Number(entry.unitPrice);
      const notes = String(entry.specialInstructions || '').trim();
      if (!name || name.length > 180 || !Number.isInteger(quantity) || quantity < 0 || quantity > 99 || !Number.isFinite(unitPrice) || unitPrice < 0 || notes.length > 250) return res.status(400).json({success:false,message:'One of the order items has invalid details.'});
      if (quantity === 0) continue;
      total += quantity * unitPrice;
      normalized.push({name,quantity,unitPrice,specialInstructions:notes});
    }
    if (!normalized.length) return res.status(400).json({success:false,message:'Order must contain at least one item with quantity above 0.'});
    await pool.execute('UPDATE orders SET items = ?, total = ? WHERE id = ?', [JSON.stringify(normalized), Number(total.toFixed(2)), id]);
    const [saved] = await pool.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [id]);
    return res.json({success:true,message:'Dine-in order updated successfully.',order:mapOrder(saved[0])});
  } catch (error) { return sendDbError(res,error); }
});

app.put('/api/:type/:id', requireAdmin, async (req, res) => {
  try {
    const allowed = { bookings: 'bookings', orders: 'orders', 'waiter-orders': 'orders', catering: 'catering', contacts: 'contacts' };
    const table = allowed[req.params.type];
    const waiterOnly = req.params.type === 'waiter-orders';
    if (!table) return res.status(404).json({ success: false, message: 'Invalid record type.' });
    const status = first(req.body.status);
    if (!['Pending', 'Confirmed', 'Completed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }
    if (!/^\d+$/.test(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid record ID.' });
    }
    const [result] = waiterOnly
      ? await pool.execute("UPDATE orders SET status = ? WHERE id = ? AND address LIKE 'Dine-in | Table %'", [status, req.params.id])
      : await pool.execute(`UPDATE ${table} SET status = ? WHERE id = ?`, [status, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Record not found.' });
    const [rows] = waiterOnly
      ? await pool.execute("SELECT * FROM orders WHERE id = ? AND address LIKE 'Dine-in | Table %'", [req.params.id])
      : await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
    const record = table === 'bookings' ? mapBooking(rows[0]) : table === 'orders' ? mapOrder(rows[0]) : table === 'catering' ? mapCatering(rows[0]) : rows[0];
    return res.json({ success: true, record });
  } catch (error) { return sendDbError(res, error); }
});

app.delete('/api/:type/:id', requireAdmin, async (req, res) => {
  try {
    const allowed = { bookings: 'bookings', orders: 'orders', 'waiter-orders': 'orders', catering: 'catering', contacts: 'contacts' };
    const table = allowed[req.params.type];
    const waiterOnly = req.params.type === 'waiter-orders';
    if (!table) return res.status(404).json({ success: false, message: 'Invalid record type.' });
    if (!/^\d+$/.test(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid record ID.' });
    }
    const [result] = waiterOnly
      ? await pool.execute("DELETE FROM orders WHERE id = ? AND address LIKE 'Dine-in | Table %'", [req.params.id])
      : await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Record not found.' });
    return res.json({ success: true, message: 'Record deleted.' });
  } catch (error) { return sendDbError(res, error); }
});

app.post('/api/logout', (req, res) => {
  const token = readSessionToken(req);
  if (token) sessions.delete(token);
  clearSessionCookie(res);
  return res.json({ success: true, message: 'Logout successful.' });
});

app.use((req, res) => res.status(404).json({ success: false, message: 'API route or page not found.' }));

async function start() {
  try {
    if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_NAME || !process.env.DB_PASSWORD) {
      throw new Error('Missing DB_HOST, DB_USER, DB_PASSWORD or DB_NAME environment variable.');
    }
    const connection = await pool.getConnection();
    await connection.ping();
    connection.release();
    await ensureSupportTables();
    await ensureGuestTrackingColumns();
    await ensureMenuTable();
    app.listen(PORT, () => console.log(`VaRo RaSa server listening on port ${PORT}; MySQL connected.`));
  } catch (error) {
    console.error('Server startup failed:', error.message);
    process.exit(1);
  }
}
start();
