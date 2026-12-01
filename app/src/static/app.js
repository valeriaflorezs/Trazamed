/* =====================================================================
   Trazamed · interfaz web (JavaScript puro, sin dependencias ni build)
   Consume la API REST del mismo contenedor.
   Extras: tema claro/oscuro, paleta Ctrl+K, calendario semanal, gráficos SVG,
   registro en vivo de los objetos PostgreSQL que ejecuta cada acción y
   Laboratorio BD para demostrar reglas de negocio, rollback y auditoría.
   ===================================================================== */

// ------------------------------------------------------------- utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const DIAS_C = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const ESTADOS = { PROGRAMADA: "Programada", ATENDIDA: "Atendida", CANCELADA: "Cancelada", NO_ASISTIO: "No asistió" };
const COL_EST = { PROGRAMADA: "var(--pri)", ATENDIDA: "var(--ok)", CANCELADA: "var(--err)", NO_ASISTIO: "var(--noasis)" };
const COLORES = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)", "var(--c7)", "var(--c8)"];

const dinero = (v) => "$ " + Number(v || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
const dineroC = (v) => { v = Number(v || 0); return v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? "$" + Math.round(v / 1e3) + "k" : "$" + v; };
const D = (s) => new Date(s);
const fecha = (s) => { if (!s) return ""; const d = D(s); return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`; };
const hora = (s) => s ? D(s).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: true }) : "";
const fechaHora = (s) => s ? `${fecha(s)} · ${hora(s)}` : "";
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mismoDia = (a, b) => iso(a) === iso(b);
const iniciales = (n) => n.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
const nombreCompleto = (x) => `${x.nombres} ${x.apellidos}`;
const badge = (e) => `<span class="badge b-${e}">${esc(ESTADOS[e] || e)}</span>`;
const avatar = (txt, i, cls = "") => `<div class="avatar ${cls}" style="background:${COLORES[i % 8]}">${esc(iniciales(txt))}</div>`;
const relativo = (s) => {
  const d = D(s), h = new Date(), dd = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
  return dd === 0 ? "Hoy" : dd === 1 ? "Mañana" : dd === -1 ? "Ayer" : fecha(s);
};
function lunesDe(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function sumarDias(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function proximoDiaHabil() { let d = sumarDias(new Date(), 1); while (d.getDay() === 0) d = sumarDias(d, 1); return iso(d); }
const vacio = (txt, ico = "M3 7h18M5 7v12h14V7M9 11h6") => `<div class="vacio"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${ico}"/></svg>${txt}</div>`;

// --------------------------------------------- objetos de BD por endpoint
const OBJ = (t, n) => `<span class="chip ${t}">${n}</span>`;
function objetosBD(metodo, ruta) {
  const r = ruta.split("?")[0];
  const o = [];
  if (metodo === "POST" && r === "/citas") o.push(["sp", "sp_agendar_cita"], ["fn", "fn_medico_disponible"], ["trg", "trg_validar_cita"], ["trg", "trg_auditoria_cita"]);
  else if (/\/citas\/\d+\/atender/.test(r)) o.push(["sp", "sp_atender_cita"], ["trg", "trg_descontar_stock"], ["trg", "trg_auditoria_cita"]);
  else if (/\/citas\/\d+\/(cancelar|inasistencia)/.test(r)) o.push(["sp", "sp_cambiar_estado_cita"], ["trg", "trg_validar_cita"], ["trg", "trg_auditoria_cita"]);
  else if (/\/citas\/\d+\/auditoria/.test(r) || r === "/reportes/auditoria") o.push(["tbl", "auditoria_cita"]);
  else if (/\/citas\/\d+\/consulta/.test(r)) o.push(["tbl", "consulta"], ["tbl", "formula_detalle"]);
  else if (r.startsWith("/citas") || /\/(historial|agenda)$/.test(r)) o.push(["vw", "vw_agenda_detallada"], ["fn", "fn_edad_paciente"]);
  else if (/turnos-libres|disponibilidad/.test(r)) o.push(["fn", "fn_medico_disponible"]);
  else if (/facturado/.test(r)) o.push(["fn", "fn_total_facturado"]);
  else if (/\/edad/.test(r)) o.push(["fn", "fn_edad_paciente"]);
  else if (r === "/reportes/medicos") o.push(["vw", "vw_resumen_medico"]);
  else if (r === "/reportes/inventario") o.push(["vw", "vw_inventario_medicamentos"]);
  else if (r.startsWith("/reportes/serie") || r.startsWith("/reportes/ocup") || r.startsWith("/reportes/mapa")) o.push(["vw", "vw_agenda_detallada"]);
  else if (r.startsWith("/buscar")) o.push(["vw", "vw_agenda_detallada"], ["tbl", "paciente"], ["tbl", "medico"]);
  else if (r.startsWith("/bd")) o.push(["tbl", r === "/bd/esquema" ? "pg_catalog" : "consola SQL (READ ONLY)"]);
  else if (r.startsWith("/health")) return "";
  else { const t = r.split("/")[1]; if (t) o.push(["tbl", ({ pacientes: "paciente", medicos: "medico", medicamentos: "medicamento", especialidades: "especialidad", horarios: "horario_medico" })[t] || t]); }
  return o.map(([t, n]) => OBJ(t, n)).join("");
}
const LOG = [];
function registrar(entrada) {
  LOG.unshift(entrada); if (LOG.length > 60) LOG.pop();
  const lista = $("#dock-lista"); if (!lista) return;
  const el = document.createElement("div"); el.className = "log";
  el.innerHTML = `<div class="l1"><span class="met ${entrada.metodo}">${entrada.metodo}</span><span>${esc(entrada.ruta.length > 38 ? entrada.ruta.slice(0, 38) + "…" : entrada.ruta)}</span>
    <span class="${entrada.ok ? "st-ok" : "st-err"}">${entrada.status}</span><span class="ms">${entrada.ms} ms</span></div>
    <div>${entrada.objs}</div>${entrada.error ? `<div class="log-err">[ERR] ${esc(entrada.error)}</div>` : ""}`;
  lista.prepend(el); while (lista.children.length > 60) lista.lastChild.remove();
}

async function api(ruta, opciones = {}) {
  const metodo = (opciones.method || "GET").toUpperCase(), t0 = performance.now();
  let resp, datos = null;
  try {
    resp = await fetch(ruta, { ...opciones, headers: { "Content-Type": "application/json" }, body: opciones.body ? JSON.stringify(opciones.body) : undefined });
    if (resp.status !== 204) datos = await resp.json().catch(() => null);
  } catch (e) { registrar({ metodo, ruta, status: "red", ok: false, ms: 0, objs: "", error: "Sin conexión con la API" }); throw new Error("Sin conexión con la API"); }
  const ms = Math.round(performance.now() - t0);
  let msg = "";
  if (!resp.ok) {
    const det = datos?.error?.mensaje || datos?.detalle || datos?.detail;
    msg = Array.isArray(det) ? det.map((e) => `${e.loc?.slice(-1)[0]}: ${e.msg}`).join(" · ") : (det || `Error ${resp.status}`);
  }
  if (!ruta.startsWith("/health")) registrar({ metodo, ruta, status: resp.status, ok: resp.ok, ms, objs: objetosBD(metodo, ruta), error: msg });
  if (resp.status === 401 && !ruta.startsWith("/auth")) { location.href = "/login?motivo=expirada&next=" + encodeURIComponent(location.pathname); throw new Error("Sesión vencida"); }
  if (!resp.ok) { const err = new Error(msg); err.status = resp.status; throw err; }
  return datos;
}

function toast(msg, tipo = "ok", extra = "") {
  const t = document.createElement("div");
  t.className = `toast ${tipo}`;
  t.innerHTML = `<b>${tipo === "error" ? "No se pudo completar" : tipo === "info" ? "Información" : "Listo"}</b>${esc(msg)}${extra ? `<div style="margin-top:6px">${extra}</div>` : ""}`;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), tipo === "error" ? 7000 : 4500);
}

// ------------------------------------------------------------- tooltip global
document.addEventListener("mousemove", (e) => {
  const el = e.target.closest?.("[data-tip]"), tip = $("#tip");
  if (!el) { tip.style.opacity = 0; return; }
  tip.innerHTML = el.dataset.tip; tip.style.opacity = 1;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - 250) + "px"; tip.style.top = e.clientY + 16 + "px";
});

// ------------------------------------------------------------- modales
function abrirModal({ titulo, cuerpo, pie = "", grande = false, clase = "" }) {
  const fondo = document.createElement("div");
  fondo.className = "modal-fondo";
  fondo.innerHTML = `<div class="modal ${grande ? "grande" : ""} ${clase}" role="dialog" aria-modal="true" aria-label="${esc(String(titulo).replace(/<[^>]+>/g, ""))}">
      <div class="modal-cab"><h3>${titulo}</h3><button class="cerrar" aria-label="Cerrar">&times;</button></div>
      <div class="modal-cuerpo">${cuerpo}</div>${pie ? `<div class="modal-pie">${pie}</div>` : ""}</div>`;
  const cerrar = () => { fondo.remove(); document.removeEventListener("keydown", esc_); };
  const esc_ = (e) => { if (e.key === "Escape" && $("#modales").lastElementChild === fondo) cerrar(); };
  document.addEventListener("keydown", esc_);
  fondo.addEventListener("mousedown", (e) => { if (e.target === fondo) cerrar(); });
  $(".cerrar", fondo).onclick = cerrar;
  $$("[data-cerrar]", fondo).forEach((b) => (b.onclick = cerrar));
  $("#modales").appendChild(fondo);
  fondo.cerrar = cerrar;
  setTimeout(() => $("input:not([type=checkbox]),select,textarea", fondo)?.focus(), 60);
  return fondo;
}
function confirmar(mensaje, textoBoton = "Confirmar", peligro = true) {
  return new Promise((ok) => {
    const m = abrirModal({ titulo: "Confirmar acción", cuerpo: `<p style="margin:0">${mensaje}</p>`,
      pie: `<button class="btn btn-sec" data-cerrar>Volver</button><button class="btn ${peligro ? "btn-peligro" : ""}" id="si">${textoBoton}</button>` });
    $$("[data-cerrar]", m).forEach((b) => (b.onclick = () => { m.cerrar(); ok(false); }));
    $("#si", m).onclick = () => { m.cerrar(); ok(true); };
  });
}
/** Formulario genérico: campos = [{n, l, tipo, opciones, req, ancho, paso, def, entero}] */
function formulario({ titulo, campos, valores = {}, guardar }) {
  const html = campos.map((c) => {
    const v = valores[c.n] ?? c.def ?? "";
    let input;
    if (c.tipo === "select") input = `<select name="${c.n}" ${c.req ? "required" : ""}>${c.req ? "" : '<option value="">—</option>'}${c.opciones.map(([val, txt]) => `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(txt)}</option>`).join("")}</select>`;
    else if (c.tipo === "textarea") input = `<textarea name="${c.n}">${esc(v)}</textarea>`;
    else if (c.tipo === "checkbox") input = `<label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="${c.n}" ${v === false ? "" : "checked"}> ${c.texto || "Sí"}</label>`;
    else input = `<input name="${c.n}" type="${c.tipo || "text"}" value="${esc(v)}" ${c.req ? "required" : ""} ${c.paso ? `step="${c.paso}"` : ""} ${c.tipo === "number" ? 'min="0"' : ""}>`;
    return `<div class="campo ${c.ancho ? "ancho" : ""}"><label>${c.l}${c.req ? " *" : ""}</label>${input}</div>`;
  }).join("");
  const m = abrirModal({ titulo, cuerpo: `<form class="form-grid" id="f">${html}</form>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn" id="guardar">Guardar</button>` });
  const form = $("#f", m);
  const enviar = async () => {
    if (!form.reportValidity()) return;
    const datos = {};
    for (const c of campos) {
      const el = form.elements[c.n];
      if (c.tipo === "checkbox") datos[c.n] = el.checked;
      else if (el.value === "") datos[c.n] = null;
      else if (c.tipo === "number" || c.entero) datos[c.n] = Number(el.value);
      else datos[c.n] = el.value;
    }
    const btn = $("#guardar", m); btn.disabled = true;
    try { await guardar(datos); m.cerrar(); } catch (e) { toast(e.message, "error"); btn.disabled = false; }
  };
  $("#guardar", m).onclick = enviar;
  form.onsubmit = (e) => { e.preventDefault(); enviar(); };
}

