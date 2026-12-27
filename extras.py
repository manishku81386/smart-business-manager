"""Extra features: UPI QR code and backup restore."""
import base64
import io
import re
import sqlite3
import tempfile
from pathlib import Path
from urllib.parse import quote, urlencode

import segno
from flask import Blueprint, Response, jsonify, request

import database

extras = Blueprint("extras", __name__)

TABLES = ["customers", "products", "sales", "sale_items",
          "orders", "order_items", "moves", "settings", "payment"]
UPI_PATTERN = re.compile(r"[\w.\-]{2,}@[A-Za-z][\w.\-]+")
IMAGE_PATTERN = re.compile(r"data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+")


def make_payment_table(con):
    con.execute("CREATE TABLE IF NOT EXISTS payment("
                "id INTEGER PRIMARY KEY CHECK(id = 1), upi_id TEXT, qr_image TEXT)")
    con.execute("INSERT OR IGNORE INTO payment VALUES(1, '', '')")


def open_db():
    con = database.connect()
    with con:
        make_payment_table(con)
    return con


def error(message):
    return jsonify(error=message), 400


@extras.get("/api/payment")
def get_payment():
    con = open_db()
    row = dict(con.execute("SELECT upi_id, qr_image FROM payment").fetchone())
    con.close()
    return jsonify(row)


@extras.put("/api/payment")
def save_payment():
    data = request.get_json(silent=True) or {}
    upi_id = str(data.get("upi_id") or "").strip()[:80]
    if upi_id and not UPI_PATTERN.fullmatch(upi_id):
        return error("Enter a valid UPI ID, for example name@bank")
    image = data.get("qr_image")  # None = keep old, "" = remove
    if image and (len(image) > 700_000 or not IMAGE_PATTERN.fullmatch(str(image))):
        return error("QR image must be PNG, JPG or WEBP and under 500 KB")
    con = open_db()
    with con:
        con.execute("UPDATE payment SET upi_id = ?", (upi_id,))
        if image is not None:
            con.execute("UPDATE payment SET qr_image = ?", (image,))
    con.close()
    return jsonify(ok=True)


@extras.get("/api/upi-qr")
def upi_qr():
    con = open_db()
    upi_id = con.execute("SELECT upi_id FROM payment").fetchone()["upi_id"]
    shop = con.execute("SELECT shop FROM settings").fetchone()["shop"]
    con.close()
    if not upi_id:
        return error("Add your UPI ID in Settings")
    params = {"pa": upi_id, "pn": shop, "cu": "INR"}
    amount = request.args.get("amount", type=float)
    if amount and 0 < amount < 10_000_000:
        params["am"] = f"{amount:.2f}"
    link = "upi://pay?" + urlencode(params, safe="@", quote_via=quote)
    picture = io.BytesIO()
    segno.make(link, error="m").save(picture, kind="svg", scale=6, border=3, light="#ffffff")
    return Response(picture.getvalue(), mimetype="image/svg+xml",
                    headers={"Cache-Control": "no-store"})


def copy_backup(source, target):
    """Copies only known tables and columns from a backup into a fresh database."""
    target.executescript(database.SCHEMA)
    make_payment_table(target)
    for table in TABLES:
        info = target.execute(f"PRAGMA table_info({table})").fetchall()
        columns = [c[1] for c in info]
        found = [c[1] for c in source.execute(f"PRAGMA table_info({table})")]
        if table == "payment" and not found:
            continue  # backup made before UPI feature
        names = ",".join(columns)
        rows = source.execute(f"SELECT {names} FROM {table}").fetchall()
        target.execute(f"DELETE FROM {table}")
        target.executemany(
            f"INSERT INTO {table}({names}) VALUES({','.join('?' * len(columns))})", rows)
        for column in info:
            if column[2] in ("INTEGER", "REAL"):
                bad = target.execute(
                    f"SELECT 1 FROM {table} WHERE typeof({column[1]}) IN ('text', 'blob')").fetchone()
                if bad:
                    raise ValueError("bad number")
    target.commit()


@extras.post("/api/restore")
def restore():
    data = request.get_json(silent=True) or {}
    try:
        raw = base64.b64decode(str(data.get("file") or ""), validate=True)
        if len(raw) > 10_000_000 or not raw.startswith(b"SQLite format 3\x00"):
            return error("This is not a valid backup file")
        with tempfile.TemporaryDirectory() as folder:
            uploaded = Path(folder) / "uploaded.db"
            uploaded.write_bytes(raw)
            source = sqlite3.connect(uploaded)
            clean = sqlite3.connect(Path(folder) / "clean.db")
            live = database.connect()
            try:
                copy_backup(source, clean)
                clean.backup(live)  # replaces current data only after all checks pass
            finally:
                source.close()
                clean.close()
                live.close()
    except (ValueError, sqlite3.Error):
        return error("This is not a valid backup file")
    return jsonify(ok=True)