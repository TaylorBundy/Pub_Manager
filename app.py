import os, sqlite3, json
from datetime import datetime, date
from functools import wraps
from flask import Flask, request, jsonify, session, send_from_directory, g
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__, static_folder="frontend", static_url_path="")
app.secret_key = os.environ.get("SECRET_KEY", "cambiar-esta-clave-en-produccion")
DATABASE = os.environ.get("DATABASE_PATH", "pub_manager.db")


def db():
    if "db" not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db


@app.teardown_appcontext
def close_db(exc):
    if hasattr(g, "db"):
        g.db.close()


def init_db():
    c = sqlite3.connect(DATABASE)
    c.execute("PRAGMA foreign_keys=ON")
    c.executescript("""
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT, role TEXT NOT NULL DEFAULT 'admin', active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT DEFAULT 'Bebidas', price REAL NOT NULL, stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, unit TEXT DEFAULT 'unidad', active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS tables_bar(id INTEGER PRIMARY KEY, name TEXT UNIQUE, status TEXT DEFAULT 'libre', opened_at TEXT);
    CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, table_id INTEGER, user_id INTEGER, total REAL NOT NULL, payment TEXT NOT NULL, notes TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS sale_items(id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE, product_id INTEGER, name TEXT NOT NULL, qty REAL NOT NULL, price REAL NOT NULL, subtotal REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS cash_sessions(id INTEGER PRIMARY KEY, opened_at TEXT NOT NULL, closed_at TEXT, opening REAL NOT NULL, closing REAL, user_id INTEGER);
    CREATE TABLE IF NOT EXISTS cash_moves(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, type TEXT NOT NULL, amount REAL NOT NULL, description TEXT, user_id INTEGER);
    CREATE TABLE IF NOT EXISTS reservations(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT DEFAULT '', guests INTEGER DEFAULT 2, date_time TEXT NOT NULL, table_name TEXT DEFAULT '', notes TEXT DEFAULT '', status TEXT DEFAULT 'Pendiente');
    CREATE TABLE IF NOT EXISTS stock_moves(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, product_id INTEGER, type TEXT NOT NULL, qty REAL NOT NULL, note TEXT DEFAULT '');
    """)
    if not c.execute("SELECT id FROM users LIMIT 1").fetchone():
        c.execute(
            "INSERT INTO users(username,password,role) VALUES(?,?,?)",
            (
                "admin",
                generate_password_hash(os.environ.get("ADMIN_PASSWORD", "admin123")),
                "admin",
            ),
        )
    if not c.execute("SELECT id FROM tables_bar LIMIT 1").fetchone():
        c.executemany(
            "INSERT INTO tables_bar(name) VALUES(?)",
            [(f"Mesa {i}",) for i in range(1, 13)],
        )
    if not c.execute("SELECT id FROM products LIMIT 1").fetchone():
        sample = [
            ("Cerveza tirada", "Cervezas", 2500, 80, 12, "pinta"),
            ("Gin tonic", "Tragos", 4500, 30, 5, "vaso"),
            ("Fernet con cola", "Tragos", 4000, 40, 8, "vaso"),
            ("Hamburguesa clásica", "Comidas", 6500, 25, 5, "unidad"),
            ("Papas fritas", "Comidas", 3500, 30, 6, "porción"),
            ("Agua mineral", "Sin alcohol", 1800, 50, 10, "botella"),
            ("Gaseosa", "Sin alcohol", 2200, 40, 8, "botella"),
        ]
        c.executemany(
            "INSERT INTO products(name,category,price,stock,min_stock,unit) VALUES(?,?,?,?,?,?)",
            sample,
        )
    c.commit()
    c.close()


def auth(f):
    @wraps(f)
    def wrapped(*a, **kw):
        if not session.get("user_id"):
            return jsonify(error="Sesión no iniciada"), 401
        return f(*a, **kw)

    return wrapped


def admin(f):
    @wraps(f)
    def wrapped(*a, **kw):
        if not session.get("user_id"):
            return jsonify(error="Sesión no iniciada"), 401
        if session.get("role") != "admin":
            return jsonify(error="Permiso de administrador requerido"), 403
        return f(*a, **kw)

    return wrapped