// ------------------------------------------------------------- CSV
function descargarCSV(nombre, filas) {
  if (!filas.length) return toast("No hay datos para exportar", "info");
  const cols = Object.keys(filas[0]);
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.join(","), ...filas.map((f) => cols.map((c) => q(f[c])).join(","))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([String.fromCharCode(65279) + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${nombre}_${iso(new Date())}.csv`; a.click(); URL.revokeObjectURL(a.href);
  toast(`${filas.length} filas exportadas a ${a.download}`);
}

// ------------------------------------------------------------- catálogos
const cat = { especialidades: [], medicos: [], pacientes: [], medicamentos: [] };
async function cargarCatalogos() {
  const ver = (roles, ruta) => (roles.includes(YO?.rol) ? api(ruta) : Promise.resolve([]));
  const clinico = ["ADMIN", "RECEPCION", "MEDICO"];
  const [e, m, p, md] = await Promise.all([ver(clinico, "/especialidades?limit=500"), ver(clinico, "/medicos?limit=500"), ver(clinico, "/pacientes?limit=500"), ver(["ADMIN", "MEDICO", "FARMACIA"], "/medicamentos?limit=500")]);
  Object.assign(cat, { especialidades: e, medicos: m, pacientes: p, medicamentos: md });
}
const nombreEsp = (id) => cat.especialidades.find((e) => e.id_especialidad === id)?.nombre || "";

// ------------------------------------------------------------- sesión (usuario autenticado)
let YO = null;
const primerNombre = () => esc((YO?.nombre || "").replace(/^(Dr|Dra)\.?\s+/i, "").split(" ")[0]);
function pintarOperador() {
  const e = $("#operador"); if (!e || !YO) return;
  e.innerHTML = `<button class="usuario-btn" data-a="menu-usuario" aria-haspopup="true" aria-label="Menú de usuario">${avatar(YO.nombre, YO.id, "sm")}<span class="nom">${primerNombre()}</span></button>
    <div class="usuario-menu" role="menu">
      <div class="quien">${avatar(YO.nombre, YO.id)}<div style="min-width:0"><b style="overflow:hidden;text-overflow:ellipsis">${esc(YO.nombre)}</b><span>${ROL_ES[YO.rol] || YO.rol}${YO.demo ? " · cuenta demo" : ""}</span></div></div>
      <a href="/" role="menuitem"><span class="i">${ICONO.casa}</span> Página de inicio</a>
      <a href="/docs" target="_blank" rel="noopener" role="menuitem"><span class="i">${ICONO.libro}</span> Documentación de la API</a>
      <a href="#" data-a="salir" role="menuitem"><span class="i">${ICONO.salir}</span> Cerrar sesión</a>
      <div class="bd"><span class="punto ${BD_OK === false ? "mal" : BD_OK ? "ok" : ""}" id="punto-bd2"></span><span id="texto-bd">${BD_OK === false ? "Sin conexión a la BD" : BD_OK ? "PostgreSQL conectado" : "Conectando…"}</span></div>
    </div>`;
}
let BD_OK = null;
document.addEventListener("click", (ev) => { if (!ev.target.closest(".usuario")) $(".usuario")?.classList.remove("abierto"); });
async function salir() { try { await fetch("/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" }); } catch { /* */ } location.replace("/login"); }
const finDeHoy = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
const puedeAtender = (c) => c.estado === "PROGRAMADA" && D(c.fecha_hora) <= finDeHoy();

// ------------------------------------------------------------- iconos
const IC = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONO = {
  mas: IC('<path d="M12 5v14M5 12h14"/>', 2.5), cal: IC('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>'),
  ok: IC('<path d="M20 6 9 17l-5-5"/>'), user: IC('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/>'),
  plata: IC('<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'), alerta: IC('<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17.5v.5"/>'),
  desc: IC('<path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14"/>'), print: IC('<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M6 14h12v7H6z"/>'),
  play: IC('<path d="m7 4 13 8-13 8z"/>'), lista: IC('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  casa: IC('<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/>'), libro: IC('<path d="M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z"/><path d="M4 17a3 3 0 0 1 3-3h12"/>'),
  salir: IC('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'), flecha: IC('<path d="M5 12h14M13 6l6 6-6 6"/>'), x: IC('<path d="M18 6 6 18M6 6l12 12"/>'),
  bd: IC('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'),
  arriba: IC('<path d="M12 19V5M6 11l6-6 6 6"/>'), abajo: IC('<path d="M12 5v14M6 13l6 6 6-6"/>'), rayo: IC('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  medico: IC('<path d="M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>'),
  caja: IC('<path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>'),
};

// ------------------------------------------------------------- gráficos SVG
const DIA_L = ["D", "L", "M", "M", "J", "V", "S"];
function barrasDia(serie) {
  const W = 800, H = 272, ml = 34, mr = 6, mt = 24, mb = 42, n = serie.length, cw = (W - ml - mr) / n, bw = Math.max(8, cw * .58);
  const max = Math.max(4, ...serie.map((s) => s.total)), tope = max + (max % 2), esc_ = (H - mb - mt) / tope, hoyIso = iso(new Date());
  const col = [["atendidas", "var(--ok)", "Atendidas"], ["programadas", "var(--pri)", "Programadas"], ["canceladas", "var(--err)", "Canceladas"], ["inasistencias", "var(--noasis)", "No asistió"]];
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Citas por día">`;
  for (let i = 0; i <= 4; i++) { const v = Math.round((tope * i) / 4), y = H - mb - v * esc_; svg += `<line class="eje" x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" ${i ? 'stroke-dasharray="3 4"' : ""}/><text x="${ml - 8}" y="${y + 4}" text-anchor="end">${v}</text>`; }
  serie.forEach((s, i) => {
    const d = new Date(s.dia + "T00:00"), dow = d.getDay(), x0 = ml + i * cw, x = x0 + (cw - bw) / 2, esHoy = s.dia === hoyIso; let y = H - mb;
    if (dow === 0 || dow === 6) svg += `<rect x="${x0}" y="${mt}" width="${cw}" height="${H - mb - mt}" class="finde"/>`;
    const tip = `<b>${DIAS[dow === 0 ? 7 : dow]} ${fecha(s.dia + "T00:00")}</b><br>${col.filter(([k]) => s[k]).map(([k, , l]) => `${l}: ${s[k]}`).join("<br>") || "Sin citas"}${Number(s.facturado) ? `<br>Facturado: ${dinero(s.facturado)}` : ""}`;
    svg += `<g class="col" data-tip="${esc(tip)}"><rect x="${x0}" y="${mt}" width="${cw}" height="${H - mb - mt}" fill="transparent"/>`;
    col.forEach(([k, c]) => { const h = s[k] * esc_; if (h > 0) { y -= h; svg += `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(1, h - 1)}" rx="2" fill="${c}"/>`; } });
    svg += `</g>`;
    if (s.total > 0) svg += `<text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" class="val-barra">${s.total}</text>`;
    svg += `<text x="${x + bw / 2}" y="${H - 25}" text-anchor="middle" class="${esHoy ? "hoy" : ""}">${DIA_L[dow]}</text><text x="${x + bw / 2}" y="${H - 10}" text-anchor="middle" class="${esHoy ? "hoy" : "dia-n"}">${d.getDate()}</text>`;
    if (esHoy) svg += `<line x1="${x + bw / 2}" x2="${x + bw / 2}" y1="${mt - 2}" y2="${H - mb}" stroke="var(--pri)" stroke-dasharray="2 3"/><text x="${x + bw / 2}" y="${mt - 9}" text-anchor="middle" class="hoy">HOY</text>`;
  });
  return svg + `</svg><div class="leyenda">${col.map(([, c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}<span><i class="finde-i"></i>Fin de semana</span></div>`;
}
function resumenSerie(serie) {
  const total = serie.reduce((a, s) => a + s.total, 0), pico = serie.reduce((a, s) => (s.total > a.total ? s : a), serie[0]);
  const habiles = serie.filter((s) => { const d = new Date(s.dia + "T00:00").getDay(); return d !== 0 && d !== 6; }).length || 1;
  const fact = serie.reduce((a, s) => a + Number(s.facturado), 0);
  return `<div class="mini-stats"><div><span>Citas en el período</span><b>${total}</b></div><div><span>Promedio por día hábil</span><b>${(total / habiles).toFixed(1)}</b></div>
    <div><span>Día con más citas</span><b>${pico.total ? `${DIAS_C[(new Date(pico.dia + "T00:00").getDay() + 6) % 7]} ${Number(pico.dia.slice(8))} · ${pico.total}` : "—"}</b></div><div><span>Facturado en el período</span><b>${dineroC(fact)}</b></div></div>`;
}
function resultadoCitas(citas) {
  const c = (k) => citas.filter((x) => x.estado === k).length, at = c("ATENDIDA"), na = c("NO_ASISTIO"), ca = c("CANCELADA"), pr = c("PROGRAMADA"), tot = citas.length || 1;
  const pct = (v, b) => (b ? Math.round((100 * v) / b) : 0);
  const items = [["ATENDIDA", at], ["PROGRAMADA", pr], ["CANCELADA", ca], ["NO_ASISTIO", na]].map(([k, v]) => ({ k, label: ESTADOS[k], val: v, color: COL_EST[k] }));
  const R = 56, C = 2 * Math.PI * R; let off = 0;
  const arcos = items.filter((i) => i.val > 0).map((i) => { const len = (i.val / tot) * C, a = `<circle r="${R}" cx="80" cy="80" fill="none" stroke="${i.color}" stroke-width="22" stroke-dasharray="${Math.max(0, len - 2)} ${C - len + 2}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)" class="col" data-tip="<b>${i.label}</b><br>${i.val} citas (${pct(i.val, tot)}%)"/>`; off += len; return a; }).join("");
  const asis = pct(at, at + na);
  return `<div class="dona-fila"><svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Resultado de las citas">${arcos}<text x="80" y="82" text-anchor="middle" class="dona-centro">${asis}%</text><text x="80" y="100" text-anchor="middle" class="dona-sub">asistencia</text></svg>
    <table class="tabla-min"><tbody>${items.map((i) => `<tr><td><span class="sw" style="background:${i.color}"></span>${i.label}</td><td class="der"><b>${i.val}</b></td><td class="der sub">${pct(i.val, tot)}%</td></tr>`).join("")}</tbody></table></div>
    <div class="mini-stats tres"><div><span>Asistencia</span><b>${asis}%</b><small>atendidas / citas cerradas</small></div><div><span>Cancelación</span><b>${pct(ca, tot)}%</b><small>${ca} de ${citas.length} citas</small></div><div><span>Inasistencia</span><b>${pct(na, at + na)}%</b><small>${na} sin asistir</small></div></div>`;
}
function ocupacionMedicos(filas) {
  if (!filas.length) return vacio("Sin horarios configurados");
  return filas.map((f) => {
    const p = Number(f.pct || 0), clase = p > 85 ? "alta" : p >= 40 ? "optima" : "libre";
    return `<div class="ocup-fila"><div class="ocup-nom"><b>${esc(f.medico)}</b><span class="sub">${esc(f.especialidad)}</span></div>
      <div class="ocup-barra" data-tip="<b>${esc(f.medico)}</b><br>${f.ocupados} de ${f.turnos} turnos de 30 min ocupados"><div class="${clase}" style="width:${Math.min(100, p)}%"></div></div>
      <div class="ocup-val"><b>${p.toFixed(0)}%</b><span class="sub">${Number(f.ocupados).toFixed(0)}/${f.turnos}</span></div></div>`;
  }).join("") + `<div class="leyenda"><span><i style="background:var(--c4)"></i>Menos de 40%: capacidad libre</span><span><i style="background:var(--ok)"></i>40–85%: ocupación sana</span><span><i style="background:var(--warn)"></i>Más de 85%: casi llena</span></div>`;
}
function mapaCalor(filas) {
  const dias = [1, 2, 3, 4, 5, 6], horas = [...Array(10)].map((_, i) => 8 + i), mapa = {}; let max = 0, mejor = null;
  filas.forEach((f) => { mapa[f.dow + "-" + f.hora] = f.total; if (f.total > max) { max = f.total; mejor = f; } });
  const W = 520, ml = 34, mt = 22, cw = (W - ml) / horas.length, ch = 30, H = mt + dias.length * ch + 4;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa de horas pico">`;
  horas.forEach((h, i) => (svg += `<text x="${ml + i * cw + cw / 2}" y="14" text-anchor="middle">${h}h</text>`));
  dias.forEach((d, r) => {
    svg += `<text x="${ml - 8}" y="${mt + r * ch + ch / 2 + 4}" text-anchor="end">${DIAS_C[d - 1]}</text>`;
    horas.forEach((h, i) => {
      const v = mapa[d + "-" + h] || 0, a = v ? 0.22 + 0.78 * (v / (max || 1)) : 0;
      svg += `<g class="col" data-tip="<b>${DIAS[d]} ${h}:00</b><br>${v} cita(s)"><rect x="${ml + i * cw + 2}" y="${mt + r * ch + 2}" width="${cw - 4}" height="${ch - 4}" rx="3" class="${v ? "" : "celda-vacia"}" ${v ? `fill="var(--pri)" fill-opacity="${a.toFixed(2)}"` : ""}/>${v ? `<text x="${ml + i * cw + cw / 2}" y="${mt + r * ch + ch / 2 + 4}" text-anchor="middle" class="${a > .55 ? "txt-claro" : "txt-oscuro"}">${v}</text>` : ""}</g>`;
    });
  });
  const nota = mejor ? `Hora más demandada: <b>${DIAS[mejor.dow]} ${mejor.hora}:00</b> con ${mejor.total} cita(s).` : "Aún no hay citas para calcular horas pico.";
  return svg + `</svg><p class="insight">${nota}</p>`;
}
function repartoBarras(items, fmt = dinero) {
  const tot = items.reduce((s, i) => s + Number(i.val), 0) || 1, max = Math.max(1, ...items.map((i) => Number(i.val)));
  return items.map((i) => `<div class="barra-fila"><span class="nom" title="${esc(i.label)}">${esc(i.label)}</span><div class="barra"><div data-w="${(100 * Number(i.val)) / max}"></div></div><span class="val">${fmt(i.val)} <small class="sub">${Math.round((100 * Number(i.val)) / tot)}%</small></span></div>`).join("") || vacio("Sin datos");
}
function barrasH(items, fmt = dinero, clase = "") {
  const max = Math.max(1, ...items.map((i) => Number(i.val)));
  return items.map((i) => `<div class="barra-fila"><span class="nom" title="${esc(i.label)}">${esc(i.label)}</span><div class="barra ${clase}"><div data-w="${(100 * Number(i.val)) / max}"></div></div><span class="val">${fmt(i.val)}</span></div>`).join("") || vacio("Sin datos");
}
function animarUI(raiz) {
  requestAnimationFrame(() => requestAnimationFrame(() => $$("[data-w]", raiz).forEach((b) => (b.style.width = b.dataset.w + "%"))));
  $$("[data-count]", raiz).forEach((el) => {
    const fin = Number(el.dataset.count), dinero_ = el.dataset.fmt === "dinero", t0 = performance.now();
    const paso = (t) => { const p = Math.min(1, (t - t0) / 800), v = fin * (1 - Math.pow(1 - p, 3)); el.textContent = dinero_ ? dinero(v) : Math.round(v); if (p < 1) requestAnimationFrame(paso); };
    requestAnimationFrame(paso);
  });
}
const kpi = (ico, color, valor, label, sub = "", fmt = "") =>
  `<div class="card kpi" style="--k:${color}"><div class="kpi-ico">${ico}</div><div><div class="kpi-val" ${typeof valor === "number" ? `data-count="${valor}" data-fmt="${fmt}"` : ""}>${typeof valor === "number" ? 0 : valor}</div><div class="kpi-lab">${label}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ""}</div></div>`;
const skeleton = () => `<div class="grid g-kpi">${'<div class="sk" style="height:90px"></div>'.repeat(4)}</div><div class="sk" style="height:300px"></div>`;
const cabecera = (titulo, sub, botones = "") => `<div class="cabecera"><div><h1>${titulo}</h1><p>${sub}</p></div><div class="acciones">${botones}</div></div>`;

// ------------------------------------------------------------- router
const vistas = {};
let vistaActual = "";
async function navegar() {
  const nombre = (location.hash.slice(1) || "inicio").split("?")[0];
  const vista = vistas[nombre] && (NAV_ROLES[nombre] || []).includes(YO?.rol) ? nombre : "inicio";
  if (vista !== nombre && location.hash !== "#inicio" && location.hash !== "") { history.replaceState(null, "", "#inicio"); }
  vistaActual = vista;
  $("#modales").innerHTML = ""; $("#sidebar").classList.remove("abierta"); $(".usuario")?.classList.remove("abierto");
  $$("#menu a").forEach((a) => a.classList.toggle("activo", a.dataset.vista === vista));
  const cont = $("#vista"); cont.innerHTML = skeleton();
  try { cont.style.animation = "none"; cont.offsetWidth; cont.style.animation = ""; await vistas[vista](cont); animarUI(cont); }
  catch (e) { cont.innerHTML = `<div class="card">${vacio("No se pudo cargar la vista: " + esc(e.message))}</div>`; }
  actualizarInsignia();
}
window.addEventListener("hashchange", navegar);
const recargar = () => navegar();
async function actualizarInsignia() {
  if (!puede("ADMIN", "FARMACIA")) return;
  try {
    const bajos = await api("/reportes/inventario?solo_bajo=true"), el = $("#ins-stock");
    el.textContent = bajos.length; el.classList.toggle("oculto", !bajos.length);
  } catch { /* sin conexión */ }
}

// =====================================================================
// PANEL
// =====================================================================
vistas.inicio = async (el) => {
  const [resumen, citas, inv, serie, ocup, ocSem, calor] = await Promise.all([api("/reportes/medicos"), api("/citas"), api("/reportes/inventario"), api("/reportes/serie-diaria?atras=14&adelante=13"), api("/reportes/ocupacion"), api("/reportes/ocupacion-semana"), api("/reportes/mapa-calor"), cargarCatalogos()]);
  const ahora = new Date(), hoy = citas.filter((c) => mismoDia(D(c.fecha_hora), ahora));
  const hoyPend = hoy.filter((c) => c.estado === "PROGRAMADA").length, hoyAt = hoy.filter((c) => c.estado === "ATENDIDA").length;
  const proximas = citas.filter((c) => c.estado === "PROGRAMADA" && D(c.fecha_hora) >= ahora);
  const atendidas = citas.filter((c) => c.estado === "ATENDIDA").length, noAsis = citas.filter((c) => c.estado === "NO_ASISTIO").length;
  const ingresos = resumen.reduce((s, r) => s + Number(r.total_facturado), 0), ticket = atendidas ? ingresos / atendidas : 0;
  const bajos = inv.filter((i) => i.estado_stock === "BAJO");
  const tasaAsis = atendidas + noAsis ? Math.round((100 * atendidas) / (atendidas + noAsis)) : 100;
  const capTot = ocSem.reduce((s, f) => s + Number(f.turnos), 0), ocTot = ocSem.reduce((s, f) => s + Number(f.ocupados), 0), pctOc = capTot ? Math.round((100 * ocTot) / capTot) : 0;
  const saludo = ahora.getHours() < 12 ? "Buenos días" : ahora.getHours() < 19 ? "Buenas tardes" : "Buenas noches";

  el.innerHTML = cabecera(`${saludo}, ${primerNombre()}`, `${ahora.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`,
    `<button class="btn btn-sec" data-a="csv-citas">${ICONO.desc} Exportar</button><button class="btn" data-a="nueva-cita">${ICONO.mas} Agendar cita</button>`) + `
    <div class="bento-kpi">
      ${kpi(ICONO.cal, "var(--pri)", hoy.length, "Citas de hoy", `${hoyPend} por atender · ${hoyAt} atendidas`)}
      ${kpi(ICONO.ok, "var(--ok)", `${tasaAsis}%`, "Asistencia", `${atendidas} atendidas · ${noAsis} sin asistir`)}
      ${kpi(ICONO.plata, "var(--warn)", ingresos, "Facturado", `Ticket promedio ${dinero(ticket)}`, "dinero")}
      ${kpi(ICONO.user, "var(--acc)", `${pctOc}%`, "Ocupación próximos 7 días", `${ocTot.toFixed(0)} de ${capTot} turnos de 30 min`)}
      ${kpi(ICONO.alerta, bajos.length ? "var(--warn)" : "var(--ok)", bajos.length, "Medicamentos con stock bajo", bajos.length ? bajos.map((b) => `${esc(b.nombre.split(" ")[0])} (${b.stock})`).join(", ") : "Inventario sin alertas")}
    </div>
    <div class="grid g-2">
      <div class="card"><div class="card-cab"><h2>Citas por día · 2 semanas atrás y 2 adelante</h2></div>${resumenSerie(serie)}${barrasDia(serie)}</div>
      <div class="card"><h2>Resultado de las citas</h2>${resultadoCitas(citas)}</div>
    </div>
    <div class="grid g-eq">
      <div class="card"><h2>Ocupación de la agenda por médico · próximos 7 días</h2>${ocupacionMedicos(ocSem)}</div>
      <div class="card"><h2>Horas pico · citas por día y hora</h2>${mapaCalor(calor)}</div>
    </div>
    <div class="grid g-3">
      <div class="card"><div class="card-cab"><h2>Próximas citas</h2><a class="btn btn-texto btn-chico" href="#citas">Ver agenda <span class="i">${ICONO.flecha}</span></a></div>
        ${proximas.slice(0, 6).map((c) => { const d = D(c.fecha_hora); return `<div class="item-cita" data-a="ver-cita" data-id="${c.id_cita}">
          <div class="fecha-caja"><div class="d">${d.getDate()}</div><div class="m">${MESES[d.getMonth()]}</div></div>
          <div class="info"><div class="tit">${esc(c.paciente)}</div><div class="sub">${relativo(c.fecha_hora)} ${hora(c.fecha_hora)} · ${esc(c.medico)}</div></div>${badge(c.estado)}</div>`; }).join("") || vacio("Sin citas próximas")}</div>
      <div class="card"><h2>Ingresos por especialidad</h2>${repartoBarras(ocup.por_especialidad.map((e) => ({ label: e.especialidad, val: e.facturado })))}</div>
      <div class="card"><h2>Ingresos por método de pago</h2>${repartoBarras(ocup.por_metodo.map((e) => ({ label: e.metodo, val: e.total })))}
        <h2 style="margin-top:20px">Ingresos por médico</h2>${repartoBarras(resumen.slice(0, 5).map((r) => ({ label: r.medico.split(" ").slice(0, 1) + " " + r.medico.split(" ").slice(-2, -1), val: r.total_facturado })), dineroC)}</div>
    </div>`;
};

// =====================================================================
// AGENDA (lista + calendario semanal)
// =====================================================================
const ec = { modo: "lista", rapido: "proximas", estado: "", id_medico: "", desde: iso(new Date()), hasta: "", texto: "", semana: 0, calMedico: "" };
let ultimasCitas = [];

vistas.citas = async (el) => {
  await cargarCatalogos();
  if (!ec.calMedico) ec.calMedico = String((cat.medicos.find((m) => m.activo) || cat.medicos[0] || {}).id_medico || "");
  el.innerHTML = cabecera("Agenda de citas", "Agende, atienda, cancele y consulte el historial de cada cita",
    `<div class="tabs" id="modos"><button data-m="lista" class="${ec.modo === "lista" ? "activo" : ""}">${ICONO.lista} Lista</button><button data-m="cal" class="${ec.modo === "cal" ? "activo" : ""}">${ICONO.cal} Calendario</button></div>
     <button class="btn btn-sec" data-a="csv-citas-vista">${ICONO.desc} CSV</button><button class="btn" data-a="nueva-cita">${ICONO.mas} Nueva cita</button>`) + `<div id="agenda"></div>`;
  $$("#modos button", el).forEach((b) => (b.onclick = () => { ec.modo = b.dataset.m; recargar(); }));
  await (ec.modo === "cal" ? pintarCalendario : pintarLista)($("#agenda", el));
};

async function pintarLista(el) {
  const rangos = { hoy: ["Hoy", () => [iso(new Date()), iso(new Date())]], semana: ["Esta semana", () => [iso(lunesDe(new Date())), iso(sumarDias(lunesDe(new Date()), 6))]],
    proximas: ["Próximas", () => [iso(new Date()), ""]], todas: ["Todas", () => ["", ""]] };
  el.innerHTML = `<div class="card">
    <div class="filtros">
      <div class="campo" style="flex:1;min-width:200px"><label>Buscar paciente</label><input id="fTexto" placeholder="Nombre o documento" value="${esc(ec.texto)}"></div>
      <div class="campo"><label>Estado</label><select id="fEstado"><option value="">Todos</option>${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}" ${ec.estado === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="campo"><label>Médico</label><select id="fMedico"><option value="">Todos</option>${cat.medicos.map((m) => `<option value="${m.id_medico}" ${String(ec.id_medico) === String(m.id_medico) ? "selected" : ""}>${esc(nombreCompleto(m))}</option>`).join("")}</select></div>
      <div class="campo"><label>Desde</label><input type="date" id="fDesde" value="${ec.desde}"></div>
      <div class="campo"><label>Hasta</label><input type="date" id="fHasta" value="${ec.hasta}"></div>
    </div>
    <div class="tabs" style="margin-bottom:14px" id="rapidos">${Object.entries(rangos).map(([k, [l]]) => `<button data-r="${k}" class="${ec.rapido === k ? "activo" : ""}">${l}</button>`).join("")}</div>
    <div class="tabla-wrap" id="tablaCitas"></div></div>`;
  const actualizar = async () => {
    Object.assign(ec, { estado: $("#fEstado").value, id_medico: $("#fMedico").value, desde: $("#fDesde").value, hasta: $("#fHasta").value, texto: $("#fTexto").value.trim().toLowerCase() });
    const q = new URLSearchParams(Object.entries({ estado: ec.estado, id_medico: ec.id_medico, desde: ec.desde, hasta: ec.hasta }).filter(([, v]) => v));
    let citas = await api("/citas?" + q);
    if (ec.texto) citas = citas.filter((c) => (c.paciente + " " + c.documento_paciente).toLowerCase().includes(ec.texto));
    ultimasCitas = citas; const ahora = new Date();
    $("#tablaCitas").innerHTML = citas.length ? `<table><thead><tr><th>Fecha y hora</th><th>Paciente</th><th>Médico</th><th>Motivo</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${citas.map((c) => `<tr>
      <td><b>${relativo(c.fecha_hora)}</b><div class="sub">${hora(c.fecha_hora)} – ${hora(c.fecha_hora_fin)}</div></td>
      <td><div class="fila-av">${avatar(c.paciente, c.id_paciente, "sm")}<div>${esc(c.paciente)}<div class="sub">${esc(c.documento_paciente)} · ${c.edad_paciente} años</div></div></div></td>
      <td>${esc(c.medico)}<div class="sub">${esc(c.especialidad)}</div></td><td>${esc(c.motivo || "—")}</td><td>${badge(c.estado)}</td>
      <td><div class="acciones"><button class="btn btn-sec btn-chico" data-a="ver-cita" data-id="${c.id_cita}">Ver</button>
        ${c.estado === "PROGRAMADA" ? `${puedeAtender(c) ? `<button class="btn btn-ok btn-chico" data-a="atender" data-id="${c.id_cita}">Atender</button>` : ""}<button class="btn btn-sec btn-chico" data-a="cancelar" data-id="${c.id_cita}">Cancelar</button>${D(c.fecha_hora) < ahora ? `<button class="btn btn-sec btn-chico" data-a="inasistencia" data-id="${c.id_cita}">No asistió</button>` : ""}` : ""}
      </div></td></tr>`).join("")}</tbody></table><div class="sub" style="padding:12px 4px 0">${citas.length} cita(s)</div>` : vacio("No hay citas con esos filtros", "M3 4h18v17H3zM3 9h18M8 2v4M16 2v4");
  };
  ["fEstado", "fMedico", "fDesde", "fHasta"].forEach((id) => ($("#" + id).onchange = () => { ec.rapido = ""; $$("#rapidos button").forEach((b) => b.classList.remove("activo")); actualizar(); }));
  let t; $("#fTexto").oninput = () => { clearTimeout(t); t = setTimeout(actualizar, 220); };
  $$("#rapidos button").forEach((b) => (b.onclick = () => {
    ec.rapido = b.dataset.r; [ec.desde, ec.hasta] = rangos[ec.rapido][1]();
    $("#fDesde").value = ec.desde; $("#fHasta").value = ec.hasta; $$("#rapidos button").forEach((x) => x.classList.toggle("activo", x === b)); actualizar();
  }));
  await actualizar();
}

async function pintarCalendario(el) {
  const lunes = sumarDias(lunesDe(new Date()), ec.semana * 7), domingo = sumarDias(lunes, 6);
  const [citas, horarios] = await Promise.all([
    api(`/citas?id_medico=${ec.calMedico}&desde=${iso(lunes)}&hasta=${iso(domingo)}`),
    api(`/medicos/${ec.calMedico}/horarios`)]);
  const H0 = 8, H1 = 18, filas = (H1 - H0) * 2, ahora = new Date();
  const turnoLibre = (dia, h, m) => {
    const dow = dia.getDay() === 0 ? 7 : dia.getDay(), min = h * 60 + m;
    return horarios.some((x) => x.dia_semana === dow && min >= toMin(x.hora_inicio) && min + 30 <= toMin(x.hora_fin));
  };
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const cols = [...Array(7)].map((_, i) => {
    const dia = sumarDias(lunes, i);
    const evs = citas.filter((c) => mismoDia(D(c.fecha_hora), dia));
    let slots = "";
    for (let f = 0; f < filas; f++) {
      const h = H0 + Math.floor(f / 2), m = (f % 2) * 30, fh = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, m);
      const trab = turnoLibre(dia, h, m);
      const ocupado = evs.some((c) => c.estado !== "CANCELADA" && D(c.fecha_hora) < new Date(fh.getTime() + 30 * 6e4) && D(c.fecha_hora_fin) > fh);
      slots += `<div class="cal-slot ${!trab ? "fuera" : !ocupado && fh > ahora ? "libre" : ""}" ${trab && !ocupado && fh > ahora ? `data-a="nueva-cita-slot" data-fecha="${iso(dia)}" data-hora="${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}"` : ""}></div>`;
    }
    const evHtml = evs.map((c) => {
      const d = D(c.fecha_hora), top = ((d.getHours() * 60 + d.getMinutes() - H0 * 60) / 30) * 30, alto = Math.max(26, (c.duracion_min / 30) * 30 - 2);
      return top < 0 || top > filas * 30 ? "" : `<div class="cal-ev ${c.estado}" style="top:${top + 1}px;height:${alto}px" data-a="ver-cita" data-id="${c.id_cita}" data-tip="<b>${esc(c.paciente)}</b><br>${hora(c.fecha_hora)} · ${esc(c.motivo || "Sin motivo")}<br>${ESTADOS[c.estado]}"><b>${esc(c.paciente)}</b>${hora(c.fecha_hora)}</div>`;
    }).join("");
    const lineaAhora = mismoDia(dia, ahora) && ahora.getHours() >= H0 && ahora.getHours() < H1 ? `<div class="cal-ahora" style="top:${((ahora.getHours() * 60 + ahora.getMinutes() - H0 * 60) / 30) * 30}px"></div>` : "";
    return { dia, html: `<div class="cal-col">${slots}${evHtml}${lineaAhora}</div>` };
  });
  const med = cat.medicos.find((m) => String(m.id_medico) === ec.calMedico);
  el.innerHTML = `<div class="card">
    <div class="filtros" style="justify-content:space-between">
      <div class="acciones"><button class="btn btn-sec btn-chico" id="prev" aria-label="Semana anterior">‹</button><button class="btn btn-sec btn-chico" id="hoy">Hoy</button><button class="btn btn-sec btn-chico" id="sig" aria-label="Semana siguiente">›</button>
        <b style="margin-left:8px">${lunes.getDate()} ${MESES[lunes.getMonth()]} – ${domingo.getDate()} ${MESES[domingo.getMonth()]} ${domingo.getFullYear()}</b></div>
      <div class="campo" style="min-width:260px"><label>Médico</label><select id="calMed">${cat.medicos.filter((m) => m.activo).map((m) => `<option value="${m.id_medico}" ${String(m.id_medico) === ec.calMedico ? "selected" : ""}>${esc(nombreCompleto(m))} · ${esc(nombreEsp(m.id_especialidad))}</option>`).join("")}</select></div></div>
    <div class="cal"><div></div>${cols.map((c) => `<div class="cal-cab ${mismoDia(c.dia, ahora) ? "hoy" : ""}"><small>${DIAS_C[(c.dia.getDay() + 6) % 7]}</small>${c.dia.getDate()}</div>`).join("")}
      <div>${[...Array(filas)].map((_, f) => `<div class="cal-hora">${f % 2 === 0 ? `${String(H0 + f / 2).padStart(2, "0")}:00` : ""}</div>`).join("")}</div>${cols.map((c) => c.html).join("")}</div>
    <div class="leyenda"><span><i style="background:var(--pri)"></i>Programada</span><span><i style="background:var(--ok)"></i>Atendida</span><span><i style="background:var(--noasis)"></i>No asistió</span><span><i style="background:var(--err)"></i>Cancelada</span>
      <span>· Haga clic en un horario libre para agendar con ${esc(med ? nombreCompleto(med) : "el médico")}</span></div></div>`;
  $("#prev").onclick = () => { ec.semana--; recargar(); }; $("#sig").onclick = () => { ec.semana++; recargar(); }; $("#hoy").onclick = () => { ec.semana = 0; recargar(); };
  $("#calMed").onchange = (e) => { ec.calMedico = e.target.value; recargar(); };
}

async function nuevaCita(pre = {}) {
  if (!cat.medicos.length) await cargarCatalogos();
  const m = abrirModal({
    titulo: "Agendar nueva cita",
    cuerpo: `<div class="form-grid">
      <div class="campo ancho"><label>Paciente *</label><select id="cPac"><option value="">Seleccione…</option>${[...cat.pacientes].sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b))).map((p) => `<option value="${p.id_paciente}" ${pre.paciente == p.id_paciente ? "selected" : ""}>${esc(nombreCompleto(p))} — ${p.tipo_documento} ${p.documento}</option>`).join("")}</select></div>
      <div class="campo"><label>Especialidad</label><select id="cEsp"><option value="">Todas</option>${cat.especialidades.map((e) => `<option value="${e.id_especialidad}">${esc(e.nombre)}</option>`).join("")}</select></div>
      <div class="campo"><label>Médico *</label><select id="cMed"></select></div>
      <div class="campo"><label>Fecha *</label><input type="date" id="cFecha" value="${pre.fecha || proximoDiaHabil()}" min="${iso(new Date())}"></div>
      <div class="campo"><label>Duración</label><select id="cDur"><option value="30">30 minutos</option><option value="60">60 minutos</option></select></div>
      <div class="campo ancho"><label>Turnos disponibles * <span class="sub">(calculados por fn_medico_disponible)</span></label><div class="turnos" id="cTurnos"></div></div>
      <div class="campo ancho"><label>Motivo de consulta</label><input id="cMotivo" placeholder="Ej: control, dolor de cabeza…"></div></div>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn" id="agendar">${ICONO.ok} Agendar</button>`,
  });
  let turno = null, horaPre = pre.hora;
  const cargarTurnos = async () => {
    turno = null; const med = $("#cMed", m).value, f = $("#cFecha", m).value, cont = $("#cTurnos", m);
    if (!med || !f) { cont.innerHTML = '<span class="sub">Seleccione médico y fecha</span>'; return; }
    cont.innerHTML = '<div class="sk" style="height:34px;width:100%"></div>';
    try {
      const r = await api(`/medicos/${med}/turnos-libres?fecha=${f}`);
      cont.innerHTML = r.turnos.length ? r.turnos.map((t) => `<button type="button" class="turno" data-t="${t}">${hora(t)}</button>`).join("") : '<span class="sub">Sin turnos libres ese día (fuera de horario o agenda llena). Pruebe otra fecha.</span>';
      $$(".turno", cont).forEach((b) => (b.onclick = () => { $$(".turno", cont).forEach((x) => x.classList.remove("sel")); b.classList.add("sel"); turno = b.dataset.t; }));
      if (horaPre) { $$(".turno", cont).find((b) => b.dataset.t.includes("T" + horaPre))?.click(); horaPre = null; }
    } catch (e) { cont.innerHTML = `<span class="sub">${esc(e.message)}</span>`; }
  };
  const llenarMedicos = () => {
    const esp = $("#cEsp", m).value;
    $("#cMed", m).innerHTML = cat.medicos.filter((x) => x.activo && (!esp || String(x.id_especialidad) === esp)).map((x) => `<option value="${x.id_medico}" ${pre.medico == x.id_medico ? "selected" : ""}>${esc(nombreCompleto(x))} · ${esc(nombreEsp(x.id_especialidad))}</option>`).join("");
    cargarTurnos();
  };
  $("#cEsp", m).onchange = () => { pre.medico = null; llenarMedicos(); }; $("#cMed", m).onchange = cargarTurnos; $("#cFecha", m).onchange = cargarTurnos;
  llenarMedicos();
  $("#agendar", m).onclick = async () => {
    const pac = $("#cPac", m).value;
    if (!pac) return toast("Seleccione un paciente", "error");
    if (!turno) return toast("Seleccione un turno disponible", "error");
    try {
      const c = await api("/citas", { method: "POST", body: { id_paciente: Number(pac), id_medico: Number($("#cMed", m).value), fecha_hora: turno, duracion_min: Number($("#cDur", m).value), motivo: $("#cMotivo", m).value || null } });
      m.cerrar(); toast(`Cita #${c.id_cita} agendada para ${fechaHora(c.fecha_hora)}`, "ok", objetosBD("POST", "/citas")); recargar();
    } catch (e) { toast(e.message, "error", objetosBD("POST", "/citas")); }
  };
}

function imprimirComprobante(c, consulta) {
  const w = window.open("", "_blank", "width=720,height=900"); if (!w) return toast("El navegador bloqueó la ventana emergente", "info");
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Atención cita #${c.id_cita}</title><style>body{font:14px Segoe UI,Arial;margin:36px;color:#111}h1{margin:0;color:#2563eb}table{width:100%;border-collapse:collapse;margin:8px 0 18px}td,th{border:1px solid #ccc;padding:7px 10px;text-align:left}.k{color:#666;font-size:12px;text-transform:uppercase}hr{border:0;border-top:2px solid #2563eb;margin:12px 0 20px}</style>
    <h1>Trazamed · Comprobante de atención</h1><div>Clínica · Cita #${c.id_cita} · ${fechaHora(c.fecha_hora)}</div><hr>
    <table><tr><td><div class="k">Paciente</div>${esc(c.paciente)} (${c.edad_paciente} años)<br>${esc(c.documento_paciente)}</td><td><div class="k">Médico</div>${esc(c.medico)}<br>${esc(c.especialidad)}</td></tr>
    <tr><td><div class="k">Valor consulta</div>${dinero(c.valor_pagado ?? c.valor_consulta)}</td><td><div class="k">Método de pago</div>${esc(c.metodo_pago || "—")}</td></tr></table>
    ${consulta ? `<div class="k">Diagnóstico</div><p>${esc(consulta.consulta.diagnostico)}</p>${consulta.consulta.observaciones ? `<div class="k">Observaciones</div><p>${esc(consulta.consulta.observaciones)}</p>` : ""}
    <div class="k">Fórmula médica</div><table><tr><th>Medicamento</th><th>Cantidad</th><th>Indicaciones</th></tr>${consulta.formula.map((f) => `<tr><td>${esc(f.nombre)} ${esc(f.presentacion || "")}</td><td>${f.cantidad}</td><td>${esc(f.indicaciones || "")}</td></tr>`).join("") || "<tr><td colspan=3>Sin medicamentos</td></tr>"}</table>` : ""}
    <script>onload=()=>print()<\/script>`);
  w.document.close();
}

async function verCita(id) {
  const [c, auditoria] = await Promise.all([api(`/citas/${id}`), api(`/citas/${id}/auditoria`)]);
  let consulta = null;
  if (c.estado === "ATENDIDA" && puede("ADMIN", "MEDICO")) consulta = await api(`/citas/${id}/consulta`).catch(() => null);
  const m = abrirModal({
    titulo: `Cita #${c.id_cita} ${badge(c.estado)}`, grande: true,
    cuerpo: `<div class="det-grid">
      <div><span>Paciente</span>${esc(c.paciente)} (${c.edad_paciente} años)</div><div><span>Documento</span>${esc(c.documento_paciente)}</div>
      <div><span>Médico</span>${esc(c.medico)}</div><div><span>Especialidad</span>${esc(c.especialidad)}</div>
      <div><span>Fecha</span>${fechaHora(c.fecha_hora)} (${c.duracion_min} min)</div><div><span>Motivo</span>${esc(c.motivo || "—")}</div>
      <div><span>Valor consulta</span>${dinero(c.valor_consulta)}</div><div><span>Pago</span>${c.valor_pagado != null ? `<b>${dinero(c.valor_pagado)}</b> · ${c.metodo_pago}<div class="sub">Consulta ${dinero(c.valor_consulta)} + medicamentos ${dinero(c.valor_medicamentos)}</div>` : "Pendiente"}</div></div>
      ${consulta ? `<div class="sec-tit">Consulta</div><div><b>Diagnóstico:</b> ${esc(consulta.consulta.diagnostico)}</div>${consulta.consulta.observaciones ? `<div><b>Observaciones:</b> ${esc(consulta.consulta.observaciones)}</div>` : ""}
        <div class="sec-tit">Fórmula médica</div>${consulta.formula.length ? `<table><thead><tr><th>Medicamento</th><th>Cant.</th><th>Indicaciones</th></tr></thead><tbody>${consulta.formula.map((f) => `<tr><td>${esc(f.nombre)} <span class="sub">${esc(f.presentacion || "")}</span></td><td>${f.cantidad}</td><td>${esc(f.indicaciones || "")}</td></tr>`).join("")}</tbody></table>` : '<div class="sub">Sin medicamentos</div>'}` : ""}
      <div class="sec-tit">Historial de cambios · ${OBJ("trg", "trg_auditoria_cita")}</div>
      <div class="linea">${auditoria.map((a) => `<div class="evento ${a.operacion}"><b>${fechaHora(a.fecha_evento)}</b> <span class="badge b-${a.operacion}">${a.operacion}</span>
        <div class="sub">${a.operacion === "INSERT" ? `Cita creada como ${ESTADOS[a.estado_nuevo]}` : a.estado_anterior !== a.estado_nuevo ? `Estado: ${ESTADOS[a.estado_anterior]} <span class="i fl">${ICONO.flecha}</span> ${ESTADOS[a.estado_nuevo] || "—"}` : `Fecha: ${fechaHora(a.fecha_anterior)} <span class="i fl">${ICONO.flecha}</span> ${fechaHora(a.fecha_nueva)}`} · operador: <b>${esc(a.usuario_app || "—")}</b> <span class="sub">(BD: ${esc(a.usuario_bd)})</span></div></div>`).join("")}</div>`,
    pie: `${c.estado === "ATENDIDA" ? `<button class="btn btn-sec" id="imp">${ICONO.print} Imprimir comprobante</button>` : ""}${puedeAtender(c) ? `<button class="btn btn-ok" id="at">${ICONO.ok} Atender</button>` : ""}<button class="btn btn-sec" data-cerrar>Cerrar</button>`,
  });
  $("#imp", m) && ($("#imp", m).onclick = () => imprimirComprobante(c, consulta));
  $("#at", m) && ($("#at", m).onclick = () => { m.cerrar(); atenderCita(id); });
}

