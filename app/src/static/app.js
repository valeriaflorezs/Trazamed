/* =====================================================================
   SIGEC - interfaz web (JavaScript sin dependencias)
   Consume la API REST del mismo contenedor.
   ===================================================================== */

// ------------------------------------------------------------- utilidades
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const ESTADOS = { PROGRAMADA: "Programada", ATENDIDA: "Atendida", CANCELADA: "Cancelada", NO_ASISTIO: "No asistió" };

const dinero = (v) => "$ " + Number(v || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
const fecha = (s) => { if (!s) return ""; const d = new Date(s); return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`; };
const hora = (s) => s ? new Date(s).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: true }) : "";
const fechaHora = (s) => s ? `${fecha(s)} · ${hora(s)}` : "";
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const iniciales = (n) => n.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
const edad = (fn) => { const h = new Date(), n = new Date(fn + "T00:00"); let e = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) e--; return e; };
const badge = (estado) => `<span class="badge b-${estado}">${esc(ESTADOS[estado] || estado)}</span>`;
const COLORES = ["#1565c0", "#00a39a", "#7b5cd6", "#d98a00", "#d64545", "#2e7d32", "#c2185b", "#0277bd"];

function proximoDiaHabil() {
  const d = new Date(); d.setDate(d.getDate() + 1);
  while (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return iso(d);
}

async function api(ruta, opciones = {}) {
  const resp = await fetch(ruta, {
    ...opciones,
    headers: { "Content-Type": "application/json" },
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });
  if (resp.status === 204) return null;
  const datos = await resp.json().catch(() => null);
  if (!resp.ok) {
    let msg = datos?.detalle || datos?.detail || `Error ${resp.status}`;
    if (Array.isArray(msg)) msg = msg.map((e) => `${e.loc?.slice(-1)[0]}: ${e.msg}`).join(" · ");
    throw new Error(msg);
  }
  return datos;
}

function toast(msg, tipo = "ok") {
  const t = document.createElement("div");
  t.className = `toast ${tipo}`;
  t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), tipo === "error" ? 6500 : 3500);
}

// ------------------------------------------------------------- modales
function abrirModal({ titulo, cuerpo, pie = "", grande = false }) {
  const fondo = document.createElement("div");
  fondo.className = "modal-fondo";
  fondo.innerHTML = `
    <div class="modal ${grande ? "grande" : ""}">
      <div class="modal-cab"><h3>${titulo}</h3><button class="cerrar" title="Cerrar">&times;</button></div>
      <div class="modal-cuerpo">${cuerpo}</div>
      ${pie ? `<div class="modal-pie">${pie}</div>` : ""}
    </div>`;
  const cerrar = () => fondo.remove();
  fondo.addEventListener("mousedown", (e) => { if (e.target === fondo) cerrar(); });
  $(".cerrar", fondo).onclick = cerrar;
  $$("[data-cerrar]", fondo).forEach((b) => (b.onclick = cerrar));
  $("#modales").appendChild(fondo);
  fondo.cerrar = cerrar;
  return fondo;
}

function confirmar(mensaje, textoBoton = "Confirmar", peligro = true) {
  return new Promise((ok) => {
    const m = abrirModal({
      titulo: "Confirmar acción",
      cuerpo: `<p style="margin:0">${mensaje}</p>`,
      pie: `<button class="btn btn-sec" data-cerrar>Volver</button><button class="btn ${peligro ? "btn-peligro" : ""}" id="si">${textoBoton}</button>`,
    });
    $$("[data-cerrar]", m).forEach((b) => (b.onclick = () => { m.cerrar(); ok(false); }));
    $("#si", m).onclick = () => { m.cerrar(); ok(true); };
  });
}

/** Formulario genérico: campos = [{n, l, tipo, opciones, req, ancho, paso}] */
function formulario({ titulo, campos, valores = {}, guardar }) {
  const html = campos.map((c) => {
    const v = valores[c.n] ?? c.def ?? "";
    let input;
    if (c.tipo === "select") {
      input = `<select name="${c.n}" ${c.req ? "required" : ""}>
        ${c.req ? "" : '<option value="">—</option>'}
        ${c.opciones.map(([val, txt]) => `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(txt)}</option>`).join("")}
      </select>`;
    } else if (c.tipo === "textarea") {
      input = `<textarea name="${c.n}">${esc(v)}</textarea>`;
    } else if (c.tipo === "checkbox") {
      input = `<label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="${c.n}" ${v === false ? "" : "checked"}> ${c.texto || "Sí"}</label>`;
    } else {
      input = `<input name="${c.n}" type="${c.tipo || "text"}" value="${esc(v)}" ${c.req ? "required" : ""} ${c.paso ? `step="${c.paso}"` : ""} ${c.tipo === "number" ? 'min="0"' : ""}>`;
    }
    return `<div class="campo ${c.ancho ? "ancho" : ""}"><label>${c.l}${c.req ? " *" : ""}</label>${input}</div>`;
  }).join("");

  const m = abrirModal({
    titulo,
    cuerpo: `<form class="form-grid" id="f">${html}</form>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn" id="guardar">Guardar</button>`,
  });
  const form = $("#f", m);
  $("#guardar", m).onclick = async () => {
    if (!form.reportValidity()) return;
    const datos = {};
    for (const c of campos) {
      const el = form.elements[c.n];
      if (c.tipo === "checkbox") datos[c.n] = el.checked;
      else if (el.value === "") datos[c.n] = null;
      else if (c.tipo === "number" || c.entero) datos[c.n] = Number(el.value);
      else datos[c.n] = el.value;
    }
    const btn = $("#guardar", m);
    btn.disabled = true;
    try { await guardar(datos); m.cerrar(); }
    catch (e) { toast(e.message, "error"); btn.disabled = false; }
  };
}