def rows(sql, args=()):
    return [dict(x) for x in db().execute(sql, args).fetchall()]


def now():
    return datetime.now().isoformat(timespec="seconds")


@app.route("/")
def home():
    return send_from_directory("frontend", "index.html")


@app.route("/api/login", methods=["POST"])
def login():
    data = request.json or {}
    u = (
        db()
        .execute(
            "SELECT * FROM users WHERE username=? AND active=1",
            (data.get("username", ""),),
        )
        .fetchone()
    )
    if not u or not check_password_hash(u["password"], data.get("password", "")):
        return jsonify(error="Usuario o contraseña incorrectos"), 401
    session.update(user_id=u["id"], username=u["username"], role=u["role"])
    return jsonify(username=u["username"], role=u["role"])


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify(ok=True)


@app.route("/api/me")
def me():
    if not session.get("user_id"):
        return jsonify(authenticated=False)
    return jsonify(
        authenticated=True, username=session["username"], role=session["role"]
    )


@app.route("/api/dashboard")
@auth
def dashboard():
    c = db()
    today = date.today().isoformat()
    total = c.execute(
        "SELECT COALESCE(SUM(total),0) FROM sales WHERE substr(created_at,1,10)=?",
        (today,),
    ).fetchone()[0]
    count = c.execute(
        "SELECT COUNT(*) FROM sales WHERE substr(created_at,1,10)=?", (today,)
    ).fetchone()[0]
    occupied = c.execute(
        "SELECT COUNT(*) FROM tables_bar WHERE status='ocupada'"
    ).fetchone()[0]
    low = c.execute(
        "SELECT COUNT(*) FROM products WHERE active=1 AND stock<=min_stock"
    ).fetchone()[0]
    recent = rows(
        "SELECT id,created_at,total,payment FROM sales ORDER BY id DESC LIMIT 8"
    )
    popular = rows(
        "SELECT name,SUM(qty) qty FROM sale_items JOIN sales ON sales.id=sale_items.sale_id WHERE substr(sales.created_at,1,10)=? GROUP BY name ORDER BY qty DESC LIMIT 5",
        (today,),
    )
    return jsonify(
        total=total,
        sales=count,
        occupied=occupied,
        low_stock=low,
        recent=recent,
        popular=popular,
    )


@app.route("/api/products", methods=["GET", "POST"])
@auth
def products():
    if request.method == "GET":
        return jsonify(
            rows("SELECT * FROM products WHERE active=1 ORDER BY category,name")
        )
    data = request.json or {}
    try:
        name = data["name"].strip()
        price = float(data["price"])
        stock = float(data.get("stock", 0))
        minimum = float(data.get("min_stock", 0))
        if not name or price < 0 or stock < 0 or minimum < 0:
            raise ValueError()
    except:
        return jsonify(error="Datos de producto inválidos"), 400
    c = db()
    if data.get("id"):
        c.execute(
            "UPDATE products SET name=?,category=?,price=?,stock=?,min_stock=?,unit=? WHERE id=?",
            (
                name,
                data.get("category", "Bebidas"),
                price,
                stock,
                minimum,
                data.get("unit", "unidad"),
                data["id"],
            ),
        )
        pid = data["id"]
    else:
        cur = c.execute(
            "INSERT INTO products(name,category,price,stock,min_stock,unit) VALUES(?,?,?,?,?,?)",
            (
                name,
                data.get("category", "Bebidas"),
                price,
                stock,
                minimum,
                data.get("unit", "unidad"),
            ),
        )
        pid = cur.lastrowid
    c.commit()
    return jsonify(id=pid)


@app.route("/api/products/<int:pid>", methods=["DELETE"])
@admin
def delete_product(pid):
    db().execute("UPDATE products SET active=0 WHERE id=?", (pid,))
    db().commit()
    return jsonify(ok=True)


@app.route("/api/tables")
@auth
def tables():
    return jsonify(rows("SELECT * FROM tables_bar ORDER BY id"))