async function atenderCita(id) {
  const [c] = await Promise.all([api(`/citas/${id}`), cargarCatalogos()]);
  const opts = cat.medicamentos.map((x) => `<option value="${x.id_medicamento}" data-stock="${x.stock}">${esc(x.nombre)} (stock ${x.stock})</option>`).join("");
  const m = abrirModal({
    titulo: `Atender cita #${id}`, grande: true,
    cuerpo: `<div class="det-grid"><div><span>Paciente</span>${esc(c.paciente)} (${c.edad_paciente} años)</div><div><span>Médico</span>${esc(c.medico)} · ${esc(c.especialidad)}</div>
        <div><span>Fecha</span>${fechaHora(c.fecha_hora)}</div><div><span>Valor a cobrar</span><b>${dinero(c.valor_consulta)}</b></div></div>
      <div class="form-grid"><div class="campo ancho"><label>Diagnóstico *</label><input id="aDiag" placeholder="Ej: Migraña sin aura"></div>
        <div class="campo ancho"><label>Observaciones</label><textarea id="aObs"></textarea></div>
        <div class="campo"><label>Método de pago</label><select id="aPago"><option>EPS</option><option>EFECTIVO</option><option>TARJETA</option><option>TRANSFERENCIA</option></select></div></div>
      <div class="sec-tit">Fórmula médica</div><div id="lineas"></div>
      <button class="btn btn-sec btn-chico" id="agregar">${ICONO.mas} Agregar medicamento</button>
      <p class="nota">Al guardar, ${OBJ("sp", "sp_atender_cita")} registra consulta, fórmula, pago (consulta + medicamentos) y estado en <b>una sola transacción</b>; ${OBJ("trg", "trg_descontar_stock")} descuenta el inventario. Si falta stock, <b>no se guarda nada</b> (rollback).</p>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn btn-ok" id="guardar">${ICONO.ok} Registrar atención</button>`,
  });
  const agregar = () => {
    const d = document.createElement("div"); d.className = "linea-med";
    d.innerHTML = `<select>${opts}</select><input type="number" min="1" value="1" title="Cantidad"><input placeholder="Indicaciones (ej: 1 cada 8 h)"><button class="btn btn-sec btn-chico" title="Quitar" type="button">${ICONO.x}</button><div class="stock-aviso oculto"></div>`;
    const av = $(".stock-aviso", d), chk = () => { const s = Number($("select", d).selectedOptions[0].dataset.stock), q = Number($("input", d).value); av.classList.toggle("oculto", q <= s); av.textContent = `Solo hay ${s} en stock: la transacción se revertirá.`; };
    $("select", d).onchange = chk; $("input", d).oninput = chk; $("button", d).onclick = () => d.remove();
    $("#lineas", m).appendChild(d);
  };
  $("#agregar", m).onclick = agregar;
  $("#guardar", m).onclick = async () => {
    const diag = $("#aDiag", m).value.trim(); if (!diag) return toast("Escriba el diagnóstico", "error");
    const medicamentos = $$(".linea-med", m).map((l) => { const [s, cant, ind] = $$("select, input", l); return { id_medicamento: Number(s.value), cantidad: Number(cant.value), indicaciones: ind.value || null }; });
    try {
      const r = await api(`/citas/${id}/atender`, { method: "POST", body: { diagnostico: diag, observaciones: $("#aObs", m).value || null, metodo_pago: $("#aPago", m).value, medicamentos } });
      m.cerrar(); toast(`Cita #${id} atendida. Pago de ${dinero(r.cita.valor_pagado)} (consulta ${dinero(c.valor_consulta)} + medicamentos ${dinero(r.cita.valor_medicamentos)}).`, "ok", objetosBD("POST", `/citas/${id}/atender`)); recargar();
    } catch (e) { toast(e.message + " · ninguna operación quedó guardada (ROLLBACK).", "error", objetosBD("POST", `/citas/${id}/atender`)); }
  };
}
async function cambiarEstado(id, accion) {
  const txt = accion === "cancelar" ? "cancelar" : "marcar como inasistencia";
  if (!(await confirmar(`¿Desea ${txt} la cita #${id}?`, accion === "cancelar" ? "Cancelar cita" : "Marcar inasistencia"))) return;
  try { await api(`/citas/${id}/${accion}`, { method: "POST" }); toast(accion === "cancelar" ? `Cita #${id} cancelada` : `Inasistencia registrada en la cita #${id}`, "ok", objetosBD("POST", `/citas/${id}/${accion}`)); recargar(); }
  catch (e) { toast(e.message, "error"); }
}

