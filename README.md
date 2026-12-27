# Smart Business Manager (Python)

A web app for small shops to manage inventory, billing, customer orders and sales.

**Tech stack:** Python, Flask, SQLite, HTML, CSS, JavaScript

## How to run
1. Install Python 3.10 or newer (tick "Add Python to PATH").
2. Extract the zip and open a terminal in the project folder.
3. `pip install -r requirements.txt`
4. `python app.py`
5. Open `http://127.0.0.1:5000` in your browser. Press `Ctrl+C` to stop.

On Windows you can also double click `run.bat` (refresh after 2 seconds if the page does not load).
Internet is needed for the first installation.

## Features
Dashboard, billing (POS) with invoice, products, stock history, customer orders,
customers, sales reports with CSV export, dark/light theme, Ctrl+K search, backup.

## Project structure
    app.py            Flask routes and business logic
    database.py       tables, connection, demo data
    templates/        index.html
    static/css, js    design and frontend
    shop.db           created automatically on first run

## Database tables
products, customers, sales, sale_items, orders, order_items, moves (stock history), settings

## API
| Method | URL | Purpose |
|---|---|---|
| GET | /api/state | all data |
| POST, PUT, DELETE | /api/products | add, edit, delete products |
| POST | /api/products/<id>/stock | stock in / out |
| POST, PUT, DELETE | /api/customers | customers |
| POST | /api/sales | create a bill |
| POST | /api/orders | create an order |
| POST | /api/orders/<id>/pack, deliver, cancel | order status |
| PUT | /api/settings | shop settings |
| POST | /api/clear, /api/demo | reset data |
| GET | /api/backup | download the database |

## Key points for your viva
- Prices and totals are calculated on the server from the database; browser prices are not trusted.
- A bill or order is one transaction: if any item fails, everything is rolled back.
- Parameterized queries (`?`) protect against SQL injection.
- Stock never goes negative (query condition and CHECK constraint).

## Limitations
No login, meant for a local computer only, and a single GST rate.
To restore a backup: stop the app, rename the backup to `shop.db` and replace the old file.

## Future scope
Login and roles, barcode scanner, AI-based sales prediction, online hosting.
