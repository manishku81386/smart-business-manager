"""SQLite database: tables, connection and demo data."""
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path

DB_PATH = Path(__file__).with_name("shop.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS products(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    emoji TEXT, name TEXT NOT NULL, category TEXT NOT NULL,
    price REAL NOT NULL CHECK(price >= 0), cost REAL NOT NULL CHECK(cost >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0), min INTEGER NOT NULL DEFAULT 5);
CREATE TABLE IF NOT EXISTS customers(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, phone TEXT, address TEXT);
CREATE TABLE IF NOT EXISTS sales(
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    subtotal REAL, discount REAL, gst REAL, total REAL, mode TEXT);
CREATE TABLE IF NOT EXISTS sale_items(
    sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id INTEGER, name TEXT, price REAL, cost REAL, qty INTEGER);
CREATE TABLE IF NOT EXISTS orders(
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    subtotal REAL, discount REAL, gst REAL, total REAL,
    status TEXT NOT NULL DEFAULT 'Pending', note TEXT);
CREATE TABLE IF NOT EXISTS order_items(
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER, name TEXT, price REAL, cost REAL, qty INTEGER);
CREATE TABLE IF NOT EXISTS moves(
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, name TEXT,
    delta INTEGER, reason TEXT, left_qty INTEGER);
CREATE TABLE IF NOT EXISTS settings(
    id INTEGER PRIMARY KEY CHECK(id = 1),
    shop TEXT, phone TEXT, address TEXT, gst REAL, theme TEXT);
INSERT OR IGNORE INTO settings VALUES(1, 'My Shop', '', '', 5, 'dark');
"""

DATA_TABLES = ["sale_items", "sales", "order_items", "orders", "moves", "products", "customers"]


def connect():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def now(days_ago=0):
    return (datetime.now().astimezone() - timedelta(days=days_ago)).isoformat(timespec="seconds")


def clear(con):
    """Deletes all data (except settings)."""
    for table in DATA_TABLES:
        con.execute(f"DELETE FROM {table}")
    con.execute("DELETE FROM sqlite_sequence")


def seed(con):
    """Demo products, customers, sales and orders."""
    clear(con)
    products = [
        ("🍚", "Basmati Rice 5kg", "Grocery", 560, 470, 24, 8),
        ("🛢️", "Sunflower Oil 1L", "Grocery", 165, 142, 6, 10),
        ("🍪", "Choco Biscuits", "Snacks", 30, 22, 80, 20),
        ("🥤", "Cold Drink 750ml", "Drinks", 45, 36, 32, 12),
        ("🧼", "Bath Soap", "Care", 42, 31, 5, 10),
        ("🪥", "Toothpaste", "Care", 95, 74, 18, 6),
        ("☕", "Tea Powder 500g", "Grocery", 275, 228, 14, 5),
        ("🍫", "Dairy Chocolate", "Snacks", 50, 39, 0, 15),
        ("📓", "Notebook A4", "Stationery", 60, 41, 45, 10),
        ("🖊️", "Gel Pen Pack", "Stationery", 80, 52, 27, 8),
    ]
    con.executemany(
        "INSERT INTO products(emoji,name,category,price,cost,stock,min) VALUES(?,?,?,?,?,?,?)", products)
    con.executemany("INSERT INTO customers(name,phone,address) VALUES(?,?,?)", [
        ("Rahul Sharma", "9000000001", "Sector 4"),
        ("Priya Patel", "9000000002", "Main Market"),
        ("Aman Verma", "9000000003", "Station Road"),
    ])

    def add(table, child, key, extra, pid, qty, customer, date):
        name, price, cost = products[pid - 1][1], products[pid - 1][3], products[pid - 1][4]
        subtotal = price * qty
        gst = round(subtotal * 0.05, 2)
        columns = ["date", "customer_id", "subtotal", "discount", "gst", "total", *extra]
        values = [date, customer, subtotal, 0, gst, subtotal + gst, *extra.values()]
        row = con.execute(
            f"INSERT INTO {table}({','.join(columns)}) VALUES({','.join('?' * len(values))})", values)
        con.execute(f"INSERT INTO {child}({key},product_id,name,price,cost,qty) VALUES(?,?,?,?,?,?)",
                    (row.lastrowid, pid, name, price, cost, qty))

    history = [(6, 1, 2), (5, 7, 1), (4, 3, 10), (3, 1, 1), (3, 10, 3),
               (2, 4, 8), (1, 6, 2), (1, 9, 6), (0, 3, 5), (0, 7, 2)]
    for n, (days, pid, qty) in enumerate(history):
        add("sales", "sale_items", "sale_id", {"mode": "UPI" if n % 2 else "Cash"},
            pid, qty, n % 3 + 1, now(days))
    for status, customer, pid in [("Pending", 1, 1), ("Pending", 2, 4), ("Packed", 3, 7)]:
        add("orders", "order_items", "order_id", {"status": status, "note": ""},
            pid, 2, customer, now())


def init_db():
    first_run = not DB_PATH.exists()
    con = connect()
    with con:
        con.executescript(SCHEMA)
        if first_run:
            seed(con)
    con.close()