// =====================================================================
// PACIENTES
// =====================================================================
const CAMPOS_PACIENTE = [
  { n: "tipo_documento", l: "Tipo de documento", tipo: "select", req: true, def: "CC", opciones: [["CC", "Cédula de ciudadanía"], ["TI", "Tarjeta de identidad"], ["CE", "Cédula de extranjería"], ["PA", "Pasaporte"], ["RC", "Registro civil"]] },
  { n: "documento", l: "Número de documento", req: true }, { n: "nombres", l: "Nombres", req: true }, { n: "apellidos", l: "Apellidos", req: true },
  { n: "fecha_nacimiento", l: "Fecha de nacimiento", tipo: "date", req: true },
  { n: "sexo", l: "Sexo", tipo: "select", opciones: [["F", "Femenino"], ["M", "Masculino"], ["O", "Otro"]] },
  { n: "telefono", l: "Teléfono", tipo: "tel" }, { n: "email", l: "Correo electrónico", tipo: "email" }, { n: "direccion", l: "Dirección", ancho: true },
];
const edadDe = (fn) => { const h = new Date(), n = new Date(fn + "T00:00"); let e = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) e--; return e; };
vistas.pacientes = async (el) => {
  const pacientes = await api("/pacientes?limit=500"); let orden = "nombre";
  el.innerHTML = cabecera("Pacientes", `${pacientes.length} pacientes registrados`,
    `<button class="btn btn-sec" id="csv">${ICONO.desc} CSV</button><button class="btn" data-a="nuevo-paciente">${ICONO.mas} Nuevo paciente</button>`) + `
    <div class="card"><div class="filtros"><div class="campo" style="flex:1"><label>Buscar</label><input id="buscar" placeholder="Nombre, documento, correo…" autofocus></div>
      <div class="campo"><label>Ordenar por</label><select id="orden"><option value="nombre">Nombre</option><option value="edad">Edad (mayor primero)</option><option value="reciente">Registro reciente</option></select></div></div>
      <div class="tabla-wrap" id="tabla"></div></div>`;
  let lista = pacientes;
  const pintar = () => {
    const q = $("#buscar").value.toLowerCase();
    lista = pacientes.filter((p) => (nombreCompleto(p) + " " + p.documento + " " + (p.email || "")).toLowerCase().includes(q));
    lista.sort((a, b) => orden === "edad" ? edadDe(b.fecha_nacimiento) - edadDe(a.fecha_nacimiento) : orden === "reciente" ? b.id_paciente - a.id_paciente : nombreCompleto(a).localeCompare(nombreCompleto(b)));
    $("#tabla").innerHTML = lista.length ? `<table><thead><tr><th>Paciente</th><th>Documento</th><th>Edad</th><th>Teléfono</th><th>Correo</th><th>Acciones</th></tr></thead><tbody>${lista.map((p) => `<tr>
      <td><div class="fila-av">${avatar(nombreCompleto(p), p.id_paciente, "sm")}<div>${esc(nombreCompleto(p))}<div class="sub">${esc(p.direccion || "")}</div></div></div></td>
      <td>${p.tipo_documento} ${esc(p.documento)}</td><td>${edadDe(p.fecha_nacimiento)} años</td><td>${esc(p.telefono || "—")}</td><td>${esc(p.email || "—")}</td>
      <td><div class="acciones"><button class="btn btn-sec btn-chico" data-a="historial" data-id="${p.id_paciente}">Historial</button><button class="btn btn-sec btn-chico" data-a="agendar-a" data-id="${p.id_paciente}">Agendar</button>
        <button class="btn btn-sec btn-chico" data-a="editar-paciente" data-id="${p.id_paciente}">Editar</button><button class="btn btn-texto btn-chico" style="color:var(--err)" data-a="eliminar" data-rec="pacientes" data-id="${p.id_paciente}" data-nom="${esc(nombreCompleto(p))}">Eliminar</button></div></td></tr>`).join("")}</tbody></table>` : vacio("Sin resultados", "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4");
  };
  pintar(); $("#buscar").oninput = pintar; $("#orden").onchange = (e) => { orden = e.target.value; pintar(); };
  $("#csv").onclick = () => descargarCSV("pacientes", lista.map((p) => ({ tipo_documento: p.tipo_documento, documento: p.documento, nombres: p.nombres, apellidos: p.apellidos, edad: edadDe(p.fecha_nacimiento), telefono: p.telefono, email: p.email })));
};
async function editarPaciente(id) {
  const p = await api(`/pacientes/${id}`);
  formulario({ titulo: "Editar paciente", campos: CAMPOS_PACIENTE, valores: p, guardar: async (d) => { await api(`/pacientes/${id}`, { method: "PUT", body: d }); toast("Paciente actualizado"); recargar(); } });
}
async function historialPaciente(id) {
  const [p, h, e] = await Promise.all([api(`/pacientes/${id}`), api(`/pacientes/${id}/historial`), api(`/pacientes/${id}/edad`)]);
  const gastado = h.reduce((s, c) => s + Number(c.valor_pagado || 0), 0);
  abrirModal({ titulo: `Historial de ${esc(nombreCompleto(p))}`, grande: true,
    cuerpo: `<div class="det-grid"><div><span>Documento</span>${p.tipo_documento} ${esc(p.documento)}</div><div><span>Edad ${OBJ("fn", "fn_edad_paciente")}</span>${e.edad} años</div>
      <div><span>Teléfono</span>${esc(p.telefono || "—")}</div><div><span>Correo</span>${esc(p.email || "—")}</div><div><span>Citas</span>${h.length}</div><div><span>Total pagado</span>${dinero(gastado)}</div></div>
      ${h.length ? `<table><thead><tr><th>Fecha</th><th>Médico</th><th>Motivo</th><th>Estado</th><th></th></tr></thead><tbody>${h.map((c) => `<tr><td>${fechaHora(c.fecha_hora)}</td><td>${esc(c.medico)}<div class="sub">${esc(c.especialidad)}</div></td><td>${esc(c.motivo || "—")}</td><td>${badge(c.estado)}</td><td><button class="btn btn-texto btn-chico" data-a="ver-cita" data-id="${c.id_cita}">Ver</button></td></tr>`).join("")}</tbody></table>` : vacio("El paciente no tiene citas")}` });
}
async function eliminar(recurso, id, nombre) {
  if (!(await confirmar(`¿Eliminar <b>${esc(nombre)}</b>? Esta acción no se puede deshacer.`, "Eliminar"))) return;
  try { await api(`/${recurso}/${id}`, { method: "DELETE" }); toast(`${nombre} eliminado`); recargar(); }
  catch (e) { toast(e.status === 409 ? "No se puede eliminar: tiene registros asociados (citas, médicos o fórmulas). La BD protege la integridad referencial." : e.message, "error"); }
}

// =====================================================================
// MÉDICOS
// =====================================================================
const camposMedico = () => [
  { n: "nombres", l: "Nombres", req: true }, { n: "apellidos", l: "Apellidos", req: true }, { n: "documento", l: "Documento", req: true },
  { n: "registro_medico", l: "Registro médico", req: true }, { n: "email", l: "Correo", tipo: "email", req: true }, { n: "telefono", l: "Teléfono" },
  { n: "id_especialidad", l: "Especialidad", tipo: "select", req: true, entero: true, opciones: cat.especialidades.map((e) => [e.id_especialidad, e.nombre]) },
  { n: "activo", l: "Estado", tipo: "checkbox", texto: "Activo (puede recibir citas)" },
];
vistas.medicos = async (el) => {
  const [resumen] = await Promise.all([api("/reportes/medicos"), cargarCatalogos()]);
  const st = Object.fromEntries(resumen.map((r) => [r.id_medico, r]));
  el.innerHTML = cabecera("Médicos", `${cat.medicos.length} profesionales · ${cat.medicos.filter((m) => m.activo).length} activos`,
    `<button class="btn" data-a="nuevo-medico">${ICONO.mas} Nuevo médico</button>`) + `<div class="grid g-cards">${cat.medicos.map((m) => {
    const s = st[m.id_medico] || {}, tot = (s.atendidas || 0) + (s.inasistencias || 0), asis = tot ? Math.round((100 * s.atendidas) / tot) : 100;
    return `<div class="card med-card ${m.activo ? "" : "inactivo"}"><div class="med-top">${avatar(nombreCompleto(m), m.id_especialidad)}<div><div class="med-nom">${esc(nombreCompleto(m))}</div>
      <div class="sub">${esc(nombreEsp(m.id_especialidad))} · ${esc(m.registro_medico)}${m.activo ? "" : " · INACTIVO"}</div></div></div>
      <div class="med-stats"><div><b>${s.programadas ?? 0}</b><span>Programadas</span></div><div><b>${s.atendidas ?? 0}</b><span>Atendidas</span></div><div><b>${asis}%</b><span>Asistencia</span></div></div>
      <div class="barra ${asis < 80 ? "roja" : "verde"}" style="margin-bottom:14px"><div data-w="${asis}"></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="sub">Facturado <b style="color:var(--txt)">${dinero(s.total_facturado)}</b></span>
        <div class="acciones"><button class="btn btn-sec btn-chico" data-a="agenda-medico" data-id="${m.id_medico}">Agenda</button><button class="btn btn-sec btn-chico" data-a="editar-medico" data-id="${m.id_medico}">Editar</button></div></div></div>`;
  }).join("")}</div>`;
};
async function editarMedico(id) {
  const m = await api(`/medicos/${id}`);
  formulario({ titulo: "Editar médico", campos: camposMedico(), valores: m, guardar: async (d) => { await api(`/medicos/${id}`, { method: "PUT", body: d }); toast("Médico actualizado"); recargar(); } });
}
async function detalleMedico(id) {
  const [m, horarios, agenda] = await Promise.all([api(`/medicos/${id}`), api(`/medicos/${id}/horarios`), api(`/medicos/${id}/agenda`)]);
  const porDia = {}; horarios.forEach((h) => (porDia[h.dia_semana] ??= []).push(`${h.hora_inicio.slice(0, 5)}–${h.hora_fin.slice(0, 5)}`));
  const hoy = new Date(), md = abrirModal({ titulo: `${esc(nombreCompleto(m))} · ${esc(nombreEsp(m.id_especialidad))}`, grande: true,
    cuerpo: `<div class="sec-tit" style="margin-top:0">Horario semanal</div><div class="det-grid">${Object.entries(porDia).map(([d, f]) => `<div><span>${DIAS[d]}</span>${f.join(" · ")}</div>`).join("") || "Sin horario"}</div>
      <div class="sec-tit">Facturación ${OBJ("fn", "fn_total_facturado")}</div>
      <div class="filtros" style="margin-bottom:0"><div class="campo"><label>Desde</label><input type="date" id="fd" value="${hoy.getFullYear()}-01-01"></div><div class="campo"><label>Hasta</label><input type="date" id="fh" value="${iso(hoy)}"></div>
        <button class="btn btn-sec" id="calc">Calcular</button><div class="kpi-val" id="total"></div></div>
      <div class="sec-tit">Agenda (${agenda.length} citas)</div>${agenda.length ? `<table><thead><tr><th>Fecha</th><th>Paciente</th><th>Motivo</th><th>Estado</th></tr></thead><tbody>${agenda.map((c) => `<tr><td>${fechaHora(c.fecha_hora)}</td><td>${esc(c.paciente)}</td><td>${esc(c.motivo || "—")}</td><td>${badge(c.estado)}</td></tr>`).join("")}</tbody></table>` : vacio("Sin citas")}` });
  const calc = async () => { const r = await api(`/medicos/${id}/facturado?desde=${$("#fd", md).value}&hasta=${$("#fh", md).value}`); $("#total", md).textContent = dinero(r.total); };
  $("#calc", md).onclick = calc; calc();
}