@app.route("/api/tables/<int:tid>", methods=["POST"])
@auth
def table_update(tid):
    data = request.json or {}
    status = data.get("status")
    if status not in ("libre", "ocupada", "reservada"):
        return jsonify(error="Estado inválido"), 400
    db().execute(
        "UPDATE tables_bar SET status=?,opened_at=? WHERE id=?",
        (status, now() if status == "ocupada" else None, tid),
    )
    db().commit()
    return jsonify(ok=True)


@app.route("/api/sales", methods=["GET", "POST"])
@auth
def sales():
    if request.method == "GET":
        return jsonify(
            rows(
                "SELECT sales.*,users.username FROM sales LEFT JOIN users ON users.id=sales.user_id ORDER BY sales.id DESC LIMIT 200"
            )
        )
    data = request.json or {}
    items = data.get("items", [])
    if not items:
        return jsonify(error="El carrito está vacío"), 400
    c = db()
    try:
        c.execute("BEGIN")
        total = 0
        normalized = []
        for item in items:
            p = c.execute(
                "SELECT * FROM products WHERE id=? AND active=1",
                (int(item["product_id"]),),
            ).fetchone()
            qty = float(item["qty"])
            if not p or qty <= 0:
                raise ValueError("Producto o cantidad inválida")
            if p["stock"] < qty:
                raise ValueError(f"Stock insuficiente: {p['name']}")
            sub = qty * p["price"]
            total += sub
            normalized.append((p, qty, sub))
        cur = c.execute(
            "INSERT INTO sales(created_at,table_id,user_id,total,payment,notes) VALUES(?,?,?,?,?,?)",
            (
                now(),
                data.get("table_id"),
                session["user_id"],
                total,
                data.get("payment", "Efectivo"),
                data.get("notes", ""),
            ),
        )
        sid = cur.lastrowid
        for p, qty, sub in normalized:
            c.execute(
                "INSERT INTO sale_items(sale_id,product_id,name,qty,price,subtotal) VALUES(?,?,?,?,?,?)",
                (sid, p["id"], p["name"], qty, p["price"], sub),
            )
            c.execute("UPDATE products SET stock=stock-? WHERE id=?", (qty, p["id"]))
            c.execute(
                "INSERT INTO stock_moves(created_at,product_id,type,qty,note) VALUES(?,?,?,?,?)",
                (now(), p["id"], "SALIDA", qty, f"Venta #{sid}"),
            )
        if data.get("table_id"):
            c.execute(
                "UPDATE tables_bar SET status='libre',opened_at=NULL WHERE id=?",
                (data["table_id"],),
            )
        c.commit()
        return jsonify(id=sid, total=total)
    except Exception as e:
        c.rollback()
        return jsonify(error=str(e)), 400


