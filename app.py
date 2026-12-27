"""Smart Business Manager - Flask backend.

Run:  python app.py   then open http://127.0.0.1:5000 in a browser
"""
import io
import math
import sqlite3
import tempfile
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from flask import Flask, g, jsonify, render_template, request, send_file

import database
from extras import extras

app = Flask(__name__)
app.register_blueprint(extras)
import hmac
import os
from flask import Response

@app.before_request
def require_password():
    password = os.environ.get("APP_PASSWORD")
    if not password:
        return None
    auth = request.authorization
    if auth and hmac.compare_digest((auth.password or "").encode(), password.encode()):
        return None
    return Response("Login required", 401, {"WWW-Authenticate": 'Basic realm="Shop"'})
PAYMENT_MODES = ("Cash", "UPI", "Card", "Udhaar")


class ShopError(Exception):
    """An error message meant for the user."""


# ---------------- Helpers ----------------
def get_db():
    if "db" not in g:
        g.db = database.connect()
    return g.db


@app.teardown_appcontext
def close_db(_error):
    con = g.pop("db", None)
    if con:
        con.close()


@app.errorhandler(ShopError)
def shop_error(error):
    return jsonify(error=str(error)), 400


@app.before_request
def only_json_writes():
    # Other websites cannot send JSON requests without permission
    if request.method != "GET" and not request.is_json:
        return jsonify(error="A JSON request is required"), 415


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ShopError("Invalid data")
    return data


def text(data, key, default="", limit=100):
    return str(data.get(key) or default).strip()[:limit]


def number(data, key, label, whole=False, minimum=0, maximum=10_000_000):
    try:
        value = float(data.get(key))
    except (TypeError, ValueError):
        raise ShopError(f"Enter a valid number for {label}") from None
    if not math.isfinite(value) or not minimum <= value <= maximum or (whole and value != int(value)):
        raise ShopError(f"{label} is not valid")
    return int(value) if whole else value


def money(value):
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def calculate_totals(items, discount_pct, gst_pct):
    subtotal = money(sum(i["price"] * i["qty"] for i in items))
    discount = money(subtotal * discount_pct / 100)
    gst = money((subtotal - discount) * gst_pct / 100)
    return {"subtotal": subtotal, "discount": discount, "gst": gst,
            "total": money(subtotal - discount + gst)}


def find(table, row_id):
    # the table name always comes from code, never from the user
    row = get_db().execute(f"SELECT * FROM {table} WHERE id = ?", (row_id,)).fetchone()
    if row is None:
        raise ShopError("Record not found")
    return row


def insert(table, values):
    columns = ",".join(values)
    marks = ",".join("?" * len(values))
    return get_db().execute(
        f"INSERT INTO {table}({columns}) VALUES({marks})", list(values.values())).lastrowid


def customer_id(data):
    raw = data.get("customer")
    return find("customers", raw)["id"] if raw else None


def move_stock(product_id, delta, reason):
    """Changes stock and records history. Stock can never go negative."""
    con = get_db()
    changed = con.execute(
        "UPDATE products SET stock = stock + ? WHERE id = ? AND stock + ? >= 0",
        (delta, product_id, delta)).rowcount
    product = find("products", product_id)
    if not changed:
        raise ShopError(f"{product['name']} does not have enough stock")
    insert("moves", {"date": database.now(), "name": product["name"], "delta": delta,
                     "reason": reason, "left_qty": product["stock"]})


def read_items(data):
    """Only product id and quantity come from the browser; prices come from the database."""
    quantities = {}
    lines = data.get("items")
    if not isinstance(lines, list) or not lines:
        raise ShopError("Choose at least one item")
    for line in lines:
        if not isinstance(line, dict):
            raise ShopError("Invalid item")
        pid = number(line, "pid", "Product", whole=True, minimum=1)
        quantities[pid] = quantities.get(pid, 0) + number(line, "qty", "Quantity", whole=True, minimum=1)
    items = []
    for pid, qty in quantities.items():
        p = find("products", pid)
        items.append({"product_id": pid, "name": p["name"], "price": p["price"],
                      "cost": p["cost"], "qty": qty})
    return items


def create_sale(customer, items, totals, mode):
    sale_id = insert("sales", {"date": database.now(), "customer_id": customer, "mode": mode, **totals})
    for item in items:
        insert("sale_items", {"sale_id": sale_id, **item})
    return sale_id


