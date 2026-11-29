/* =====================================================================
   Trazamed · diagrama entidad-relación (SVG, sin dependencias)
   window.ER.dibujar(contenedor, modelo, { alClick })
   modelo = { tablas: [{ nombre, columnas: [{ nombre, tipo, pk, uk, fk: { tabla, columna } | null }] }] }
   window.ER.ESTATICO es el modelo de la landing (generado desde 01_schema.sql);
   en el panel se dibuja el esquema real leído de PostgreSQL (/bd/esquema).
   ===================================================================== */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var COMPACTO =
[{"n":"auditoria_cita","c":[["id_auditoria","bigint","p"],["id_cita","int",""],["operacion","varchar(10)",""],["estado_anterior","varchar(12)",""],["estado_nuevo","varchar(12)",""],["fecha_anterior","timestamp",""],["fecha_nueva","timestamp",""],["usuario_bd","varchar(63)",""],["usuario_app","varchar(80)",""],["fecha_evento","timestamp",""]]},{"n":"cita","c":[["id_cita","int","p"],["id_paciente","int","f:paciente.id_paciente"],["id_medico","int","f:medico.id_medico"],["fecha_hora","timestamp",""],["duracion_min","smallint",""],["motivo","varchar(255)",""],["estado","varchar(12)",""],["fecha_creacion","timestamp",""]]},{"n":"consulta","c":[["id_consulta","int","p"],["id_cita","int","uf:cita.id_cita"],["diagnostico","text",""],["observaciones","text",""],["fecha_atencion","timestamp",""]]},{"n":"especialidad","c":[["id_especialidad","int","p"],["nombre","varchar(80)","u"],["descripcion","text",""],["valor_consulta","numeric(12,2)",""]]},{"n":"formula_detalle","c":[["id_consulta","int","pf:consulta.id_consulta"],["id_medicamento","int","pf:medicamento.id_medicamento"],["cantidad","int",""],["indicaciones","varchar(255)",""]]},{"n":"horario_medico","c":[["id_horario","int","p"],["id_medico","int","f:medico.id_medico"],["dia_semana","smallint",""],["hora_inicio","time without time zone",""],["hora_fin","time without time zone",""]]},{"n":"medicamento","c":[["id_medicamento","int","p"],["nombre","varchar(120)","u"],["presentacion","varchar(80)",""],["stock","int",""],["stock_minimo","int",""],["precio_unitario","numeric(12,2)",""]]},{"n":"medico","c":[["id_medico","int","p"],["documento","varchar(20)","u"],["nombres","varchar(80)",""],["apellidos","varchar(80)",""],["registro_medico","varchar(30)","u"],["email","varchar(120)","u"],["telefono","varchar(20)",""],["id_especialidad","int","f:especialidad.id_especialidad"],["activo","bool",""]]},{"n":"paciente","c":[["id_paciente","int","p"],["tipo_documento","varchar(3)",""],["documento","varchar(20)",""],["nombres","varchar(80)",""],["apellidos","varchar(80)",""],["fecha_nacimiento","date",""],["sexo","char(1)",""],["telefono","varchar(20)",""],["email","varchar(120)",""],["direccion","varchar(200)",""],["fecha_registro","timestamp",""]]},{"n":"pago","c":[["id_pago","int","p"],["id_cita","int","uf:cita.id_cita"],["valor","numeric(12,2)",""],["valor_medicamentos","numeric(12,2)",""],["metodo","varchar(15)",""],["fecha_pago","timestamp",""]]}];

  function desdeCompacto(arr) {
    return { tablas: arr.map(function (t) {
      return { nombre: t.n, columnas: t.c.map(function (c) {
        var letras = c[2].split("f:")[0], m = /f:([^.]+)\.(.+)$/.exec(c[2]);
        return { nombre: c[0], tipo: c[1], pk: letras.indexOf("p") >= 0, uk: letras.indexOf("u") >= 0, fk: m ? { tabla: m[1], columna: m[2] } : null };
      }) };
    }) };
  }

  // Columnas del diagrama (izquierda → derecha). Lo que no esté aquí va en una columna extra.
  var ORDEN = [["especialidad", "medico", "horario_medico"], ["paciente", "cita", "auditoria_cita"], ["pago", "consulta"], ["formula_detalle", "medicamento"]];
  var TIPO = { especialidad: "cat", medico: "cat", paciente: "cat", medicamento: "cat", horario_medico: "cat", cita: "mov", consulta: "mov", pago: "mov", formula_detalle: "mov", auditoria_cita: "aud" };
  var W = 270, GAP_X = 84, GAP_Y = 34, CAB = 34, FILA = 22, PAD = 14;

  var ABR = [["character varying", "varchar"], ["timestamp without time zone", "timestamp"], ["timestamp with time zone", "timestamptz"], ["integer", "int"], ["boolean", "bool"], ["character", "char"], ["time without time zone", "time"]];
  function abr(t) { for (var i = 0; i < ABR.length; i++) if (t.indexOf(ABR[i][0]) === 0) return ABR[i][1] + t.slice(ABR[i][0].length); return t; }

  function el(nombre, attrs, texto) {
    var e = document.createElementNS(NS, nombre);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (texto != null) e.textContent = texto;
    return e;
  }

  function dibujar(cont, modelo, opc) {
    opc = opc || {};
    var tablas = modelo.tablas.filter(function (t) { return t.nombre !== "usuario" && t.nombre !== "limite_intentos"; }), mapa = {};
    tablas.forEach(function (t) { mapa[t.nombre] = t; });
    var colocadas = {}, cols = ORDEN.map(function (c) { return c.filter(function (n) { if (mapa[n]) { colocadas[n] = 1; return true; } }); }).filter(function (c) { return c.length; });
    var extra = tablas.filter(function (t) { return !colocadas[t.nombre]; }).map(function (t) { return t.nombre; });
    while (extra.length) cols.push(extra.splice(0, 3));

    var pos = {}, alto = 0;
    cols.forEach(function (c, i) {
      var y = PAD;
      c.forEach(function (n) {
        var h = CAB + mapa[n].columnas.length * FILA + 8;
        pos[n] = { x: PAD + i * (W + GAP_X), y: y, h: h }; y += h + GAP_Y;
      });
      alto = Math.max(alto, y - GAP_Y + PAD);
    });
    var ancho = PAD * 2 + cols.length * W + (cols.length - 1) * GAP_X + 52; // 52 = margen para las curvas que salen por la derecha

    var svg = el("svg", { "class": "er-svg", viewBox: "0 0 " + ancho + " " + alto, role: "img", "aria-label": "Modelo entidad-relación de la base de datos" });
    svg.style.minWidth = Math.min(ancho, 1000) + "px";
    var rels = el("g", { "class": "er-rels" }), nodos = el("g", {});
    svg.appendChild(rels); svg.appendChild(nodos);

    function filaY(n, col) {
      var i = mapa[n].columnas.findIndex(function (c) { return c.nombre === col; });
      return pos[n].y + CAB + Math.max(i, 0) * FILA + FILA / 2;
    }
    function relacion(de, colDe, a, colA, opciones) {
      if (!pos[de] || !pos[a]) return;
      var A = pos[de], B = pos[a], ya = filaY(de, colDe), yb = filaY(a, colA), d, x1, x2, lx1, lx2, s1, s2;
      if (A.x === B.x) { x1 = A.x + W; x2 = B.x + W; d = "M" + x1 + "," + ya + " C" + (x1 + 56) + "," + ya + " " + (x2 + 56) + "," + yb + " " + x2 + "," + yb; lx1 = x1 + 9; lx2 = x2 + 9; s1 = s2 = "start"; }
      else if (A.x < B.x) { x1 = A.x + W; x2 = B.x; var m = (x1 + x2) / 2; d = "M" + x1 + "," + ya + " C" + m + "," + ya + " " + m + "," + yb + " " + x2 + "," + yb; lx1 = x1 + 9; lx2 = x2 - 9; s1 = "start"; s2 = "end"; }
      else { x1 = A.x; x2 = B.x + W; var m2 = (x1 + x2) / 2; d = "M" + x1 + "," + ya + " C" + m2 + "," + ya + " " + m2 + "," + yb + " " + x2 + "," + yb; lx1 = x1 - 9; lx2 = x2 + 9; s1 = "end"; s2 = "start"; }
      var g = el("g", { "class": "er-rel" + (opciones.trigger ? " er-trg" : ""), "data-a": de, "data-b": a });
      g.appendChild(el("path", { d: d, "class": "er-linea" }));
      g.appendChild(el("circle", { cx: x1, cy: ya, r: 3.5, "class": "er-punto" }));
      g.appendChild(el("text", { x: lx1, y: ya - 6, "text-anchor": s1, "class": "er-card" }, opciones.uno ? "1" : "N"));
      g.appendChild(el("text", { x: lx2, y: yb - 6, "text-anchor": s2, "class": "er-card" }, "1"));
      rels.appendChild(g);
    }

    tablas.forEach(function (t) {
      t.columnas.forEach(function (c) { if (c.fk) relacion(t.nombre, c.nombre, c.fk.tabla, c.fk.columna, { uno: c.pk && t.columnas.filter(function (k) { return k.pk; }).length === 1 || c.uk }); });
    });
    // sin FK a propósito: el historial debe sobrevivir al borrado de la cita (lo llena un trigger)
    if (mapa.auditoria_cita && mapa.cita) relacion("auditoria_cita", "id_cita", "cita", "id_cita", { trigger: true });

    tablas.forEach(function (t) {
      var p = pos[t.nombre], g = el("g", { "class": "er-tabla er-" + (TIPO[t.nombre] || "cat"), "data-t": t.nombre, transform: "translate(" + p.x + "," + p.y + ")" });
      if (opc.alClick) { g.style.cursor = "pointer"; g.addEventListener("click", function () { opc.alClick(t.nombre); }); }
      g.appendChild(el("rect", { width: W, height: p.h, rx: 10, "class": "er-caja" }));
      g.appendChild(el("path", { d: "M0,10 a10,10 0 0 1 10,-10 h" + (W - 20) + " a10,10 0 0 1 10,10 v" + (CAB - 10) + " h-" + W + " z", "class": "er-cab" }));
      g.appendChild(el("text", { x: 14, y: 22, "class": "er-nombre" }, t.nombre));
      g.appendChild(el("text", { x: W - 12, y: 22, "text-anchor": "end", "class": "er-n" }, t.columnas.length + " col"));
      t.columnas.forEach(function (c, i) {
        var y = CAB + i * FILA + 15;
        if (i) g.appendChild(el("line", { x1: 8, x2: W - 8, y1: CAB + i * FILA, y2: CAB + i * FILA, "class": "er-sep" }));
        var marca = c.pk ? "PK" : c.fk ? "FK" : c.uk ? "UK" : "";
        if (marca) g.appendChild(el("text", { x: 12, y: y, "class": "er-marca er-" + marca.toLowerCase() }, marca));
        if (c.pk && c.fk) g.appendChild(el("text", { x: 12, y: y, "class": "er-marca er-fk", dx: 17 }, "FK"));
        g.appendChild(el("text", { x: c.pk && c.fk ? 48 : 34, y: y, "class": "er-col" + (c.pk ? " er-pk-n" : "") }, c.nombre));
        g.appendChild(el("text", { x: W - 12, y: y, "text-anchor": "end", "class": "er-tipo" }, abr(c.tipo)));
      });
      nodos.appendChild(g);
      g.addEventListener("mouseenter", function () { enfocar(svg, t.nombre); });
      g.addEventListener("mouseleave", function () { enfocar(svg, null); });
    });

    var rel = tablas.reduce(function (n, t) { return n + t.columnas.filter(function (c) { return c.fk; }).length; }, 0);
    cont.innerHTML = "";
    var scroll = document.createElement("div"); scroll.className = "er-scroll"; scroll.appendChild(svg); cont.appendChild(scroll);
    var leyenda = document.createElement("div"); leyenda.className = "er-leyenda";
    leyenda.innerHTML = '<span><b class="er-marca-l pk">PK</b> llave primaria</span><span><b class="er-marca-l fk">FK</b> llave foránea</span><span><b class="er-marca-l uk">UK</b> única</span>' +
      '<span><i class="er-rayita"></i> relación 1 : N (el «1» queda en la tabla referenciada)</span><span><i class="er-rayita disc"></i> la llena un trigger (sin FK)</span>' +
      '<span class="er-sug">' + (opc.alClick ? "Clic en una tabla para ver su detalle · " : "") + "Pase el cursor para resaltar sus relaciones</span>";
    cont.appendChild(leyenda);
    return { tablas: tablas.length, relaciones: rel };
  }

  function enfocar(svg, nombre) {
    svg.classList.toggle("er-foco", !!nombre);
    var rel = {};
    svg.querySelectorAll(".er-rel").forEach(function (r) {
      var on = nombre && (r.dataset.a === nombre || r.dataset.b === nombre);
      r.classList.toggle("on", !!on);
      if (on) { rel[r.dataset.a] = 1; rel[r.dataset.b] = 1; }
    });
    svg.querySelectorAll(".er-tabla").forEach(function (t) { t.classList.toggle("on", !!nombre && (t.dataset.t === nombre || !!rel[t.dataset.t])); });
  }

  window.ER = { dibujar: dibujar, ESTATICO: desdeCompacto(COMPACTO) };
})();