// ------------------------------------------------------------- catálogos en memoria
const cat = { especialidades: [], medicos: [], pacientes: [], medicamentos: [] };
async function cargarCatalogos() {
  const [e, m, p, md] = await Promise.all([
    api("/especialidades?limit=500"), api("/medicos?limit=500"),
    api("/pacientes?limit=500"), api("/medicamentos?limit=500"),
  ]);
  Object.assign(cat, { especialidades: e, medicos: m, pacientes: p, medicamentos: md });
}
const nombreEsp = (id) => cat.especialidades.find((e) => e.id_especialidad === id)?.nombre || "";
const nombreCompleto = (x) => `${x.nombres} ${x.apellidos}`;

// ------------------------------------------------------------- router
const vistas = {};
async function navegar() {
  const nombre = (location.hash.slice(1) || "inicio").split("?")[0];
  const vista = vistas[nombre] ? nombre : "inicio";
  $("#modales").innerHTML = "";
  $$("#menu a").forEach((a) => a.classList.toggle("activo", a.dataset.vista === vista));
  $("#vista").innerHTML = `<div class="cargando">Cargando…</div>`;
  try { await vistas[vista]($("#vista")); }
  catch (e) { $("#vista").innerHTML = `<div class="tarjeta vacio">No se pudo cargar la vista: ${esc(e.message)}</div>`; }
}
window.addEventListener("hashchange", navegar);
const recargar = () => navegar();

function cabecera(titulo, sub, botones = "") {
  return `<div class="cabecera"><div><h1>${titulo}</h1><p>${sub}</p></div><div class="acciones">${botones}</div></div>`;
}
const ICONO = {
  mas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/></svg>',
  plata: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
};

// =====================================================================
// INICIO (dashboard)
// =====================================================================
vistas.inicio = async (el) => {
  const [resumen, citas, inventario] = await Promise.all([
    api("/reportes/medicos"), api("/citas"), api("/reportes/inventario"),
  ]);
  await cargarCatalogos();
  const ahora = new Date();
  const proximas = citas.filter((c) => c.estado === "PROGRAMADA" && new Date(c.fecha_hora) >= ahora);
  const atendidas = citas.filter((c) => c.estado === "ATENDIDA").length;
  const ingresos = resumen.reduce((s, r) => s + Number(r.total_facturado), 0);
  const bajos = inventario.filter((i) => i.estado_stock === "BAJO");
  const conteo = Object.keys(ESTADOS).map((k) => [k, citas.filter((c) => c.estado === k).length]);
  const maxFact = Math.max(1, ...resumen.map((r) => Number(r.total_facturado)));

  el.innerHTML = cabecera("Panel principal", `Resumen de la clínica · ${fecha(ahora)}`,
    `<a class="btn" href="#citas" onclick="setTimeout(nuevaCita,300)">${ICONO.mas} Agendar cita</a>`) + `
    <div class="grid grid-kpi">
      ${kpi(ICONO.cal, "i-azul", proximas.length, "Citas próximas")}
      ${kpi(ICONO.ok, "i-verde", atendidas, "Citas atendidas")}
      ${kpi(ICONO.user, "i-teal", cat.pacientes.length, "Pacientes registrados")}
      ${kpi(ICONO.plata, "i-ambar", dinero(ingresos), "Total facturado")}
      ${kpi(ICONO.alerta, bajos.length ? "i-rojo" : "i-verde", bajos.length, "Medicamentos con stock bajo")}
    </div>
    <div class="grid grid-2">
      <div class="tarjeta">
        <div class="tarjeta-cab"><h2>Próximas citas</h2><a class="btn btn-texto" href="#citas">Ver agenda →</a></div>
        <div class="lista-citas">
          ${proximas.slice(0, 7).map((c) => {
            const d = new Date(c.fecha_hora);
            return `<div class="item-cita">
              <div class="fecha-caja"><div class="d">${d.getDate()}</div><div class="m">${MESES[d.getMonth()]}</div></div>
              <div class="info"><div class="titulo">${esc(c.paciente)}</div>
                <div class="td-sub">${hora(c.fecha_hora)} · ${esc(c.medico)} · ${esc(c.especialidad)}</div></div>
              ${badge(c.estado)}</div>`;
          }).join("") || '<div class="vacio">No hay citas próximas</div>'}
        </div>
      </div>
      <div class="grid" style="align-content:start">
        <div class="tarjeta"><h2>Facturación por médico</h2><div class="barras">
          ${resumen.map((r) => `<div class="barra-fila"><span class="nombre" title="${esc(r.medico)}">${esc(r.medico.split(" ").slice(0, 1).join(" ") + " " + r.medico.split(" ").slice(-2, -1).join(""))}</span>
            <div class="barra"><div style="width:${(100 * r.total_facturado) / maxFact}%"></div></div><span class="valor">${dinero(r.total_facturado)}</span></div>`).join("")}
        </div></div>
        <div class="tarjeta"><h2>Citas por estado</h2><div class="barras">
          ${conteo.map(([k, n]) => `<div class="barra-fila"><span>${badge(k)}</span>
            <div class="barra ${k === "NO_ASISTIO" ? "roja" : ""}"><div style="width:${(100 * n) / Math.max(1, citas.length)}%"></div></div><span class="valor">${n}</span></div>`).join("")}
        </div></div>
      </div>
    </div>
    ${bajos.length ? `<div class="tarjeta" style="margin-top:18px;border-left:4px solid var(--error)">
      <h2>⚠ Reabastecer farmacia</h2>${bajos.map((b) => `<div>${esc(b.nombre)}: quedan <b>${b.stock}</b> (mínimo ${b.stock_minimo})</div>`).join("")}</div>` : ""}`;
};
const kpi = (icono, clase, valor, label) =>
  `<div class="tarjeta kpi"><div class="kpi-icono ${clase}">${icono}</div><div><div class="kpi-valor">${valor}</div><div class="kpi-label">${label}</div></div></div>`;

// =====================================================================
// CITAS
// =====================================================================
const filtrosCitas = { estado: "", id_medico: "", desde: iso(new Date()), hasta: "", texto: "" };