// =====================================================================
// FARMACIA
// =====================================================================
const CAMPOS_MED = [
  { n: "nombre", l: "Nombre y concentración", req: true, ancho: true }, { n: "presentacion", l: "Presentación" },
  { n: "precio_unitario", l: "Precio unitario", tipo: "number", req: true }, { n: "stock", l: "Stock actual", tipo: "number", req: true },
  { n: "stock_minimo", l: "Stock mínimo", tipo: "number", req: true, def: 10 },
];
let soloBajo = false;
vistas.inventario = async (el) => {
  const [inv, todos] = await Promise.all([api(`/reportes/inventario?solo_bajo=${soloBajo}`), api("/medicamentos?limit=500")]);
  const precio = Object.fromEntries(todos.map((x) => [x.id_medicamento, Number(x.precio_unitario)]));
  const valor = todos.reduce((s, x) => s + x.stock * Number(x.precio_unitario), 0), bajos = inv.filter((i) => i.estado_stock === "BAJO").length;
  el.innerHTML = cabecera("Farmacia", "Inventario de medicamentos. El stock se descuenta solo al recetar (trigger).",
    `<button class="btn btn-sec" id="csv">${ICONO.desc} CSV</button><button class="btn" data-a="nuevo-med">${ICONO.mas} Nuevo medicamento</button>`) + `
    <div class="grid g-kpi">${kpi(ICONO.caja, "var(--pri)", todos.length, "Medicamentos")}${kpi(ICONO.plata, "var(--ok)", valor, "Valor del inventario", "", "dinero")}${kpi(ICONO.alerta, bajos ? "var(--warn)" : "var(--ok)", soloBajo ? inv.length : todos.filter((x) => x.stock <= x.stock_minimo).length, "En stock bajo")}</div>
    <div class="card"><div class="card-cab"><div class="tabs"><button class="${soloBajo ? "" : "activo"}" id="tTodos">Todos</button><button class="${soloBajo ? "activo" : ""}" id="tBajo">Stock bajo</button></div></div>
      <div class="tabla-wrap">${inv.length ? `<table><thead><tr><th>Medicamento</th><th>Stock</th><th>Mínimo</th><th>Nivel</th><th>Precio</th><th>Recetadas</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${inv.map((i) => `<tr>
        <td><b>${esc(i.nombre)}</b><div class="sub">${esc(i.presentacion || "")}</div></td><td><b>${i.stock}</b></td><td>${i.stock_minimo}</td>
        <td style="min-width:130px"><div class="barra ${i.estado_stock === "BAJO" ? "roja" : "verde"}"><div data-w="${Math.min(100, (100 * i.stock) / Math.max(1, i.stock_minimo * 4))}"></div></div></td>
        <td>${dinero(precio[i.id_medicamento])}</td><td>${i.unidades_recetadas}</td><td><span class="badge b-${i.estado_stock}">${i.estado_stock === "BAJO" ? "Bajo" : "OK"}</span></td>
        <td><div class="acciones"><button class="btn btn-ok btn-chico" data-a="reabastecer" data-id="${i.id_medicamento}" data-nom="${esc(i.nombre)}">+ Reabastecer</button><button class="btn btn-sec btn-chico" data-a="editar-med" data-id="${i.id_medicamento}">Editar</button>
        <button class="btn btn-texto btn-chico" style="color:var(--err)" data-a="eliminar" data-rec="medicamentos" data-id="${i.id_medicamento}" data-nom="${esc(i.nombre)}">Eliminar</button></div></td></tr>`).join("")}</tbody></table>` : vacio("Ningún medicamento con stock bajo")}</div></div>`;
  $("#tTodos").onclick = () => { soloBajo = false; recargar(); }; $("#tBajo").onclick = () => { soloBajo = true; recargar(); };
  $("#csv").onclick = () => descargarCSV("inventario", inv);
};
async function reabastecer(id, nombre) {
  const m = abrirModal({ titulo: `Reabastecer · ${esc(nombre)}`, cuerpo: `<div class="campo"><label>Unidades a agregar</label><input type="number" id="cant" min="1" value="50"></div>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn btn-ok" id="ok">Agregar al stock</button>` });
  $("#ok", m).onclick = async () => {
    const cant = Number($("#cant", m).value); if (!(cant > 0)) return toast("Ingrese una cantidad válida", "error");
    try { const x = await api(`/medicamentos/${id}`); await api(`/medicamentos/${id}`, { method: "PATCH", body: { stock: x.stock + cant } }); m.cerrar(); toast(`${cant} unidades agregadas a ${nombre}`); recargar(); } catch (e) { toast(e.message, "error"); }
  };
}
async function editarMedicamento(id) {
  const m = await api(`/medicamentos/${id}`);
  formulario({ titulo: "Editar medicamento", campos: CAMPOS_MED, valores: m, guardar: async (d) => { await api(`/medicamentos/${id}`, { method: "PUT", body: d }); toast("Medicamento actualizado"); recargar(); } });
}

// =====================================================================
// REPORTES
// =====================================================================
vistas.reportes = async (el) => {
  const [resumen, auditoria, serie] = await Promise.all([api("/reportes/medicos"), api("/reportes/auditoria?limit=60"), api("/reportes/serie-diaria?atras=29&adelante=0")]);
  const tot = (k) => resumen.reduce((s, r) => s + Number(r[k]), 0);
  const lineaFact = (() => { // área de facturación diaria
    const W = 760, H = 190, ml = 40, mb = 22, mt = 10, max = Math.max(1, ...serie.map((s) => Number(s.facturado))), n = serie.length;
    const pts = serie.map((s, i) => [ml + (i * (W - ml)) / (n - 1), H - mb - (Number(s.facturado) / max) * (H - mb - mt)]);
    const ruta = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pri)" stop-opacity=".35"/><stop offset="1" stop-color="var(--pri)" stop-opacity="0"/></linearGradient></defs>
      ${[0, 1, 2, 3].map((i) => { const y = H - mb - (i / 3) * (H - mb - mt); return `<line class="eje" x1="${ml}" x2="${W}" y1="${y}" y2="${y}" stroke-dasharray="3 4"/><text x="${ml - 6}" y="${y + 3}" text-anchor="end">${dineroC((max * i) / 3)}</text>`; }).join("")}
      <path d="${ruta} L${W} ${H - mb} L${ml} ${H - mb}Z" fill="url(#gr)"/><path d="${ruta}" fill="none" stroke="var(--pri)" stroke-width="2.5" stroke-linejoin="round"/>
      ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--pri)" class="col" data-tip="<b>${fecha(serie[i].dia + "T00:00")}</b><br>Facturado: ${dinero(serie[i].facturado)}<br>${serie[i].atendidas} atendidas"/>`).join("")}
      ${serie.map((s, i) => (i % 4 === 0 ? `<text x="${pts[i][0]}" y="${H - 6}" text-anchor="middle">${Number(s.dia.slice(8))} ${MESES[Number(s.dia.slice(5, 7)) - 1]}</text>` : "")).join("")}</svg>`;
  })();
  el.innerHTML = cabecera("Reportes", `Indicadores de ${OBJ("vw", "vw_resumen_medico")} y de la auditoría automática ${OBJ("trg", "trg_auditoria_cita")}`,
    `<button class="btn btn-sec" id="csvM">${ICONO.desc} Médicos CSV</button><button class="btn btn-sec" id="csvA">${ICONO.desc} Auditoría CSV</button><button class="btn btn-sec" onclick="print()">${ICONO.print} Imprimir</button>`) + `
    <div class="grid g-kpi">${kpi(ICONO.cal, "var(--pri)", tot("total_citas"), "Citas totales")}${kpi(ICONO.ok, "var(--ok)", tot("atendidas"), "Atendidas")}
      ${kpi(ICONO.alerta, "var(--err)", tot("inasistencias"), "Inasistencias")}${kpi(ICONO.plata, "var(--warn)", tot("total_facturado"), "Facturación total", "", "dinero")}</div>
    <div class="card" style="margin-bottom:18px"><h2>Facturación diaria · últimos 30 días</h2>${lineaFact}</div>
    <div class="card" style="margin-bottom:18px"><h2>Desempeño por médico</h2><div class="tabla-wrap"><table>
      <thead><tr><th>Médico</th><th>Total</th><th>Program.</th><th>Atend.</th><th>Cancel.</th><th>No asistió</th><th>% inasistencia</th><th>Facturado</th></tr></thead>
      <tbody>${resumen.map((r) => `<tr><td><b>${esc(r.medico)}</b><div class="sub">${esc(r.especialidad)}</div></td><td>${r.total_citas}</td><td>${r.programadas}</td><td>${r.atendidas}</td><td>${r.canceladas}</td><td>${r.inasistencias}</td>
        <td style="min-width:150px"><div style="display:flex;gap:8px;align-items:center"><div class="barra roja" style="flex:1"><div data-w="${r.pct_inasistencia || 0}"></div></div>${r.pct_inasistencia ?? 0}%</div></td><td><b>${dinero(r.total_facturado)}</b></td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><h2>Auditoría de citas</h2><div class="linea">${auditoria.slice(0, 25).map((a) => `<div class="evento ${a.operacion}"><b>${fechaHora(a.fecha_evento)}</b> · <a href="#" data-a="ver-cita" data-id="${a.id_cita}" style="color:var(--pri)">cita #${a.id_cita}</a> <span class="badge b-${a.operacion}">${a.operacion}</span>
      <div class="sub">${a.operacion === "INSERT" ? `Creada · ${ESTADOS[a.estado_nuevo]} · ${fechaHora(a.fecha_nueva)}` : `${ESTADOS[a.estado_anterior] || "—"} <span class="i fl">${ICONO.flecha}</span> ${ESTADOS[a.estado_nuevo] || "—"}`} · ${esc(a.usuario_app || a.usuario_bd)}</div></div>`).join("")}</div></div>`;
  $("#csvM").onclick = () => descargarCSV("resumen_medicos", resumen); $("#csvA").onclick = () => descargarCSV("auditoria_citas", auditoria);
};

// =====================================================================
// ESPECIALIDADES
// =====================================================================
const CAMPOS_ESP = [{ n: "nombre", l: "Nombre", req: true }, { n: "valor_consulta", l: "Valor de la consulta", tipo: "number", req: true }, { n: "descripcion", l: "Descripción", tipo: "textarea", ancho: true }];
vistas.especialidades = async (el) => {
  const [esp] = await Promise.all([api("/especialidades"), cargarCatalogos()]);
  el.innerHTML = cabecera("Especialidades", "El valor de la consulta depende de la especialidad (3FN)", `<button class="btn" data-a="nueva-esp">${ICONO.mas} Nueva especialidad</button>`) + `
    <div class="card"><div class="tabla-wrap"><table><thead><tr><th>Especialidad</th><th>Descripción</th><th>Médicos</th><th>Valor consulta</th><th>Acciones</th></tr></thead>
    <tbody>${esp.map((e) => `<tr><td><b>${esc(e.nombre)}</b></td><td>${esc(e.descripcion || "—")}</td><td>${cat.medicos.filter((m) => m.id_especialidad === e.id_especialidad).length}</td><td><b>${dinero(e.valor_consulta)}</b></td>
      <td><div class="acciones"><button class="btn btn-sec btn-chico" data-a="editar-esp" data-id="${e.id_especialidad}">Editar</button><button class="btn btn-texto btn-chico" style="color:var(--err)" data-a="eliminar" data-rec="especialidades" data-id="${e.id_especialidad}" data-nom="${esc(e.nombre)}">Eliminar</button></div></td></tr>`).join("")}</tbody></table></div></div>`;
};
async function editarEsp(id) {
  const e = await api(`/especialidades/${id}`);
  formulario({ titulo: "Editar especialidad", campos: CAMPOS_ESP, valores: e, guardar: async (d) => { await api(`/especialidades/${id}`, { method: "PUT", body: d }); toast("Especialidad actualizada"); recargar(); } });
}

// =====================================================================
// LABORATORIO BD  (demostraciones para la sustentación)
// =====================================================================
const L = { ok: (t) => `<span class="ok">[OK]</span> ${esc(t)}`, no: (t) => `<span class="no">[ERR]</span> ${esc(t)}`, dim: (t) => `<span class="dim">${esc(t)}</span>`, t: esc };
async function primerTurnoLibre() {
  await cargarCatalogos();
  for (let d = 1; d <= 10; d++) {
    const dia = iso(sumarDias(new Date(), d));
    for (const med of cat.medicos.filter((x) => x.activo)) {
      const r = await api(`/medicos/${med.id_medico}/turnos-libres?fecha=${dia}`);
      if (r.turnos.length > 1) return { med, turno: r.turnos[Math.floor(r.turnos.length / 2)] };
    }
  }
  throw new Error("No hay turnos libres en los próximos 10 días");
}
const LAB = [
  { id: "doble", t: "Doble reserva del mismo turno", d: "Dos pacientes piden el mismo médico a la misma hora. La BD rechaza la segunda reserva.", objs: ["sp_agendar_cita", "fn_medico_disponible", "ux_cita_medico_fecha"],
    run: async (out) => {
      const { med, turno } = await primerTurnoLibre(); const [a, b] = cat.pacientes;
      out(L.dim(`Médico: ${nombreCompleto(med)} · turno ${fechaHora(turno)}`));
      const c1 = await api("/citas", { method: "POST", body: { id_paciente: a.id_paciente, id_medico: med.id_medico, fecha_hora: turno, motivo: "Prueba de laboratorio" } });
      out(L.ok(`Paciente ${nombreCompleto(a)} agendado (cita #${c1.id_cita})`));
      try { await api("/citas", { method: "POST", body: { id_paciente: b.id_paciente, id_medico: med.id_medico, fecha_hora: turno, motivo: "Prueba de laboratorio" } }); out(L.no("¡La segunda cita se aceptó! (no debería)")); }
      catch (e) { out(L.ok(`Segunda reserva RECHAZADA por la BD -> ${e.message}`)); }
      await api(`/citas/${c1.id_cita}/cancelar`, { method: "POST" }); out(L.dim(`Limpieza: cita #${c1.id_cita} cancelada (queda en la auditoría)`));
    } },
  { id: "rollback", t: "Rollback por stock insuficiente", d: "Atiende una cita recetando más unidades de las disponibles. Nada se guarda: ni consulta, ni pago, ni descuento.", objs: ["sp_atender_cita", "trg_descontar_stock"],
    run: async (out) => {
      const prog = (await api("/citas?estado=PROGRAMADA")).find(puedeAtender); if (!prog) throw new Error("No hay citas de hoy por atender (reinicie los datos con docker compose down -v)");
      await cargarCatalogos(); const med = [...cat.medicamentos].sort((a, b) => a.stock - b.stock)[0], pedir = med.stock + 500;
      out(L.dim(`Cita #${prog.id_cita} (${prog.paciente}) · ${med.nombre} stock actual: ${med.stock} · se recetan ${pedir}`));
      try { await api(`/citas/${prog.id_cita}/atender`, { method: "POST", body: { diagnostico: "Prueba", metodo_pago: "EFECTIVO", medicamentos: [{ id_medicamento: med.id_medicamento, cantidad: pedir }] } }); out(L.no("Se atendió (no debería)")); }
      catch (e) { out(L.ok(`ROLLBACK -> ${e.message}`)); }
      const [m2, c2] = [await api(`/medicamentos/${med.id_medicamento}`), await api(`/citas/${prog.id_cita}`)];
      out(L.ok(`Stock después: ${m2.stock} (sin cambios)`)); out(L.ok(`Estado de la cita: ${c2.estado} · sin consulta ni pago (${c2.valor_pagado ?? "sin pago"})`));
    } },
  { id: "futura", t: "Atender una cita de otro día", d: "Intenta atender una cita programada para la semana próxima: sp_atender_cita lo impide.", objs: ["sp_atender_cita"],
    run: async (out) => {
      const f = (await api("/citas?estado=PROGRAMADA")).find((c) => !puedeAtender(c)); if (!f) throw new Error("No hay citas futuras para probar");
      out(L.dim(`Cita #${f.id_cita} (${f.paciente}) · ${fechaHora(f.fecha_hora)}`));
      try { await api(`/citas/${f.id_cita}/atender`, { method: "POST", body: { diagnostico: "Prueba", metodo_pago: "EFECTIVO", medicamentos: [] } }); out(L.no("Se atendió (no debería)")); }
      catch (e) { out(L.ok(`Rechazada -> ${e.message}`)); }
    } },
  { id: "pasado", t: "Cita en el pasado", d: "Intenta agendar una cita en una fecha que ya pasó.", objs: ["sp_agendar_cita", "trg_validar_cita"],
    run: async (out) => {
      await cargarCatalogos(); const med = cat.medicos.find((x) => x.activo), p = cat.pacientes[2], f = iso(sumarDias(new Date(), -3)) + "T10:00:00";
      out(L.dim(`Intento: ${nombreCompleto(p)} con ${nombreCompleto(med)} el ${fechaHora(f)}`));
      try { await api("/citas", { method: "POST", body: { id_paciente: p.id_paciente, id_medico: med.id_medico, fecha_hora: f } }); out(L.no("Se aceptó (no debería)")); } catch (e) { out(L.ok(`Rechazada -> ${e.message}`)); }
    } },
  { id: "fn", t: "Funciones SQL en vivo", d: "Invoca directamente las 3 funciones almacenadas a través de la API.", objs: ["fn_edad_paciente", "fn_medico_disponible", "fn_total_facturado"],
    run: async (out) => {
      await cargarCatalogos(); const p = cat.pacientes[0], med = cat.medicos[3], fh = iso(sumarDias(new Date(), 1)) + "T10:00:00", año = new Date().getFullYear();
      const e = await api(`/pacientes/${p.id_paciente}/edad`); out(`fn_edad_paciente(${p.id_paciente}) -> ${L.ok(e.edad + " años")}  ${L.dim("// " + nombreCompleto(p))}`);
      const d = await api(`/medicos/${med.id_medico}/disponibilidad?fecha_hora=${fh}`); out(`fn_medico_disponible(${med.id_medico}, '${fh}') -> ${d.disponible ? L.ok("TRUE") : L.no("FALSE")}`);
      const f = await api(`/medicos/${med.id_medico}/facturado?desde=${año}-01-01&hasta=${iso(new Date())}`); out(`fn_total_facturado(${med.id_medico}, ${año}-01-01, hoy) -> ${L.ok(dinero(f.total))}`);
    } },
  { id: "aud", t: "Auditoría automática", d: "Últimos eventos que el trigger trg_auditoria_cita escribió sin intervención de la API.", objs: ["trg_auditoria_cita", "auditoria_cita"],
    run: async (out) => { (await api("/reportes/auditoria?limit=8")).forEach((a) => out(`${L.dim(fechaHora(a.fecha_evento))} cita #${a.id_cita} ${a.operacion} ${a.estado_anterior ? ESTADOS[a.estado_anterior] + " -> " : ""}${ESTADOS[a.estado_nuevo] || ""}`)); } },
  { id: "salud", t: "Estado de la base de datos", d: "Consulta /health: versión de PostgreSQL y hora del servidor (zona America/Bogota).", objs: ["version()", "now()"],
    run: async (out) => { const h = await api("/health"); out(L.ok(h.postgres.split(",")[0])); out(L.dim(`Hora del servidor: ${h.hora_servidor}`)); } },
];
vistas.laboratorio = async (el) => {
  el.innerHTML = cabecera("Laboratorio de la base de datos", "Escenarios listos para la sustentación: reglas de negocio, transacciones y triggers funcionando en vivo",
    `<button class="btn btn-sec" id="abrirDock"><span class="i">${ICONO.bd}</span> Ver actividad de la BD</button>`) + `
    <div class="nota" style="margin:0 0 18px">Cada escenario ejecuta peticiones reales a la API. Los datos de prueba que crean se limpian solos; todo queda en la auditoría. Abra el panel <b>Actividad de la BD</b> para ver qué objeto de PostgreSQL atendió cada llamada.</div>
    <div class="grid g-cards" style="grid-template-columns:repeat(auto-fill,minmax(380px,1fr))">${LAB.map((s, i) => `<div class="card lab-card"><div style="display:flex;gap:12px;align-items:center"><div class="lab-num">${i + 1}</div><h2 style="margin:0">${s.t}</h2></div>
      <div class="sub">${s.d}</div><div>${s.objs.map((o) => OBJ(o.startsWith("fn_") ? "fn" : o.startsWith("sp_") ? "sp" : o.startsWith("trg_") ? "trg" : "tbl", o)).join("")}</div>
      <div><button class="btn btn-chico" data-a="lab" data-id="${s.id}">${ICONO.play} Ejecutar</button></div><div class="lab-out" id="out-${s.id}">${L.dim("Pulse Ejecutar…")}</div></div>`).join("")}</div>`;
  $("#abrirDock").onclick = () => $("#dock").classList.add("abierto");
};
async function correrLab(id, btn) {
  const s = LAB.find((x) => x.id === id), cont = $("#out-" + id); cont.innerHTML = ""; btn.disabled = true; $("#dock").classList.add("abierto");
  const out = (h) => { cont.insertAdjacentHTML("beforeend", h + "\n"); };
  try { await s.run(out); } catch (e) { out(L.no(e.message)); }
  btn.disabled = false;
}

// =====================================================================
// PALETA DE COMANDOS (Ctrl + K)
// =====================================================================
const COMANDOS = [
  ["Ir al Panel", "#inicio", "nav"], ["Ir a la Agenda", "#citas", "nav"], ["Ir a Pacientes", "#pacientes", "nav"], ["Ir a Médicos", "#medicos", "nav"],
  ["Ir a Farmacia", "#inventario", "nav"], ["Ir a Reportes", "#reportes", "nav"], ["Ir a Especialidades", "#especialidades", "nav"], ["Ir al Laboratorio BD", "#laboratorio", "nav"], ["Base de datos: esquema, ER y consola SQL", "#basedatos", "nav"],
  ["Agendar nueva cita", () => nuevaCita(), "acc"], ["Registrar nuevo paciente", () => acciones["nuevo-paciente"](), "acc"],
  ["Cambiar tema claro / oscuro", () => alternarTema(), "acc"], ["Ver actividad de la BD", () => $("#dock").classList.toggle("abierto"), "acc"],
];
function abrirPaleta() {
  if (!puede("ADMIN", "RECEPCION", "MEDICO")) return;
  if ($(".pal")) return;
  const fondo = document.createElement("div"); fondo.className = "modal-fondo";
  fondo.innerHTML = `<div class="pal" role="dialog" aria-label="Paleta de comandos"><input id="pq" placeholder="Busque un paciente, médico, cita o acción…" autocomplete="off"><div class="pal-res" id="pr"></div>
    <div class="pal-pie"><span><kbd><span class="i">${ICONO.arriba}</span></kbd> <kbd><span class="i">${ICONO.abajo}</span></kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> cerrar</span></div></div>`;
  $("#modales").appendChild(fondo);
  let items = [], sel = 0, t;
  const cerrar = () => { fondo.remove(); document.removeEventListener("keydown", teclas); };
  const pintar = () => {
    let ult = "", h = "";
    items.forEach((it, i) => { if (it.g !== ult) { h += `<div class="pal-gr">${it.g}</div>`; ult = it.g; } h += `<div class="pal-it ${i === sel ? "sel" : ""}" data-i="${i}">${it.ico}<span>${esc(it.t)}</span><span class="sub">${esc(it.s || "")}</span></div>`; });
    $("#pr", fondo).innerHTML = h || `<div class="vacio">Sin resultados</div>`;
    $$(".pal-it", fondo).forEach((e) => { e.onclick = () => ejecutar(items[e.dataset.i]); e.onmousemove = () => { sel = Number(e.dataset.i); $$(".pal-it", fondo).forEach((x) => x.classList.toggle("sel", x === e)); }; });
    $(".pal-it.sel", fondo)?.scrollIntoView({ block: "nearest" });
  };
  const ejecutar = (it) => { cerrar(); if (typeof it.f === "string") location.hash = it.f; else it.f(); };
  const buscarCmd = (q) => COMANDOS.filter(([t]) => !q || t.toLowerCase().includes(q.toLowerCase())).map(([t, f, k]) => ({ g: k === "nav" ? "Ir a" : "Acciones", t, f, ico: `<span class="i">${k === "nav" ? ICONO.flecha : ICONO.rayo}</span>` }));
  const actualizar = async () => {
    const q = $("#pq", fondo).value.trim(); items = buscarCmd(q); sel = 0; pintar();
    if (q.length >= 2) {
      try {
        const r = await api("/buscar?q=" + encodeURIComponent(q)); if ($("#pq", fondo)?.value.trim() !== q) return;
        const vivos = [
          ...r.pacientes.map((p) => ({ g: "Pacientes", t: p.nombre, s: p.doc, ico: `<span class="i">${ICONO.user}</span>`, f: () => historialPaciente(p.id_paciente) })),
          ...r.medicos.map((m) => ({ g: "Médicos", t: m.nombre, s: m.especialidad, ico: `<span class="i">${ICONO.medico}</span>`, f: () => detalleMedico(m.id_medico) })),
          ...r.citas.map((c) => ({ g: "Citas", t: `#${c.id_cita} · ${c.paciente}`, s: `${fechaHora(c.fecha_hora)} · ${ESTADOS[c.estado]}`, ico: `<span class="i">${ICONO.cal}</span>`, f: () => verCita(c.id_cita) }))];
        items = [...vivos, ...items]; pintar();
      } catch { /* ignorar */ }
    }
  };
  const teclas = (e) => {
    if (e.key === "Escape") cerrar();
    else if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); pintar(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); pintar(); }
    else if (e.key === "Enter" && items[sel]) { e.preventDefault(); ejecutar(items[sel]); }
  };
  document.addEventListener("keydown", teclas);
  fondo.addEventListener("mousedown", (e) => { if (e.target === fondo) cerrar(); });
  $("#pq", fondo).oninput = () => { clearTimeout(t); t = setTimeout(actualizar, 160); };
  $("#pq", fondo).focus(); actualizar();
}