@app.route("/api/cash", methods=["GET", "POST"])
@auth
def cash():
    c = db()
    if request.method == "GET":
        active = c.execute(
            "SELECT * FROM cash_sessions WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1"
        ).fetchone()
        moves = rows("SELECT * FROM cash_moves ORDER BY id DESC LIMIT 50")
        return jsonify(active=dict(active) if active else None, moves=moves)
    data = request.json or {}
    if data.get("action") == "open":
        if c.execute("SELECT id FROM cash_sessions WHERE closed_at IS NULL").fetchone():
            return jsonify(error="Ya hay una caja abierta"), 400
        cur = c.execute(
            "INSERT INTO cash_sessions(opened_at,opening,user_id) VALUES(?,?,?)",
            (now(), float(data.get("amount", 0)), session["user_id"]),
        )
        c.commit()
        return jsonify(id=cur.lastrowid)
    if data.get("action") == "close":
        active = c.execute(
            "SELECT * FROM cash_sessions WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if not active:
            return jsonify(error="No hay caja abierta"), 400
        c.execute(
            "UPDATE cash_sessions SET closed_at=?,closing=? WHERE id=?",
            (now(), float(data.get("amount", 0)), active["id"]),
        )
        c.commit()
        return jsonify(ok=True)
    if data.get("action") == "move":
        typ = data.get("type")
        if typ not in ("Ingreso", "Egreso"):
            return jsonify(error="Tipo inválido"), 400
        c.execute(
            "INSERT INTO cash_moves(created_at,type,amount,description,user_id) VALUES(?,?,?,?,?)",
            (
                now(),
                typ,
                float(data["amount"]),
                data.get("description", ""),
                session["user_id"],
            ),
        )
        c.commit()
        return jsonify(ok=True)
    return jsonify(error="Acción inválida"), 400


@app.route("/api/reservations", methods=["GET", "POST"])
@auth
def reservations():
    if request.method == "GET":
        return jsonify(rows("SELECT * FROM reservations ORDER BY date_time DESC"))
    d = request.json or {}
    if not d.get("name") or not d.get("date_time"):
        return jsonify(error="Nombre y fecha son obligatorios"), 400
    c = db()
    cur = c.execute(
        "INSERT INTO reservations(name,phone,guests,date_time,table_name,notes,status) VALUES(?,?,?,?,?,?,?)",
        (
            d["name"],
            d.get("phone", ""),
            int(d.get("guests", 2)),
            d["date_time"],
            d.get("table_name", ""),
            d.get("notes", ""),
            d.get("status", "Pendiente"),
        ),
    )
    c.commit()
    return jsonify(id=cur.lastrowid)


@app.route("/api/reservations/<int:rid>", methods=["DELETE"])
@auth
def reservation_delete(rid):
    db().execute("DELETE FROM reservations WHERE id=?", (rid,))
    db().commit()
    return jsonify(ok=True)


@app.route("/api/stock-moves", methods=["GET", "POST"])
@auth
def stock_moves():
    if request.method == "GET":
        return jsonify(
            rows(
                "SELECT stock_moves.*,products.name product FROM stock_moves LEFT JOIN products ON products.id=stock_moves.product_id ORDER BY stock_moves.id DESC LIMIT 150"
            )
        )
    d = request.json or {}
    qty = float(d.get("qty", 0))
    typ = d.get("type")
    if qty <= 0 or typ not in ("INGRESO", "SALIDA"):
        return jsonify(error="Movimiento inválido"), 400
    c = db()
    p = c.execute(
        "SELECT * FROM products WHERE id=? AND active=1", (d.get("product_id"),)
    ).fetchone()
    if not p:
        return jsonify(error="Producto no encontrado"), 404
    if typ == "SALIDA" and p["stock"] < qty:
        return jsonify(error="Stock insuficiente"), 400
    c.execute(
        "UPDATE products SET stock=stock+? WHERE id=?",
        (qty if typ == "INGRESO" else -qty, p["id"]),
    )
    c.execute(
        "INSERT INTO stock_moves(created_at,product_id,type,qty,note) VALUES(?,?,?,?,?)",
        (now(), p["id"], typ, qty, d.get("note", "")),
    )
    c.commit()
    return jsonify(ok=True)


@app.route("/api/reports")
@auth
def reports():
    sales = rows(
        "SELECT substr(created_at,1,10) day,COUNT(*) count,SUM(total) total FROM sales GROUP BY day ORDER BY day DESC LIMIT 30"
    )
    payment = rows(
        "SELECT payment,SUM(total) total,COUNT(*) count FROM sales GROUP BY payment"
    )
    return jsonify(sales=sales, payment=payment)


@app.route("/api/users", methods=["GET", "POST"])
@admin
def users():
    if request.method == "GET":
        return jsonify(rows("SELECT id,username,role,active FROM users ORDER BY id"))
    d = request.json or {}
    if not d.get("username") or len(d.get("password", "")) < 6:
        return (
            jsonify(error="Usuario y contraseña (mínimo 6 caracteres) requeridos"),
            400,
        )
    try:
        cur = db().execute(
            "INSERT INTO users(username,password,role) VALUES(?,?,?)",
            (
                d["username"],
                generate_password_hash(d["password"]),
                d.get("role", "mozo"),
            ),
        )
        db().commit()
        return jsonify(id=cur.lastrowid)
    except sqlite3.IntegrityError:
        return jsonify(error="El usuario ya existe"), 409


@app.route("/api/users/<int:uid>", methods=["DELETE"])
@admin
def user_delete(uid):
    if uid == session["user_id"]:
        return jsonify(error="No podés desactivar tu propio usuario"), 400
    db().execute("UPDATE users SET active=0 WHERE id=?", (uid,))
    db().commit()
    return jsonify(ok=True)


@app.route("/api/health")
def health():
    return jsonify(status="ok")


if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
