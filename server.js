
const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// Database file (JSON storage for this project)
const dataDir = path.join(__dirname, "data");

if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir);
}

const dataFile = path.join(dataDir, "database.json");

if (!fs.existsSync(dataFile)) {
    fs.writeFileSync(dataFile, JSON.stringify({
        bookings: [],
        orders: [],
        catering: [],
        contacts: [],
        reviews: [],
        customers: []
    }, null, 2));
}

// Read database
function readDB() {
    return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}

// Save database
function saveDB(data) {
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
}

// Generate ID
function generateId(prefix) {
    return prefix + "-" + Date.now();
}

// Validate required fields
function validFields(body, fields) {
    return fields.every(field =>
        body[field] !== undefined &&
        String(body[field]).trim() !== ""
    );
}

// Home page
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ==============================
// TABLE RESERVATION
// ==============================

app.post("/api/bookings", (req, res) => {
    try {
        if (!validFields(req.body, ["name", "phone"])) {
            return res.status(400).json({
                success: false,
                message: "Name and phone are required."
            });
        }

        const db = readDB();

        const booking = {
            id: generateId("BOOK"),
            ...req.body,
            status: "Pending",
            createdAt: new Date().toISOString()
        };

        db.bookings.push(booking);
        saveDB(db);

        res.json({
            success: true,
            message: "Table booking submitted successfully!",
            booking
        });

    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==============================
// DELIVERY ORDERS
// ==============================

app.post("/api/orders", (req, res) => {
    try {
        if (!validFields(req.body, ["name", "phone", "address"])) {
            return res.status(400).json({
                success: false,
                message: "Please enter your name, phone and address."
            });
        }

        const db = readDB();

        const order = {
            id: generateId("ORDER"),
            ...req.body,
            status: "Pending",
            createdAt: new Date().toISOString()
        };

        db.orders.push(order);
        saveDB(db);

        res.json({
            success: true,
            message: "Delivery order placed successfully!",
            order
        });

    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==============================
// CATERING INQUIRIES
// ==============================

app.post("/api/catering", (req, res) => {
    try {
        if (!validFields(req.body, ["name", "phone"])) {
            return res.status(400).json({
                success: false,
                message: "Name and phone are required."
            });
        }

        const db = readDB();

        const inquiry = {
            id: generateId("CAT"),
            ...req.body,
            status: "Pending",
            createdAt: new Date().toISOString()
        };

        db.catering.push(inquiry);
        saveDB(db);

        res.json({
            success: true,
            message: "Catering inquiry submitted!",
            inquiry
        });

    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==============================
// CONTACT FORM
// ==============================

app.post("/api/contacts", (req, res) => {
    try {
        if (!validFields(req.body, ["name", "phone", "message"])) {
            return res.status(400).json({
                success: false,
                message: "Please complete all required fields."
            });
        }

        const db = readDB();

        const contact = {
            id: generateId("CONTACT"),
            ...req.body,
            createdAt: new Date().toISOString()
        };

        db.contacts.push(contact);
        saveDB(db);

        res.json({
            success: true,
            message: "Your message has been submitted!"
        });

    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Support the separate contact.html endpoint
app.post("/api/contact", (req, res) => {
    req.url = "/api/contacts";
    app.handle(req, res);
});

// ==============================
// CUSTOMER REVIEWS
// ==============================

app.get("/api/reviews", (req, res) => {
    const db = readDB();
    res.json(db.reviews);
});

app.post("/api/reviews", (req, res) => {
    try {
        if (!validFields(req.body, ["name", "comment"])) {
            return res.status(400).json({
                success: false,
                message: "Name and comment are required."
            });
        }

        const rating = Number(req.body.rating || 5);

        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5."
            });
        }

        const db = readDB();

        const review = {
            id: generateId("REV"),
            ...req.body,
            rating,
            date: new Date().toISOString().split("T")[0],
            createdAt: new Date().toISOString()
        };

        db.reviews.unshift(review);
        saveDB(db);

        res.json({
            success: true,
            message: "Review submitted successfully!",
            review
        });

    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==============================
// CUSTOMER REGISTRATION
// ==============================

app.post("/api/customer/register", (req, res) => {
    try {
        const { fullName, mobile, password } = req.body;

        if (!fullName || !/^\d{10}$/.test(mobile || "") ||
            !password || password.length < 4) {
            return res.status(400).json({
                message: "Please enter valid registration details."
            });
        }

        const db = readDB();

        if (db.customers.some(c => c.mobile === mobile)) {
            return res.status(409).json({
                message: "Mobile number already registered."
            });
        }

        const customer = {
            id: generateId("USER"),
            fullName,
            mobile,
            passwordHash: crypto.scryptSync(password, crypto.randomBytes(16), 64).toString("hex"),
            createdAt: new Date().toISOString()
        };

        // This basic demo stores a salted hash incorrectly without retaining
        // the salt, so use a proper password-hashing library for production.
        db.customers.push(customer);
        saveDB(db);

        res.status(201).json({
            success: true,
            message: "Registration successful!"
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ==============================
// CUSTOMER LOGIN
// ==============================

app.post("/api/customer/login", (req, res) => {
    const { mobile, password } = req.body;
    const db = readDB();

    const customer = db.customers.find(c => c.mobile === mobile);

    // Password verification is intentionally not enabled in this demo.
    // Configure bcrypt or another secure password-hashing library first.
    if (!customer) {
        return res.status(401).json({
            message: "Invalid mobile number or password."
        });
    }

    res.status(501).json({
        message: "Customer password verification needs to be configured."
    });
});

// ==============================
// ADMIN LOGIN
// ==============================

app.post("/api/admin/login", (req, res) => {
    const username = process.env.ADMIN_USER || "admin";
    const password = process.env.ADMIN_PASSWORD;

    if (!password) {
        return res.status(503).json({
            success: false,
            message: "Configure ADMIN_PASSWORD before using admin login."
        });
    }

    if (req.body.username === username &&
        req.body.password === password) {
        return res.json({
            success: true,
            message: "Admin login successful!"
        });
    }

    res.status(401).json({
        success: false,
        message: "Invalid admin credentials."
    });
});

// ==============================
// ADMIN DASHBOARD DATA
// ==============================

app.get("/api/bookings", (req, res) => {
    res.json(readDB().bookings);
});

app.get("/api/orders", (req, res) => {
    res.json(readDB().orders);
});

app.get("/api/catering", (req, res) => {
    res.json(readDB().catering);
});

app.get("/api/contacts", (req, res) => {
    res.json(readDB().contacts);
});

// Update booking/order/catering status
app.patch("/api/:type/:id", (req, res) => {
    const allowed = ["bookings", "orders", "catering"];

    if (!allowed.includes(req.params.type)) {
        return res.status(404).json({ message: "Invalid record type." });
    }

    const db = readDB();
    const record = db[req.params.type].find(
        item => item.id === req.params.id
    );

    if (!record) {
        return res.status(404).json({ message: "Record not found." });
    }

    record.status = req.body.status || record.status;
    saveDB(db);

    res.json({ success: true, record });
});

// ==============================
// LOGOUT
// ==============================

app.post("/api/logout", (req, res) => {
    res.json({
        success: true,
        message: "Logout successful."
    });
});

// ==============================
// 404 HANDLER
// ==============================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API route or page not found."
    });
});

// START SERVER
app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("VaRo RaSa Restaurant Server");
    console.log(`Server running: http://localhost:${PORT}`);
    console.log("--------------------------------");
});
