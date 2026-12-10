const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
let me = null,
  products = [],
  tables = [],
  cart = [],
  selectedTable = null;
const money = (n) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(Number(n || 0));
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
async function api(url, opts = {}) {
  let r = await fetch("/api" + url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  let d = await r.json();
  if (!r.ok) throw Error(d.error || "Error");
  return d;
}
function toast(s) {
  let t = $("#toast");
  t.textContent = s;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2500);
}
function modal(title, body) {
  $("#modalRoot").innerHTML =
    `<div class="modal-back"><div class="modal"><h3>${title}</h3>${body}</div></div>`;
  $(".modal-back").addEventListener("click", (e) => {
    if (e.target.classList.contains("modal-back"))
      $("#modalRoot").innerHTML = "";
  });
}
function closeModal() {
  $("#modalRoot").innerHTML = "";
}
function formField(label, name, value = "", type = "text", extra = "") {
  return `<label class="field">${label}<input class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${extra} required></label>`;
}
function selectField(label, name, opts, value) {
  return `<label class="field">${label}<select class="form-control" name="${name}">${opts.map((x) => `<option ${x === value ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>`;
}
function page(title, sub, html) {
  $("#pageTitle").textContent = title;
  $("#pageSub").textContent = sub;
  $("#content").innerHTML = html;
}
function setPage(p) {
  $$("#nav button").forEach((b) =>
    b.classList.toggle("active", b.dataset.page === p),
  );
  $(".sidebar").classList.remove("open");
  (
    ({
      dashboard: dashboard,
      pos: pos,
      tables: tablePage,
      products: productPage,
      stock: stockPage,
      cash: cashPage,
      reservations: reservationsPage,
      reports: reportsPage,
      users: usersPage,
    })[p] || dashboard
  )();
}
$("#nav").addEventListener("click", (e) => {
  let b = e.target.closest("button[data-page]");
  if (b) setPage(b.dataset.page);
});
$("#mobileMenu").onclick = () => $(".sidebar").classList.toggle("open");
$("#logout").onclick = async () => {
  await api("/logout", { method: "POST" });
  location.reload();
};
$("#loginForm").onsubmit = async (e) => {
  e.preventDefault();
  try {
    me = await api("/login", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
    });
    start();
  } catch (err) {
    $("#loginError").textContent = err.message;
  }
};
async function start() {
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  $("#userName").textContent = me.username;
  if (me.role !== "admin")
    $$(".admin-only").forEach((x) => x.classList.add("hidden"));
  setPage("dashboard");
}
(async () => {
  try {
    let d = await api("/me");
    if (d.authenticated) {
      me = d;
      start();
    }
  } catch (e) {}
})();

async function dashboard() {
  let d = await api("/dashboard");
  page(
    "Dashboard",
    "Resumen de actividad del establecimiento",
    `
<div class="stats"><div class="stat"><div class="stat-head">Ventas de hoy <span class="stat-icon">↗</span></div><strong>${money(d.total)}</strong><small>${d.sales} operaciones registradas</small></div><div class="stat"><div class="stat-head">Mesas ocupadas <span class="stat-icon">▤</span></div><strong>${d.occupied}</strong><small>Mesas actualmente ocupadas</small></div><div class="stat"><div class="stat-head">Alertas de stock <span class="stat-icon">⇅</span></div><strong>${d.low_stock}</strong><small>Productos en mínimo o debajo</small></div><div class="stat"><div class="stat-head">Tickets del día <span class="stat-icon">▧</span></div><strong>${d.sales}</strong><small>Ventas realizadas hoy</small></div></div>
<div class="grid2"><div class="panel"><div class="panel-title"><h3>Últimas ventas</h3><button class="btn" onclick="setPage('reports')">Ver reportes</button></div>${d.recent.length ? `<div class="table-wrap"><table><thead><tr><th>Ticket</th><th>Hora</th><th>Pago</th><th>Total</th></tr></thead><tbody>${d.recent.map((x) => `<tr><td>#${x.id}</td><td>${new Date(x.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}</td><td><span class="pill">${esc(x.payment)}</span></td><td><b>${money(x.total)}</b></td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Todavía no hay ventas registradas hoy.</div>'}</div><div class="panel"><h3>Productos más vendidos hoy</h3>${d.popular.length ? d.popular.map((x, i) => `<div style="margin:16px 0"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px"><span>${esc(x.name)}</span><b>${x.qty}</b></div><div class="bar"><span style="width:${Math.max(12, (100 * x.qty) / d.popular[0].qty)}%"></span></div></div>`).join("") : '<div class="empty">Los datos aparecerán con las ventas.</div>'}</div></div>`,
  );
}
async function loadProducts() {
  products = await api("/products");
}
async function pos() {
  await loadProducts();
  tables = await api("/tables");
  page(
    "Punto de venta",
    "Tomá pedidos y registrá cobros",
    `<div class="toolbar"><div class="toolbar-left"><input id="posSearch" class="form-control search" placeholder="Buscar producto..."><select id="posCategory" class="form-control"><option value="">Todas las categorías</option>${[...new Set(products.map((p) => p.category))].map((c) => `<option>${esc(c)}</option>`).join("")}</select></div><button class="btn" onclick="setPage('tables')">Elegir mesa</button></div><div class="grid2" style="grid-template-columns:minmax(0,1.6fr) minmax(270px,1fr);align-items:start"><div><div id="posProducts" class="cards"></div></div><div class="panel" style="position:sticky;top:15px"><div class="panel-title"><h3>Pedido actual</h3><span class="pill">${selectedTable ? esc(selectedTable.name) : "Mostrador"}</span></div><div id="cartItems"></div><div style="display:flex;justify-content:space-between;padding:18px 0;border-top:1px solid var(--border);margin-top:12px"><b>Total</b><strong id="cartTotal" style="font:700 22px 'Space Grotesk';color:#d8c5ff">${money(0)}</strong></div><label class="field">Medio de pago<select id="payment" class="form-control"><option>Efectivo</option><option>Débito</option><option>Crédito</option><option>Transferencia</option><option>Mercado Pago</option></select></label><button class="primary" style="width:100%;margin-top:12px" onclick="checkout()">Cobrar pedido</button><button class="btn" style="width:100%;margin-top:8px" onclick="cart=[];renderCart()">Vaciar carrito</button></div></div>`,
  );
  $("#posSearch").oninput = renderPosProducts;
  $("#posCategory").onchange = renderPosProducts;
  renderPosProducts();
  renderCart();
}
function renderPosProducts() {
  let q = $("#posSearch").value.toLowerCase(),
    cat = $("#posCategory").value;
  let list = products.filter(
    (p) => p.name.toLowerCase().includes(q) && (!cat || p.category === cat),
  );
  $("#posProducts").innerHTML =
    list
      .map(
        (p) =>
          `<div class="product-card"><div class="emoji">${{ Cervezas: "🍺", Tragos: "🍹", Comidas: "🍔", "Sin alcohol": "🥤" }[p.category] || "🍸"}</div><h4>${esc(p.name)}</h4><div class="category">${esc(p.category)} · Stock ${p.stock} ${esc(p.unit)}</div><div class="price">${money(p.price)}</div><div class="bottom"><span class="pill ${p.stock <= p.min_stock ? "red" : "green"}">${p.stock <= p.min_stock ? "Stock bajo" : "Disponible"}</span><button onclick="addCart(${p.id})" ${p.stock <= 0 ? "disabled" : ""}>＋ Agregar</button></div></div>`,
      )
      .join("") || '<div class="empty">No hay productos coincidentes.</div>';
}
function addCart(id) {
  let p = products.find((x) => x.id === id),
    it = cart.find((x) => x.product_id === id);
  if (it) {
    if (it.qty + 1 > p.stock) return toast("No hay stock suficiente");
    it.qty++;
  } else {
    if (p.stock < 1) return toast("Sin stock");
    cart.push({ product_id: id, name: p.name, price: p.price, qty: 1 });
  }
  renderCart();
}
function renderCart() {
  if (!$("#cartItems")) return;
  $("#cartItems").innerHTML =
    cart
      .map(
        (x, i) =>
          `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 0;border-bottom:1px solid #252832"><div><b style="font-size:13px">${esc(x.name)}</b><small style="display:block;color:var(--muted)">${money(x.price)} c/u</small></div><div style="display:flex;align-items:center;gap:7px"><button class="btn" onclick="cart[${i}].qty--;if(cart[${i}].qty<=0)cart.splice(${i},1);renderCart()">−</button><b>${x.qty}</b><button class="btn" onclick="addCart(${x.product_id})">＋</button></div><b>${money(x.qty * x.price)}</b></div>`,
      )
      .join("") || '<div class="empty">Agregá productos al pedido.</div>';
  $("#cartTotal").textContent = money(
    cart.reduce((a, x) => a + x.qty * x.price, 0),
  );
}
async function checkout() {
  if (!cart.length) return toast("El carrito está vacío");
  try {
    let d = await api("/sales", {
      method: "POST",
      body: JSON.stringify({
        items: cart.map((x) => ({ product_id: x.product_id, qty: x.qty })),
        payment: $("#payment").value,
        table_id: selectedTable?.id,
      }),
    });
    toast(`Venta #${d.id} cobrada · ${money(d.total)}`);
    cart = [];
    selectedTable = null;
    await loadProducts();
    renderCart();
    renderPosProducts();
  } catch (e) {
    toast(e.message);
  }
}
async function tablePage() {
  tables = await api("/tables");
  page(
    "Mesas",
    "Estado y administración de las mesas",
    `<div class="toolbar"><div class="toolbar-left"><span class="pill green">● Libre</span><span class="pill orange">● Ocupada</span><span class="pill">● Reservada</span></div><button class="btn" onclick="setPage('pos')">＋ Nuevo pedido</button></div><div class="table-cards">${tables.map((t) => `<div class="table-card"><div style="display:flex;justify-content:space-between"><span class="table-symbol">🪑</span><span class="pill ${t.status === "libre" ? "green" : t.status === "ocupada" ? "orange" : ""}">${t.status}</span></div><h3>${esc(t.name)}</h3><small class="muted">${t.status === "libre" ? "Disponible para clientes" : t.status === "ocupada" ? "En servicio" : "Reservada"}</small>${t.status === "libre" ? `<button class="primary" onclick="openTable(${t.id})">Abrir mesa</button>` : `<button class="btn" onclick="chooseTable(${t.id})">Cargar consumo</button><button class="btn" onclick="freeTable(${t.id})">Liberar mesa</button>`}</div>`).join("")}</div>`,
  );
}
async function openTable(id) {
  await api(`/tables/${id}`, {
    method: "POST",
    body: JSON.stringify({ status: "ocupada" }),
  });
  selectedTable = tables.find((t) => t.id === id);
  setPage("pos");
}
function chooseTable(id) {
  selectedTable = tables.find((t) => t.id === id);
  setPage("pos");
}
async function freeTable(id) {
  if (confirm("¿Liberar esta mesa?")) {
    await api(`/tables/${id}`, {
      method: "POST",
      body: JSON.stringify({ status: "libre" }),
    });
    tablePage();
  }
}
async function productPage() {
  await loadProducts();
  page(
    "Productos",
    "Catálogo de productos y precios",
    `<div class="toolbar"><input id="productSearch" class="form-control search" placeholder="Buscar producto..."><button class="primary" onclick="productModal()">＋ Nuevo producto</button></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Stock</th><th>Mínimo</th><th>Unidad</th><th></th></tr></thead><tbody id="productRows"></tbody></table></div></div>`,
  );
  $("#productSearch").oninput = renderProductRows;
  renderProductRows();
}
function renderProductRows() {
  let q = $("#productSearch").value.toLowerCase();
  $("#productRows").innerHTML = products
    .filter((p) => p.name.toLowerCase().includes(q))
    .map(
      (p) =>
        `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.category)}</td><td>${money(p.price)}</td><td><span class="pill ${p.stock <= p.min_stock ? "red" : "green"}">${p.stock}</span></td><td>${p.min_stock}</td><td>${esc(p.unit)}</td><td><button class="btn" onclick="productModal(${p.id})">Editar</button> <button class="btn danger" onclick="deleteProduct(${p.id})">×</button></td></tr>`,
    )
    .join("");
}
function productModal(id) {
  let p = products.find((x) => x.id === id) || {
    name: "",
    category: "Bebidas",
    price: 0,
    stock: 0,
    min_stock: 0,
    unit: "unidad",
  };
  modal(
    id ? "Editar producto" : "Nuevo producto",
    `<form id="productForm">${formField("Nombre", "name", p.name)}${selectField("Categoría", "category", ["Bebidas", "Cervezas", "Tragos", "Comidas", "Sin alcohol", "Vinos", "Otros"], p.category)}${formField("Precio (ARS)", "price", p.price, "number", 'step="0.01" min="0"')}${formField("Stock actual", "stock", p.stock, "number", 'step="0.01" min="0"')}${formField("Stock mínimo", "min_stock", p.min_stock, "number", 'step="0.01" min="0"')}${selectField("Unidad", "unit", ["unidad", "botella", "lata", "pinta", "vaso", "porción", "pack", "kg"], p.unit)}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Guardar</button></div></form>`,
  );
  $("#productForm").onsubmit = async (e) => {
    e.preventDefault();
    let d = Object.fromEntries(new FormData(e.target));
    if (id) d.id = id;
    d.price = +d.price;
    d.stock = +d.stock;
    d.min_stock = +d.min_stock;
    try {
      await api("/products", { method: "POST", body: JSON.stringify(d) });
      closeModal();
      productPage();
      toast("Producto guardado");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function deleteProduct(id) {
  if (confirm("¿Desactivar este producto?")) {
    await api(`/products/${id}`, { method: "DELETE" });
    productPage();
    toast("Producto desactivado");
  }
}
async function stockPage() {
  await loadProducts();
  let moves = await api("/stock-moves");
  page(
    "Inventario",
    "Control de existencias y movimientos",
    `<div class="toolbar"><div class="toolbar-left"><span class="pill">Productos: ${products.length}</span><span class="pill red">Stock bajo: ${products.filter((p) => p.stock <= p.min_stock).length}</span></div><button class="primary" onclick="stockModal()">＋ Registrar movimiento</button></div><div class="grid2"><div class="panel"><h3>Existencias actuales</h3><div class="table-wrap"><table><thead><tr><th>Producto</th><th>Stock</th><th>Mínimo</th><th>Estado</th></tr></thead><tbody>${products.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.stock} ${esc(p.unit)}</td><td>${p.min_stock}</td><td><span class="pill ${p.stock <= p.min_stock ? "red" : "green"}">${p.stock <= p.min_stock ? "Reponer" : "OK"}</span></td></tr>`).join("")}</tbody></table></div></div><div class="panel"><h3>Últimos movimientos</h3><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Producto</th><th>Tipo</th><th>Cant.</th></tr></thead><tbody>${moves.map((m) => `<tr><td>${new Date(m.created_at).toLocaleDateString("es-AR")}</td><td>${esc(m.product || "")}</td><td><span class="pill ${m.type === "INGRESO" ? "green" : "red"}">${m.type}</span></td><td>${m.qty}</td></tr>`).join("")}</tbody></table></div></div></div>`,
  );
}
function stockModal() {
  modal(
    "Registrar movimiento de stock",
    `<form id="stockForm">${selectField(
      "Producto",
      "product_id",
      products.map((p) => p.name),
      products[0]?.name,
    )}${selectField("Tipo", "type", ["INGRESO", "SALIDA"], "INGRESO")}${formField("Cantidad", "qty", 1, "number", 'min="0.01" step="0.01"')}${formField("Observación", "note", "", "text")}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Registrar</button></div></form>`,
  );
  $("#stockForm").onsubmit = async (e) => {
    e.preventDefault();
    let d = Object.fromEntries(new FormData(e.target));
    d.product_id = products.find((p) => p.name === d.product_id).id;
    d.qty = +d.qty;
    try {
      await api("/stock-moves", { method: "POST", body: JSON.stringify(d) });
      closeModal();
      stockPage();
      toast("Movimiento registrado");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function cashPage() {
  let d = await api("/cash");
  page(
    "Caja",
    "Apertura, movimientos y cierre de caja",
    `<div class="stats"><div class="stat"><div class="stat-head">Estado de caja</div><strong style="font-size:22px">${d.active ? "Abierta" : "Cerrada"}</strong><small>${d.active ? `Desde ${new Date(d.active.opened_at).toLocaleString("es-AR")}` : "Abrí una sesión para comenzar"}</small></div><div class="stat"><div class="stat-head">Fondo inicial</div><strong>${money(d.active?.opening || 0)}</strong><small>Saldo de apertura</small></div></div><div class="grid2"><div class="panel"><div class="panel-title"><h3>${d.active ? "Cerrar caja" : "Abrir caja"}</h3></div>${d.active ? `<button class="primary" onclick="cashClose()">Realizar cierre</button>` : `<button class="primary" onclick="cashOpen()">Abrir caja</button>`}<div style="margin-top:20px"><h3>Registrar movimiento</h3><button class="btn" onclick="cashMove('Ingreso')">＋ Ingreso</button> <button class="btn danger" onclick="cashMove('Egreso')">− Egreso</button></div></div><div class="panel"><h3>Movimientos manuales recientes</h3><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th>Importe</th></tr></thead><tbody>${d.moves.map((m) => `<tr><td>${new Date(m.created_at).toLocaleDateString("es-AR")}</td><td><span class="pill ${m.type === "Ingreso" ? "green" : "red"}">${m.type}</span></td><td>${esc(m.description)}</td><td>${money(m.amount)}</td></tr>`).join("")}</tbody></table></div></div></div>`,
  );
}
function cashOpen() {
  modal(
    "Apertura de caja",
    `<form id="cashForm">${formField("Fondo inicial (ARS)", "amount", 0, "number", 'min="0" step="0.01"')}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Abrir caja</button></div></form>`,
  );
  $("#cashForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/cash", {
        method: "POST",
        body: JSON.stringify({
          action: "open",
          amount: +new FormData(e.target).get("amount"),
        }),
      });
      closeModal();
      cashPage();
      toast("Caja abierta");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function cashClose() {
  modal(
    "Cierre de caja",
    `<form id="cashForm">${formField("Efectivo contado (ARS)", "amount", 0, "number", 'min="0" step="0.01"')}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Cerrar caja</button></div></form>`,
  );
  $("#cashForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/cash", {
        method: "POST",
        body: JSON.stringify({
          action: "close",
          amount: +new FormData(e.target).get("amount"),
        }),
      });
      closeModal();
      cashPage();
      toast("Caja cerrada");
    } catch (err) {
      toast(err.message);
    }
  };
}
function cashMove(type) {
  modal(
    `Registrar ${type.toLowerCase()}`,
    `<form id="cashForm">${formField("Importe (ARS)", "amount", 0, "number", 'min="0.01" step="0.01"')}${formField("Descripción", "description", "", "text")}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Guardar</button></div></form>`,
  );
  $("#cashForm").onsubmit = async (e) => {
    e.preventDefault();
    let d = Object.fromEntries(new FormData(e.target));
    d.action = "move";
    d.type = type;
    d.amount = +d.amount;
    try {
      await api("/cash", { method: "POST", body: JSON.stringify(d) });
      closeModal();
      cashPage();
      toast("Movimiento guardado");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function reservationsPage() {
  let r = await api("/reservations");
  page(
    "Reservas",
    "Agenda de clientes y mesas reservadas",
    `<div class="toolbar"><span class="pill">${r.length} reservas</span><button class="primary" onclick="reservationModal()">＋ Nueva reserva</button></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Teléfono</th><th>Fecha y hora</th><th>Personas</th><th>Mesa</th><th>Estado</th><th></th></tr></thead><tbody>${r.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.phone)}</td><td>${new Date(x.date_time).toLocaleString("es-AR")}</td><td>${x.guests}</td><td>${esc(x.table_name)}</td><td><span class="pill">${esc(x.status)}</span></td><td><button class="btn danger" onclick="deleteReservation(${x.id})">Eliminar</button></td></tr>`).join("")}</tbody></table></div>${r.length ? "" : '<div class="empty">No hay reservas cargadas.</div>'}</div>`,
  );
}
function reservationModal() {
  modal(
    "Nueva reserva",
    `<form id="reservationForm">${formField("Nombre del cliente", "name")}${formField("Teléfono", "phone", "", "tel")}${formField("Fecha y hora", "date_time", "", "datetime-local")}${formField("Cantidad de personas", "guests", 2, "number", 'min="1"')}${formField("Mesa / sector", "table_name", "", "text")}${formField("Notas", "notes", "", "text")}${selectField("Estado", "status", ["Pendiente", "Confirmada", "Llegó", "Cancelada"], "Pendiente")}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Guardar reserva</button></div></form>`,
  );
  $("#reservationForm").onsubmit = async (e) => {
    e.preventDefault();
    let d = Object.fromEntries(new FormData(e.target));
    d.guests = +d.guests;
    try {
      await api("/reservations", { method: "POST", body: JSON.stringify(d) });
      closeModal();
      reservationsPage();
      toast("Reserva creada");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function deleteReservation(id) {
  if (confirm("¿Eliminar reserva?")) {
    await api(`/reservations/${id}`, { method: "DELETE" });
    reservationsPage();
  }
}
async function reportsPage() {
  let d = await api("/reports");
  page(
    "Reportes",
    "Resumen de facturación y medios de pago",
    `<div class="grid2"><div class="panel"><h3>Facturación por día</h3><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Tickets</th><th>Facturación</th></tr></thead><tbody>${d.sales.map((x) => `<tr><td>${x.day}</td><td>${x.count}</td><td><b>${money(x.total)}</b></td></tr>`).join("")}</tbody></table></div></div><div class="panel"><h3>Ventas por medio de pago</h3><div class="table-wrap"><table><thead><tr><th>Medio</th><th>Operaciones</th><th>Total</th></tr></thead><tbody>${d.payment.map((x) => `<tr><td>${esc(x.payment)}</td><td>${x.count}</td><td><b>${money(x.total)}</b></td></tr>`).join("")}</tbody></table></div></div></div><button class="btn" style="margin-top:15px" onclick="window.print()">Imprimir reporte</button>`,
  );
}
async function usersPage() {
  let u = await api("/users");
  page(
    "Personal",
    "Usuarios y roles de acceso",
    `<div class="toolbar"><span class="pill">${u.length} usuarios</span><button class="primary" onclick="userModal()">＋ Crear usuario</button></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th></th></tr></thead><tbody>${u.map((x) => `<tr><td><b>${esc(x.username)}</b></td><td><span class="pill">${esc(x.role)}</span></td><td>${x.active ? "Activo" : "Desactivado"}</td><td>${x.id !== me.user_id ? `<button class="btn danger" onclick="deleteUser(${x.id})">Desactivar</button>` : ""}</td></tr>`).join("")}</tbody></table></div></div>`,
  );
}
function userModal() {
  modal(
    "Crear usuario",
    `<form id="userForm">${formField("Nombre de usuario", "username")}${formField("Contraseña (mínimo 6 caracteres)", "password", "", "password", 'minlength="6"')}${selectField("Rol", "role", ["admin", "encargado", "cajero", "mozo", "bartender", "cocina"], "mozo")}<div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="primary">Crear</button></div></form>`,
  );
  $("#userForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/users", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
      });
      closeModal();
      usersPage();
      toast("Usuario creado");
    } catch (err) {
      toast(err.message);
    }
  };
}
async function deleteUser(id) {
  if (confirm("¿Desactivar usuario?")) {
    await api(`/users/${id}`, { method: "DELETE" });
    usersPage();
  }
}
