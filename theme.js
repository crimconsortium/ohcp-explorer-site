// Light or dark: the visitor's choice is kept in this browser only; otherwise the device setting is followed. Same behaviour as the CrimConsortium dashboards.
(function () {
  var KEY = "ohcp-explorer:theme", root = document.documentElement;
  function saved() { try { var t = localStorage.getItem(KEY); return t === "light" || t === "dark" ? t : null; } catch (e) { return null; } }
  function system() { return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
  function label() {
    var b = document.querySelector("[data-theme-toggle]"); if (!b) return;
    var dark = root.getAttribute("data-theme") === "dark";
    b.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode"); b.title = b.getAttribute("aria-label");
  }
  root.setAttribute("data-theme", saved() || system());
  document.addEventListener("DOMContentLoaded", label);
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("[data-theme-toggle]")) return;
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next); try { localStorage.setItem(KEY, next); } catch (x) {} label();
  });
  if (window.matchMedia) try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (ev) { if (!saved()) { root.setAttribute("data-theme", ev.matches ? "dark" : "light"); label(); } }); } catch (x) {}
})();
