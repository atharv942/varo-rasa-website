const express = require('express');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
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
function requireCustomer(req, res, next) {
  const session = getSession(req);
  if (!session || session.role !== 'customer') return res.status(401).json({ success: false, message: 'Customer login required.' });
  req.authSession = session;
  next();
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
    guests: row.guests ?? row.guest_id,
    createdAt: row.created_at
  };
}
function mapOrder(row) {
  return { ...row, name: row.customer_name, createdAt: row.created_at };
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

async function ensureSupportTables() {
  // These extra tables support the existing contact, review and customer pages.
  await pool.query(`CREATE TABLE IF NOT EXISTS contacts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    customer_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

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

    const [result] = await pool.execute(
      `INSERT INTO bookings (booking_date, booking_time, customer_name, guest_id, message, phone, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
      [date, time, String(name).trim(), guests, notes || null, String(phone).trim()]
    );
    const [rows] = await pool.execute('SELECT * FROM bookings WHERE id = ?', [result.insertId]);
    const booking = mapBooking(rows[0]);
    return res.status(201).json({ success: true, message: 'Table booking submitted successfully!', booking });
  } catch (error) { return sendDbError(res, error); }
}
app.post(['/api/bookings', '/api/reserve'], createBooking);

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
    const [result] = await pool.execute(
      `INSERT INTO orders (address, customer_name, items, phone, status, total)
       VALUES (?, ?, ?, ?, 'Pending', ?)`,
      [fullAddress, String(name).trim(), String(items), String(phone).trim(), total]
    );
    const [rows] = await pool.execute('SELECT * FROM orders WHERE id = ?', [result.insertId]);
    return res.status(201).json({ success: true, message: 'Delivery order submitted successfully!', order: mapOrder(rows[0]) });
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
    const [result] = await pool.execute(
      `INSERT INTO catering (customer_name, phone, details, event_date, guests, status)
       VALUES (?, ?, ?, ?, ?, 'Pending')`,
      [String(name).trim(), String(phone).trim(), details, eventDate, guests]
    );
    const [rows] = await pool.execute('SELECT * FROM catering WHERE id = ?', [result.insertId]);
    return res.status(201).json({ success: true, message: 'Catering inquiry submitted!', inquiry: mapCatering(rows[0]) });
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
    await pool.execute('INSERT INTO contacts (customer_name, phone, message) VALUES (?, ?, ?)', [name, phone, message]);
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
    await pool.execute('INSERT INTO reviews (customer_name, comment, rating) VALUES (?, ?, ?)', [b.name, b.comment, rating]);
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
app.get('/api/customer/session', requireCustomer, (req, res) => res.json({ success: true, authenticated: true, customerId: req.authSession.userId }));
app.post('/api/customer/logout', (req, res) => {
  const token = readSessionToken(req);
  if (token) sessions.delete(token);
  clearSessionCookie(res);
  return res.json({ success: true, message: 'Logout successful.' });
});

// ADMIN DASHBOARD DATA.
app.get('/api/bookings', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT * FROM bookings ORDER BY id DESC'); return res.json(rows.map(mapBooking)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/orders', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT * FROM orders ORDER BY id DESC'); return res.json(rows.map(mapOrder)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/catering', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT * FROM catering ORDER BY id DESC'); return res.json(rows.map(mapCatering)); }
  catch (error) { return sendDbError(res, error); }
});
app.get('/api/contacts', requireAdmin, async (req, res) => {
  try { const [rows] = await pool.query('SELECT id, customer_name AS name, phone, message, created_at AS createdAt FROM contacts ORDER BY id DESC'); return res.json(rows); }
  catch (error) { return sendDbError(res, error); }
});

app.put('/api/:type/:id', requireAdmin, async (req, res) => {
  try {
    const allowed = { bookings: 'bookings', orders: 'orders', catering: 'catering' };
    const table = allowed[req.params.type];
    if (!table) return res.status(404).json({ success: false, message: 'Invalid record type.' });
    const status = first(req.body.status);
    if (!['Pending', 'Confirmed', 'Completed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }
    if (!/^\\d+$/.test(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid record ID.' });
    }
    const [result] = await pool.execute(`UPDATE ${table} SET status = ? WHERE id = ?`, [status, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Record not found.' });
    const [rows] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
    const record = table === 'bookings' ? mapBooking(rows[0]) : table === 'orders' ? mapOrder(rows[0]) : mapCatering(rows[0]);
    return res.json({ success: true, record });
  } catch (error) { return sendDbError(res, error); }
});

app.delete('/api/:type/:id', requireAdmin, async (req, res) => {
  try {
    const allowed = { bookings: 'bookings', orders: 'orders', catering: 'catering' };
    const table = allowed[req.params.type];
    if (!table) return res.status(404).json({ success: false, message: 'Invalid record type.' });
    if (!/^\\d+$/.test(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid record ID.' });
    }
    const [result] = await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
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
    app.listen(PORT, () => console.log(`VaRo RaSa server listening on port ${PORT}; MySQL connected.`));
  } catch (error) {
    console.error('Server startup failed:', error.message);
    process.exit(1);
  }
}
start();