vistas.citas = async (el) => {
  await cargarCatalogos();
  el.innerHTML = cabecera("Agenda de citas", "Agende, atienda, cancele y consulte el historial de cada cita",
    `<button class="btn" onclick="nuevaCita()">${ICONO.mas} Nueva cita</button>`) + `
    <div class="tarjeta">
      <div class="filtros">
        <div class="campo"><label>Buscar paciente</label><input class="buscador" id="fTexto" placeholder="Nombre o documento" value="${esc(filtrosCitas.texto)}"></div>
        <div class="campo"><label>Estado</label><select id="fEstado"><option value="">Todos</option>
          ${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}" ${filtrosCitas.estado === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
        <div class="campo"><label>Médico</label><select id="fMedico"><option value="">Todos</option>
          ${cat.medicos.map((m) => `<option value="${m.id_medico}" ${String(filtrosCitas.id_medico) === String(m.id_medico) ? "selected" : ""}>${esc(nombreCompleto(m))}</option>`).join("")}</select></div>
        <div class="campo"><label>Desde</label><input type="date" id="fDesde" value="${filtrosCitas.desde}"></div>
        <div class="campo"><label>Hasta</label><input type="date" id="fHasta" value="${filtrosCitas.hasta}"></div>
        <button class="btn btn-sec" id="limpiar">Limpiar</button>
      </div>
      <div class="tabla-wrap" id="tablaCitas"><div class="cargando">Cargando…</div></div>
    </div>`;

  const actualizar = async () => {
    Object.assign(filtrosCitas, {
      estado: $("#fEstado").value, id_medico: $("#fMedico").value,
      desde: $("#fDesde").value, hasta: $("#fHasta").value, texto: $("#fTexto").value.trim().toLowerCase(),
    });
    const q = new URLSearchParams(Object.entries(filtrosCitas).filter(([k, v]) => v && k !== "texto"));
    let citas = await api("/citas?" + q);
    if (filtrosCitas.texto) citas = citas.filter((c) => (c.paciente + " " + c.documento_paciente).toLowerCase().includes(filtrosCitas.texto));
    const ahora = new Date();
    $("#tablaCitas").innerHTML = citas.length ? `<table>
      <thead><tr><th>Fecha y hora</th><th>Paciente</th><th>Médico</th><th>Motivo</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>${citas.map((c) => `<tr>
        <td><b>${fecha(c.fecha_hora)}</b><div class="td-sub">${hora(c.fecha_hora)} – ${hora(c.fecha_hora_fin)}</div></td>
        <td>${esc(c.paciente)}<div class="td-sub">${esc(c.documento_paciente)} · ${c.edad_paciente} años</div></td>
        <td>${esc(c.medico)}<div class="td-sub">${esc(c.especialidad)}</div></td>
        <td>${esc(c.motivo || "—")}</td>
        <td>${badge(c.estado)}</td>
        <td><div class="acciones">
          <button class="btn btn-sec btn-chico" onclick="verCita(${c.id_cita})">Ver</button>
          ${c.estado === "PROGRAMADA" ? `
            <button class="btn btn-ok btn-chico" onclick="atenderCita(${c.id_cita})">Atender</button>
            <button class="btn btn-sec btn-chico" onclick="cambiarEstado(${c.id_cita}, 'cancelar')">Cancelar</button>
            ${new Date(c.fecha_hora) < ahora ? `<button class="btn btn-sec btn-chico" onclick="cambiarEstado(${c.id_cita}, 'inasistencia')">No asistió</button>` : ""}` : ""}
        </div></td></tr>`).join("")}</tbody></table>`
      : '<div class="vacio">No hay citas con esos filtros</div>';
  };
  ["fEstado", "fMedico", "fDesde", "fHasta"].forEach((id) => ($("#" + id).onchange = actualizar));
  let t; $("#fTexto").oninput = () => { clearTimeout(t); t = setTimeout(actualizar, 250); };
  $("#limpiar").onclick = () => { Object.keys(filtrosCitas).forEach((k) => (filtrosCitas[k] = "")); recargar(); };
  await actualizar();
};

