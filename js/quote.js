/* ============================================================
   Bello Automotive — Quote Request wizard
   Three steps (job → details → contact), per-step validation,
   autosaved draft, conditional paint fields. Client-side only:
   builds a plain-text request and sends it to the shop via
   Web3Forms, with a mailto fallback.
   ============================================================ */

(function () {
  "use strict";

  var SHOP_EMAIL = "krisfrombelloauto@gmail.com";
  var SHOP_SMS = "+15084616432";
  var DRAFT_KEY = "bello-quote-draft";

  // Web3Forms access key — free key from https://web3forms.com (one key per inbox).
  // FOR NOW: Scott's key (delivers to scottbronder@gmail.com) for testing.
  // Before launch, create a web3forms entry for krisfrombelloauto@gmail.com
  // and swap in that key.
  var WEB3FORMS_KEY = "e8265f14-1781-4140-ac75-4e40b5917b31";

  // Services where paint style / finish are worth asking about
  var PAINT_SERVICES = [
    "Custom paint", "Factory match / OEM repair", "Pinstriping / graphics",
    "Rock chip / crack repair", "Collision repair", "Multiple / not sure yet"
  ];

  var form = document.getElementById("quoteForm");
  var partList = document.getElementById("partList");
  var addPartBtn = document.getElementById("addPart");
  var statusEl = document.getElementById("formStatus");
  var steps = Array.prototype.slice.call(form.querySelectorAll(".form-step"));
  var progress = document.getElementById("wizardProgress");
  var bar = document.getElementById("wizardBar");
  var paintFields = document.getElementById("paintFields");
  var sent = document.getElementById("quoteSent");
  var current = 0;

  /* ---------- Field helpers ---------- */

  function radio(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }

  function val(id) {
    if (id === "serviceType" || id === "vehicleKind" || id === "insured" || id === "drivable") return radio(id);
    var el = document.getElementById(id);
    return el ? el.value.trim() : "";
  }

  function line(label, value) {
    if (!value) return "";
    return label + ": " + value + "\n";
  }

  function isPaintJob() {
    return PAINT_SERVICES.indexOf(radio("serviceType")) !== -1;
  }

  function isCollision() {
    return radio("serviceType") === "Collision repair";
  }

  function isInsured() {
    return isCollision() && radio("insured") === "Yes";
  }

  // Conditional fields: paint questions for paint-type jobs, the insurance
  // panel only for collision (and insurer/claim only when insured)
  function syncPaintFields() {
    paintFields.hidden = !isPaintJob();
    document.getElementById("collisionFields").hidden = !isCollision();
    document.getElementById("insuranceFields").hidden = !isInsured();
  }

  /* ---------- Dynamic "Parts / Work Needed" rows ---------- */

  function addPartRow(name, notes) {
    var row = document.createElement("div");
    row.className = "part-row";

    var nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "part-name";
    nameInput.placeholder = "Part (e.g. tank, front fender, exhaust)";
    nameInput.value = name || "";
    nameInput.setAttribute("aria-label", "Part name");

    var notesInput = document.createElement("input");
    notesInput.type = "text";
    notesInput.className = "part-notes";
    notesInput.placeholder = "Condition / notes (optional)";
    notesInput.value = notes || "";
    notesInput.setAttribute("aria-label", "Part notes");

    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-part";
    removeBtn.textContent = "✕";
    removeBtn.addEventListener("click", function () {
      row.remove();
      labelRemoveButtons();
      if (!partList.children.length) addPartRow();
      saveDraft();
    });

    row.appendChild(nameInput);
    row.appendChild(notesInput);
    row.appendChild(removeBtn);
    partList.appendChild(row);
    labelRemoveButtons();
  }

  // Numbered labels so screen readers can tell identical rows apart
  function labelRemoveButtons() {
    partList.querySelectorAll(".part-row").forEach(function (row, i) {
      row.querySelector(".remove-part").setAttribute("aria-label", "Remove part " + (i + 1));
    });
  }

  function partRows() {
    var out = [];
    partList.querySelectorAll(".part-row").forEach(function (row) {
      out.push([row.querySelector(".part-name").value, row.querySelector(".part-notes").value]);
    });
    return out;
  }

  addPartBtn.addEventListener("click", function () {
    addPartRow();
    var rows = partList.querySelectorAll(".part-name");
    rows[rows.length - 1].focus();
  });

  /* ---------- Build the plain-text request ---------- */

  function buildRequest() {
    var parts = [];
    partRows().forEach(function (p) {
      var name = p[0].trim(), notes = p[1].trim();
      if (name || notes) parts.push("  - " + (name || "(part)") + (notes ? " — " + notes : ""));
    });

    var text = "QUOTE REQUEST\n";
    text += "Sent from the Bello Automotive website — " + new Date().toLocaleDateString() + "\n\n";

    text += "CUSTOMER INFO\n";
    text += line("Name", val("custName"));
    text += line("Phone", val("custPhone"));
    text += line("Email", val("custEmail"));
    text += line("Preferred contact", val("prefContact"));

    text += "\nTHE JOB\n";
    text += line("Type of work", val("serviceType"));
    text += line("Coming in", val("vehicleKind"));
    text += line("Vehicle", val("vehicle"));
    if (isCollision()) {
      text += line("Insurance", val("insured"));
      if (isInsured()) {
        text += line("Insurance company", val("insurer"));
        text += line("Claim number", val("claimNo"));
      }
      text += line("Drivable", val("drivable"));
    }
    if (isPaintJob()) {
      text += line("Paint style", val("paintStyle"));
      text += line("Finish", val("finish"));
    }
    text += line("Timeline", val("timeline"));
    text += line("Deadline", val("deadline"));

    text += "\nDETAILS\n";
    text += line("Work / design idea", val("designIdea"));
    text += line("Damage / bodywork", val("damage"));

    text += "\nPARTS / WORK NEEDED\n";
    text += (parts.length ? parts.join("\n") : "  (none listed)") + "\n";

    if (val("extraNotes")) text += "\nNOTES\n" + val("extraNotes") + "\n";

    text += "\n(Photos to follow by text.)\n";
    return text;
  }

  /* ---------- Validation ---------- */

  function validPhone(v) {
    var d = v.replace(/\D/g, "");
    // 10-digit US number, or 11 with a leading 1. Format-agnostic otherwise.
    return (d.length === 10 && d[0] !== "0" && d[0] !== "1") ||
           (d.length === 11 && d[0] === "1");
  }

  function validEmail(v) {
    // Pragmatic plausibility check, not full RFC validation
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  }

  // Validation rules: required-empty message, plus optional format check
  var RULES = [
    { id: "serviceType", err: "serviceType-error", empty: "Pick the closest match. \"Not sure yet\" works too." },
    { id: "custName", err: "custName-error", empty: "Please enter your name." },
    { id: "custPhone", err: "custPhone-error", empty: "Please enter a phone number so the shop can reply.",
      format: validPhone, formatMessage: "That phone number doesn't look complete — include the area code, e.g. (508) 461-6432." },
    { id: "custEmail", err: "custEmail-error", empty: "",
      format: validEmail, formatMessage: "That email address doesn't look right — double-check it for typos." }
  ];

  function stepOf(id) {
    var el = document.getElementById(id);
    var fs = el && el.closest(".form-step");
    return fs ? steps.indexOf(fs) : 0;
  }

  function setFieldError(fieldId, errId, message, hasError) {
    var el = document.getElementById(fieldId);
    var err = document.getElementById(errId);
    if (!el || !err) return !hasError;
    if (hasError) {
      el.setAttribute("aria-invalid", "true");
      err.textContent = message;
      err.hidden = false;
    } else {
      el.removeAttribute("aria-invalid");
      err.hidden = true;
    }
    return !hasError;
  }

  function focusField(id) {
    var el = document.getElementById(id);
    if (!el) return;
    if (el.getAttribute("role") === "radiogroup") el = el.querySelector("input");
    el.focus();
  }

  // Validate the rules on one step (or every step when onlyStep is null).
  // Jumps to and focuses the first bad field. Returns true when valid.
  function validate(onlyStep) {
    var firstBad = null;

    RULES.forEach(function (rule) {
      if (onlyStep !== null && stepOf(rule.id) !== onlyStep) return;
      var v = val(rule.id);
      var bad = false, msg = "";
      if (!v && rule.empty) {
        bad = true;
        msg = rule.empty;
      } else if (v && rule.format && !rule.format(v)) {
        bad = true;
        msg = rule.formatMessage;
      }
      if (!setFieldError(rule.id, rule.err, msg, bad) && !firstBad) firstBad = rule.id;
    });

    // Preferring email means we need the address (only when it's empty —
    // otherwise this would wipe a format error set above)
    if ((onlyStep === null || onlyStep === stepOf("custEmail")) && !val("custEmail")) {
      var wantsEmail = val("prefContact") === "Email";
      if (!setFieldError("custEmail", "custEmail-error",
          "You picked email — please add your address (or switch to text/call).",
          wantsEmail) && !firstBad) {
        firstBad = "custEmail";
      }
    }

    if (firstBad) {
      if (stepOf(firstBad) !== current) showStep(stepOf(firstBad), false);
      focusField(firstBad);
    }
    return !firstBad;
  }

  // Clear a field's error as soon as it becomes valid (never ADD errors mid-typing)
  function clearErrorsOnInput(e) {
    var id = e.target.name === "serviceType" ? "serviceType" : e.target.id;
    RULES.forEach(function (rule) {
      if (rule.id !== id) return;
      var v = val(id);
      var ok = rule.empty ? !!v : true;
      if (ok && rule.format) ok = rule.format(v);
      if (ok) setFieldError(id, rule.err, "", false);
    });
    if (id === "prefContact" && val("prefContact") !== "Email") {
      setFieldError("custEmail", "custEmail-error", "", false);
    }
  }
  form.addEventListener("input", clearErrorsOnInput);
  form.addEventListener("change", clearErrorsOnInput);

  // Format-check non-empty fields on blur so typos surface early
  form.addEventListener("focusout", function (e) {
    var id = e.target.id;
    RULES.forEach(function (rule) {
      if (rule.id !== id || !rule.format) return;
      var v = val(id);
      if (v && !rule.format(v)) setFieldError(id, rule.err, rule.formatMessage, true);
    });
  });

  function flashStatus(msg, ok) {
    statusEl.classList.remove("is-error", "is-success");
    statusEl.classList.add(ok ? "is-success" : "is-error");
    statusEl.textContent = msg;
  }

  /* ---------- Wizard ---------- */

  function showStep(i, scroll) {
    current = Math.max(0, Math.min(steps.length - 1, i));
    steps.forEach(function (fs, n) {
      fs.classList.toggle("is-current", n === current);
      fs.setAttribute("aria-hidden", String(n !== current));
    });
    progress.querySelectorAll("[data-step-dot]").forEach(function (li, n) {
      li.classList.toggle("is-done", n < current);
      li.classList.toggle("is-current", n === current);
      if (n === current) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    bar.style.width = ((current + 1) / steps.length * 100) + "%";
    if (scroll !== false) {
      progress.scrollIntoView({ behavior: "smooth", block: "start" });
      steps[current].focus({ preventScroll: true });
    }
    saveDraft();
  }

  form.addEventListener("click", function (e) {
    if (e.target.closest("[data-next]")) {
      if (validate(current)) showStep(current + 1);
    } else if (e.target.closest("[data-back]")) {
      showStep(current - 1);
    }
  });

  // Enter in a text field on steps 1–2 means "next", not "submit"
  form.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || e.target.tagName === "TEXTAREA" || e.target.type === "submit") return;
    if (current < steps.length - 1) {
      e.preventDefault();
      if (validate(current)) showStep(current + 1);
    }
  });

  form.addEventListener("change", function (e) {
    if (e.target.name === "serviceType" || e.target.name === "insured") syncPaintFields();
  });

  /* ---------- Draft autosave ---------- */
  // People start a quote at the shop counter of their mind and finish it
  // later. Keep what they typed on this device until they send it.

  function saveDraft() {
    if (!sent.hidden) return; // nothing to keep once it's been sent
    try {
      var data = { step: current, fields: {}, parts: partRows(), t: Date.now() };
      form.querySelectorAll("input[name], select[name], textarea[name]").forEach(function (el) {
        if (el.name === "botcheck") return;
        if (el.type === "radio") { if (el.checked) data.fields[el.name] = el.value; }
        else data.fields[el.name] = el.value;
      });
      localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
    } catch (e) { /* private mode / quota: autosave is a nicety */ }
  }

  function loadDraft() {
    try {
      var data = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (!data || !data.fields) return null;
      if (Date.now() - (data.t || 0) > 30 * 864e5) return null; // older than 30 days
      return data;
    } catch (e) { return null; }
  }

  function clearDraft() {
    clearTimeout(saveTimer); // a pending debounced save must not resurrect it
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ }
  }

  function draftHasContent(d) {
    var f = d.fields;
    return !!(f.serviceType || f.custName || f.custPhone || f.vehicle || f.designIdea || f.damage) ||
      d.parts.some(function (p) { return (p[0] + p[1]).trim(); });
  }

  function applyDraft(d) {
    Object.keys(d.fields).forEach(function (name) {
      var els = form.querySelectorAll('[name="' + name + '"]');
      els.forEach(function (el) {
        if (el.type === "radio") el.checked = el.value === d.fields[name];
        else el.value = d.fields[name];
      });
    });
    partList.innerHTML = "";
    (d.parts && d.parts.length ? d.parts : [["", ""]]).forEach(function (p) { addPartRow(p[0], p[1]); });
  }

  var saveTimer;
  form.addEventListener("input", function () {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 300);
  });
  form.addEventListener("change", saveDraft);

  document.getElementById("draftReset").addEventListener("click", function () {
    clearDraft();
    form.reset();
    partList.innerHTML = "";
    addPartRow();
    form.querySelectorAll("[aria-invalid]").forEach(function (el) { el.removeAttribute("aria-invalid"); });
    form.querySelectorAll(".field-error").forEach(function (el) { el.hidden = true; });
    document.getElementById("draftNote").hidden = true;
    syncPaintFields();
    showStep(0);
  });

  /* ---------- Send actions ---------- */

  function subject() {
    return "Quote Request — " + val("custName") +
      (val("serviceType") ? " — " + val("serviceType") : "") +
      (val("vehicle") ? " — " + val("vehicle") : "");
  }

  document.getElementById("emailBtn").addEventListener("click", function () {
    if (!validate(null)) return;
    window.location.href =
      "mailto:" + SHOP_EMAIL +
      "?subject=" + encodeURIComponent(subject()) +
      "&body=" + encodeURIComponent(buildRequest());
  });

  /* ---------- Direct send to the shop (Web3Forms) ---------- */

  var sendBtn = document.getElementById("sendBtn");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!validate(null)) return;

    var payload = Object.fromEntries(new FormData(form));
    if (!isPaintJob()) { delete payload.paintStyle; delete payload.finish; }
    if (!isCollision()) { delete payload.insured; delete payload.drivable; }
    if (!isInsured()) { delete payload.insurer; delete payload.claimNo; }
    payload.access_key = WEB3FORMS_KEY;
    payload.subject = subject();
    payload.from_name = "Bello Automotive website";
    payload["Request details"] = buildRequest();

    var label = sendBtn.textContent;
    sendBtn.disabled = true;
    sendBtn.textContent = "Sending…";
    statusEl.textContent = "";

    fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data.success) throw new Error(data.message || "Submission failed");
        clearDraft();
        showSent();
      })
      .catch(function () {
        flashStatus("Couldn't send automatically — no worries: use the email option below, or call/text (508) 461-6432.", false);
      })
      .then(function () {
        sendBtn.disabled = false;
        sendBtn.textContent = label;
      });
  });

  /* ---------- Sent: hand off to photos ---------- */
  // The request without photos is half a request. Swap the whole form for a
  // next-steps screen whose main button opens a pre-written text to the shop.


  function showSent() {
    var first = val("custName").split(/\s+/)[0];
    var job = [val("serviceType"), val("vehicle")].filter(Boolean).join(", ");
    var body = "Hi Kris, it's " + (val("custName") || "me") + ". Just sent a quote request" +
      (job ? " (" + job + ")" : "") + " from the website. Photos attached:";

    document.getElementById("sentName").textContent = first ? ", " + first : "";
    // "?&body=" is the form both iOS Messages and Android accept
    document.getElementById("sentSms").href = "sms:" + SHOP_SMS + "?&body=" + encodeURIComponent(body);
    document.getElementById("sentEmail").href = "mailto:" + SHOP_EMAIL +
      "?subject=" + encodeURIComponent("Photos for my quote — " + (val("custName") || "website request")) +
      "&body=" + encodeURIComponent(body.replace("Photos attached:", "Photos attached."));

    // sms: links go nowhere useful on most desktops
    var coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    document.getElementById("sentDesk").hidden = coarse;

    // Collision jobs: the photos (and paperwork) that matter most go first
    var list = sent.querySelector(".sent-checklist");
    list.querySelectorAll(".dyn").forEach(function (li) { li.remove(); });
    if (isCollision()) {
      list.insertAdjacentHTML("afterbegin",
        '<li class="dyn"><strong>The damage from three angles</strong>: straight on and both sides</li>' +
        (isInsured() ? '<li class="dyn"><strong>The insurance estimate</strong>, if the adjuster already wrote one</li>' : ""));
    }

    form.hidden = true;
    progress.hidden = true;
    sent.hidden = false;
    sent.scrollIntoView({ behavior: "smooth", block: "start" });
    sent.focus({ preventScroll: true });
  }

  document.getElementById("sentAgain").addEventListener("click", function () {
    form.reset();
    partList.innerHTML = "";
    addPartRow();
    statusEl.textContent = "";
    document.getElementById("draftNote").hidden = true;
    document.getElementById("servicePreset").hidden = true;
    sent.hidden = true;
    form.hidden = false;
    progress.hidden = false;
    syncPaintFields();
    showStep(0);
  });

  /* ---------- Init ---------- */

  var draft = loadDraft();
  if (draft && draftHasContent(draft)) {
    applyDraft(draft);
    document.getElementById("draftNote").hidden = false;
  } else {
    addPartRow();
  }

  // Preselect "Type of work" from ?service= links on the services page
  // (e.g. /quote?service=custom-paint) and confirm it visibly.
  try {
    var svc = new URLSearchParams(window.location.search).get("service");
    if (svc) {
      svc = svc.toLowerCase();
      var match = null;
      form.querySelectorAll('input[name="serviceType"]').forEach(function (opt) {
        if (match) return;
        var slug = opt.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        if (slug === svc || slug.indexOf(svc) === 0 || svc.indexOf(slug) === 0) match = opt;
      });
      if (match) {
        match.checked = true;
        document.getElementById("servicePresetName").textContent = match.value;
        document.getElementById("servicePreset").hidden = false;
      }
    }
    // ?kind=motorcycle|car|parts preselects "What's coming in?"
    var kind = (new URLSearchParams(window.location.search).get("kind") || "").toLowerCase();
    if (kind) {
      form.querySelectorAll('input[name="vehicleKind"]').forEach(function (opt) {
        if (opt.value.toLowerCase().indexOf(kind) === 0 ||
            (kind === "parts" && opt.value === "Loose parts only")) opt.checked = true;
      });
    }
  } catch (e) { /* older browsers: fall through, no preselection */ }

  // Deadline can't be in the past
  var deadline = document.getElementById("deadline");
  if (deadline) deadline.min = new Date().toISOString().slice(0, 10);

  // Switch on the wizard (without JS every step stays visible)
  steps.forEach(function (fs) { fs.setAttribute("tabindex", "-1"); });
  form.classList.add("is-wizard");
  progress.hidden = false;
  syncPaintFields();
  showStep(draft && draftHasContent(draft) ? draft.step || 0 : 0, false);
})();
