# VaRo RaSa Family Restaurant Website

Full-stack restaurant website with customer registration/login, table booking, delivery, catering, contact forms, customer reviews, and an admin dashboard.

## Requirements

- Node.js 18 or newer
- MySQL database
- Existing database tables used by the original website: `bookings`, `orders`, and `catering`

On startup, the server safely creates the supporting `customers`, `contacts`, `reviews`, and `menu_items` tables if they do not already exist. If `menu_items` is empty, it is seeded with the website's 107 existing menu items. Existing booking, order, and catering records are not modified by this setup.

## Run locally

1. Install Node.js and MySQL.
2. Create/select your MySQL database and ensure the original `bookings`, `orders`, and `catering` tables are present.
3. Copy `.env.example` to `.env` and fill in your database details and a strong admin password.
4. In the project folder, run:

   ```bash
   npm install
   npm start
   ```

5. Open [http://localhost:3000](http://localhost:3000).

## Environment variables

- `PORT`: server port (default: 3000)
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`: MySQL connection
- `ADMIN_USER`: admin username (default: `admin`)
- `ADMIN_PASSWORD`: required admin password; set a strong unique value

Do not commit your real `.env` file or share your admin password.

## Admin and menu management

Open `/admin-login.html` and sign in with `ADMIN_USER` and `ADMIN_PASSWORD`. There is no public admin registration. From the dashboard, an authenticated admin can view booking/order/catering records, update their statuses, export supported CSV data, and add/edit/delete menu items.

The public menu at `/menu.html` reads available items from `/api/menu`.

## Deployment

Set the same database and admin environment variables in your hosting provider (for example, Render). Use `npm start` as the start command. The database must be reachable from the hosting service. The server creates the supporting tables when it starts.

## Important notes

- Sessions are stored in server memory and expire after 12 hours. Restarting the server logs out active users.
- The live hosted site is not changed by editing this GitHub branch. Merge/deploy only when you are ready.