// =====================================================================
// ACCIONES (delegación de eventos: sin onclick inline)
// =====================================================================
const acciones = {
  "nueva-cita": () => !puede("ADMIN", "RECEPCION") ? null : (location.hash === "#citas" ? nuevaCita() : (location.hash = "#citas", setTimeout(nuevaCita, 350))),
  "nueva-cita-slot": (d) => nuevaCita({ medico: ec.calMedico, fecha: d.fecha, hora: d.hora }),
  "agendar-a": (d) => nuevaCita({ paciente: d.id }),
  "ver-cita": (d) => verCita(d.id), atender: (d) => atenderCita(d.id), cancelar: (d) => cambiarEstado(d.id, "cancelar"), inasistencia: (d) => cambiarEstado(d.id, "inasistencia"),
  historial: (d) => historialPaciente(d.id), "editar-paciente": (d) => editarPaciente(d.id),
  "nuevo-paciente": () => formulario({ titulo: "Nuevo paciente", campos: CAMPOS_PACIENTE, guardar: async (v) => { const p = await api("/pacientes", { method: "POST", body: v }); toast(`Paciente ${p.nombres} registrado`); recargar(); } }),
  "nuevo-medico": async () => { await cargarCatalogos(); formulario({ titulo: "Nuevo médico", campos: camposMedico(), guardar: async (v) => {
      await api("/medicos/con-horario", { method: "POST", body: v });
      toast("Médico registrado con horario L–V 8–12 y 14–18 (una sola transacción)", "ok", OBJ("sp", "sp_registrar_medico")); recargar(); } }); },
  "editar-medico": (d) => editarMedico(d.id), "agenda-medico": (d) => detalleMedico(d.id),
  "nuevo-med": () => formulario({ titulo: "Nuevo medicamento", campos: CAMPOS_MED, guardar: async (v) => { await api("/medicamentos", { method: "POST", body: v }); toast("Medicamento agregado"); recargar(); } }),
  "editar-med": (d) => editarMedicamento(d.id), reabastecer: (d) => reabastecer(d.id, d.nom),
  "nueva-esp": () => formulario({ titulo: "Nueva especialidad", campos: CAMPOS_ESP, guardar: async (v) => { await api("/especialidades", { method: "POST", body: v }); toast("Especialidad creada"); recargar(); } }),
  "editar-esp": (d) => editarEsp(d.id), eliminar: (d) => eliminar(d.rec, d.id, d.nom),
  "csv-citas": async () => descargarCSV("citas", await api("/citas")),
  "csv-citas-vista": () => descargarCSV("citas_filtradas", ultimasCitas.length ? ultimasCitas : []),
  lab: (d, el) => correrLab(d.id, el), salir: () => salir(), "menu-usuario": () => $(".usuario").classList.toggle("abierto"),
};
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  e.preventDefault(); const fn = acciones[el.dataset.a]; if (fn) fn(el.dataset, el);
});

// =====================================================================
// BASE DE DATOS: esquema, diagrama ER, objetos programados y consola SQL (solo lectura)
// =====================================================================
const BDX = { tab: "esquema", esq: null, sql: "SELECT * FROM vw_resumen_medico;", res: null, err: null, corriendo: false, foco: null };
const EJEMPLOS = [
  ["Citas por estado", "SELECT estado, COUNT(*) AS total\nFROM cita\nGROUP BY estado\nORDER BY total DESC;"],
  ["Facturación por especialidad", "SELECT e.nombre AS especialidad, COUNT(p.id_pago) AS pagos, SUM(p.valor) AS total\nFROM pago p\nJOIN cita c USING (id_cita)\nJOIN medico m USING (id_medico)\nJOIN especialidad e USING (id_especialidad)\nGROUP BY e.nombre\nORDER BY total DESC;"],
  ["Pacientes con más citas", "SELECT p.nombres || ' ' || p.apellidos AS paciente, COUNT(*) AS citas\nFROM cita c\nJOIN paciente p USING (id_paciente)\nGROUP BY 1\nORDER BY citas DESC\nLIMIT 10;"],
  ["Medicamentos con stock bajo", "SELECT nombre, stock, stock_minimo\nFROM medicamento\nWHERE stock <= stock_minimo\nORDER BY stock;"],
  ["Resumen por médico (vista)", "SELECT * FROM vw_resumen_medico;"],
  ["Agenda detallada (vista)", "SELECT * FROM vw_agenda_detallada\nORDER BY fecha_hora DESC\nLIMIT 50;"],
  ["Última auditoría (trigger)", "SELECT * FROM auditoria_cita\nORDER BY fecha_evento DESC\nLIMIT 20;"],
  ["Plan de ejecución (EXPLAIN)", "EXPLAIN\nSELECT * FROM cita WHERE id_medico = 1 AND estado = 'PROGRAMADA';"],
  ["Funciones y procedimientos", "SELECT proname AS nombre, pg_get_function_arguments(oid) AS argumentos\nFROM pg_proc\nWHERE pronamespace = 'public'::regnamespace\nORDER BY proname;"],
  ["Tamaño de las tablas", "SELECT relname AS tabla, pg_size_pretty(pg_total_relation_size(oid)) AS tamano\nFROM pg_class\nWHERE relnamespace = 'public'::regnamespace AND relkind = 'r'\nORDER BY pg_total_relation_size(oid) DESC;"],
];
const bytesH = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";

vistas.basedatos = async (el) => {
  const esq = BDX.esq = await api("/bd/esquema");
  const nFk = esq.tablas.reduce((n, t) => n + t.columnas.filter((c) => c.fk).length, 0);
  el.innerHTML = cabecera("Base de datos", `${esc(esq.base)} · ${esc(esq.version.replace(/\s*\(.*$/, "").replace(/ on .*/, ""))} · ${esc(esq.tamano)}`, `<button class="btn btn-sec" id="bdActualizar"><span class="i">${ICONO.bd}</span> Actualizar</button>`) + `
    <div class="mini-stats"><div><span>Tablas</span><b>${esq.tablas.length}</b><small>${nFk} llaves foráneas</small></div><div><span>Vistas</span><b>${esq.vistas.length}</b></div>
      <div><span>Funciones y procedimientos</span><b>${esq.rutinas.length}</b></div><div><span>Triggers</span><b>${esq.triggers.length}</b></div></div>
    <div class="tabs bd-tabs" id="bdTabs">${[["esquema", "Esquema"], ["er", "Diagrama ER"], ["objetos", "Vistas, funciones y triggers"], ["consola", "Consola SQL"]].map(([k, l]) => `<button data-t="${k}">${l}</button>`).join("")}</div>
    <div id="bdCuerpo"></div>`;
  $("#bdTabs").onclick = (e) => { const b = e.target.closest("button[data-t]"); if (b) bdTab(b.dataset.t); };
  $("#bdActualizar").onclick = recargar;
  bdTab(BDX.tab);
};

function bdTab(t) {
  BDX.tab = t;
  $$("#bdTabs button").forEach((b) => b.classList.toggle("activo", b.dataset.t === t));
  ({ esquema: bdEsquema, er: bdER, objetos: bdObjetos, consola: bdConsola })[t]($("#bdCuerpo"));
}

function bdEsquema(el) {
  const marcas = (c) => (c.pk ? '<span class="bd-k pk">PK</span>' : "") + (c.fk ? '<span class="bd-k fk">FK</span>' : "") + (c.uk ? '<span class="bd-k uk">UK</span>' : "") + (c.obligatorio && !c.pk ? '<span class="bd-k nn">NOT NULL</span>' : "");
  el.innerHTML = `<div class="bd-grid">${BDX.esq.tablas.map((t) => `<div class="card bd-tabla" id="t-${esc(t.nombre)}">
    <h3><span class="i">${ICONO.bd}</span>${esc(t.nombre)} <span class="chip tbl">${t.filas} filas</span></h3><div class="sub">${bytesH(t.bytes)} en disco · ${t.columnas.length} columnas</div>
    <table class="bd-cols"><tbody>${t.columnas.map((c) => `<tr><td>${esc(c.nombre)}</td><td>${marcas(c)}<span class="tp">${esc(c.tipo)}</span>
      ${c.fk ? `<div class="df">→ ${esc(c.fk.tabla)}.${esc(c.fk.columna)} · al borrar: ${esc(c.fk.al_borrar)}</div>` : ""}${c.defecto ? `<div class="df">por defecto: ${esc(c.defecto)}</div>` : ""}</td></tr>`).join("")}</tbody></table>
    <details class="bd-det"><summary>Restricciones (${t.restricciones.length})</summary><ul>${t.restricciones.map((r) => `<li><b>${esc(r.tipo)}</b> <code>${esc(r.nombre)}</code><br><code>${esc(r.def)}</code></li>`).join("")}</ul></details>
    <details class="bd-det"><summary>Índices (${t.indices.length})</summary><ul>${t.indices.map((i) => `<li><code>${esc(i.def)}</code></li>`).join("") || "<li>Ninguno</li>"}</ul></details>
    <div style="margin-top:12px">${t.nombre === "usuario" ? '<span class="sub">Contiene credenciales: no se puede consultar desde la consola.</span>' : `<button class="btn btn-chico btn-sec" data-bd-ver="${esc(t.nombre)}">${ICONO.play} Ver datos</button>`}</div></div>`).join("")}</div>`;
  $$("[data-bd-ver]", el).forEach((b) => (b.onclick = () => { BDX.sql = `SELECT * FROM ${b.dataset.bdVer} LIMIT 50;`; bdTab("consola"); ejecutarSQL(); }));
  if (BDX.foco) { const t = $("#t-" + BDX.foco); BDX.foco = null; t?.scrollIntoView({ behavior: "smooth", block: "start" }); t?.animate([{ outline: "3px solid var(--pri)" }, { outline: "3px solid transparent" }], { duration: 1600 }); }
}