async function nuevaCita() {
  if (!cat.medicos.length) await cargarCatalogos();
  const m = abrirModal({
    titulo: "Agendar nueva cita",
    cuerpo: `<div class="form-grid">
      <div class="campo ancho"><label>Paciente *</label><select id="cPac">
        <option value="">Seleccione…</option>
        ${[...cat.pacientes].sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b))).map((p) =>
          `<option value="${p.id_paciente}">${esc(nombreCompleto(p))} — ${p.tipo_documento} ${p.documento}</option>`).join("")}
      </select></div>
      <div class="campo"><label>Especialidad</label><select id="cEsp"><option value="">Todas</option>
        ${cat.especialidades.map((e) => `<option value="${e.id_especialidad}">${esc(e.nombre)}</option>`).join("")}</select></div>
      <div class="campo"><label>Médico *</label><select id="cMed"></select></div>
      <div class="campo"><label>Fecha *</label><input type="date" id="cFecha" value="${proximoDiaHabil()}" min="${iso(new Date())}"></div>
      <div class="campo"><label>Duración</label><select id="cDur"><option value="30">30 minutos</option><option value="60">60 minutos</option></select></div>
      <div class="campo ancho"><label>Turnos disponibles *</label><div class="turnos" id="cTurnos"></div></div>
      <div class="campo ancho"><label>Motivo de consulta</label><input id="cMotivo" placeholder="Ej: control, dolor de cabeza…"></div>
    </div>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn" id="agendar">${ICONO.ok} Agendar</button>`,
  });
  let turno = null;
  const llenarMedicos = () => {
    const esp = $("#cEsp", m).value;
    $("#cMed", m).innerHTML = cat.medicos.filter((x) => x.activo && (!esp || String(x.id_especialidad) === esp))
      .map((x) => `<option value="${x.id_medico}">${esc(nombreCompleto(x))} · ${esc(nombreEsp(x.id_especialidad))}</option>`).join("");
    cargarTurnos();
  };
  const cargarTurnos = async () => {
    turno = null;
    const med = $("#cMed", m).value, f = $("#cFecha", m).value, cont = $("#cTurnos", m);
    if (!med || !f) { cont.innerHTML = '<span class="nota">Seleccione médico y fecha</span>'; return; }
    cont.innerHTML = '<span class="nota">Buscando turnos…</span>';
    try {
      const r = await api(`/medicos/${med}/turnos-libres?fecha=${f}`);
      cont.innerHTML = r.turnos.length ? r.turnos.map((t) => `<button type="button" class="turno" data-t="${t}">${hora(t)}</button>`).join("")
        : '<span class="nota">El médico no tiene turnos libres ese día (fuera de su horario o agenda llena).</span>';
      $$(".turno", cont).forEach((b) => (b.onclick = () => { $$(".turno", cont).forEach((x) => x.classList.remove("sel")); b.classList.add("sel"); turno = b.dataset.t; }));
    } catch (e) { cont.innerHTML = `<span class="nota">${esc(e.message)}</span>`; }
  };
  $("#cEsp", m).onchange = llenarMedicos;
  $("#cMed", m).onchange = cargarTurnos;
  $("#cFecha", m).onchange = cargarTurnos;
  llenarMedicos();

  $("#agendar", m).onclick = async () => {
    const pac = $("#cPac", m).value;
    if (!pac) return toast("Seleccione un paciente", "error");
    if (!turno) return toast("Seleccione un turno disponible", "error");
    try {
      const c = await api("/citas", { method: "POST", body: {
        id_paciente: Number(pac), id_medico: Number($("#cMed", m).value), fecha_hora: turno,
        duracion_min: Number($("#cDur", m).value), motivo: $("#cMotivo", m).value || null } });
      m.cerrar();
      toast(`Cita #${c.id_cita} agendada para ${fechaHora(c.fecha_hora)}`);
      recargar();
    } catch (e) { toast(e.message, "error"); }
  };
}

async function verCita(id) {
  const [c, auditoria] = await Promise.all([api(`/citas/${id}`), api(`/citas/${id}/auditoria`)]);
  let consulta = null;
  if (c.estado === "ATENDIDA") consulta = await api(`/citas/${id}/consulta`).catch(() => null);
  abrirModal({
    titulo: `Cita #${c.id_cita} ${badge(c.estado)}`,
    grande: true,
    cuerpo: `<div class="detalle-grid">
        <div><span>Paciente</span>${esc(c.paciente)} (${c.edad_paciente} años)</div>
        <div><span>Documento</span>${esc(c.documento_paciente)}</div>
        <div><span>Médico</span>${esc(c.medico)}</div>
        <div><span>Especialidad</span>${esc(c.especialidad)}</div>
        <div><span>Fecha</span>${fechaHora(c.fecha_hora)} (${c.duracion_min} min)</div>
        <div><span>Motivo</span>${esc(c.motivo || "—")}</div>
        <div><span>Valor consulta</span>${dinero(c.valor_consulta)}</div>
        <div><span>Pago</span>${c.valor_pagado != null ? `${dinero(c.valor_pagado)} · ${c.metodo_pago}` : "Pendiente"}</div>
      </div>
      ${consulta ? `<div class="seccion-titulo">Consulta</div>
        <div><b>Diagnóstico:</b> ${esc(consulta.consulta.diagnostico)}</div>
        ${consulta.consulta.observaciones ? `<div><b>Observaciones:</b> ${esc(consulta.consulta.observaciones)}</div>` : ""}
        <div class="seccion-titulo">Fórmula médica</div>
        ${consulta.formula.length ? `<table><thead><tr><th>Medicamento</th><th>Cantidad</th><th>Indicaciones</th></tr></thead><tbody>
          ${consulta.formula.map((f) => `<tr><td>${esc(f.nombre)} <span class="td-sub">${esc(f.presentacion || "")}</span></td><td>${f.cantidad}</td><td>${esc(f.indicaciones || "")}</td></tr>`).join("")}
        </tbody></table>` : '<div class="nota">Sin medicamentos</div>'}` : ""}
      <div class="seccion-titulo">Historial de cambios (auditoría automática)</div>
      <div class="linea-tiempo">${auditoria.map((a) => `<div class="evento">
        <b>${fechaHora(a.fecha_evento)}</b> · <span class="badge b-${a.operacion}">${a.operacion}</span>
        <div class="td-sub">${a.operacion === "INSERT" ? `Cita creada como ${ESTADOS[a.estado_nuevo]}` :
          a.estado_anterior !== a.estado_nuevo ? `Estado: ${ESTADOS[a.estado_anterior]} → ${ESTADOS[a.estado_nuevo] || "—"}` :
          `Fecha: ${fechaHora(a.fecha_anterior)} → ${fechaHora(a.fecha_nueva)}`} · usuario BD: ${esc(a.usuario_bd)}</div></div>`).join("")}</div>`,
  });
}