def current_gst():
    return get_db().execute("SELECT gst FROM settings WHERE id = 1").fetchone()["gst"]


# ---------------- Pages & data ----------------
@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/state")
def state():
    con = get_db()
    rows = lambda sql: [dict(r) for r in con.execute(sql)]

    def public(row, number_base=None):
        row["id"] = str(row["id"])
        if "customer_id" in row:
            row["customer"] = str(row.pop("customer_id") or "")
        if number_base:
            row["no"] = number_base + int(row["id"])
        return row

    def with_items(table, child, key, base):
        items = {}
        for item in rows(f"SELECT * FROM {child}"):
            item["pid"] = str(item.pop("product_id"))
            items.setdefault(item.pop(key), []).append(item)
        result = []
        for row in rows(f"SELECT * FROM {table} ORDER BY id"):
            row["items"] = items.get(row["id"], [])
            result.append(public(row, base))
        return result

    return jsonify(
        products=[public(r) for r in rows("SELECT * FROM products ORDER BY id")],
        customers=[public(r) for r in rows("SELECT * FROM customers ORDER BY id")],
        sales=with_items("sales", "sale_items", "sale_id", 1000),
        orders=with_items("orders", "order_items", "order_id", 100),
        moves=rows("SELECT date, name, delta, reason, left_qty AS 'left' FROM moves ORDER BY id DESC LIMIT 200"),
        settings=rows("SELECT shop, phone, address, gst, theme FROM settings")[0],
    )


# ---------------- Products & stock ----------------
@app.post("/api/products")
@app.put("/api/products/<int:pid>")
def save_product(pid=None):
    data = body()
    values = {
        "name": text(data, "name", limit=60),
        "category": text(data, "category", "General", 30),
        "emoji": text(data, "emoji", "📦", 4),
        "price": number(data, "price", "Price"),
        "cost": number(data, "cost", "Cost"),
        "min": number(data, "min", "Low stock alert", whole=True),
    }
    if not values["name"]:
        raise ShopError("Enter a name")
    with get_db() as con:
        if pid:
            find("products", pid)
            sets = ",".join(f"{k} = ?" for k in values)
            con.execute(f"UPDATE products SET {sets} WHERE id = ?", [*values.values(), pid])
        else:
            opening = number(data, "stock", "Stock", whole=True)
            pid = insert("products", values)
            if opening:
                move_stock(pid, opening, "Opening stock")
    return jsonify(id=str(pid))


@app.delete("/api/products/<int:pid>")
def delete_product(pid):
    with get_db() as con:
        open_order = con.execute(
            "SELECT 1 FROM order_items i JOIN orders o ON o.id = i.order_id "
            "WHERE i.product_id = ? AND o.status IN ('Pending', 'Packed')", (pid,)).fetchone()
        if open_order:
            raise ShopError("This product has an open order. Complete or cancel it first")
        con.execute("DELETE FROM products WHERE id = ?", (pid,))
    return jsonify(ok=True)


@app.post("/api/products/<int:pid>/stock")
def update_stock(pid):
    data = body()
    qty = number(data, "qty", "Quantity", whole=True, minimum=1)
    delta = -qty if data.get("type") == "out" else qty
    with get_db():
        find("products", pid)
        move_stock(pid, delta, text(data, "reason", "Stock In" if delta > 0 else "Stock Out"))
    return jsonify(ok=True)


# ---------------- Customers ----------------
@app.post("/api/customers")
@app.put("/api/customers/<int:cid>")
def save_customer(cid=None):
    data = body()
    values = {"name": text(data, "name", limit=50), "phone": text(data, "phone", limit=15),
              "address": text(data, "address")}
    if not values["name"]:
        raise ShopError("Enter a name")
    with get_db() as con:
        if cid:
            find("customers", cid)
            con.execute("UPDATE customers SET name = ?, phone = ?, address = ? WHERE id = ?",
                        [*values.values(), cid])
        else:
            cid = insert("customers", values)
    return jsonify(id=str(cid))


@app.delete("/api/customers/<int:cid>")
def delete_customer(cid):
    with get_db() as con:
        con.execute("DELETE FROM customers WHERE id = ?", (cid,))
    return jsonify(ok=True)