function bdER(el) {
  el.innerHTML = `<div class="card er-panel"><div id="erApp"></div></div>`;
  window.ER.dibujar($("#erApp"), BDX.esq, { alClick: (n) => { BDX.foco = n; bdTab("esquema"); } });
}

function bdObjetos(el) {
  const e = BDX.esq, det = (chip, nombre, sub, def) => `<details class="bd-obj"><summary>${chip}<b>${esc(nombre)}</b><small>${sub}</small></summary><pre class="bd-sql">${esc(def)}</pre></details>`;
  el.innerHTML = `<div class="card"><div class="bd-sec" style="margin-top:0">Vistas (${e.vistas.length})</div>${e.vistas.map((v) => det(OBJ("vw", "VIEW"), v.nombre, "", `CREATE VIEW ${v.nombre} AS\n${v.def.trim()}`)).join("")}
    <div class="bd-sec">Procedimientos y funciones (${e.rutinas.length})</div>${e.rutinas.map((r) => det(OBJ(r.tipo === "procedimiento" ? "sp" : "fn", r.tipo === "procedimiento" ? "PROCEDURE" : "FUNCTION"), r.nombre, esc(r.retorna ? "→ " + r.retorna : ""), r.def.trim())).join("")}
    <div class="bd-sec">Triggers (${e.triggers.length})</div>${e.triggers.map((t) => det(OBJ("trg", "TRIGGER"), t.nombre, `en ${esc(t.tabla)} · ejecuta ${esc(t.rutina)}`, t.def)).join("")}</div>`;
}

function bdConsola(el) {
  el.innerHTML = `<div class="sql-wrap card">
    <div class="nota" style="margin:0">Consola de <b>solo lectura</b>: acepta una sentencia <code>SELECT</code>, <code>WITH</code>, <code>EXPLAIN</code> o <code>SHOW</code>. Corre en una transacción <code>READ ONLY</code> con tope de 8 s y 500 filas; nada se modifica. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> ejecuta.</div>
    <div class="sql-barra"><select id="sqlEj" aria-label="Consultas de ejemplo"><option value="">Consultas de ejemplo…</option>${EJEMPLOS.map(([t], i) => `<option value="${i}">${esc(t)}</option>`).join("")}</select>
      <button class="btn" id="sqlRun">${ICONO.play} Ejecutar</button><button class="btn btn-sec" id="sqlCsv">Exportar CSV</button></div>
    <textarea id="sqlEd" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Consulta SQL"></textarea>
    <div class="sql-estado" id="sqlEstado"></div><div id="sqlSalida"></div></div>`;
  const ed = $("#sqlEd"); ed.value = BDX.sql;
  ed.oninput = () => (BDX.sql = ed.value);
  ed.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); ejecutarSQL(); }
    else if (e.key === "Tab") { e.preventDefault(); ed.setRangeText("  ", ed.selectionStart, ed.selectionEnd, "end"); BDX.sql = ed.value; }
  };
  $("#sqlEj").onchange = (e) => { if (e.target.value === "") return; ed.value = BDX.sql = EJEMPLOS[+e.target.value][1]; e.target.value = ""; ejecutarSQL(); };
  $("#sqlRun").onclick = ejecutarSQL;
  $("#sqlCsv").onclick = () => { const r = BDX.res; if (!r) return toast("Ejecute una consulta primero", "info"); descargarCSV("consulta", r.filas.map((f) => Object.fromEntries(r.columnas.map((c, i) => [c, f[i]])))); };
  pintarSQL();
}

async function ejecutarSQL() {
  if (BDX.corriendo) return;
  BDX.corriendo = true; BDX.err = null; $("#sqlRun")?.setAttribute("disabled", "");
  const est = $("#sqlEstado"); if (est) est.textContent = "Ejecutando…";
  try { BDX.res = await api("/bd/consulta", { method: "POST", body: { sql: BDX.sql } }); }
  catch (e) { BDX.err = e.message; BDX.res = null; }
  BDX.corriendo = false; $("#sqlRun")?.removeAttribute("disabled");
  pintarSQL();
}

function pintarSQL() {
  const est = $("#sqlEstado"), sal = $("#sqlSalida"); if (!est || !sal) return;
  if (BDX.err) { est.textContent = ""; sal.innerHTML = `<div class="sql-err">${esc(BDX.err)}</div>`; return; }
  const r = BDX.res;
  if (!r) { est.textContent = "Escriba una consulta o elija un ejemplo."; sal.innerHTML = ""; return; }
  est.innerHTML = `<span><b>${r.total}</b> ${r.total === 1 ? "fila" : "filas"}</span><span>${r.ms} ms</span>${r.cortado ? '<span class="chip trg">Resultado recortado a 500 filas</span>' : ""}`;
  const txt = (v) => (typeof v === "object" ? JSON.stringify(v) : v);
  const celda = (v) => v === null ? '<td class="nulo">NULL</td>' : typeof v === "number" ? `<td class="num">${v}</td>` : `<td title="${esc(txt(v))}">${esc(txt(v))}</td>`;
  sal.innerHTML = r.columnas.length ? `<div class="sql-res"><table><thead><tr><th>#</th>${r.columnas.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${r.filas.map((f, i) => `<tr><td>${i + 1}</td>${f.map(celda).join("")}</tr>`).join("")}</tbody></table></div>` : "";
}

// ------------------------------------------------------------- tema, reloj, atajos
function alternarTema() {
  const n = document.documentElement.dataset.tema === "oscuro" ? "claro" : "oscuro";
  document.documentElement.dataset.tema = n; try { localStorage.setItem("trazamed-tema", n); } catch { /* */ }
  document.querySelector('meta[name="theme-color"]').content = n === "oscuro" ? "#070b16" : "#0f172a";
}
$("#btnTema").onclick = alternarTema;
$("#btnLog").onclick = () => $("#dock").classList.toggle("abierto");
$("#cerrarLog").onclick = () => $("#dock").classList.remove("abierto");
$("#limpiarLog").onclick = () => { $("#dock-lista").innerHTML = ""; LOG.length = 0; };
$("#hamb").onclick = () => $("#sidebar").classList.toggle("abierta");
$("#abrirPaleta").onclick = abrirPaleta;
$("#abrirPaleta").onkeydown = (e) => { if (e.key === "Enter") abrirPaleta(); };
const tick = () => { $("#reloj").textContent = new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }); };
tick(); setInterval(tick, 20000);
document.addEventListener("keydown", (e) => {
  const escribiendo = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); abrirPaleta(); }
  else if (!escribiendo && !e.ctrlKey && !e.metaKey && !e.altKey && !$(".modal-fondo")) {
    if (e.key === "n") acciones["nueva-cita"](); else if (e.key === "t") alternarTema(); else if (e.key === "`") $("#dock").classList.toggle("abierto"); else if (e.key === "/") { e.preventDefault(); abrirPaleta(); }
  }
});

// =====================================================================
// ROLES: menú, botones y vistas según el rol (el servidor vuelve a validar todo)
// =====================================================================
const ROL_ES = { ADMIN: "Administrador", RECEPCION: "Recepción", MEDICO: "Médico", FARMACIA: "Farmacia", PACIENTE: "Paciente" };
const puede = (...roles) => roles.includes(YO?.rol);
const NAV_ROLES = {
  inicio: ["ADMIN", "RECEPCION", "MEDICO", "FARMACIA", "PACIENTE"],
  citas: ["ADMIN", "RECEPCION", "MEDICO"], pacientes: ["ADMIN", "RECEPCION", "MEDICO"], medicos: ["ADMIN", "RECEPCION", "MEDICO"],
  inventario: ["ADMIN", "FARMACIA"], reportes: ["ADMIN"], especialidades: ["ADMIN", "RECEPCION", "MEDICO"], laboratorio: ["ADMIN"],
  usuarios: ["ADMIN"], basedatos: ["ADMIN"], "mis-citas": ["PACIENTE"], "mi-historia": ["PACIENTE"],
};
const ETQ_INICIO = { ADMIN: "Panel", RECEPCION: "Panel", MEDICO: "Mi día", FARMACIA: "Despacho", PACIENTE: "Mi portal" };
// botones que solo ve el rol que puede usarlos
const SOLO = {
  "nueva-cita": ["ADMIN", "RECEPCION"], "nueva-cita-slot": ["ADMIN", "RECEPCION"], "agendar-a": ["ADMIN", "RECEPCION"],
  atender: ["ADMIN", "MEDICO"], "nuevo-paciente": ["ADMIN", "RECEPCION"], "editar-paciente": ["ADMIN", "RECEPCION"],
  eliminar: ["ADMIN"], "nuevo-medico": ["ADMIN"], "editar-medico": ["ADMIN"], "nueva-esp": ["ADMIN"], "editar-esp": ["ADMIN"],
  "nuevo-med": ["ADMIN", "FARMACIA"], "editar-med": ["ADMIN", "FARMACIA"], reabastecer: ["ADMIN", "FARMACIA"],
};
function filtrarPorRol() {
  if (!YO) return;
  $$("[data-a]").forEach((el) => {
    const r = SOLO[el.dataset.a]; if (!r || r.includes(YO.rol)) return;
    if (el.classList.contains("cal-slot")) { el.removeAttribute("data-a"); el.classList.remove("libre"); } else el.remove();
  });
  const at = $("#at"); if (at && !puede("ADMIN", "MEDICO")) at.remove();
}
function aplicarRol() {
  $$("#menu a").forEach((a) => { a.hidden = !(NAV_ROLES[a.dataset.vista] || []).includes(YO.rol); });
  const ini = $('#menu a[data-vista="inicio"] span'); if (ini) ini.textContent = ETQ_INICIO[YO.rol] || "Panel";
  const ag = $('#menu a[data-vista="citas"] span'); if (ag && YO.rol === "MEDICO") ag.textContent = "Mi agenda";
  const pa = $('#menu a[data-vista="pacientes"] span'); if (pa && YO.rol === "MEDICO") pa.textContent = "Mis pacientes";
  const bus = $("#abrirPaleta"); if (bus && !puede("ADMIN", "RECEPCION", "MEDICO")) bus.hidden = true;
  let pend = 0;
  new MutationObserver(() => { if (pend) return; pend = requestAnimationFrame(() => { pend = 0; filtrarPorRol(); }); }).observe(document.body, { childList: true, subtree: true });
}
const chipRol = (r) => `<span class="rol r-${r}">${ROL_ES[r] || r}</span>`;
const avisoPrivacidad = (txt) => `<div class="nota" style="margin:0 0 16px">${txt}</div>`;