async function atenderCita(id) {
  const [c] = await Promise.all([api(`/citas/${id}`), cargarCatalogos()]);
  const opcionesMed = cat.medicamentos.map((x) => `<option value="${x.id_medicamento}">${esc(x.nombre)} (stock ${x.stock})</option>`).join("");
  const m = abrirModal({
    titulo: `Atender cita #${id}`,
    grande: true,
    cuerpo: `<div class="detalle-grid">
        <div><span>Paciente</span>${esc(c.paciente)} (${c.edad_paciente} años)</div>
        <div><span>Médico</span>${esc(c.medico)} · ${esc(c.especialidad)}</div>
        <div><span>Fecha</span>${fechaHora(c.fecha_hora)}</div>
        <div><span>Valor a cobrar</span><b>${dinero(c.valor_consulta)}</b></div>
      </div>
      <div class="form-grid">
        <div class="campo ancho"><label>Diagnóstico *</label><input id="aDiag" placeholder="Ej: Migraña sin aura"></div>
        <div class="campo ancho"><label>Observaciones</label><textarea id="aObs"></textarea></div>
        <div class="campo"><label>Método de pago</label><select id="aPago">
          <option>EPS</option><option>EFECTIVO</option><option>TARJETA</option><option>TRANSFERENCIA</option></select></div>
      </div>
      <div class="seccion-titulo">Fórmula médica</div>
      <div id="lineas"></div>
      <button class="btn btn-sec btn-chico" id="agregar">${ICONO.mas} Agregar medicamento</button>
      <p class="nota">Al guardar se registran la consulta, la fórmula, el pago y el cambio de estado en una sola transacción.
      Si un medicamento no tiene stock suficiente, no se guarda nada.</p>`,
    pie: `<button class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn btn-ok" id="guardar">${ICONO.ok} Registrar atención</button>`,
  });
  const agregar = () => {
    const d = document.createElement("div");
    d.className = "linea-med";
    d.innerHTML = `<select class="campo-sel">${opcionesMed}</select>
      <input type="number" min="1" value="1" title="Cantidad">
      <input placeholder="Indicaciones (ej: 1 cada 8 horas)">
      <button class="btn btn-sec btn-chico" title="Quitar">✕</button>`;
    $$("select, input", d).forEach((x) => (x.style.cssText = "border:1px solid var(--borde);border-radius:8px;padding:8px"));
    $("button", d).onclick = () => d.remove();
    $("#lineas", m).appendChild(d);
  };
  $("#agregar", m).onclick = agregar;
  $("#guardar", m).onclick = async () => {
    const diag = $("#aDiag", m).value.trim();
    if (!diag) return toast("Escriba el diagnóstico", "error");
    const medicamentos = $$(".linea-med", m).map((l) => {
      const [s, cant, ind] = $$("select, input", l);
      return { id_medicamento: Number(s.value), cantidad: Number(cant.value), indicaciones: ind.value || null };
    });
    try {
      await api(`/citas/${id}/atender`, { method: "POST", body: {
        diagnostico: diag, observaciones: $("#aObs", m).value || null, metodo_pago: $("#aPago", m).value, medicamentos } });
      m.cerrar();
      toast(`Cita #${id} atendida. Pago de ${dinero(c.valor_consulta)} registrado.`);
      recargar();
    } catch (e) { toast(e.message, "error"); }
  };
}

async function cambiarEstado(id, accion) {
  const txt = accion === "cancelar" ? "cancelar" : "marcar como inasistencia";
  if (!(await confirmar(`¿Desea ${txt} la cita #${id}?`, accion === "cancelar" ? "Cancelar cita" : "Marcar inasistencia"))) return;
  try {
    await api(`/citas/${id}/${accion}`, { method: "POST" });
    toast(accion === "cancelar" ? `Cita #${id} cancelada` : `Inasistencia registrada en la cita #${id}`);
    recargar();
  } catch (e) { toast(e.message, "error"); }
}

// =====================================================================
// PACIENTES
// =====================================================================
const CAMPOS_PACIENTE = [
  { n: "tipo_documento", l: "Tipo de documento", tipo: "select", req: true, def: "CC",
    opciones: [["CC", "Cédula de ciudadanía"], ["TI", "Tarjeta de identidad"], ["CE", "Cédula de extranjería"], ["PA", "Pasaporte"], ["RC", "Registro civil"]] },
  { n: "documento", l: "Número de documento", req: true },
  { n: "nombres", l: "Nombres", req: true },
  { n: "apellidos", l: "Apellidos", req: true },
  { n: "fecha_nacimiento", l: "Fecha de nacimiento", tipo: "date", req: true },
  { n: "sexo", l: "Sexo", tipo: "select", opciones: [["F", "Femenino"], ["M", "Masculino"], ["O", "Otro"]] },
  { n: "telefono", l: "Teléfono", tipo: "tel" },
  { n: "email", l: "Correo electrónico", tipo: "email" },
  { n: "direccion", l: "Dirección", ancho: true },
];

vistas.pacientes = async (el) => {
  const pacientes = await api("/pacientes?limit=500");
  el.innerHTML = cabecera("Pacientes", `${pacientes.length} pacientes registrados`,
    `<button class="btn" id="nuevo">${ICONO.mas} Nuevo paciente</button>`) + `
    <div class="tarjeta">
      <div class="filtros"><input class="buscador" id="buscar" placeholder="Buscar por nombre o documento"></div>
      <div class="tabla-wrap" id="tabla"></div>
    </div>`;
  const pintar = (lista) => {
    $("#tabla").innerHTML = lista.length ? `<table><thead><tr><th>Paciente</th><th>Documento</th><th>Edad</th><th>Teléfono</th><th>Correo</th><th>Acciones</th></tr></thead>
      <tbody>${lista.map((p) => `<tr>
        <td><div style="display:flex;gap:10px;align-items:center"><div class="avatar" style="width:34px;height:34px;font-size:12px;background:${COLORES[p.id_paciente % 8]}">${iniciales(nombreCompleto(p))}</div>
          <div>${esc(nombreCompleto(p))}<div class="td-sub">${esc(p.direccion || "")}</div></div></div></td>
        <td>${p.tipo_documento} ${esc(p.documento)}</td>
        <td>${edad(p.fecha_nacimiento)} años</td>
        <td>${esc(p.telefono || "—")}</td>
        <td>${esc(p.email || "—")}</td>
        <td><div class="acciones">
          <button class="btn btn-sec btn-chico" onclick="historialPaciente(${p.id_paciente})">Historial</button>
          <button class="btn btn-sec btn-chico" onclick="editarPaciente(${p.id_paciente})">Editar</button>
          <button class="btn btn-texto btn-chico" style="color:var(--error)" onclick="eliminar('pacientes', ${p.id_paciente}, '${esc(nombreCompleto(p))}')">Eliminar</button>
        </div></td></tr>`).join("")}</tbody></table>` : '<div class="vacio">Sin resultados</div>';
  };
  pintar(pacientes);
  $("#buscar").oninput = (e) => {
    const q = e.target.value.toLowerCase();
    pintar(pacientes.filter((p) => (nombreCompleto(p) + " " + p.documento).toLowerCase().includes(q)));
  };
  $("#nuevo").onclick = () => formulario({
    titulo: "Nuevo paciente", campos: CAMPOS_PACIENTE,
    guardar: async (d) => { const p = await api("/pacientes", { method: "POST", body: d }); toast(`Paciente ${p.nombres} registrado`); recargar(); },
  });
};

