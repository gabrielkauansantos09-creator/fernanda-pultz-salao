/* Fernanda Pultz — salão de cabeleireira
   Interações: header ao rolar, menu mobile, revelações e parallax do hero. */

(function () {
  "use strict";

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── ano no rodapé ── */
  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* ── header: estado encolhido ── */
  var head = document.getElementById("head");
  var stuckAt = 40;
  function onHeadScroll() {
    if (!head) return;
    head.classList.toggle("is-stuck", window.scrollY > stuckAt);
  }
  onHeadScroll();

  /* ── menu mobile ── */
  var menuBtn = document.getElementById("menuBtn");
  var nav = document.getElementById("nav");
  function setMenu(open) {
    document.body.classList.toggle("menu-open", open);
    if (menuBtn) {
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      menuBtn.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
    }
  }
  if (menuBtn) {
    menuBtn.addEventListener("click", function () {
      setMenu(!document.body.classList.contains("menu-open"));
    });
  }
  if (nav) {
    nav.addEventListener("click", function (e) {
      var target = e.target;
      if (target && target.closest && target.closest("a") && document.body.classList.contains("menu-open")) {
        setMenu(false);
      }
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && document.body.classList.contains("menu-open")) setMenu(false);
  });
  window.addEventListener("resize", function () {
    if (window.innerWidth > 900 && document.body.classList.contains("menu-open")) setMenu(false);
  });

  /* ── revelações ao entrar na tela ── */
  var items = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  function onScreen(el) {
    var rect = el.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight;
    return rect.top < vh * 0.96 && rect.bottom > 0;
  }

  if (reduce || !("IntersectionObserver" in window)) {
    items.forEach(function (el) { el.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
    );
    // O que já está na tela aparece de imediato; o observer cuida do resto.
    items.forEach(function (el) {
      if (onScreen(el)) el.classList.add("in");
      else io.observe(el);
    });
  }

  /* ── parallax discreto no hero ── */
  var heroImg = document.querySelector(".hero-img");
  var ticking = false;
  function frame() {
    ticking = false;
    if (!heroImg) return;
    var y = window.scrollY;
    if (y < window.innerHeight * 1.2) {
      heroImg.style.transform = "translate3d(0," + (y * 0.16).toFixed(2) + "px,0)";
    }
  }
  if (heroImg && !reduce) {
    window.addEventListener(
      "scroll",
      function () {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(frame);
      },
      { passive: true }
    );
    frame();
  }

  /* ── rolagem: aplica estado do header ── */
  window.addEventListener("scroll", onHeadScroll, { passive: true });
})();