// ------------------------------------------------------------- inicio por rol
const inicioGeneral = vistas.inicio;
vistas.inicio = (el) => ({ MEDICO: inicioMedico, FARMACIA: inicioFarmacia, PACIENTE: inicioPaciente }[YO.rol] || inicioGeneral)(el);
const saludo = () => { const h = new Date().getHours(); return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches"; };
const itemCita = (c, extra = "") => { const d = D(c.fecha_hora); return `<div class="item-cita" ${c.id_cita && puede("ADMIN", "RECEPCION", "MEDICO") ? `data-a="ver-cita" data-id="${c.id_cita}"` : ""}>
  <div class="fecha-caja"><div class="d">${d.getDate()}</div><div class="m">${MESES[d.getMonth()]}</div></div>
  <div class="info"><div class="tit">${esc(c.paciente || c.medico)}</div><div class="sub">${relativo(c.fecha_hora)} ${hora(c.fecha_hora)} · ${esc(c.paciente ? (c.motivo || "Sin motivo") : c.especialidad)}</div></div>${extra || badge(c.estado)}</div>`; };

async function inicioMedico(el) {
  const citas = await api("/citas"), ahora = new Date();
  const hoy = citas.filter((c) => mismoDia(D(c.fecha_hora), ahora)), pend = hoy.filter((c) => c.estado === "PROGRAMADA");
  const prox = citas.filter((c) => c.estado === "PROGRAMADA" && D(c.fecha_hora) > finDeHoy());
  const at = citas.filter((c) => c.estado === "ATENDIDA").length;
  el.innerHTML = cabecera(`${saludo()}, ${primerNombre()}`, "Su agenda y sus pacientes. Solo ve las citas asignadas a usted.", `<a class="btn" href="#citas">${ICONO.cal} Mi agenda</a>`) + `
    <div class="bento-kpi">${kpi(ICONO.cal, "var(--pri)", hoy.length, "Citas de hoy", `${pend.length} por atender`)}${kpi(ICONO.ok, "var(--ok)", at, "Consultas atendidas")}${kpi(ICONO.user, "var(--acc)", prox.length, "Próximas citas programadas")}</div>
    ${avisoPrivacidad("Historia clínica: solo usted puede atender y consultar las historias de sus citas. Cada lectura queda registrada.")}
    <div class="grid g-eq">
      <div class="card"><div class="card-cab"><h2>Agenda de hoy</h2></div>${hoy.map((c) => itemCita(c, `<span class="acciones">${badge(c.estado)}${puedeAtender(c) ? `<button class="btn btn-ok btn-chico" data-a="atender" data-id="${c.id_cita}">Atender</button>` : ""}</span>`)).join("") || vacio("Sin citas para hoy")}</div>
      <div class="card"><div class="card-cab"><h2>Próximas citas</h2><a class="btn btn-texto btn-chico" href="#citas">Ver todas <span class="i">${ICONO.flecha}</span></a></div>${prox.slice(0, 6).map((c) => itemCita(c)).join("") || vacio("Sin citas próximas")}</div>
    </div>`;
}

async function inicioFarmacia(el) {
  const [inv, formulas] = await Promise.all([api("/reportes/inventario"), api("/farmacia/formulas?limit=40")]);
  const bajos = inv.filter((i) => i.estado_stock === "BAJO"), unid = formulas.reduce((s, f) => s + f.cantidad, 0);
  el.innerHTML = cabecera(`${saludo()}, ${primerNombre()}`, "Fórmulas médicas por dispensar e inventario.", `<a class="btn" href="#inventario">${ICONO.caja} Inventario</a>`) + `
    <div class="bento-kpi">${kpi(ICONO.caja, "var(--pri)", inv.length, "Medicamentos en catálogo")}${kpi(ICONO.alerta, bajos.length ? "var(--warn)" : "var(--ok)", bajos.length, "Con stock bajo", bajos.map((b) => esc(b.nombre.split(" ")[0])).join(", ") || "Sin alertas")}${kpi(ICONO.lista, "var(--acc)", unid, "Unidades en fórmulas recientes")}</div>
    ${avisoPrivacidad("Esta vista <b>no incluye diagnóstico, observaciones ni la historia clínica</b>: Farmacia solo recibe el medicamento, la cantidad y la indicación. El documento se muestra enmascarado.")}
    <div class="grid g-eq">
      <div class="card"><div class="card-cab"><h2>Fórmulas recientes</h2></div><div class="tabla-wrap">${formulas.length ? `<table><thead><tr><th>Fecha</th><th>Paciente</th><th>Medicamento</th><th>Cant.</th><th>Indicación</th></tr></thead><tbody>${formulas.map((f) => `<tr><td>${fechaHora(f.fecha_atencion)}</td><td>${esc(f.paciente)}<div class="sub">${esc(f.documento)}</div></td><td><b>${esc(f.medicamento)}</b><div class="sub">${esc(f.presentacion || "")}</div></td><td><b>${f.cantidad}</b></td><td>${esc(f.indicaciones || "—")}</td></tr>`).join("")}</tbody></table>` : vacio("Aún no hay fórmulas")}</div></div>
      <div class="card"><div class="card-cab"><h2>Reposición necesaria</h2></div>${bajos.map((b) => `<div class="item-cita"><div class="info"><div class="tit">${esc(b.nombre)}</div><div class="sub">Stock ${b.stock} · mínimo ${b.stock_minimo}</div></div><button class="btn btn-ok btn-chico" data-a="reabastecer" data-id="${b.id_medicamento}" data-nom="${esc(b.nombre)}">+ Reabastecer</button></div>`).join("") || vacio("Inventario sin alertas")}</div>
    </div>`;
}

async function inicioPaciente(el) {
  const [ficha, citas, hist] = await Promise.all([api("/portal/yo").catch(() => null), api("/portal/mis-citas").catch(() => []), api("/portal/mi-historia").catch(() => [])]);
  if (!ficha) { el.innerHTML = cabecera("Mi portal", "") + `<div class="card">${vacio("Su cuenta aún no está vinculada a una ficha de paciente. Solicítelo en recepción.")}</div>`; return; }
  const prox = citas.filter((c) => c.estado === "PROGRAMADA" && D(c.fecha_hora) >= new Date()).sort((a, b) => D(a.fecha_hora) - D(b.fecha_hora));
  el.innerHTML = cabecera(`${saludo()}, ${esc(ficha.nombres.split(" ")[0])}`, `${ficha.tipo_documento} ${esc(ficha.documento)} · ${ficha.edad} años`, `<button class="btn" id="agendarYo">${ICONO.mas} Agendar cita</button>`) + `
    <div class="bento-kpi">${kpi(ICONO.cal, "var(--pri)", prox.length, "Citas próximas")}${kpi(ICONO.ok, "var(--ok)", citas.filter((c) => c.estado === "ATENDIDA").length, "Consultas atendidas")}${kpi(ICONO.libro, "var(--acc)", hist.length, "Registros en mi historia")}</div>
    ${avisoPrivacidad("Su información médica es privada: solo usted, su médico tratante y el personal autorizado pueden verla.")}
    <div class="grid g-eq">
      <div class="card"><div class="card-cab"><h2>Mis próximas citas</h2><a class="btn btn-texto btn-chico" href="#mis-citas">Ver todas <span class="i">${ICONO.flecha}</span></a></div>${prox.slice(0, 5).map((c) => itemCita(c, `<button class="btn btn-sec btn-chico" data-pc="${c.id_cita}">Cancelar</button>`)).join("") || vacio("No tiene citas próximas")}</div>
      <div class="card"><div class="card-cab"><h2>Última consulta</h2><a class="btn btn-texto btn-chico" href="#mi-historia">Mi historia <span class="i">${ICONO.flecha}</span></a></div>${hist.slice(0, 1).map(bloqueConsulta).join("") || vacio("Aún no tiene consultas")}</div>
    </div>`;
  $("#agendarYo").onclick = agendarComoPaciente; enlazarCancelar(el);
}
function enlazarCancelar(el) {
  $$("[data-pc]", el).forEach((b) => (b.onclick = async (ev) => { ev.stopPropagation();
    if (!confirm("¿Cancelar esta cita?")) return;
    try { await api(`/portal/citas/${b.dataset.pc}/cancelar`, { method: "POST" }); toast("Cita cancelada"); recargar(); } catch (e) { toast(e.message, "error"); } }));
}
const bloqueConsulta = (c) => `<div class="consulta-bloque"><div class="sub">${fechaHora(c.fecha_atencion)} · ${esc(c.medico)} · ${esc(c.especialidad)}</div>
  <p style="margin:8px 0 4px"><b>Diagnóstico:</b> ${esc(c.diagnostico)}</p>${c.observaciones ? `<p style="margin:0 0 8px"><b>Observaciones:</b> ${esc(c.observaciones)}</p>` : ""}
  ${c.formula?.length ? `<table><thead><tr><th>Medicamento</th><th>Cant.</th><th>Indicación</th></tr></thead><tbody>${c.formula.map((f) => `<tr><td>${esc(f.nombre)}</td><td>${f.cantidad}</td><td>${esc(f.indicaciones || "—")}</td></tr>`).join("")}</tbody></table>` : `<div class="sub">Sin medicamentos formulados</div>`}</div>`;

vistas["mis-citas"] = async (el) => {
  const citas = await api("/portal/mis-citas");
  el.innerHTML = cabecera("Mis citas", "Historial y citas programadas", `<button class="btn" id="agendarYo">${ICONO.mas} Agendar cita</button>`) + `<div class="card"><div class="tabla-wrap">${citas.length ? `<table><thead><tr><th>Fecha</th><th>Médico</th><th>Motivo</th><th>Estado</th><th></th></tr></thead><tbody>${citas.map((c) => `<tr><td>${fechaHora(c.fecha_hora)}</td><td>${esc(c.medico)}<div class="sub">${esc(c.especialidad)}</div></td><td>${esc(c.motivo || "—")}</td><td>${badge(c.estado)}</td><td>${c.estado === "PROGRAMADA" && D(c.fecha_hora) > new Date() ? `<button class="btn btn-sec btn-chico" data-pc="${c.id_cita}">Cancelar</button>` : ""}</td></tr>`).join("")}</tbody></table>` : vacio("Aún no tiene citas")}</div></div>`;
  $("#agendarYo").onclick = agendarComoPaciente; enlazarCancelar(el);
};
vistas["mi-historia"] = async (el) => {
  const hist = await api("/portal/mi-historia");
  el.innerHTML = cabecera("Mi historia clínica", "Diagnósticos y fórmulas de sus consultas") + avisoPrivacidad("Este registro es confidencial. Cada vez que se consulta, queda anotado en la auditoría de accesos.") +
    (hist.map((c) => `<div class="card" style="margin-bottom:14px">${bloqueConsulta(c)}</div>`).join("") || `<div class="card">${vacio("Todavía no tiene consultas registradas")}</div>`);
};

async function agendarComoPaciente() {
  const dir = await api("/portal/directorio");
  const m = abrirModal({ titulo: "Agendar cita", grande: true,
    cuerpo: `<div class="form-grid"><div class="campo ancho"><label>Médico *</label><select id="pMed">${dir.map((d) => `<option value="${d.id_medico}">${esc(d.medico)} · ${esc(d.especialidad)} (${dinero(d.valor_consulta)})</option>`).join("")}</select></div>
      <div class="campo"><label>Fecha *</label><input type="date" id="pFecha" min="${iso(new Date())}" value="${iso(sumarDias(new Date(), 1))}"></div>
      <div class="campo ancho"><label>Horarios disponibles</label><div id="pSlots" class="turnos"></div></div>
      <div class="campo ancho"><label>Motivo de consulta</label><input id="pMotivo" placeholder="Ej: control, dolor de cabeza…"></div></div>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn" id="pOk" disabled>Confirmar cita</button>` });
  let elegido = null;
  const cargar = async () => {
    elegido = null; $("#pOk", m).disabled = true; $("#pSlots", m).innerHTML = '<span class="sub">Buscando…</span>';
    try {
      const r = await api(`/medicos/${$("#pMed", m).value}/turnos-libres?fecha=${$("#pFecha", m).value}`);
      $("#pSlots", m).innerHTML = r.turnos.map((t) => `<button type="button" class="turno" data-t="${t}">${hora(t)}</button>`).join("") || '<span class="sub">Sin turnos libres ese día</span>';
      $$("#pSlots .turno", m).forEach((b) => (b.onclick = () => { elegido = b.dataset.t; $$("#pSlots .turno", m).forEach((x) => x.classList.toggle("sel", x === b)); $("#pOk", m).disabled = false; }));
    } catch (e) { $("#pSlots", m).innerHTML = `<span class="sub">${esc(e.message)}</span>`; }
  };
  $("#pMed", m).onchange = cargar; $("#pFecha", m).onchange = cargar; cargar();
  $("#pOk", m).onclick = async () => {
    try { await api("/portal/agendar", { method: "POST", body: { id_medico: Number($("#pMed", m).value), fecha_hora: elegido, motivo: $("#pMotivo", m).value || null } });
      m.cerrar(); toast("Cita agendada", "ok", OBJ("sp", "sp_agendar_cita")); recargar(); } catch (e) { toast(e.message, "error"); }
  };
}

// ------------------------------------------------------------- administración de usuarios
let filtroAcc = "";
vistas.usuarios = async (el) => {
  const [us, mat, acc] = await Promise.all([api("/usuarios"), api("/usuarios/matriz"), api("/usuarios/accesos?limit=120" + (filtroAcc ? `&accion=${filtroAcc}` : "")), cargarCatalogos()]);
  const porRol = Object.keys(mat.roles).map((r) => ({ r, n: us.filter((u) => u.rol === r && u.activo).length }));
  const ACC = { LOGIN: "Inicio de sesión", LOGIN_FALLIDO: "Intento fallido", LOGIN_BLOQUEADO: "Cuenta bloqueada", ACCESO_DENEGADO: "Acceso denegado", LECTURA_HISTORIA: "Lectura de historia", CAMBIO_ROL: "Cambio de rol", CAMBIO_ESTADO: "Cambio de estado", CUENTA_BLOQUEADA: "Cuenta bloqueada", DESBLOQUEO: "Desbloqueo", LOGOUT: "Cierre de sesión", LOGOUT_INACTIVIDAD: "Cierre por inactividad", USUARIO_CREADO: "Usuario creado", REGISTRO: "Registro" };
  const tono = { ACCESO_DENEGADO: "err", LOGIN_FALLIDO: "warn", LOGIN_BLOQUEADO: "err", CUENTA_BLOQUEADA: "err", LECTURA_HISTORIA: "acc", CAMBIO_ROL: "pri", CAMBIO_ESTADO: "pri" };
  el.innerHTML = cabecera("Usuarios y roles", "Quién tiene acceso, con qué permisos y qué hizo con la información", `<button class="btn" data-a="nuevo-usuario">${ICONO.mas} Nuevo usuario</button>`) + `
    <div class="grid g-eq">${kpi(ICONO.user, "var(--pri)", us.filter((u) => u.activo).length, "Usuarios activos", `${us.length} cuentas en total`)}<div class="card"><div class="kpi-lab" style="margin-bottom:8px">Activos por rol</div><div style="display:flex;flex-wrap:wrap;gap:8px">${porRol.map((x) => `${chipRol(x.r)} <b>${x.n}</b>`).join(" &nbsp; ")}</div></div></div>
    <div class="card"><div class="card-cab"><h2>Usuarios</h2></div><div class="tabla-wrap"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Vinculado a</th><th>Último ingreso</th><th>Estado</th></tr></thead><tbody>${us.map((u) => `<tr>
      <td><b>${esc(u.nombre)}</b><div class="sub">${esc(u.usuario)} · ${esc(u.email)}${u.es_demo ? " · demo" : ""}</div></td>
      <td><select data-rol="${u.id_usuario}" aria-label="Rol de ${esc(u.usuario)}">${Object.entries(mat.roles).map(([k, v]) => `<option value="${k}" ${k === u.rol ? "selected" : ""}>${v}</option>`).join("")}</select></td>
      <td>${esc(u.medico || u.paciente || "—")}</td><td>${u.ultimo_ingreso ? fechaHora(u.ultimo_ingreso) : "Nunca"}</td>
      <td><div class="acciones">${u.bloqueado ? `<span class="rol" style="--c:var(--err)">Bloqueada</span><button class="btn btn-chico btn-ok" data-unl="${u.id_usuario}">Desbloquear</button>` : u.intentos_fallidos ? `<span class="sub">${u.intentos_fallidos} fallos</span>` : ""}<button class="btn btn-chico ${u.activo ? "btn-sec" : "btn-ok"}" data-act="${u.id_usuario}" data-val="${u.activo ? 0 : 1}">${u.activo ? "Desactivar" : "Activar"}</button></div></td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><div class="card-cab"><h2>Matriz de permisos por rol</h2></div><div class="tabla-wrap"><table class="matriz"><thead><tr><th>Módulo</th>${Object.entries(mat.roles).map(([k, v]) => `<th>${v}</th>`).join("")}</tr></thead><tbody>${mat.matriz.map((f) => `<tr><td><b>${esc(f.modulo)}</b></td>${Object.keys(mat.roles).map((k) => { const p = f.permisos[k]; return `<td class="${p === "—" ? "no" : "si"}">${esc(p)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="sub" style="margin:10px 0 0">El servidor valida cada petición contra esta matriz y niega por defecto lo que no está permitido. Un médico solo ve sus citas y un paciente solo lo suyo.</p></div>
    <div class="card"><div class="card-cab"><h2>Registro de accesos y seguridad</h2><div class="tabs">${[["", "Todo"], ["ACCESO_DENEGADO", "Denegados"], ["LECTURA_HISTORIA", "Historia clínica"], ["CAMBIO_ROL", "Cambios de rol"], ["LOGIN_FALLIDO", "Fallidos"], ["CUENTA_BLOQUEADA", "Bloqueos"]].map(([k, t]) => `<button class="${filtroAcc === k ? "activo" : ""}" data-fa="${k}">${t}</button>`).join("")}</div></div>
      <div class="linea">${acc.map((a) => `<div class="evento"><b>${fechaHora(a.fecha)}</b> <span class="rol r-${a.rol || "NADA"}" style="--c:var(--${tono[a.accion] || "txt"})">${esc(ACC[a.accion] || a.accion)}</span>
        <div class="sub">${esc(a.usuario || "—")}${a.rol ? ` (${ROL_ES[a.rol] || a.rol})` : ""} · ${esc(a.detalle || "")}${a.ip ? ` · ${esc(a.ip)}` : ""}</div></div>`).join("") || vacio("Sin eventos")}</div></div>`;
  $$("[data-rol]", el).forEach((s) => (s.onchange = () => cambiarRol(Number(s.dataset.rol), s.value, us.find((u) => u.id_usuario === Number(s.dataset.rol)), recargar)));
  $$("[data-act]", el).forEach((b) => (b.onclick = async () => { try { await api(`/usuarios/${b.dataset.act}`, { method: "PATCH", body: { activo: b.dataset.val === "1" } }); toast(b.dataset.val === "1" ? "Cuenta activada" : "Cuenta desactivada"); recargar(); } catch (e) { toast(e.message, "error"); } }));
  $$("[data-unl]", el).forEach((b) => (b.onclick = async () => { try { await api(`/usuarios/${b.dataset.unl}`, { method: "PATCH", body: { desbloquear: true } }); toast("Cuenta desbloqueada"); recargar(); } catch (e) { toast(e.message, "error"); } }));
  $$("[data-fa]", el).forEach((b) => (b.onclick = () => { filtroAcc = b.dataset.fa; recargar(); }));
};
function opcionesVinculo(rol) {
  return rol === "MEDICO" ? cat.medicos.map((m) => [m.id_medico, `${m.nombres} ${m.apellidos}`]) : cat.pacientes.map((p) => [p.id_paciente, `${p.nombres} ${p.apellidos} · ${p.documento}`]);
}
async function cambiarRol(id, rol, u, despues) {
  const enviar = async (extra = {}) => { try { await api(`/usuarios/${id}`, { method: "PATCH", body: { rol, ...extra } }); toast(`Rol de ${u.usuario}: ${ROL_ES[rol]}`); } catch (e) { toast(e.message, "error"); } despues(); };
  if (rol === "MEDICO" || rol === "PACIENTE") {
    const campo = rol === "MEDICO" ? "id_medico" : "id_paciente";
    formulario({ titulo: `Vincular ${u.usuario} como ${ROL_ES[rol].toLowerCase()}`, campos: [{ n: "v", l: rol === "MEDICO" ? "Médico" : "Paciente", tipo: "select", req: true, ancho: true, opciones: opcionesVinculo(rol) }],
      guardar: async (v) => { await enviar({ [campo]: Number(v.v) }); } });
    return;
  }
  await enviar();
}
acciones["nuevo-usuario"] = () => formulario({ titulo: "Nuevo usuario", campos: [
  { n: "nombre", l: "Nombre completo", req: true, ancho: true }, { n: "usuario", l: "Usuario", req: true }, { n: "email", l: "Correo", tipo: "email", req: true },
  { n: "clave", l: "Contraseña (mín. 8)", tipo: "password", req: true },
  { n: "rol", l: "Rol", tipo: "select", req: true, opciones: Object.entries(ROL_ES) },
  { n: "id_medico", l: "Médico (si el rol es Médico)", tipo: "select", opciones: opcionesVinculo("MEDICO") },
  { n: "id_paciente", l: "Paciente (si el rol es Paciente)", tipo: "select", opciones: opcionesVinculo("PACIENTE") }],
  guardar: async (v) => { const body = { ...v, id_medico: v.id_medico ? Number(v.id_medico) : null, id_paciente: v.id_paciente ? Number(v.id_paciente) : null };
    await api("/usuarios", { method: "POST", body }); toast("Usuario creado"); recargar(); } });


// ------------------------------------------------------------- cierre por inactividad
function iniciarInactividad(seg) {
  if (!seg) return;
  const AVISO = Math.min(60, Math.floor(seg / 3)) * 1000, LIMITE = seg * 1000;
  let ultima = Date.now(), ping = Date.now(), aviso = null;
  const actividad = () => {
    if (aviso) return; // con el aviso abierto solo cuenta pulsar "Seguir conectado"
    ultima = Date.now();
    if (Date.now() - ping > 60000) { ping = Date.now(); fetch("/auth/ping", { method: "POST" }).then((r) => { if (r.status === 401) cerrar("expirada"); }).catch(() => {}); }
  };
  ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach((ev) => document.addEventListener(ev, actividad, { passive: true }));
  const cerrar = async (motivo) => {
    try { await fetch("/auth/logout?motivo=" + motivo, { method: "POST" }); } catch { /* */ }
    location.href = "/login?motivo=" + motivo;
  };
  setInterval(() => {
    const falta = LIMITE - (Date.now() - ultima);
    if (falta <= 0) return cerrar("inactividad");
    if (falta <= AVISO && !aviso) {
      aviso = abrirModal({ titulo: "¿Sigue ahí?", cuerpo: `<p>Por seguridad, su sesión se cerrará por inactividad en <b id="cuentaAtras">${Math.ceil(falta / 1000)}</b> segundos.</p>`,
        pie: `<button class="btn btn-sec" id="salirYa">Cerrar sesión</button><button class="btn" id="seguir">Seguir conectado</button>` });
      $("#seguir", aviso).onclick = () => { aviso.cerrar(); aviso = null; ultima = Date.now(); ping = Date.now(); fetch("/auth/ping", { method: "POST" }).catch(() => {}); };
      $("#salirYa", aviso).onclick = () => cerrar("logout");
    }
    if (aviso) { const c = $("#cuentaAtras"); if (c) c.textContent = Math.max(0, Math.ceil(falta / 1000)); }
  }, 1000);
}

// ------------------------------------------------------------- arranque
async function verificarBD() {
  try { await api("/health"); BD_OK = true; } catch { BD_OK = false; }
  const d = $("#punto-bd"); if (d) d.className = "punto " + (BD_OK ? "ok" : "mal");
  const c = $("#estado-bd"); if (c) c.title = BD_OK ? "PostgreSQL conectado" : "Sin conexión a la BD";
  const d2 = $("#punto-bd2"); if (d2) d2.className = "punto " + (BD_OK ? "ok" : "mal");
  const t = $("#texto-bd"); if (t) t.textContent = BD_OK ? "PostgreSQL conectado" : "Sin conexión a la BD";
}
verificarBD(); setInterval(verificarBD, 30000);
(async () => {
  try {
    const r = await fetch("/auth/yo");
    if (!r.ok) { location.href = "/login?next=/app"; return; }
    YO = await r.json();
  } catch { location.href = "/login?next=/app"; return; }
  pintarOperador();
  aplicarRol();
  iniciarInactividad(YO.inactividad);
  navegar();
})();