async function editarPaciente(id) {
  const p = await api(`/pacientes/${id}`);
  formulario({
    titulo: `Editar paciente`, campos: CAMPOS_PACIENTE, valores: p,
    guardar: async (d) => { await api(`/pacientes/${id}`, { method: "PUT", body: d }); toast("Paciente actualizado"); recargar(); },
  });
}

async function historialPaciente(id) {
  const [p, h, e] = await Promise.all([api(`/pacientes/${id}`), api(`/pacientes/${id}/historial`), api(`/pacientes/${id}/edad`)]);
  abrirModal({
    titulo: `Historial de ${esc(nombreCompleto(p))}`,
    grande: true,
    cuerpo: `<div class="detalle-grid">
        <div><span>Documento</span>${p.tipo_documento} ${esc(p.documento)}</div>
        <div><span>Edad (fn_edad_paciente)</span>${e.edad} años</div>
        <div><span>Teléfono</span>${esc(p.telefono || "—")}</div>
        <div><span>Correo</span>${esc(p.email || "—")}</div>
      </div>
      ${h.length ? `<table><thead><tr><th>Fecha</th><th>Médico</th><th>Motivo</th><th>Estado</th><th></th></tr></thead><tbody>
        ${h.map((c) => `<tr><td>${fechaHora(c.fecha_hora)}</td><td>${esc(c.medico)}<div class="td-sub">${esc(c.especialidad)}</div></td>
          <td>${esc(c.motivo || "—")}</td><td>${badge(c.estado)}</td>
          <td><button class="btn btn-texto btn-chico" onclick="verCita(${c.id_cita})">Ver</button></td></tr>`).join("")}
      </tbody></table>` : '<div class="vacio">El paciente no tiene citas</div>'}`,
  });
}

async function eliminar(recurso, id, nombre) {
  if (!(await confirmar(`¿Eliminar <b>${nombre}</b>? Esta acción no se puede deshacer.`, "Eliminar"))) return;
  try { await api(`/${recurso}/${id}`, { method: "DELETE" }); toast(`${nombre} eliminado`); recargar(); }
  catch (e) { toast(e.message.includes("llave") || e.message.includes("foreign") ? `No se puede eliminar: tiene registros asociados (citas, médicos o fórmulas).` : e.message, "error"); }
}

// =====================================================================
// MÉDICOS
// =====================================================================
const camposMedico = () => [
  { n: "nombres", l: "Nombres", req: true },
  { n: "apellidos", l: "Apellidos", req: true },
  { n: "documento", l: "Documento", req: true },
  { n: "registro_medico", l: "Registro médico", req: true },
  { n: "email", l: "Correo", tipo: "email", req: true },
  { n: "telefono", l: "Teléfono" },
  { n: "id_especialidad", l: "Especialidad", tipo: "select", req: true, entero: true,
    opciones: cat.especialidades.map((e) => [e.id_especialidad, e.nombre]) },
  { n: "activo", l: "Estado", tipo: "checkbox", texto: "Activo (puede recibir citas)" },
];

vistas.medicos = async (el) => {
  const [resumen] = await Promise.all([api("/reportes/medicos"), cargarCatalogos()]);
  const stats = Object.fromEntries(resumen.map((r) => [r.id_medico, r]));
  el.innerHTML = cabecera("Médicos", `${cat.medicos.length} profesionales`,
    `<button class="btn" id="nuevo">${ICONO.mas} Nuevo médico</button>`) + `
    <div class="grid grid-medicos">${cat.medicos.map((m) => {
      const s = stats[m.id_medico] || {};
      return `<div class="tarjeta medico-card ${m.activo ? "" : "inactivo"}">
        <div class="medico-top"><div class="avatar" style="background:${COLORES[m.id_especialidad % 8]}">${iniciales(nombreCompleto(m))}</div>
          <div><div class="medico-nombre">${esc(nombreCompleto(m))}</div>
          <div class="td-sub">${esc(nombreEsp(m.id_especialidad))} · ${esc(m.registro_medico)}${m.activo ? "" : " · INACTIVO"}</div></div></div>
        <div class="medico-stats">
          <div><b>${s.programadas ?? 0}</b><span>Programadas</span></div>
          <div><b>${s.atendidas ?? 0}</b><span>Atendidas</span></div>
          <div><b>${s.pct_inasistencia ?? 0}%</b><span>Inasistencia</span></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="td-sub">Facturado: <b style="color:var(--texto)">${dinero(s.total_facturado)}</b></span>
          <div class="acciones"><button class="btn btn-sec btn-chico" onclick="detalleMedico(${m.id_medico})">Agenda</button>
          <button class="btn btn-sec btn-chico" onclick="editarMedico(${m.id_medico})">Editar</button></div>
        </div></div>`;
    }).join("")}</div>`;
  $("#nuevo").onclick = () => formulario({
    titulo: "Nuevo médico", campos: camposMedico(),
    guardar: async (d) => {
      const m = await api("/medicos", { method: "POST", body: d });
      for (const dia of [1, 2, 3, 4, 5]) for (const [i, f] of [["08:00", "12:00"], ["14:00", "18:00"]])
        await api("/horarios", { method: "POST", body: { id_medico: m.id_medico, dia_semana: dia, hora_inicio: i, hora_fin: f } });
      toast(`Médico registrado con horario L-V 8-12 y 14-18`); recargar();
    },
  });
};