# ---------------- Billing ----------------
@app.post("/api/sales")
def checkout():
    data = body()
    mode = data.get("mode")
    if mode not in PAYMENT_MODES:
        raise ShopError("Choose a payment method")
    discount = number(data, "discount", "Discount", maximum=100)
    with get_db():
        customer = customer_id(data)
        if mode == "Udhaar" and not customer:
            raise ShopError("Choose a customer for a credit sale")
        items = read_items(data)
        sale_id = create_sale(customer, items, calculate_totals(items, discount, current_gst()), mode)
        for item in items:
            move_stock(item["product_id"], -item["qty"], f"Bill #{1000 + sale_id}")
    return jsonify(id=str(sale_id))


# ---------------- Orders ----------------
@app.post("/api/orders")
def create_order():
    data = body()
    with get_db():
        items = read_items(data)
        order_id = insert("orders", {
            "date": database.now(), "customer_id": customer_id(data), "status": "Pending",
            "note": text(data, "note", limit=200), **calculate_totals(items, 0, current_gst())})
        for item in items:
            insert("order_items", {"order_id": order_id, **item})
            move_stock(item["product_id"], -item["qty"], f"Order #{100 + order_id}")
    return jsonify(id=str(order_id))


def change_status(order_id, new_status, allowed):
    """Changes status only from a valid stage (prevents double clicks)."""
    marks = ",".join("?" * len(allowed))
    changed = get_db().execute(
        f"UPDATE orders SET status = ? WHERE id = ? AND status IN ({marks})",
        (new_status, order_id, *allowed)).rowcount
    if not changed:
        raise ShopError("The order status has already changed")


@app.post("/api/orders/<int:oid>/pack")
def pack_order(oid):
    with get_db():
        change_status(oid, "Packed", ["Pending"])
    return jsonify(ok=True)


@app.post("/api/orders/<int:oid>/deliver")
def deliver_order(oid):
    mode = body().get("mode")
    if mode not in PAYMENT_MODES:
        raise ShopError("Choose a payment method")
    with get_db() as con:
        change_status(oid, "Delivered", ["Packed"])
        order = find("orders", oid)
        if mode == "Udhaar" and not order["customer_id"]:
            raise ShopError("A credit sale needs a customer")
        items = [dict(r) for r in con.execute(
            "SELECT product_id, name, price, cost, qty FROM order_items WHERE order_id = ?", (oid,))]
        totals = {k: order[k] for k in ("subtotal", "discount", "gst", "total")}
        create_sale(order["customer_id"], items, totals, mode)
    return jsonify(ok=True)


@app.post("/api/orders/<int:oid>/cancel")
def cancel_order(oid):
    with get_db() as con:
        change_status(oid, "Cancelled", ["Pending", "Packed"])
        for item in con.execute("SELECT * FROM order_items WHERE order_id = ?", (oid,)).fetchall():
            if con.execute("SELECT 1 FROM products WHERE id = ?", (item["product_id"],)).fetchone():
                move_stock(item["product_id"], item["qty"], f"Order #{100 + oid} cancel")
    return jsonify(ok=True)


# ---------------- Settings & backup ----------------
@app.put("/api/settings")
def save_settings():
    data = body()
    with get_db() as con:
        old = dict(con.execute("SELECT * FROM settings WHERE id = 1").fetchone())
        new = {**old, **data}
        theme = "light" if new.get("theme") == "light" else "dark"
        con.execute("UPDATE settings SET shop = ?, phone = ?, address = ?, gst = ?, theme = ? WHERE id = 1",
                    (text(new, "shop", "My Shop", 60), text(new, "phone", limit=15),
                     text(new, "address"), number(new, "gst", "GST", maximum=50), theme))
    return jsonify(ok=True)


@app.post("/api/clear")
def clear_data():
    with get_db() as con:
        database.clear(con)
    return jsonify(ok=True)


@app.post("/api/demo")
def demo_data():
    with get_db() as con:
        database.seed(con)
    return jsonify(ok=True)


@app.get("/api/backup")
def backup():
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "backup.db"
        copy = sqlite3.connect(path)
        get_db().backup(copy)
        copy.close()
        data = io.BytesIO(path.read_bytes())
    return send_file(data, as_attachment=True, download_name="shop-backup.db")


database.init_db()

if __name__ == "__main__":
    print("Smart Business Manager: http://127.0.0.1:5000")
    app.run(host="127.0.0.1", port=5000, debug=False)
