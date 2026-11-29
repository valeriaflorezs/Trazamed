/* Trazamed · Liquid glass: filtro de refracción y reflejo especular que sigue al puntero */
(function () {
  // filtro SVG de refracción (se usa en backdrop-filter del menú superior en Chromium)
  var ns = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.style.cssText = "position:absolute;pointer-events:none";
  svg.innerHTML = '<filter id="lg-refrac" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="2" seed="7" result="n"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G"/></filter>';
  document.body.appendChild(svg);

  var SEL = ".card,.t,.topnav-in,.site-top .wrap,.modal,.caja,.kpi";
  var raf = 0, ultimo = null;
  document.addEventListener("pointermove", function (e) {
    var el = e.target.closest && e.target.closest(SEL);
    if (!el) return;
    ultimo = { el: el, x: e.clientX, y: e.clientY };
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0; if (!ultimo) return;
      var r = ultimo.el.getBoundingClientRect();
      ultimo.el.style.setProperty("--mx", (ultimo.x - r.left) + "px");
      ultimo.el.style.setProperty("--my", (ultimo.y - r.top) + "px");
    });
  }, { passive: true });
})();
