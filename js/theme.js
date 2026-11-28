/* Site chrome: light/dark theme toggle (initial theme is applied pre-paint by
   the inline snippet in each page's <head>) and the mobile menu drawer. */
(function () {
  "use strict";

  var root = document.documentElement;
  var toggles = Array.prototype.slice.call(document.querySelectorAll(".theme-toggle"));
  var meta = document.querySelector('meta[name="theme-color"]');

  function apply(theme) {
    root.dataset.theme = theme;
    toggles.forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(theme === "light"));
      btn.setAttribute("aria-label", theme === "light" ? "Switch to dark theme" : "Switch to light theme");
    });
    if (meta) meta.setAttribute("content", theme === "light" ? "#faf6ee" : "#0f0d0b");
  }

  // Sync the button labels/pressed state with the theme the page loaded in
  apply(root.dataset.theme === "light" ? "light" : "dark");
  toggles.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = root.dataset.theme === "light" ? "dark" : "light";
      apply(next);
      try { localStorage.setItem("bello-theme", next); } catch (e) { /* private mode */ }
    });
  });

  /* ---------- Mobile menu drawer ---------- */

  var menuBtn = document.getElementById("menuBtn");
  var menu = document.getElementById("mobileMenu");

  function setMenu(open) {
    if (!menuBtn || !menu) return;
    menu.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }

  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () {
      setMenu(!menu.classList.contains("open"));
    });
    // close after choosing a destination
    menu.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setMenu(false);
    });
    // the drawer only exists visually on phones; reset if the viewport grows
    window.addEventListener("resize", function () {
      if (window.innerWidth > 640) setMenu(false);
    });
  }

  /* ---------- Scroll reveal ---------- */
  // Content rises in as it enters the viewport, staggered within a group.
  // Only armed by JS (html.js-reveal), never for reduced-motion users, and
  // anything already on screen at load is shown immediately.

  (function reveal() {
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var SELECTOR = [
      ".section-head", ".proof-item", ".job-tile", ".featured-grid .card", ".about-media img",
      ".split > div:not(.about-media)", ".testimonial-feature", ".review", ".score-card",
      ".step", ".faq", ".faq-ask", ".action-card", ".cta-band", ".family-plain", ".contact-grid > .form-card"
    ].join(",");
    var els = Array.prototype.slice.call(document.querySelectorAll(SELECTOR));
    if (!els.length) return;
    root.classList.add("js-reveal");

    var vh = window.innerHeight;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add("is-shown");
        io.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px -8% 0px" });

    els.forEach(function (el) {
      // stagger siblings of the same kind: 0, 70, 140 … ms (capped)
      var sibs = el.parentNode ? Array.prototype.filter.call(el.parentNode.children, function (c) {
        return c.matches && c.matches(SELECTOR);
      }) : [el];
      el.style.setProperty("--reveal-delay", Math.min(sibs.indexOf(el), 5) * 70 + "ms");
      el.classList.add("reveal");
      if (el.getBoundingClientRect().top < vh) el.classList.add("is-shown");
      else io.observe(el);
    });
  })();

  /* ---------- Count-up numbers ---------- */
  // [data-countup] numbers tick up from data-from (default 0) when first seen.
  // The final value is already in the HTML, so no-JS and reduced-motion
  // visitors simply see it.

  (function countUp() {
    var els = document.querySelectorAll("[data-countup]");
    if (!els.length || !("IntersectionObserver" in window)) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        var el = en.target, to = +el.dataset.countup, from = +(el.dataset.from || 0);
        var t0 = null, dur = 1100;
        (function tick(t) {
          if (t0 === null) t0 = t;
          var k = Math.min(1, (t - t0) / dur);
          var eased = 1 - Math.pow(1 - k, 3);
          el.textContent = Math.round(from + (to - from) * eased);
          if (k < 1) requestAnimationFrame(tick);
        })(performance.now());
      });
    }, { threshold: 0.6 });
    els.forEach(function (el) { io.observe(el); });
  })();

  /* ---------- Hero embers ---------- */
  // Sparks drifting up off the emblem, like the grinder's going in the back.
  // Cheap: ~50 particles, paused off-screen / in background tabs, and skipped
  // entirely for reduced-motion users.

  (function embers() {
    var hero = document.querySelector(".hero");
    if (!hero || !window.requestAnimationFrame) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var canvas = document.createElement("canvas");
    canvas.className = "hero-embers";
    canvas.setAttribute("aria-hidden", "true");
    hero.insertBefore(canvas, hero.firstChild);
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var W = 0, H = 0, dpr = 1, parts = [], running = false, visible = true, last = 0;
    var art = hero.querySelector(".hero-art");
    var srcX = 0.72, srcY = 0.62; // spawn focus (fraction of hero), re-measured on resize

    function measure() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = hero.clientWidth;
      H = hero.clientHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (art) {
        var hr = hero.getBoundingClientRect(), ar = art.getBoundingClientRect();
        srcX = (ar.left + ar.width / 2 - hr.left) / W;
        srcY = (ar.top + ar.height * 0.7 - hr.top) / H;
      }
    }

    function spawn(initial) {
      var spread = Math.min(W * 0.32, 260);
      return {
        x: srcX * W + (Math.random() - 0.5) * spread * 2,
        y: initial ? Math.random() * H : srcY * H + Math.random() * 60,
        vy: 18 + Math.random() * 46,          // px / s upward
        sway: Math.random() * Math.PI * 2,
        swayAmp: 6 + Math.random() * 18,
        r: 0.8 + Math.random() * 2.2,
        life: 0,
        max: 3 + Math.random() * 4.5          // seconds
      };
    }

    function init() {
      measure();
      var n = W < 640 ? 30 : 70;
      parts = [];
      for (var i = 0; i < n; i++) parts.push(spawn(true));
    }

    function frame(t) {
      if (!running) return;
      var dt = Math.min(0.05, (t - (last || t)) / 1000);
      last = t;
      var light = root.dataset.theme === "light";
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = light ? "source-over" : "lighter";
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.life += dt;
        p.y -= p.vy * dt;
        p.sway += dt * 1.6;
        var x = p.x + Math.sin(p.sway) * p.swayAmp;
        var k = p.life / p.max;               // 0 → 1 across its life
        if (k >= 1 || p.y < -10) { parts[i] = spawn(false); continue; }
        // gold when young, cooling to ember red; fade in fast, out slow
        var a = (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88) * (0.55 + 0.45 * Math.sin(t / 90 + i));
        var g = Math.round(215 - 150 * k), b = Math.round(70 - 50 * k);
        ctx.fillStyle = "rgba(255," + g + "," + b + "," + (a * (light ? 0.6 : 1)).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        if (!light && p.r > 1.4) {            // a soft glow on the bigger sparks
          ctx.fillStyle = "rgba(255," + g + ",40," + (a * 0.16).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(x, p.y, p.r * 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      requestAnimationFrame(frame);
    }

    function setRunning(on) {
      on = on && visible && !document.hidden;
      if (on === running) return;
      running = on;
      last = 0;
      if (on) requestAnimationFrame(frame);
    }

    init();
    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(init, 150);
    });
    document.addEventListener("visibilitychange", function () { setRunning(true); });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        setRunning(true);
      }).observe(hero);
    }
    setRunning(true);
  })();

  /* ---------- Live shop status (open now / opens at…) ---------- */
  // Hours are the shop's real hours in Webster, MA (Eastern time), whatever
  // timezone the visitor is in: M–F 8–5, Sat 8–12, Sun closed.

  var HOURS = { 1: [8, 17], 2: [8, 17], 3: [8, 17], 4: [8, 17], 5: [8, 17], 6: [8, 12] };
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function fmtHour(h) {
    return (h % 12 || 12) + (h < 12 ? " AM" : " PM");
  }

  function shopNow() {
    try {
      var parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23"
      }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return {
        day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday),
        mins: parseInt(o.hour, 10) * 60 + parseInt(o.minute, 10)
      };
    } catch (e) { return null; }
  }

  function shopStatus() {
    var now = shopNow();
    if (!now || now.day < 0) return null;
    var today = HOURS[now.day];
    if (today && now.mins >= today[0] * 60 && now.mins < today[1] * 60) {
      var left = today[1] * 60 - now.mins;
      return {
        open: true,
        text: left <= 60
          ? "Open now · closes at " + fmtHour(today[1]) + " — call or text now"
          : "Open now · until " + fmtHour(today[1]) + " today"
      };
    }
    // find the next opening
    for (var i = 0; i < 8; i++) {
      var d = (now.day + i) % 7;
      var h = HOURS[d];
      if (!h) continue;
      if (i === 0 && now.mins >= h[0] * 60) continue;
      var when = i === 0 ? "today" : i === 1 ? "tomorrow" : DAYS[d];
      return {
        open: false,
        next: when + " at " + fmtHour(h[0]),
        text: "Closed now · opens " + when + " at " + fmtHour(h[0]) + " — a quote sent now is waiting when Kris opens up"
      };
    }
    return null;
  }

  function renderStatus() {
    var s = shopStatus();
    document.querySelectorAll("[data-shop-status]").forEach(function (el) {
      if (!s) { el.hidden = true; return; }
      el.classList.toggle("is-open", s.open);
      el.classList.toggle("is-closed", !s.open);
      el.innerHTML = '<span class="status-dot" aria-hidden="true"></span>' + s.text;
      el.hidden = false;
    });
  }
  renderStatus();
  setInterval(renderStatus, 60000);

  // Contact page hours table: mark today's row (shop's timezone)
  (function markToday() {
    var t = document.getElementById("hoursTable");
    var now = shopNow();
    if (!t || !now) return;
    var row = t.querySelector('tr[data-day="' + now.day + '"]');
    if (row) {
      row.classList.add("is-today");
      row.querySelector("th").insertAdjacentHTML("beforeend", ' <span class="today-tag">Today</span>');
    }
  })();

  /* ---------- Resume an unfinished quote ---------- */
  // quote.js autosaves drafts. If someone started one and wandered off to the
  // gallery (or came back next week), bring it back to them on every page.
  // Dismissing hides it for this visit only; the draft itself is kept.

  (function resumeQuote() {
    if (/\/quote(\.html)?$/.test(location.pathname)) return;
    var d;
    try {
      if (sessionStorage.getItem("bello-resume-dismissed")) return;
      d = JSON.parse(localStorage.getItem("bello-quote-draft") || "null");
    } catch (e) { return; }
    if (!d || !d.fields || Date.now() - (d.t || 0) > 30 * 864e5) return;
    var f = d.fields;
    var started = f.serviceType || f.vehicle || f.designIdea || f.custName ||
      (d.parts || []).some(function (p) { return (p[0] + p[1]).trim(); });
    if (!started) return;

    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    var what = [f.serviceType, f.vehicle].filter(Boolean).map(esc).join(" &middot; ") || "Your request";
    var step = Math.min(3, (+d.step || 0) + 1);

    var el = document.createElement("aside");
    el.className = "resume-quote";
    el.setAttribute("aria-label", "Unfinished quote");
    el.innerHTML =
      '<div class="rq-bar" aria-hidden="true"><span style="width:' + Math.round(step / 3 * 100) + '%"></span></div>' +
      '<div class="rq-body"><p class="rq-kicker">Pick up your quote &middot; step ' + step + ' of 3</p>' +
      '<p class="rq-what">' + what + '</p></div>' +
      '<a class="btn btn-primary btn-sm" href="/quote">Finish it <span aria-hidden="true">&rarr;</span></a>' +
      '<button type="button" class="rq-close" aria-label="Not now">&times;</button>';
    document.body.appendChild(el);
    document.body.classList.add("has-resume");
    requestAnimationFrame(function () { el.classList.add("is-in"); });

    el.querySelector(".rq-close").addEventListener("click", function () {
      el.remove();
      document.body.classList.remove("has-resume");
      try { sessionStorage.setItem("bello-resume-dismissed", "1"); } catch (e) { /* ignore */ }
    });
  })();

  /* ---------- Season bar ---------- */
  // The bike business is seasonal, so the pitch is too. June–Sept runs the
  // shop's real 10% motorcycle summer special; the rest of the year it's a
  // scheduling nudge (no invented discounts). Dismissal lasts for the season.

  (function seasonBar() {
    var now = shopNow();
    var month;
    try {
      month = +new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric" }).format(new Date());
    } catch (e) { month = new Date().getMonth() + 1; }
    if (!now || !month) return;

    var year = new Date().getFullYear();
    var season, msg, cta;
    if (month >= 6 && month <= 9) {
      season = "summer-" + year;
      msg = "<strong>Summer bike special:</strong> 10% off motorcycle work, June through September.";
      cta = "Claim it";
    } else if (month >= 3 && month <= 5) {
      season = "spring-" + year;
      msg = "<strong>Riding season's coming.</strong> Get your bike in before the spring rush.";
      cta = "Book a spot";
    } else {
      season = "winter-" + (month >= 10 ? year : year - 1);
      msg = "<strong>Bike parked for winter?</strong> That's the time to paint it. Ride it fresh in spring.";
      cta = "Get on the schedule";
    }

    var KEY = "bello-season-dismissed";
    try { if (localStorage.getItem(KEY) === season) return; } catch (e) { /* show it */ }

    var bar = document.createElement("div");
    bar.className = "season-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Seasonal note");
    bar.innerHTML =
      '<div class="container season-inner"><p>' + msg + ' <a href="/quote?kind=motorcycle">' + cta +
      ' <span aria-hidden="true">&rarr;</span></a></p>' +
      '<button type="button" class="season-close" aria-label="Dismiss seasonal note">&times;</button></div>';
    var header = document.querySelector(".site-header");
    if (!header) return;
    header.parentNode.insertBefore(bar, header);
    bar.querySelector(".season-close").addEventListener("click", function () {
      bar.remove();
      try { localStorage.setItem(KEY, season); } catch (e) { /* ignore */ }
    });
  })();

  /* ---------- Desktop: scan to text Kris ---------- */
  // sms: links do nothing on a desktop, but the phone is right there. Halfway
  // down the page (or after 30s), offer a QR that opens a text to the shop.
  // Dismissal sticks for two weeks. Not on /quote, which has its own flow.

  (function qrCard() {
    var KEY = "bello-qr-dismissed";
    var desktop = window.matchMedia && window.matchMedia("(min-width: 900px) and (pointer: fine)").matches;
    if (!desktop || /\/quote(\.html)?$/.test(location.pathname)) return;
    try {
      if (Date.now() - (+localStorage.getItem(KEY) || 0) < 14 * 864e5) return;
    } catch (e) { /* storage blocked: still fine to show */ }

    var card = document.createElement("aside");
    card.className = "qr-card";
    card.setAttribute("aria-label", "Text the shop from your phone");
    card.innerHTML =
      '<button type="button" class="qr-close" aria-label="Dismiss">&times;</button>' +
      '<img src="images/qr-text-kris.svg" width="116" height="116" alt="QR code that opens a text message to the shop at (508) 461-6432">' +
      '<div class="qr-copy"><p class="qr-title">Text Kris a photo</p>' +
      '<p>Point your phone camera here. It opens a text to the shop, ready to go.</p>' +
      '<p class="qr-num">(508) 461-6432</p></div>';

    var shown = false;
    function show() {
      if (shown) return;
      shown = true;
      document.body.appendChild(card);
      requestAnimationFrame(function () { card.classList.add("is-in"); });
      window.removeEventListener("scroll", onScroll);
    }
    function onScroll() {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0 && window.scrollY / h > 0.45) show();
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    setTimeout(show, 30000);

    card.querySelector(".qr-close").addEventListener("click", function () {
      card.classList.remove("is-in");
      setTimeout(function () { card.remove(); }, 300);
      try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* ignore */ }
    });
  })();

  /* ---------- "Call me back" micro-form ---------- */
  // Two fields for the people who won't fill out a quote but will take a call.
  // Same Web3Forms inbox as the quote form (keep this key in sync with
  // WEB3FORMS_KEY in js/quote.js — that file runs before this deferred one,
  // so the two can't share a variable).

  var CALLBACK_KEY = "e8265f14-1781-4140-ac75-4e40b5917b31";

  function callbackPhoneOk(v) {
    var d = v.replace(/\D/g, "");
    return (d.length === 10 && d[0] !== "0" && d[0] !== "1") || (d.length === 11 && d[0] === "1");
  }

  document.querySelectorAll("[data-callback]").forEach(function (cb) {
    var msg = cb.querySelector(".callback-msg");
    var btn = cb.querySelector("button[type=submit]");
    var nameEl = cb.querySelector('[name="name"]');
    var phoneEl = cb.querySelector('[name="phone"]');

    function say(text, bad) {
      msg.textContent = text;
      msg.classList.toggle("is-error", !!bad);
    }

    cb.addEventListener("input", function (e) {
      e.target.removeAttribute("aria-invalid");
      if (msg.classList.contains("is-error")) say("");
    });

    cb.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = nameEl.value.trim(), phone = phoneEl.value.trim();
      if (!name) { nameEl.setAttribute("aria-invalid", "true"); nameEl.focus(); say("Add your name so Kris knows who he's calling.", true); return; }
      if (!callbackPhoneOk(phone)) { phoneEl.setAttribute("aria-invalid", "true"); phoneEl.focus(); say("Include the area code, e.g. (508) 555-0123.", true); return; }

      btn.disabled = true;
      var label = btn.textContent;
      btn.textContent = "Sending…";
      say("");

      fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: CALLBACK_KEY,
          subject: "Callback request — " + name,
          from_name: "Bello Automotive website",
          botcheck: cb.querySelector('[name="botcheck"]').checked,
          Name: name,
          Phone: phone,
          "Request": "Please call me back about a job.",
          "Sent from page": location.pathname
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (!data.success) throw new Error(data.message || "failed");
          var s = shopStatus();
          var when = s && !s.open && s.next ? " when the shop opens " + s.next : " soon";
          cb.classList.add("is-sent");
          cb.innerHTML =
            '<p class="callback-title">Got it, ' + name.split(/\s+/)[0].replace(/[<>&"]/g, "") + '.</p>' +
            '<p class="callback-sub">Kris will call ' + phone.replace(/[<>&"]/g, "") + when + '. ' +
            'Want to speed it up? <a href="/quote">Add details and photos</a>.</p>';
          cb.setAttribute("tabindex", "-1");
          cb.focus();
        })
        .catch(function () {
          say("Couldn't send that. Call or text (508) 461-6432 instead.", true);
          btn.disabled = false;
          btn.textContent = label;
        });
    });
  });

  /* ---------- Phone action dock (Call / Text / Quote) ---------- */
  // Most visitors are on a phone, standing next to the problem. Put the three
  // ways to reach Kris under their thumb on every page.

  var SHOP_TEL = "+15084616432";
  var onQuotePage = /\/quote(\.html)?$/.test(location.pathname);

  var ICONS = {
    call: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    text: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    quote: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h4"/>',
    photo: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>'
  };

  function dockLink(href, icon, label, cls) {
    return '<a class="dock-btn' + (cls ? " " + cls : "") + '" href="' + href + '">' +
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      ICONS[icon] + "</svg><span>" + label + "</span></a>";
  }

  var dock = document.createElement("nav");
  dock.className = "action-dock";
  dock.setAttribute("aria-label", "Contact the shop");
  dock.innerHTML =
    dockLink("tel:" + SHOP_TEL, "call", "Call") +
    dockLink("sms:" + SHOP_TEL, onQuotePage ? "photo" : "text", onQuotePage ? "Photos" : "Text") +
    (onQuotePage
      ? dockLink("#quoteForm", "quote", "Finish quote", "dock-primary")
      : dockLink("/quote", "quote", "Free quote", "dock-primary"));
  document.body.appendChild(dock);
  document.body.classList.add("has-dock");

  // When the on-screen keyboard is up, a fixed bar just gets in the way
  document.addEventListener("focusin", function (e) {
    if (e.target.matches("input, textarea, select")) dock.classList.add("is-tucked");
  });
  document.addEventListener("focusout", function () {
    dock.classList.remove("is-tucked");
  });
})();