async function editarMedico(id) {
  const m = await api(`/medicos/${id}`);
  formulario({
    titulo: "Editar médico", campos: camposMedico(), valores: m,
    guardar: async (d) => { await api(`/medicos/${id}`, { method: "PUT", body: d }); toast("Médico actualizado"); recargar(); },
  });
}

async function detalleMedico(id) {
  const [m, horarios, agenda] = await Promise.all([api(`/medicos/${id}`), api(`/medicos/${id}/horarios`), api(`/medicos/${id}/agenda`)]);
  const porDia = {};
  horarios.forEach((h) => (porDia[h.dia_semana] ??= []).push(`${h.hora_inicio.slice(0, 5)}–${h.hora_fin.slice(0, 5)}`));
  const hoy = new Date(), ini = `${hoy.getFullYear()}-01-01`;
  const md = abrirModal({
    titulo: `${esc(nombreCompleto(m))} · ${esc(nombreEsp(m.id_especialidad))}`,
    grande: true,
    cuerpo: `<div class="seccion-titulo" style="margin-top:0">Horario semanal</div>
      <div class="detalle-grid">${Object.entries(porDia).map(([d, f]) => `<div><span>${DIAS[d]}</span>${f.join(" · ")}</div>`).join("") || "Sin horario"}</div>
      <div class="seccion-titulo">Facturación (fn_total_facturado)</div>
      <div class="filtros" style="margin-bottom:0">
        <div class="campo"><label>Desde</label><input type="date" id="fd" value="${ini}"></div>
        <div class="campo"><label>Hasta</label><input type="date" id="fh" value="${iso(hoy)}"></div>
        <button class="btn btn-sec" id="calc">Calcular</button><div class="kpi-valor" id="total" style="margin-left:10px"></div>
      </div>
      <div class="seccion-titulo">Agenda (${agenda.length} citas)</div>
      ${agenda.length ? `<table><thead><tr><th>Fecha</th><th>Paciente</th><th>Motivo</th><th>Estado</th></tr></thead><tbody>
        ${agenda.map((c) => `<tr><td>${fechaHora(c.fecha_hora)}</td><td>${esc(c.paciente)}</td><td>${esc(c.motivo || "—")}</td><td>${badge(c.estado)}</td></tr>`).join("")}
      </tbody></table>` : '<div class="vacio">Sin citas</div>'}`,
  });
  const calc = async () => { const r = await api(`/medicos/${id}/facturado?desde=${$("#fd", md).value}&hasta=${$("#fh", md).value}`); $("#total", md).textContent = dinero(r.total); };
  $("#calc", md).onclick = calc; calc();
}

// =====================================================================
// FARMACIA / INVENTARIO
// =====================================================================
const CAMPOS_MED = [
  { n: "nombre", l: "Nombre y concentración", req: true, ancho: true },
  { n: "presentacion", l: "Presentación" },
  { n: "precio_unitario", l: "Precio unitario", tipo: "number", req: true },
  { n: "stock", l: "Stock actual", tipo: "number", req: true },
  { n: "stock_minimo", l: "Stock mínimo", tipo: "number", req: true, def: 10 },
];
let soloBajo = false;

vistas.inventario = async (el) => {
  const inv = await api(`/reportes/inventario?solo_bajo=${soloBajo}`);
  el.innerHTML = cabecera("Farmacia", "Inventario de medicamentos. El stock se descuenta automáticamente al recetar (trigger).",
    `<button class="btn" id="nuevo">${ICONO.mas} Nuevo medicamento</button>`) + `
    <div class="tarjeta">
      <div class="tarjeta-cab"><div class="tabs"><button class="${soloBajo ? "" : "activo"}" id="tTodos">Todos</button>
        <button class="${soloBajo ? "activo" : ""}" id="tBajo">Stock bajo</button></div></div>
      <div class="tabla-wrap">${inv.length ? `<table><thead><tr><th>Medicamento</th><th>Stock</th><th>Mínimo</th><th>Nivel</th><th>Unid. recetadas</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
        ${inv.map((i) => `<tr><td><b>${esc(i.nombre)}</b><div class="td-sub">${esc(i.presentacion || "")}</div></td>
          <td><b>${i.stock}</b></td><td>${i.stock_minimo}</td>
          <td style="min-width:120px"><div class="barra ${i.estado_stock === "BAJO" ? "roja" : ""}"><div style="width:${Math.min(100, (100 * i.stock) / Math.max(1, i.stock_minimo * 5))}%"></div></div></td>
          <td>${i.unidades_recetadas}</td><td><span class="badge b-${i.estado_stock}">${i.estado_stock}</span></td>
          <td><div class="acciones"><button class="btn btn-sec btn-chico" onclick="editarMedicamento(${i.id_medicamento})">Editar / reabastecer</button>
            <button class="btn btn-texto btn-chico" style="color:var(--error)" onclick="eliminar('medicamentos', ${i.id_medicamento}, '${esc(i.nombre)}')">Eliminar</button></div></td></tr>`).join("")}
      </tbody></table>` : '<div class="vacio">Ningún medicamento con stock bajo 🎉</div>'}</div>
    </div>`;
  $("#tTodos").onclick = () => { soloBajo = false; recargar(); };
  $("#tBajo").onclick = () => { soloBajo = true; recargar(); };
  $("#nuevo").onclick = () => formulario({
    titulo: "Nuevo medicamento", campos: CAMPOS_MED,
    guardar: async (d) => { await api("/medicamentos", { method: "POST", body: d }); toast("Medicamento agregado"); recargar(); },
  });
};

