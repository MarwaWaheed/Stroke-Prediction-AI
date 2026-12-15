(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;

  /* ================= language ================= */
  let lang = localStorage.getItem("ng-lang") === "ar" ? "ar" : "en";
  const t = (key, vars) => {
    let s = (I18N[lang] && I18N[lang][key]) ?? I18N.en[key] ?? key;
    if (vars) for (const k in vars) s = s.replace(`{${k}}`, vars[k]);
    return s;
  };
  let current = null, baseline = null, metrics = null, active = null;
  const THRESHOLD_KEY = "ng-threshold";
  try {
    const savedThreshold = Number(localStorage.getItem(THRESHOLD_KEY));
    if (savedThreshold >= 10 && savedThreshold <= 90) $("#threshold").value = savedThreshold;
  } catch { /* private browsing may disable local storage */ }
  const currentThreshold = () => Number($("#threshold").value) / 100;
  function updateThresholdLabel() {
    const v = Number($("#threshold").value);
    $("#threshold-value").textContent = `${v}%`;
    $(".scale-bar").style.setProperty("--t", v + "%");
    $("#sb-mid").textContent = `${Math.round(v / 2)}%`;
    $("#sb-thr").textContent = `\u25B2 ${v}%`;
  }

  function applyLang() {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = lang === "ar" ? "NeuroGuard: التنبؤ بخطر السكتة الدماغية" : "NeuroGuard: stroke risk prediction";
    $$("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    $$("[data-i18n-html]").forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
    $$("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
    if (current) render(current.res, current.data, { quiet: true });
    else $("#level-badge").textContent = t("r.none");
    if (baseline) stampTime(baseline.ts);
    renderHistory();
    updateThresholdLabel();
    if (metrics) renderMetrics(metrics);
    placeAll(); moveInd(active); centerGlyph();
    requestAnimationFrame(() => { placeAll(); moveInd(active); });
  }

  // Put the ink of the button letter (ع / EN) in the exact centre of the circle.
  // Font metrics put glyphs off-centre, so measure the real ink box and shift it.
  const glyph = $("#lang-btn span"), gctx = document.createElement("canvas").getContext("2d");
  function centerGlyph() {
    const cs = getComputedStyle(glyph), fs = parseFloat(cs.fontSize);
    gctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    gctx.direction = "ltr"; gctx.textAlign = "left"; gctx.textBaseline = "alphabetic";
    const m = gctx.measureText(glyph.textContent);
    if (!m.fontBoundingBoxAscent) return;
    // horizontal: centre of the ink vs centre of the advance box
    const dx = m.width / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
    // vertical: baseline inside a 1em line box, then centre of the ink
    const base = (fs - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    const inkMid = base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    glyph.style.transform = `translate(${dx.toFixed(2)}px, ${(fs / 2 - inkMid).toFixed(2)}px)`;
  }
  document.fonts && document.fonts.ready.then(centerGlyph);

  $("#lang-btn").addEventListener("click", () => {
    lang = lang === "ar" ? "en" : "ar";
    localStorage.setItem("ng-lang", lang);
    // a soft cross-fade of the whole page; the letter in the button rolls over
    if (document.startViewTransition && !reduced) document.startViewTransition(applyLang);
    else applyLang();
  });

  /* ================= the brain: one canvas, flies hero -> result ================= */
  const heroEl = $("#hero"), slot = $("#brain-slot"), assessEl = $("#assess");
  const easeIO = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function layout() {
    const vw = innerWidth, vh = innerHeight, wide = vw > 1024, rtl = document.documentElement.dir === "rtl";
    const hr = heroEl.getBoundingClientRect(), sr = slot.getBoundingClientRect();
    const heroL = {
      cx: wide ? vw * (rtl ? 0.3 : 0.7) : vw * 0.5,
      cy: wide ? hr.top + hr.height * 0.5 : hr.top + hr.height * 0.27,
      size: Math.min(vw, vh) * (wide ? 0.42 : 0.34),
      clip: null, region: { x: 0, y: hr.top, w: vw, h: hr.height }, alpha: 1,
    };
    const slotL = {
      cx: sr.left + sr.width / 2, cy: sr.top + sr.height * 0.42,
      size: Math.min(sr.width, sr.height) * 0.38,
      clip: { x: sr.left, y: sr.top, w: sr.width, h: sr.height, r: 20 },
      region: { x: sr.left, y: sr.top, w: sr.width, h: sr.height }, alpha: 1,
    };
    if (!wide) {
      if (sr.bottom > 0 && sr.top < vh) return slotL;
      const top = Math.max(0, hr.top);
      heroL.clip = { x: 0, y: top, w: vw, h: Math.max(0, hr.bottom - top), r: 0 };
      return heroL;
    }
    const end = Math.max(1, assessEl.offsetTop - vh * 0.12);
    const e = easeIO(Math.min(1, Math.max(0, scrollY / end)));
    if (e <= 0.001) return heroL;
    if (e >= 0.999) return slotL;
    const L = (a, b) => a + (b - a) * e, c = slotL.clip;
    const cx = L(heroL.cx, slotL.cx), cy = L(heroL.cy, slotL.cy), size = L(heroL.size, slotL.size);
    // the clip shrinks toward the slot, but never cuts the brain while it flies:
    // it always grows to contain the whole brain
    const r = { x: L(0, c.x), y: L(0, c.y), w: L(vw, c.w), h: L(vh, c.h) }, m = size * 1.15;
    const x0 = Math.min(r.x, cx - m), y0 = Math.min(r.y, cy - m);
    const x1 = Math.max(r.x + r.w, cx + m), y1 = Math.max(r.y + r.h, cy + m);
    return {
      cx, cy, size,
      clip: { x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: L(0, 20) },
      region: e < 0.5 ? heroL.region : slotL.region, alpha: 1,
    };
  }
  const brain = new BrainField($("#brain"), layout, { count: innerWidth < 700 ? 2600 : 4600 });

  /* ================= notch nav ================= */
  const notch = $("#notch"), links = $("#links"), ind = $("#indicator");
  let navAs = [...links.querySelectorAll("a")];
  function moveInd(a) {
    if (!a) { ind.style.opacity = 0; return; }
    ind.style.opacity = 1;
    ind.style.width = a.offsetWidth + "px";
    ind.style.transform = `translateX(${a.offsetLeft}px)`;
  }
  links.addEventListener("mouseover", (e) => { const a = e.target.closest("a"); if (a) moveInd(a); });
  links.addEventListener("mouseleave", () => moveInd(active));
  notch.addEventListener("transitionend", () => moveInd(active));
  const secObs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      active = navAs.find((a) => a.dataset.sec === en.target.id) || null;
      navAs.forEach((a) => a.classList.toggle("active", a === active));
      moveInd(active);
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  // the hero is observed too: when it crosses the middle line, no link is active
  ["hero", "assess", "model", "metrics", "team"].forEach((id) => secObs.observe(document.getElementById(id)));

  const pg = $("#pg-bar");
  let ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - innerHeight;
      pg.style.strokeDashoffset = 94.25 * (1 - (max > 0 ? scrollY / max : 0));
      notch.classList.toggle("compact", scrollY > 120);
      ticking = false;
    });
  }, { passive: true });

  /* ================= form controls ================= */
  const seg = {};
  $$(".seg").forEach((el) => {
    const name = el.dataset.name;
    seg[name] = el;
    const th = document.createElement("span");
    th.className = "thumb";
    el.prepend(th);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) { setSeg(name, b.dataset.v); changed(); }
    });
  });
  function placeThumb(el) {
    const on = el.querySelector("button.on"), th = el.querySelector(".thumb");
    if (!on || !th) return;
    th.style.width = on.offsetWidth + "px";
    th.style.height = on.offsetHeight + "px";
    th.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
  }
  function setSeg(name, v) {
    seg[name].querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    placeThumb(seg[name]);
  }
  const placeAll = () => Object.values(seg).forEach(placeThumb);
  addEventListener("resize", placeAll);
  document.fonts && document.fonts.ready.then(() => { placeAll(); moveInd(active); });
  const getSeg = (name) => seg[name].querySelector("button.on")?.dataset.v;

  const ranges = {
    age: { r: $("#age"), n: $("#age-n") },
    glucose: { r: $("#glucose"), n: $("#glucose-n") },
    bmi: { r: $("#bmi"), n: $("#bmi-n") },
  };
  const paint = (r) => r.style.setProperty("--p", ((r.value - r.min) / (r.max - r.min)) * 100 + "%");
  Object.values(ranges).forEach(({ r, n }) => {
    r.addEventListener("input", () => { n.value = r.value; paint(r); changed(); });
    n.addEventListener("input", () => {
      if (n.value === "") return;
      r.value = Math.min(Math.max(+n.value, +r.min), +r.max);
      paint(r); changed();
    });
    n.addEventListener("blur", () => { if (n.value === "") n.value = r.value; });
    paint(r);
  });
  function setRange(key, v) { const { r, n } = ranges[key]; r.value = v; n.value = v; paint(r); }
  ["#hypertension", "#heart_disease", "#work_type"].forEach((s) => $(s).addEventListener("change", changed));

  $("#bmi-calc-btn").addEventListener("click", () => {
    const box = $("#bmi-calc");
    box.hidden = !box.hidden;
    if (!box.hidden) $("#h").focus();
  });
  $("#bmi-apply").addEventListener("click", () => {
    const h = +$("#h").value / 100, w = +$("#w").value;
    if (!h || !w) return;
    setRange("bmi", Math.min(60, Math.max(10, w / (h * h))).toFixed(1));
    changed();
    $("#bmi-calc").hidden = true;
  });

  const PRESETS = {
    default: { gender: "Male", Residence_type: "Urban", ever_married: "Yes", work_type: "Private",
      age: 45, hypertension: 0, heart_disease: 0, avg_glucose_level: 95, bmi: 24, smoking_status: "never smoked" },
    low: { gender: "Female", Residence_type: "Urban", ever_married: "No", work_type: "Private",
      age: 28, hypertension: 0, heart_disease: 0, avg_glucose_level: 88, bmi: 22.4, smoking_status: "never smoked" },
    high: { gender: "Male", Residence_type: "Urban", ever_married: "Yes", work_type: "Private",
      age: 74, hypertension: 1, heart_disease: 1, avg_glucose_level: 228.7, bmi: 33.6, smoking_status: "formerly smoked" },
  };
  function apply(p, silent) {
    ["gender", "Residence_type", "ever_married", "smoking_status"].forEach((k) => setSeg(k, p[k]));
    $("#work_type").value = p.work_type;
    $("#hypertension").checked = !!p.hypertension;
    $("#heart_disease").checked = !!p.heart_disease;
    setRange("age", p.age); setRange("glucose", p.avg_glucose_level); setRange("bmi", p.bmi);
    if (!silent) changed();
  }
  $$("[data-preset]").forEach((b) => b.addEventListener("click", () => apply(PRESETS[b.dataset.preset])));
  $("#reset").addEventListener("click", () => { baseline = null; current = null; resetResult(); apply(PRESETS.default); });

  const childRules = () => {
    if (+ranges.age.n.value < 16) { $("#work_type").value = "children"; setSeg("ever_married", "No"); changed(); }
  };
  ranges.age.r.addEventListener("change", childRules);
  ranges.age.n.addEventListener("change", childRules);

  function getData() {
    return {
      gender: getSeg("gender"),
      age: +ranges.age.n.value,
      hypertension: $("#hypertension").checked ? 1 : 0,
      heart_disease: $("#heart_disease").checked ? 1 : 0,
      ever_married: getSeg("ever_married"),
      work_type: $("#work_type").value,
      Residence_type: getSeg("Residence_type"),
      avg_glucose_level: +ranges.glucose.n.value,
      bmi: +ranges.bmi.n.value,
      smoking_status: getSeg("smoking_status"),
    };
  }

  /* ================= prediction: live what-if + analyze ================= */
  const card = $("#result");
  let counter, seq = 0, liveTimer;

  async function predict(data) {
    const r = await fetch("/api/predict", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, threshold: currentThreshold() }),
    });
    const res = await r.json();
    if (!r.ok) { const e = new Error(res.error || "error"); e.status = r.status; throw e; }
    return res;
  }

  // Every edit asks the model again (debounced). Before the first analysis it only
  // tints the brain; after it, the whole panel updates against the last analysis.
  function changed() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(async () => {
      const id = ++seq, data = getData();
      try {
        const res = await predict(data);
        if (id !== seq) return;
        $("#form-error").textContent = "";
        if (baseline) render(res, data, { live: true });
        else brain.setRisk((res.probability / 100) * 0.85);
      } catch (ex) { /* the Analyze button reports errors */ }
    }, 220);
  }
  $("#threshold").addEventListener("input", () => {
    updateThresholdLabel();
    try { localStorage.setItem(THRESHOLD_KEY, $("#threshold").value); } catch { /* optional preference */ }
    changed();
    if (metrics) renderMetrics(metrics);
  });

  function resetResult() {
    card.dataset.state = "idle";
    card.classList.remove("is-live");
    cancelAnimationFrame(counter);
    $("#pct").textContent = "0.0";
    $("#level-badge").textContent = t("r.none");
    $("#decision").textContent = "";
    $("#decision-threshold").textContent = "";
    $("#delta").textContent = "";
    $("#sb-ghost").classList.remove("on");
    $("#result-sub").textContent = t("r.disclaimer");
    brain.setRisk(0);
  }

  function countTo(target) {
    cancelAnimationFrame(counter);
    const el = $("#pct"), start = performance.now(), from = parseFloat(el.textContent) || 0, dur = reduced ? 1 : 900;
    const step = (now) => {
      const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = (from + (target - from) * e).toFixed(1);
      if (k < 1) counter = requestAnimationFrame(step);
    };
    counter = requestAnimationFrame(step);
  }

  function render(res, data, { live = false, quiet = false } = {}) {
    current = { res, data };
    const p = res.probability;
    card.dataset.state = res.level;
    card.classList.toggle("is-live", !!baseline);
    $("#level-badge").textContent = t("lvl." + res.level);
    const appliedThreshold = Number.isFinite(res.threshold) ? res.threshold : currentThreshold();
    const decision = Number.isFinite(res.threshold) ? res.prediction : Number(p / 100 >= appliedThreshold);
    $("#decision").textContent = t(decision ? "r.positive" : "r.negative");
    $("#decision-threshold").textContent = `${t("assess.threshold")}: ${(appliedThreshold * 100).toFixed(0)}%`;
    $("#sb-marker").style.left = p + "%";
    if (quiet) { cancelAnimationFrame(counter); $("#pct").textContent = p.toFixed(1); } else countTo(p);
    brain.setRisk(p / 100);
    $("#verdict").textContent = t("vd." + res.level);

    // change against the last analysis
    const d = baseline ? +(p - baseline.res.probability).toFixed(1) : 0;
    const delta = $("#delta"), ghost = $("#sb-ghost");
    if (baseline && Math.abs(d) >= 0.1) {
      delta.textContent = `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} ${t("r.vs")}`;
      delta.className = "delta " + (d > 0 ? "up" : "down");
      ghost.style.left = baseline.res.probability + "%";
      ghost.classList.add("on");
    } else {
      delta.textContent = baseline && live ? t("r.same") : "";
      delta.className = "delta";
      ghost.classList.remove("on");
    }

    const f = $("#factors");
    f.innerHTML = "";
    if (!res.factors.length) {
      f.innerHTML = `<div class="none">${t("r.nofactor")}</div>`;
    } else {
      const max = Math.max(...res.factors.map((x) => Math.abs(x.impact)), 1);
      res.factors.forEach((x, i) => {
        const row = document.createElement("div");
        row.className = "factor " + (x.impact > 0 ? "up" : "down");
        row.innerHTML = `<span class="name">${t("fx." + x.key)}</span><span class="bar"><i></i></span>
          <span class="val" dir="ltr">${x.impact > 0 ? "+" : ""}${x.impact.toFixed(1)} ${t("u.pts")}</span>`;
        f.appendChild(row);
        const w = (Math.abs(x.impact) / max) * 100 + "%";
        if (live || quiet) row.querySelector("i").style.width = w;
        else setTimeout(() => (row.querySelector("i").style.width = w), 60 + i * 90);
      });
    }
  }

  const clock = (ts) => new Date(ts).toLocaleTimeString(lang === "ar" ? "ar-EG" : [], { hour: "2-digit", minute: "2-digit" });
  function stampTime(ts) { $("#result-sub").textContent = t("r.analyzed", { time: clock(ts) }); }

  $("#form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#submit"), err = $("#form-error");
    err.textContent = "";
    clearTimeout(liveTimer); seq++;
    const data = getData();
    btn.classList.add("loading"); btn.disabled = true;
    card.classList.add("scanning");
    if (innerWidth <= 1024) card.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    try {
      const [res] = await Promise.all([predict(data), brain.scan(950)]);
      baseline = { res, data, ts: Date.now() };
      render(res, data);
      stampTime(baseline.ts);
      addHistory(data, res);
    } catch (ex) {
      err.textContent = ex.status === 400 ? t("err.range") : t("err.server");
    } finally {
      btn.classList.remove("loading"); btn.disabled = false;
      card.classList.remove("scanning");
    }
  });

  /* ================= history + compare ================= */
  const HKEY = "ng-history";
  let history = [];
  try { history = JSON.parse(localStorage.getItem(HKEY)) || []; } catch { history = []; }
  let selected = new Set();
  const saveHistory = () => localStorage.setItem(HKEY, JSON.stringify(history.slice(0, 12)));

  function addHistory(data, res) {
    const n = Math.max(0, ...history.map((h) => h.n)) + 1;
    history.unshift({ n, ts: Date.now(), data, res });
    history = history.slice(0, 12);
    saveHistory();
    renderHistory(true);
  }
  const VAL = {
    gender: { Male: "v.male", Female: "v.female", Other: "v.other" },
    Residence_type: { Urban: "v.urban", Rural: "v.rural" },
    ever_married: { Yes: "v.yes", No: "v.no" },
    work_type: { Private: "w.private", "Self-employed": "w.self", Govt_job: "w.govt", children: "w.child", Never_worked: "w.never" },
    smoking_status: { "never smoked": "s.never", "formerly smoked": "s.former", smokes: "s.smokes", Unknown: "s.unknown" },
    hypertension: { 0: "v.no", 1: "v.yes" },
    heart_disease: { 0: "v.no", 1: "v.yes" },
  };
  const FIELDS = [
    ["age", "f.age"], ["gender", "f.gender"], ["Residence_type", "f.res"], ["ever_married", "f.married"],
    ["work_type", "f.work"], ["hypertension", "f.hyp"], ["heart_disease", "f.heart"],
    ["avg_glucose_level", "f.glu"], ["bmi", "f.bmi"], ["smoking_status", "g.smoking"],
  ];
  const fmt = (k, v) => {
    if (VAL[k]) return t(VAL[k][v]);
    if (k === "age") return `${v} ${t("u.years")}`;
    if (k === "avg_glucose_level") return `<span dir="ltr">${v} mg/dL</span>`;
    if (k === "bmi") return `<span dir="ltr">${v} kg/m²</span>`;
    return v;
  };

  function renderHistory(flashFirst) {
    const box = $("#history"), list = $("#history-list");
    box.hidden = history.length === 0;
    selected = new Set([...selected].filter((n) => history.some((h) => h.n === n)));
    list.innerHTML = history.map((h) => {
      const d = h.data, g = t("h." + d.gender.toLowerCase()), on = selected.has(h.n);
      return `<li class="h-item lvl-${h.res.level}${on ? " sel" : ""}" data-n="${h.n}">
        <button type="button" class="h-pick" role="checkbox" aria-checked="${on}" aria-label="#${h.n}"><span></span></button>
        <div class="h-main">
          <b dir="ltr">${h.res.probability.toFixed(1)}%</b>
          <span>${d.age} ${t("h.y")}${lang === "ar" ? "، " : ", "}${g}</span>
          <small>#${h.n} · ${clock(h.ts)}</small>
        </div>
        <div class="h-tools">
          <button type="button" class="h-load" title="${t("h.load")}" aria-label="${t("h.load")}"><svg viewBox="0 0 24 24"><path d="M4 12h12M11 6l6 6-6 6M20 5v14"/></svg></button>
          <button type="button" class="h-del" title="${t("h.delete")}" aria-label="${t("h.delete")}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        </div>
      </li>`;
    }).join("");
    if (flashFirst && list.firstElementChild) list.firstElementChild.classList.add("fresh");
    $("#compare-btn").disabled = selected.size !== 2;
  }
  $("#history-list").addEventListener("click", (e) => {
    const li = e.target.closest(".h-item");
    if (!li) return;
    const n = +li.dataset.n, h = history.find((x) => x.n === n);
    if (e.target.closest(".h-del")) {
      history = history.filter((x) => x.n !== n); selected.delete(n); saveHistory(); renderHistory(); return;
    }
    if (e.target.closest(".h-load")) {
      clearTimeout(liveTimer); seq++;
      apply(h.data, true);
      baseline = { res: h.res, data: h.data, ts: h.ts };
      render(h.res, h.data, { quiet: true });
      stampTime(h.ts);
      card.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
      return;
    }
    if (e.target.closest(".h-pick, .h-main")) {
      if (selected.has(n)) selected.delete(n);
      else { if (selected.size >= 2) selected.delete([...selected][0]); selected.add(n); }
      renderHistory();
    }
  });
  $("#clear-history").addEventListener("click", () => { history = []; selected.clear(); saveHistory(); renderHistory(); });

  const dlg = $("#compare");
  $("#compare-btn").addEventListener("click", () => {
    const [a, b] = [...selected].map((n) => history.find((h) => h.n === n)).sort((x, y) => x.n - y.n);
    const col = (h) => `<div class="cmp-col lvl-${h.res.level}">
        <small>#${h.n} · ${clock(h.ts)}</small>
        <div class="cmp-pct" dir="ltr">${h.res.probability.toFixed(1)}<span>%</span></div>
        <div class="cmp-lvl">${t("lvl." + h.res.level)}</div>
        <div class="cmp-bar" dir="ltr"><i style="left:${h.res.probability}%"></i></div>
      </div>`;
    const rows = FIELDS.map(([k, lbl]) => {
      const diff = String(a.data[k]) !== String(b.data[k]);
      return `<tr class="${diff ? "diff" : ""}"><th>${t(lbl)}${diff ? `<em>${t("c.diff")}</em>` : ""}</th><td>${fmt(k, a.data[k])}</td><td>${fmt(k, b.data[k])}</td></tr>`;
    }).join("");
    $("#compare-body").innerHTML = `<div class="cmp-top">${col(a)}${col(b)}</div><table class="cmp-table"><tbody>${rows}</tbody></table>`;
    dlg.showModal();
  });
  $("#compare-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  /* ================= printable report ================= */
  $("#print-btn").addEventListener("click", () => {
    if (!current) return;
    const { res, data } = current, p = res.probability;
    const date = new Date().toLocaleString(lang === "ar" ? "ar-EG" : [], { dateStyle: "long", timeStyle: "short" });
    const factors = res.factors.length
      ? res.factors.map((x) => `<li><span>${t("fx." + x.key)}</span><b dir="ltr">${x.impact > 0 ? "+" : ""}${x.impact.toFixed(1)} ${t("u.pts")}</b></li>`).join("")
      : `<li>${t("r.nofactor")}</li>`;
    $("#report").innerHTML = `
      <header class="rp-head">
        <div class="rp-brand" dir="ltr">NeuroGuard</div>
        <h1>${t("rp.title")}</h1>
        <p>${t("rp.date")}: ${date}</p>
      </header>
      <section class="rp-result lvl-${res.level}">
        <div><small>${t("rp.prob")}</small><div class="rp-pct" dir="ltr">${p.toFixed(1)}%</div></div>
        <div><small>${t("rp.level")}</small><div class="rp-lvl">${t("lvl." + res.level)}</div></div>
        <div class="rp-scale" dir="ltr"><div class="rp-track"></div><i style="left:${p}%"></i><span>0%</span><span>100%</span></div>
      </section>
      <section><h2>${t("rp.patient")}</h2>
        <table class="rp-table">${FIELDS.map(([k, l]) => `<tr><th>${t(l)}</th><td>${fmt(k, data[k])}</td></tr>`).join("")}</table>
      </section>
      <section><h2>${t("rp.factors")}</h2><ul class="rp-factors">${factors}</ul></section>
      <footer class="rp-foot">${t("rp.note")}</footer>`;
    window.print();
  });

  /* ================= performance section (metrics.json) ================= */
  fetch("/metrics.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      const ok = m && ["accuracy", "recall", "precision", "roc_auc"].some((k) => typeof m[k] === "number");
      if (!ok) return;
      metrics = m;
      $("#metrics").hidden = false;
      if (!links.querySelector('[data-sec="metrics"]')) {
        const a = document.createElement("a");
        a.href = "#metrics"; a.dataset.sec = "metrics"; a.dataset.i18n = "nav.metrics"; a.textContent = t("nav.metrics");
        links.insertBefore(a, links.querySelector('[data-sec="team"]'));
        navAs = [...links.querySelectorAll("a")];
      }
      renderMetrics(m);
    })
    .catch(() => {});

  function renderMetrics(m) {
    const frac = (v) => (v <= 1 ? v : v / 100);
    const threshold = currentThreshold();
    const activeMetrics = [...(m.thresholds || [])].sort((a, b) =>
      Math.abs(a.threshold - threshold) - Math.abs(b.threshold - threshold))[0] || m;
    const shown = { ...m, ...activeMetrics };
    const K = [["recall", "p.recall"], ["precision", "p.precision"], ["f1", "p.f1"], ["roc_auc", "p.auc"]];
    $("#kpis").innerHTML = K.filter(([k]) => typeof shown[k] === "number").map(([k, l]) => {
      const v = frac(shown[k]);
      const displayValue = k === "roc_auc" ? v.toFixed(3) : (v * 100).toFixed(1) + "%";
      return `<div class="kpi"><div class="kpi-v" dir="ltr">${displayValue}</div><div class="kpi-l">${t(l)}</div><div class="kpi-bar"><i style="width:${v * 100}%"></i></div></div>`;
    }).join("");
    $("#metrics-sub").textContent = t("p.sub", { n: Number(m.evaluation?.dataset_rows || m.evaluation_size).toLocaleString("en-US"), prevalence: (frac(m.prevalence) * 100).toFixed(1), base: frac(m.prevalence).toFixed(3), ap: frac(m.average_precision).toFixed(3) });

    // ROC curve
    const svg = $("#roc-svg"), P = 24, W = 300 - P * 2;
    let path = "";
    if (m.roc_curve && Array.isArray(m.roc_curve.fpr) && Array.isArray(m.roc_curve.tpr)) {
      path = m.roc_curve.fpr.map((x, i) => `${i ? "L" : "M"}${(P + x * W).toFixed(1)},${(P + (1 - m.roc_curve.tpr[i]) * W).toFixed(1)}`).join(" ");
    }
    const grid = [0.25, 0.5, 0.75].map((g) => `<line x1="${P + g * W}" y1="${P}" x2="${P + g * W}" y2="${P + W}"/><line x1="${P}" y1="${P + g * W}" x2="${P + W}" y2="${P + g * W}"/>`).join("");
    svg.innerHTML = `<defs><linearGradient id="rocg" x1="0" x2="1" y1="1" y2="0"><stop offset="0" stop-color="#284eff"/><stop offset=".5" stop-color="#96ec5a"/><stop offset="1" stop-color="#ff2e48"/></linearGradient></defs>
      <rect x="${P}" y="${P}" width="${W}" height="${W}" class="roc-frame"/>
      <g class="roc-grid">${grid}</g>
      <line x1="${P}" y1="${P + W}" x2="${P + W}" y2="${P}" class="roc-chance"/>
      ${path ? `<path d="${path} L${P + W},${P + W} L${P},${P + W} Z" class="roc-area"/><path d="${path}" class="roc-line" pathLength="1"/>` : ""}
      <text x="${P + W / 2}" y="${P + W + 18}" class="roc-ax" text-anchor="middle">FPR</text>
      <text x="${P - 10}" y="${P + W / 2}" class="roc-ax" text-anchor="middle" transform="rotate(-90 ${P - 10} ${P + W / 2})">TPR</text>`;
    const rocFig = svg.closest("figure");
    if (rocFig) rocFig.hidden = !path && typeof m.roc_auc !== "number";
    $("#auc").textContent = typeof m.roc_auc === "number" ? `AUC ${frac(m.roc_auc).toFixed(3)}` : "";

    const prSvg = $("#pr-svg"), prCurve = m.pr_curve;
    let prPath = "";
    if (prCurve && Array.isArray(prCurve.recall) && Array.isArray(prCurve.precision)) {
      prPath = prCurve.recall.map((r, i) => `${i ? "L" : "M"}${(P + r * W).toFixed(1)},${(P + (1 - prCurve.precision[i]) * W).toFixed(1)}`).join(" ");
    }
    const prevalence = frac(m.prevalence || 0), baselineY = P + (1 - prevalence) * W;
    prSvg.innerHTML = `<rect x="${P}" y="${P}" width="${W}" height="${W}" class="roc-frame"/>
      <g class="roc-grid">${grid}</g>
      <line x1="${P}" y1="${baselineY}" x2="${P + W}" y2="${baselineY}" class="pr-baseline"/>
      ${prPath ? `<path d="${prPath}" class="pr-line" pathLength="1"/>` : ""}
      <text x="${P + W / 2}" y="${P + W + 18}" class="roc-ax" text-anchor="middle">Recall</text>
      <text x="${P - 10}" y="${P + W / 2}" class="roc-ax" text-anchor="middle" transform="rotate(-90 ${P - 10} ${P + W / 2})">Precision</text>`;
    const prFig = prSvg.closest("figure");
    if (prFig) prFig.hidden = !prPath;
    $("#average-precision").textContent = typeof m.average_precision === "number" ? `AP ${frac(m.average_precision).toFixed(3)}` : "";


    if (Array.isArray(shown.confusion_matrix)) {
      const [[tn, fp], [fn, tp]] = shown.confusion_matrix;
      $("#metrics-threshold-note").textContent = t("p.thresholdPrefix", {
        threshold: Math.round(threshold * 100), caught: tp, positive: tp + fn, missed: fn, alarms: fp,
      });
      $("#threshold-stats").innerHTML = [
        ["p.recall", shown.recall], ["p.precision", shown.precision], ["p.f1", shown.f1], ["p.specificity", shown.specificity],
      ].map(([label, value]) => `<div><b dir="ltr">${(frac(value) * 100).toFixed(1)}%</b><span>${t(label)}</span></div>`).join("");
    }

    if (m.baseline) {
      const comparison = [["p.accuracy", "accuracy"], ["p.recall", "recall"], ["p.precision", "precision"], ["p.f1", "f1"], ["p.auc", "roc_auc"], ["p.ap", "average_precision"]];
      $("#comparison-head").innerHTML = `<tr><th>${t("p.metric")}</th><th>${t("p.model")}</th><th>${t("p.baseline")}</th></tr>`;
      $("#comparison-body").innerHTML = comparison.map(([label, key]) => {
        const fmt = (v) => ["roc_auc", "average_precision"].includes(key) ? frac(v).toFixed(3) : `${(frac(v) * 100).toFixed(1)}%`;
        return `<tr><th>${t(label)}</th><td dir="ltr">${fmt(shown[key])}</td><td dir="ltr">${fmt(m.baseline[key])}</td></tr>`;
      }).join("");
    }

    const fairnessRows = [];
    const groupLabels = { "<40": "p.ageUnder40", "40–59": "p.age4059", "60+": "p.age60plus", Female: "p.female", Male: "p.male" };
    for (const [kind, groups] of [[t("p.age"), m.fairness?.age || []], [t("p.gender"), m.fairness?.gender || []]]) {
      for (const g of groups) fairnessRows.push(`<tr><th>${kind} · ${groupLabels[g.label] ? t(groupLabels[g.label]) : g.label}</th><td dir="ltr">${g.n}</td><td dir="ltr">${g.positive_cases}</td><td dir="ltr">${(frac(g.recall) * 100).toFixed(1)}%</td><td dir="ltr">${(frac(g.false_positive_rate) * 100).toFixed(1)}%</td></tr>`);
    }
    $("#fairness-head").innerHTML = `<tr><th>${t("p.group")}</th><th>${t("p.n")}</th><th>${t("p.positiveCases")}</th><th>${t("p.recall")}</th><th>${t("p.fpr")}</th></tr>`;
    $("#fairness-body").innerHTML = fairnessRows.join("");

    const featureNames = { age: "fx.age", hypertension: "fx.hypertension", heart_disease: "fx.heart_disease", avg_glucose_level: "fx.avg_glucose_level", bmi: "fx.bmi", gender: "fx.gender", ever_married: "fx.everMarried", work_type: "fx.workType", Residence_type: "fx.residence", smoking_status: "fx.smoking_status" };
    $("#importance-list").innerHTML = (m.feature_importance || []).map((item) => {
      const label = featureNames[item.feature] ? t(featureNames[item.feature]) : item.feature.replaceAll("_", " ");
      return `<div class="importance-item"><span>${label}</span><i><b style="width:${(item.importance * 100).toFixed(1)}%"></b></i><strong dir="ltr">${(item.importance * 100).toFixed(1)}%</strong></div>`;
    }).join("");
    if (m.evaluation) $("#evaluation-note").textContent = t("p.evalNote", { folds: m.evaluation.outer_folds, inner: m.evaluation.inner_folds, rows: m.evaluation.dataset_rows, ap: m.evaluation.average_precision_fold_mean.toFixed(3), apSd: m.evaluation.average_precision_fold_std.toFixed(3), auc: m.evaluation.roc_auc_fold_mean.toFixed(3), aucSd: m.evaluation.roc_auc_fold_std.toFixed(3) });
    const cardStats = $("#model-card-stats");
    if (cardStats) {
      const cardValues = [
        [m.evaluation?.dataset_rows, "p.datasetRows"],
        [m.positive_cases, "p.strokeCases"],
        [m.prevalence, "p.prevalence"],
      ].filter(([value]) => typeof value === "number");
      cardStats.innerHTML = cardValues.map(([value, label]) => {
        const display = label === "p.prevalence" ? `${(frac(value) * 100).toFixed(1)}%` : value.toLocaleString("en-US");
        return `<div class="model-card-stat"><strong dir="ltr">${display}</strong><span>${t(label)}</span></div>`;
      }).join("");
    }
  }

  /* ================= scroll animations ================= */
  // Blocks rise into view once, in a short stagger. The performance section
  // also plays once: curves draw, bars grow and the numbers count up.
  if (!reduced && "IntersectionObserver" in window) {
    document.documentElement.classList.add("js-anim");
    const groups = [
      "#assess > h2, #assess > p",
      ".model-copy h2, .model-copy > p", ".layers li",
      "#metrics > h2, .metrics-sub", ".metrics-grid > *", ".analysis-panel", ".evaluation-note",
      "#team > h2", ".person",
    ];
    const rv = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("in"); rv.unobserve(en.target); }
    }), { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    groups.forEach((sel) => $$(sel).forEach((el, i) => {
      el.classList.add("rv");
      el.style.setProperty("--i", Math.min(i, 6));
      rv.observe(el);
    }));

    const countUp = () => $$("#kpis .kpi-v").forEach((el) => {
      const final = el.textContent, m = final.match(/^([\d.]+)(%?)$/);
      if (!m) return;
      const target = parseFloat(m[1]), dec = (m[1].split(".")[1] || "").length, t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1300), e = 1 - Math.pow(1 - k, 3);
        el.textContent = k < 1 ? (target * e).toFixed(dec) + m[2] : final;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const metricsSec = $("#metrics");
    new IntersectionObserver(([en], obs) => {
      if (!en.isIntersecting) return;
      obs.disconnect();
      metricsSec.classList.add("play");
      countUp();
      setTimeout(() => metricsSec.classList.remove("play"), 3200);
    }, { threshold: 0.2 }).observe(metricsSec);
  }

  /* ================= card spotlight: a soft light follows the pointer ================= */
  if (fine && !reduced) {
    document.addEventListener("pointermove", (e) => {
      const card = e.target.closest && e.target.closest(".panel, .kpi, .analysis-panel, .stat-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    }, { passive: true });
  }

  /* ================= model: slab stack ================= */
  const stack = $("#stack");
  new IntersectionObserver(([en], obs) => {
    if (en.isIntersecting) { stack.classList.add("open"); obs.disconnect(); }
  }, { threshold: 0.35 }).observe(stack);
  const hot = (i) => $$(".layers li, .slab").forEach((el) => el.classList.toggle("hot", el.dataset.i === String(i)));
  $$(".layers li, .slab").forEach((li) => {
    li.addEventListener("mouseenter", () => hot(li.dataset.i));
    li.addEventListener("mouseleave", () => hot(-1));
  });
  const sw = $(".stack-wrap");
  if (fine && !reduced) {
    sw.addEventListener("pointermove", (e) => {
      const r = sw.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      stack.style.transform = `rotateX(${58 - y * 14}deg) rotateZ(${-38 + x * 18}deg)`;
    });
    sw.addEventListener("pointerleave", () => (stack.style.transform = ""));
  }

  /* ================= team: tilt + no selecting / dragging photos ================= */
  if (fine && !reduced) {
    $$(".tilt").forEach((el) => {
      el.addEventListener("pointerenter", () => el.classList.remove("flat"));
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.classList.add("live");
        el.style.setProperty("--ry", (x - 0.5) * 8 + "deg");
        el.style.setProperty("--rx", (0.5 - y) * 7 + "deg");
        el.style.setProperty("--gx", x * 100 + "%");
        el.style.setProperty("--gy", y * 100 + "%");
      });
      el.addEventListener("pointerleave", () => {
        el.classList.remove("live");
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
        setTimeout(() => { if (!el.classList.contains("live")) el.classList.add("flat"); }, 650);
      });
    });
  }
  const team = $("#team");
  ["contextmenu", "dragstart", "selectstart"].forEach((ev) =>
    team.addEventListener(ev, (e) => { if (e.target.closest(".person")) e.preventDefault(); })
  );

  /* ================= footer wordmark ================= */
  const wm = $(".wordmark");
  $("#foot").addEventListener("pointermove", (e) => {
    const r = wm.getBoundingClientRect();
    wm.style.setProperty("--mx", e.clientX - r.left + "px");
    wm.style.setProperty("--my", e.clientY - r.top + "px");
  });
  $("#foot").addEventListener("pointerleave", () => {
    wm.style.setProperty("--mx", "-500px");
    wm.style.setProperty("--my", "-500px");
  });

  /* ================= start ================= */
  applyLang();
  changed();
})();