async function editarMedicamento(id) {
  const m = await api(`/medicamentos/${id}`);
  formulario({
    titulo: "Editar medicamento", campos: CAMPOS_MED, valores: m,
    guardar: async (d) => { await api(`/medicamentos/${id}`, { method: "PUT", body: d }); toast("Medicamento actualizado"); recargar(); },
  });
}

// =====================================================================
// REPORTES
// =====================================================================
vistas.reportes = async (el) => {
  const [resumen, auditoria] = await Promise.all([api("/reportes/medicos"), api("/reportes/auditoria?limit=100")]);
  const tot = (k) => resumen.reduce((s, r) => s + Number(r[k]), 0);
  el.innerHTML = cabecera("Reportes", "Indicadores generados con la vista vw_resumen_medico y la auditoría automática") + `
    <div class="grid grid-kpi">
      ${kpi(ICONO.cal, "i-azul", tot("total_citas"), "Citas totales")}
      ${kpi(ICONO.ok, "i-verde", tot("atendidas"), "Atendidas")}
      ${kpi(ICONO.alerta, "i-rojo", tot("inasistencias"), "Inasistencias")}
      ${kpi(ICONO.plata, "i-ambar", dinero(tot("total_facturado")), "Facturación total")}
    </div>
    <div class="tarjeta" style="margin-bottom:18px"><h2>Desempeño por médico</h2><div class="tabla-wrap"><table>
      <thead><tr><th>Médico</th><th>Total</th><th>Programadas</th><th>Atendidas</th><th>Canceladas</th><th>No asistió</th><th>% inasistencia</th><th>Facturado</th></tr></thead>
      <tbody>${resumen.map((r) => `<tr><td><b>${esc(r.medico)}</b><div class="td-sub">${esc(r.especialidad)}</div></td>
        <td>${r.total_citas}</td><td>${r.programadas}</td><td>${r.atendidas}</td><td>${r.canceladas}</td><td>${r.inasistencias}</td>
        <td style="min-width:140px"><div style="display:flex;gap:8px;align-items:center"><div class="barra roja" style="flex:1"><div style="width:${r.pct_inasistencia || 0}%"></div></div>${r.pct_inasistencia ?? 0}%</div></td>
        <td><b>${dinero(r.total_facturado)}</b></td></tr>`).join("")}</tbody></table></div></div>
    <div class="tarjeta"><h2>Auditoría de citas (trigger trg_auditoria_cita)</h2><div class="tabla-wrap"><table>
      <thead><tr><th>Fecha del evento</th><th>Cita</th><th>Operación</th><th>Cambio</th><th>Usuario BD</th></tr></thead>
      <tbody>${auditoria.map((a) => `<tr><td>${fechaHora(a.fecha_evento)}</td>
        <td><button class="btn btn-texto btn-chico" onclick="verCita(${a.id_cita})">#${a.id_cita}</button></td>
        <td><span class="badge b-${a.operacion}">${a.operacion}</span></td>
        <td>${a.operacion === "INSERT" ? `Creada · ${ESTADOS[a.estado_nuevo]} · ${fechaHora(a.fecha_nueva)}` :
          `${ESTADOS[a.estado_anterior] || "—"} → ${ESTADOS[a.estado_nuevo] || "—"}`}</td>
        <td>${esc(a.usuario_bd)}</td></tr>`).join("")}</tbody></table></div></div>`;
};

// =====================================================================
// ESPECIALIDADES
// =====================================================================
const CAMPOS_ESP = [
  { n: "nombre", l: "Nombre", req: true },
  { n: "valor_consulta", l: "Valor de la consulta", tipo: "number", req: true },
  { n: "descripcion", l: "Descripción", tipo: "textarea", ancho: true },
];

vistas.especialidades = async (el) => {
  const [esp] = await Promise.all([api("/especialidades"), cargarCatalogos()]);
  el.innerHTML = cabecera("Especialidades", "El valor de la consulta depende de la especialidad",
    `<button class="btn" id="nuevo">${ICONO.mas} Nueva especialidad</button>`) + `
    <div class="tarjeta"><div class="tabla-wrap"><table>
      <thead><tr><th>Especialidad</th><th>Descripción</th><th>Médicos</th><th>Valor consulta</th><th>Acciones</th></tr></thead>
      <tbody>${esp.map((e) => `<tr><td><b>${esc(e.nombre)}</b></td><td>${esc(e.descripcion || "—")}</td>
        <td>${cat.medicos.filter((m) => m.id_especialidad === e.id_especialidad).length}</td>
        <td><b>${dinero(e.valor_consulta)}</b></td>
        <td><div class="acciones"><button class="btn btn-sec btn-chico" onclick="editarEsp(${e.id_especialidad})">Editar</button>
          <button class="btn btn-texto btn-chico" style="color:var(--error)" onclick="eliminar('especialidades', ${e.id_especialidad}, '${esc(e.nombre)}')">Eliminar</button></div></td></tr>`).join("")}
      </tbody></table></div></div>`;
  $("#nuevo").onclick = () => formulario({
    titulo: "Nueva especialidad", campos: CAMPOS_ESP,
    guardar: async (d) => { await api("/especialidades", { method: "POST", body: d }); toast("Especialidad creada"); recargar(); },
  });
};

async function editarEsp(id) {
  const e = await api(`/especialidades/${id}`);
  formulario({
    titulo: "Editar especialidad", campos: CAMPOS_ESP, valores: e,
    guardar: async (d) => { await api(`/especialidades/${id}`, { method: "PUT", body: d }); toast("Especialidad actualizada"); recargar(); },
  });
}

// ------------------------------------------------------------- arranque
async function verificarBD() {
  try {
    await api("/health");
    $("#punto-bd").className = "punto ok"; $("#texto-bd").textContent = "Base de datos conectada";
  } catch {
    $("#punto-bd").className = "punto mal"; $("#texto-bd").textContent = "Sin conexión a la BD";
  }
}
verificarBD();
setInterval(verificarBD, 30000);
navegar();
