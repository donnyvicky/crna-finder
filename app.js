(function () {
  "use strict";
  var L = window.CRNA, DATA = [], KEY = "crnaFinder.profile.v1", FKEY = "crnaFinder.filters.v1";
  var $ = function (id) { return document.getElementById(id); };
  var NF = "not found";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(v) { return v == null ? '<span class="nf">—</span>' : "$" + Math.round(v).toLocaleString(); }
  function kfmt(v) { return v == null ? "—" : "$" + Math.round(v / 1000) + "k"; }
  function nf(v) { return v == null || v === "" || v === NF ? '<span class="nf">not found</span>' : esc(v); }
  function url(u) { return !u || u === NF ? "" : (/^https?:/.test(u) ? u : "https://" + u); }

  var PKEY = "crnaFinder.plan.v1";
  var profile = load(KEY) || L.emptyProfile();
  var base = L.emptyProfile();
  Object.keys(base).forEach(function (k) { if (profile[k] === undefined) profile[k] = base[k]; });
  L.COURSES.forEach(function (c) {
    if (!profile.courses[c[0]]) profile.courses[c[0]] = { ug: false, grad: false, year: null };
    if (profile.courses[c[0]].year === undefined) profile.courses[c[0]].year = null;
  });
  L.CERTS.forEach(function (c) { if (profile.certs[c] === undefined) profile.certs[c] = false; });
  var filters = load(FKEY) || { q: "", state: "All", degree: "All", maxTuition: "", show: "all", sort: "name", dir: "asc" };
  var plan = load(PKEY) || {};
  if (plan.n == null) plan.n = 3;
  plan.states = plan.states || [];
  plan.pins = plan.pins || [];
  plan.whatif = plan.whatif || [];
  plan.when = plan.when || {};
  plan.efforts = plan.efforts || {};
  if (!plan.degree) plan.degree = "All";
  if (!Object.prototype.hasOwnProperty.call(plan, "assumeIcu")) plan.assumeIcu = 12;
  var CERT_PLAIN = { CCRN: "ICU exam", ACLS: "Advanced CPR", PALS: "CPR for kids", BLS: "Basic CPR", NRP: "Newborn CPR" };
  var COURSE_PLAIN = { pharm: "Drug class", patho: "Disease class", gen_chem: "Chemistry class", organic_chem: "Organic chemistry", biochem: "Biochemistry", statistics: "Statistics class", ap: "Anatomy class", micro: "Microbiology", health_assessment: "Assessment class", research: "Research class", physics: "Physics class", math: "Math class" };
  function plainLabel(it) {
    var key = it.key || "";
    if (key.indexOf("cert:") === 0) return CERT_PLAIN[key.slice(5)] || it.label;
    if (key === "gre") return "Grad school test";
    if (key === "bsn") return "Nursing degree";
    if (key.indexOf("course:") === 0) return COURSE_PLAIN[key.slice(7).split("@")[0]] || it.label;
    if (key.indexOf("icu:") === 0) return key.slice(4) + " mo ICU";
    if (key.indexOf("shadow") === 0) return "Shadowing";
    return it.label;
  }

  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(profile)); localStorage.setItem(FKEY, JSON.stringify(filters)); } catch (e) {} }
  function savePlan() { try { localStorage.setItem(PKEY, JSON.stringify(plan)); } catch (e) {} }
  var YEARS = (function () { var s = '<option value="">Year</option>', y; for (y = 2026; y >= 1998; y--) s += '<option value="' + y + '">' + y + "</option>"; return s; })();

  function buildProfileUI() {
    var cc = $("certChecks");
    cc.innerHTML = L.CERTS.map(function (c) {
      return '<label class="chip" title="' + c + '"><input type="checkbox" data-cert="' + c + '"><span>' + CERT_PLAIN[c] + "</span></label>";
    }).join("") + '<label class="chip" title="GRE"><input type="checkbox" data-flag="gre"><span>Grad school test</span></label><label class="chip" title="BSN"><input type="checkbox" data-flag="bsn"><span>Nursing degree</span></label>';
    $("courseRows").innerHTML = L.COURSES.map(function (c) {
      return '<label class="chip" title="' + esc(c[1]) + '"><input type="checkbox" aria-label="' + esc(c[1]) + ' undergraduate" data-course="' + c[0] + '" data-level="ug"><span>' + esc(COURSE_PLAIN[c[0]] || c[1]) + '</span></label><label class="chip slim" title="Graduate"><input type="checkbox" aria-label="' + esc(c[1]) + ' graduate" data-course="' + c[0] + '" data-level="grad"><span>Grad</span></label>';
    }).join("");
    if ($("yearRows")) $("yearRows").innerHTML = L.COURSES.map(function (c) {
      return '<label class="field">' + esc(COURSE_PLAIN[c[0]] || c[1]) + '<select class="yearsel" data-year="' + c[0] + '" aria-label="' + esc(c[1]) + ' year">' + YEARS + '</select></label><button type="button" class="yearfit" id="fit-' + c[0] + '" data-fit="' + c[0] + '" disabled></button>';
    }).join("");
    syncProfileUI();
    $("profile").addEventListener("input", onProfileChange);
    $("profile").addEventListener("change", onProfileChange);
    $("bsnPreset").onclick = function () {
      ["statistics", "gen_chem", "ap", "micro", "pharm", "patho", "health_assessment", "research"].forEach(function (k) { profile.courses[k].ug = true; });
      profile.bsn = true; profile.certs.BLS = true; syncProfileUI(); save(); render();
    };
    $("reset").onclick = function () { if (confirm("Reset profile?")) { profile = L.emptyProfile(); syncProfileUI(); save(); render(); } };
    if ($("icuPicks")) $("icuPicks").addEventListener("click", function (e) {
      var b = e.target.closest("[data-icu]"); if (!b) return;
      $("icu").value = b.dataset.icu;
      $("icu").dispatchEvent(new Event("input", { bubbles: true }));
    });
    var fitRoot = $("yearRows") || $("courseRows");
    fitRoot.addEventListener("click", function (e) {
      var b = e.target.closest("[data-fit]");
      if (!b || !b._fit) return;
      var f = b._fit, names = f.works.concat(f.unlimited);
      $("courseFit").innerHTML = names.length ? names.slice(0, 30).map(function (s) { return '<button type="button" class="namebtn" data-id="' + esc(s.id) + '">' + esc(s.name) + "</button>"; }).join("") : "";
    });
    $("courseFit").addEventListener("click", function (e) {
      var b = e.target.closest("[data-id]");
      if (b) openDetail(b.dataset.id);
    });
  }
  function syncProfileUI() {
    $("icu").value = profile.icuMonths; $("icuVal").textContent = icuText(profile.icuMonths);
    $("gpa").value = profile.gpa == null ? "" : profile.gpa; $("sgpa").value = profile.sgpa == null ? "" : profile.sgpa;
    $("shadow").value = profile.shadowHours || "";
    document.querySelectorAll("[data-cert]").forEach(function (el) { el.checked = !!profile.certs[el.dataset.cert]; });
    document.querySelectorAll("[data-flag]").forEach(function (el) { el.checked = !!profile[el.dataset.flag]; });
    document.querySelectorAll("[data-course]").forEach(function (el) { el.checked = !!profile.courses[el.dataset.course][el.dataset.level]; });
    document.querySelectorAll("[data-year]").forEach(function (el) { var y = profile.courses[el.dataset.year].year; el.value = y == null ? "" : String(y); });
    $("incPending").checked = !!profile.includePending; $("incMilitary").checked = !!profile.includeMilitary;
    document.querySelectorAll("[data-icu]").forEach(function (b) { b.classList.toggle("on", +b.dataset.icu === +profile.icuMonths); });
  }
  function icuText(m) { return (+m) + " mo"; }
  function onProfileChange(e) {
    var t = e.target; if (!t || !t.tagName || t.tagName === "BUTTON") return;
    if (t.id === "icu") { profile.icuMonths = +t.value; $("icuVal").textContent = icuText(t.value); }
    else if (t.id === "gpa" || t.id === "sgpa") { var v = parseFloat(t.value); profile[t.id] = isNaN(v) ? null : v; }
    else if (t.id === "shadow") { profile.shadowHours = parseFloat(t.value) || 0; }
    else if (t.dataset.cert) profile.certs[t.dataset.cert] = t.checked;
    else if (t.dataset.flag) profile[t.dataset.flag] = t.checked;
    else if (t.dataset.year) {
      var slot = profile.courses[t.dataset.year];
      slot.year = t.value === "" ? null : +t.value;
      if (slot.year != null && !slot.ug && !slot.grad) {
        slot.ug = true;
        var box = document.querySelector('[data-course="' + t.dataset.year + '"][data-level="ug"]');
        if (box) box.checked = true;
      }
    }
    else if (t.dataset.course) profile.courses[t.dataset.course][t.dataset.level] = t.checked;
    else if (t.id === "incPending") profile.includePending = t.checked;
    else if (t.id === "incMilitary") profile.includeMilitary = t.checked;
    else return;
    save(); render();
  }

  function card(r) {
    var p = r.p, fee = kfmt(p.fees.total_tuition);
    var due = p.next_deadline && p.next_deadline !== NF ? esc(p.next_deadline) : "";
    var warn = p.complete ? "" : '<span class="pill warn">Partial</span>';
    var miss = r.miss.length ? r.miss.map(function (x) { return '<span class="pill bad">' + esc(x.label) + '</span>'; }).join("") : '<span class="pill ok">Ready</span>';
    return '<div class="card" tabindex="0" data-id="' + esc(p.id) + '"><h4>' + esc(p.name) + '</h4><div class="loc">' + esc(p.city) + ", " + esc(p.state) + " · " + esc(p.degree) +
      (fee !== "—" ? " · " + fee : "") + (due ? " · " + due : "") + (warn ? " " + warn : "") + '</div><div class="miss">' + miss + '</div></div>';
  }

  function render() {
    var ev = L.evaluate(DATA, profile);
    $("metrics").innerHTML = [[ev.qualify.length, "Qualify"], [ev.almost.length, "Almost"], [ev.rows.length, "Counted"],
      [ev.rows.filter(function (r) { return r.p.icu.min_months === 12; }).length, "12 mo ICU"]]
      .map(function (m) { return '<div class="metric"><b>' + m[0] + '</b><span>' + m[1] + '</span></div>'; }).join("");
    var lev = L.leverage(DATA, profile).slice(0, 15), max = lev.length ? lev[0].needed : 1;
    $("leverage").innerHTML = lev.length ? lev.map(function (l) {
      return '<div class="bar"><div class="blabel">' + esc(l.label) + '</div><div class="track"><div class="fill" style="width:' + (100 * l.needed / max).toFixed(1) + '%"></div></div><div class="n">' + l.needed + (l.unlocks ? '<span class="unlock">+' + l.unlocks + "</span>" : "") + "</div></div>";
    }).join("") : '<p class="empty">None</p>';
    $("qCount").textContent = String(ev.qualify.length); $("aCount").textContent = String(ev.almost.length);
    if ($("haveBar")) {
      var have = 0, total = 2 + L.CERTS.length + L.COURSES.length + 2;
      if (+profile.icuMonths >= 12) have++;
      if (profile.gpa != null) have++;
      L.CERTS.forEach(function (c) { if (profile.certs[c]) have++; });
      if (profile.gre) have++;
      if (profile.bsn) have++;
      L.COURSES.forEach(function (c) { if (profile.courses[c[0]] && (profile.courses[c[0]].ug || profile.courses[c[0]].grad)) have++; });
      $("haveBar").style.width = Math.round(100 * have / total) + "%";
    }
    $("qualify").innerHTML = ev.qualify.length ? '<div class="cards">' + ev.qualify.map(card).join("") + "</div>" : '<p class="empty">None</p>';
    $("almost").innerHTML = ev.almost.length ? '<div class="cards">' + ev.almost.map(card).join("") + "</div>" : '<p class="empty">None</p>';
    renderTable();
    updateFits();
    schedulePlan();
  }
  function updateFits() {
    L.COURSES.forEach(function (c) {
      var el = $("fit-" + c[0]); if (!el) return;
      var y = profile.courses[c[0]] && profile.courses[c[0]].year;
      if (y == null || y === "") { el.textContent = ""; el.disabled = true; el._fit = null; return; }
      var f = L.courseYearFit(DATA, c[0], y, profile.asOfYear || L.AS_OF_YEAR);
      el._fit = f;
      el.disabled = false;
      el.textContent = String(f.works.length + f.unlimited.length);
      el.title = "Works " + f.works.length + " · No limit " + f.unlimited.length + " · Too old " + f.expired.length;
    });
  }

  var COLS = [["name", "Program"], ["state", "State"], [null, "Degree"], ["icu", "ICU"], [null, "CCRN"], [null, "GRE"], [null, "GPA"], ["tuition", "Tuition"], [null, "In / out"], [null, "Fee"], ["deadline", "Deadline"], ["missing", "Missing"], [null, "Link"]];
  function renderTable() {
    var rows = L.filterRows(DATA, profile, filters);
    $("shown").textContent = rows.length + (rows.length === 1 ? " program" : " programs");
    var head = "<thead><tr>" + COLS.map(function (c) { var arrow = c[0] && filters.sort === c[0] ? (filters.dir === "desc" ? " \u25BE" : " \u25B4") : ""; return "<th" + (c[0] ? ' data-sort="' + c[0] + '"' : "") + ">" + c[1] + arrow + "</th>"; }).join("") + "</tr></thead>";
    var body = rows.map(function (r) {
      var p = r.p, f = p.fees;
      var miss = !r.inc ? '<span class="pill">' + esc(p.status.split(" (")[0]) + "</span>" : r.miss.length ? r.miss.map(function (x) { return esc(x.label); }).join(", ") : '<span class="pill ok">Nothing</span>';
      var io = f.in_state_est == null ? "—" : kfmt(f.in_state_est) + (f.out_of_state_est != null && f.out_of_state_est !== f.in_state_est ? " / " + kfmt(f.out_of_state_est) : "");
      return "<tr><td><button class=\"namebtn\" data-id=\"" + esc(p.id) + "\">" + esc(p.name) + "</button>" + (/^Accredited \(/.test(p.status) ? "" : '<br><span class="pill warn">' + esc(p.status.split(" (")[0]) + "</span>") + "</td><td>" + esc(p.state) + "</td><td>" + esc(p.degree) + "</td><td class=num>" + (p.icu.min_months == null ? "—" : p.icu.min_months + " mo") +
        "</td><td>" + esc(p.certs.CCRN.status === NF ? "—" : p.certs.CCRN.status) + "</td><td>" + esc(p.gre === NF ? "—" : p.gre) + "</td><td class=num>" + (p.min_gpa == null ? "—" : p.min_gpa.toFixed(2)) + " / " + (p.min_science_gpa == null ? "—" : p.min_science_gpa.toFixed(2)) +
        "</td><td class=num>" + kfmt(f.total_tuition) + "</td><td class=num>" + io + "</td><td class=num>" + (f.application_fee === NF ? "—" : esc(f.application_fee)) + "</td><td>" + esc(p.deadline_date || "—") + "</td><td>" + miss + "</td><td>" + (url(p.official_url) ? '<a href="' + esc(url(p.official_url)) + '" target="_blank" rel="noopener">Site</a>' : "—") + "</td></tr>";
    }).join("");
    $("table").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  function buildFilters() {
    var states = ["All"].concat(Array.from(new Set(DATA.map(function (p) { return p.state; }))).sort());
    $("fState").innerHTML = states.map(function (s) { return '<option value="' + esc(s) + '">' + (s === "All" ? "All states" : esc(s)) + "</option>"; }).join("");
    var degs = ["All"].concat(Array.from(new Set(DATA.map(function (p) { return p.degree; }).filter(function (d) { return d && d !== NF; }))).sort());
    $("fDegree").innerHTML = degs.map(function (s) { return '<option value="' + esc(s) + '">' + (s === "All" ? "All degrees" : esc(s)) + "</option>"; }).join("");
    $("q").value = filters.q; $("fState").value = filters.state; $("fDegree").value = filters.degree; $("fTuition").value = filters.maxTuition; $("fShow").value = filters.show; $("fSort").value = filters.sort;
    function upd() { filters.q = $("q").value; filters.state = $("fState").value; filters.degree = $("fDegree").value; filters.maxTuition = $("fTuition").value; filters.show = $("fShow").value; if ($("fSort").value !== filters.sort) { filters.sort = $("fSort").value; filters.dir = "asc"; } save(); renderTable(); }
    ["q", "fState", "fDegree", "fTuition", "fShow", "fSort"].forEach(function (id) { $(id).addEventListener("input", upd); $(id).addEventListener("change", upd); });
    $("table").addEventListener("click", function (e) {
      var th = e.target.closest("th[data-sort]");
      if (th) { var s = th.dataset.sort; filters.dir = filters.sort === s && filters.dir === "asc" ? "desc" : "asc"; filters.sort = s; $("fSort").value = s; save(); renderTable(); return; }
      var b = e.target.closest("[data-id]"); if (b) openDetail(b.dataset.id);
    });
    document.querySelector(".results").addEventListener("click", function (e) { var c = e.target.closest(".card[data-id]"); if (c) openDetail(c.dataset.id); });
    document.querySelector(".results").addEventListener("keydown", function (e) { var c = e.target.closest(".card[data-id]"); if (c && e.key === "Enter") openDetail(c.dataset.id); });
  }

  function kv(pairs) { return '<div class="kv">' + pairs.map(function (x) { return "<div>" + esc(x[0]) + "</div><div>" + x[1] + "</div>"; }).join("") + "</div>"; }
  function openDetail(id) {
    var p = DATA.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var miss = L.missing(p, profile), f = p.fees, icu = p.icu;
    var courseRows = Object.keys(p.courses).map(function (k) {
      var c = p.courses[k];
      return "<tr><td><b>" + esc(L.CNAME[k] || k) + "</b><div class=ev>" + esc(c.source_text) + (c.official_evidence && c.official_evidence.length ? "<br>\u201C" + esc(c.official_evidence[0]) + "\u201D" : "") + "</div></td><td>" + esc(c.status) + "</td><td>" + nf(c.level) + "</td><td>" + nf(c.lab) + "</td><td>" + nf(c.credits) + "</td><td>" + nf(c.grade) + "</td><td>" + nf(c.recency) + "</td><td>" + nf(c.timing) + "</td></tr>";
    }).join("");
    var certRows = ["CCRN", "ACLS", "PALS", "BLS", "NRP"].map(function (c) {
      var x = p.certs[c]; return "<tr><td><b>" + c + "</b></td><td>" + nf(x.status) + "</td><td>" + nf(x.timing) + "</td><td class=ev>" + esc(x.evidence || "") + "</td></tr>";
    }).join("");
    var srcs = (p.sources || []).map(function (s) { return '<li><a href="' + esc(url(s)) + '" target="_blank" rel="noopener">' + esc(s.replace(/^https?:\/\/(www\.)?/, "")) + "</a></li>"; }).join("");
    $("detailBody").innerHTML =
      '<div class="dhead"><div><h2>' + esc(p.name) + '</h2><div class="loc">' + esc(p.city) + ", " + esc(p.state) + " · " + esc(p.degree) + " · " + esc(p.status) + '</div></div><button class="quiet" id="closeD">Close</button></div>' +
      (p.notes ? '<p class="note">' + esc(p.notes) + "</p>" : "") +
      '<div class="statusline">' + (miss.length ? miss.map(function (x) { return '<span class="pill bad">' + esc(x.label) + "</span>"; }).join("") : '<span class="pill ok">Ready</span>') + (p.complete ? "" : '<span class="pill warn">Partial</span>') + "</div>" +
      '<p class="src"><a href="' + esc(url(p.official_url)) + '" target="_blank" rel="noopener">Official admissions page</a></p>' +
      "<h3>Application</h3>" + kv([["Deadline", nf(p.next_deadline)], ["Detail", nf(p.deadline)], ["Apply", nf(p.application)], ["Fee", nf(f.application_fee) + (f.application_fee_evidence ? '<div class="ev">' + esc(f.application_fee_evidence) + "</div>" : "")], ["Start", nf(p.start_term)], ["Length", nf(p.length_months === NF ? NF : p.length_months + " mo")], ["Class size", nf(p.class_size)], ["References", nf(p.references)], ["Interview", nf(p.interview)]]) +
      "<h3>Cost</h3>" + kv([["Tuition", money(f.total_tuition)], ["In-state", money(f.in_state_est)], ["Out-of-state", money(f.out_of_state_est)], ["In-state differs", nf(f.differs)], ["Detail", nf(f.tuition_detail)]]) +
      "<h3>ICU</h3>" + kv([["Minimum", icu.min_months == null ? nf(null) : icu.min_months + " mo"], ["Units", nf(icu.units)], ["Adult only", nf(icu.adult_only)], ["NICU", nf(icu.nicu)], ["PICU", nf(icu.picu)], ["ER", nf(icu.er)], ["Recency", nf(icu.recency)], ["Current ICU", nf(icu.current_icu_required)], ["US hospital", nf(icu.us_only)]]) +
      "<h3>Academics</h3>" + kv([["GPA", p.min_gpa == null ? nf(null) : p.min_gpa.toFixed(2)], ["Science GPA", p.min_science_gpa == null ? nf(null) : p.min_science_gpa.toFixed(2)], ["Basis", p.gpa_basis.length ? esc(p.gpa_basis.join(", ")) : nf(null)], ["Notes", nf(p.gpa_notes)], ["GRE", nf(p.gre)], ["BSN", nf(p.bsn)], ["RN license", nf(p.rn_license)]]) +
      "<h3>Certifications</h3><div class=tablewrap><table class=data><thead><tr><th>Cert</th><th>Status</th><th>When</th><th>Wording</th></tr></thead><tbody>" + certRows + "</tbody></table></div>" +
      "<h3>Shadowing</h3>" + kv([["Status", nf(p.shadowing.status)], ["Hours", p.shadowing.min_hours == null ? nf(null) : p.shadowing.min_hours + " hrs"], ["Detail", nf(p.shadowing.detail)]]) +
      "<h3>Prerequisite courses</h3>" + (courseRows ? "<div class=tablewrap><table class=data><thead><tr><th>Course</th><th>Status</th><th>Level</th><th>Lab</th><th>Credits</th><th>Grade</th><th>Recency</th><th>Due</th></tr></thead><tbody>" + courseRows + "</tbody></table></div>" : '<p class="empty">' + (p.prereq_text === NF ? "None" : esc(p.prereq_text)) + "</p>") +
      (courseRows && p.prereq_text !== NF ? '<p class="ev">' + esc(p.prereq_text) + "</p>" : "") +
      "<h3>Sources</h3><ul>" + srcs + "</ul>";
    var d = $("detail"); if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    $("closeD").onclick = function () { d.close ? d.close() : d.removeAttribute("open"); history.replaceState(null, "", location.pathname + location.search); };
    if (location.hash !== "#school/" + id) history.replaceState(null, "", "#school/" + id);
  }

  var planTimer = null, planReady = false, byId = {};
  function constraints() {
    return { noGre: !!plan.noGre, maxTuition: plan.maxTuition, degree: plan.degree || "All", states: plan.states || [] };
  }
  function schedulePlan() { clearTimeout(planTimer); planTimer = setTimeout(renderPlan, 30); }
  function buildPlan() {
    if (planReady || !$("planN")) return;
    planReady = true;
    var degs = ["All"].concat(Array.from(new Set(DATA.map(function (p) { return p.degree; }).filter(function (d) { return d && d !== NF; }))).sort());
    $("planDegree").innerHTML = degs.map(function (s) { return '<option value="' + esc(s) + '">' + (s === "All" ? "All degrees" : esc(s)) + "</option>"; }).join("");
    var states = Array.from(new Set(DATA.map(function (p) { return p.state; }))).sort();
    $("planAddState").innerHTML = '<option value="">State</option>' + states.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join("");
    $("planN").value = plan.n;
    $("planTuition").value = plan.maxTuition || "";
    $("planDegree").value = plan.degree || "All";
    $("planNoGre").checked = !!plan.noGre;
    function pull() {
      plan.n = Math.max(1, Math.min(6, parseInt($("planN").value, 10) || 1));
      plan.maxTuition = $("planTuition").value;
      plan.degree = $("planDegree").value || "All";
      plan.noGre = $("planNoGre").checked;
      savePlan(); renderPlan();
    }
    ["planN", "planTuition", "planDegree", "planNoGre"].forEach(function (id) {
      $(id).addEventListener("input", pull); $(id).addEventListener("change", pull);
    });
    $("planAddState").addEventListener("change", function () {
      if (this.value && plan.states.indexOf(this.value) < 0) plan.states.push(this.value);
      this.value = ""; savePlan(); renderPlan();
    });
    $("stateChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-unstate]"); if (!b) return;
      plan.states = plan.states.filter(function (s) { return s !== b.dataset.unstate; });
      savePlan(); renderPlan();
    });
    $("combos").addEventListener("click", function (e) {
      var b = e.target.closest("[data-combo]"); if (!b) return;
      var list = $("combo-" + b.dataset.combo); if (list) list.hidden = !list.hidden;
    });
    $("whatif").addEventListener("change", function (e) {
      var t = e.target; if (!t.dataset.what) return;
      var i = plan.whatif.indexOf(t.dataset.what);
      if (t.checked && i < 0) plan.whatif.push(t.dataset.what);
      if (!t.checked && i >= 0) plan.whatif.splice(i, 1);
      savePlan(); renderPlan();
    });
    $("schedule").addEventListener("input", function (e) {
      var t = e.target; if (!t.dataset.when) return;
      plan.when[t.dataset.when] = t.value === "" ? null : +t.value;
      savePlan(); renderPlan();
    });
    $("effortRank").addEventListener("input", function (e) {
      var t = e.target; if (!t.dataset.ekey) return;
      var slot = plan.efforts[t.dataset.ekey] || (plan.efforts[t.dataset.ekey] = {});
      slot[t.dataset.efield] = t.value === "" ? null : +t.value;
      savePlan(); renderPlan();
    });
    $("pinSearch").addEventListener("input", function () {
      var q = this.value.trim().toLowerCase();
      if (q.length < 2) { $("pinHits").innerHTML = ""; return; }
      $("pinHits").innerHTML = DATA.filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0 && plan.pins.indexOf(p.id) < 0; }).slice(0, 6).map(function (p) {
        return '<button type="button" class="quiet" data-pin="' + esc(p.id) + '">' + esc(p.name) + "</button>";
      }).join("");
    });
    $("pinHits").addEventListener("click", function (e) {
      var b = e.target.closest("[data-pin]"); if (!b) return;
      if (plan.pins.indexOf(b.dataset.pin) < 0) plan.pins.push(b.dataset.pin);
      $("pinSearch").value = ""; $("pinHits").innerHTML = "";
      savePlan(); renderPlan();
    });
    $("pins").addEventListener("click", function (e) {
      var b = e.target.closest("[data-unpin]"); if (!b) return;
      plan.pins = plan.pins.filter(function (id) { return id !== b.dataset.unpin; });
      savePlan(); renderPlan();
    });
    document.addEventListener("click", function (e) {
      var b = e.target.closest("#combos [data-id], #whatifDiff [data-id], #pins [data-id], #courseFit [data-id]");
      if (b && b.dataset.id) openDetail(b.dataset.id);
    });
    if ($("assumeBar")) $("assumeBar").addEventListener("click", function (e) {
      var b = e.target.closest("[data-assume]"); if (!b) return;
      var n = +b.dataset.assume;
      plan.assumeIcu = plan.assumeIcu === n ? null : n;
      savePlan(); renderPlan();
    });
  }
  function renderPlan() {
    if (!$("combos") || !DATA.length) return;
    buildPlan();
    var openKey = null, openEl = $("effortRank").querySelector("details[open]");
    if (openEl) openKey = openEl.dataset.key;
    var c = constraints();
    var assumed = L.withAssumedIcu(profile, plan.assumeIcu);
    var items = L.itemsFor(DATA, assumed, c);
    var combos = L.bestCombos(DATA, assumed, { n: plan.n || 3, constraints: c, efforts: plan.efforts, items: items, limit: 3 });
    document.querySelectorAll("[data-assume]").forEach(function (b) {
      var on = plan.assumeIcu != null && +b.dataset.assume === +plan.assumeIcu;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (!plan._seeded && combos[0]) {
      var month = 1;
      combos[0].items.forEach(function (it) {
        if (it.kind === "icu") return;
        if (plan.when[it.key] == null) plan.when[it.key] = month;
        month = Math.min(36, month + 2);
      });
      plan._seeded = true; savePlan();
    }
    $("stateChips").innerHTML = plan.states.map(function (s) { return '<button type="button" class="quiet" data-unstate="' + esc(s) + '">' + esc(s) + "</button>"; }).join("");
    var byKey = {}; items.forEach(function (it) { byKey[it.key] = it; });
    $("combos").innerHTML = combos.length ? combos.map(function (combo, i) {
      var schools = combo.ids.map(function (id) { return byId[id]; }).filter(Boolean);
      var n = combo.items.length;
      return '<article class="move"><p class="move-kicker">' + (n === 1 ? "Do this" : "Do these " + n + " things") + '</p><p class="move-num">' + combo.schools + '</p><p class="move-kicker">schools</p><ul>' +
        combo.items.map(function (it) { return "<li>" + esc(plainLabel(it)) + "</li>"; }).join("") +
        '</ul><button type="button" class="quiet" data-combo="' + i + '">Schools</button><ul class="combolist" hidden id="combo-' + i + '">' +
        schools.slice(0, 30).map(function (p) { return '<li><button type="button" class="namebtn" data-id="' + esc(p.id) + '">' + esc(p.name) + "</button></li>"; }).join("") +
        "</ul></article>";
    }).join("") : '<p class="empty">None</p>';
    if ($("path")) {
      var steps = [{ label: "Now", n: L.qualifyingIds(DATA, profile, c).length }];
      var base = assumed;
      if (plan.assumeIcu != null && Number(profile.icuMonths) < Number(plan.assumeIcu)) steps.push({ label: plan.assumeIcu + " mo ICU", n: L.qualifyingIds(DATA, base, c).length });
      var acc = [];
      (combos[0] ? combos[0].items : []).forEach(function (slim) {
        var full = byKey[slim.key];
        if (!full || full.kind === "icu") return;
        acc.push(full);
        steps.push({ label: plainLabel(slim), n: L.qualifyingIds(DATA, L.applyItems(base, acc), c).length });
      });
      $("path").innerHTML = steps.map(function (s, i) {
        return (i ? '<span class="arrow">→</span>' : "") + '<div class="stone"><b>' + s.n + "</b><span>" + esc(s.label) + "</span></div>";
      }).join("");
    }
    var rank = L.rankItems(DATA, profile, c, plan.efforts).filter(function (r) { return r.schools > 0; }).slice(0, 10);
    $("effortRank").innerHTML = rank.length ? rank.map(function (r) {
      var e = r.effort, over = plan.efforts[r.key] || {};
      var tip = "Estimate · " + e.days + " days · $" + Math.round(e.cost) + (r.key === "cert:CCRN" ? " · 1,750 hours" : "") + " · " + (Math.round(r.perEffort * 100) / 100) + " per effort";
      return '<details class="effort" data-key="' + esc(r.key) + '"><summary title="' + esc(tip) + '"><span>' + esc(r.label) + '</span><span class="loc">' + r.schools + '</span></summary><div class="row3">' +
        [["days", "Days", e.days], ["cost", "Cost", e.cost], ["difficulty", "Difficulty", e.difficulty]].map(function (f) {
          return '<label class="field">' + f[1] + '<input type="number" min="0" step="1" data-ekey="' + esc(r.key) + '" data-efield="' + f[0] + '" value="' + (over[f[0]] != null && over[f[0]] !== "" ? over[f[0]] : f[2]) + '"></label>';
        }).join("") + "</div></details>";
    }).join("") : '<p class="empty">None</p>';
    if (openKey) { var again = $("effortRank").querySelector('details[data-key="' + openKey + '"]'); if (again) again.open = true; }
    $("whatif").innerHTML = items.slice(0, 18).map(function (it) {
      return '<label><input type="checkbox" data-what="' + esc(it.key) + '"' + (plan.whatif.indexOf(it.key) >= 0 ? " checked" : "") + "> " + esc(it.label) + "</label>";
    }).join("");
    if (plan.whatif.length) {
      var diff = L.whatIf(DATA, profile, plan.whatif, c, items);
      $("whatifDiff").innerHTML = '<p class="countline">+' + diff.added.length + "</p>" +
        diff.added.slice(0, 16).map(function (s) { return '<button type="button" class="namebtn" data-id="' + esc(s.id) + '">' + esc(s.name) + "</button>"; }).join(" ") +
        '<p class="countline">Blocked ' + diff.blocked.length + "</p>" +
        diff.blocked.slice(0, 8).map(function (s) { return '<div class="blockline"><button type="button" class="namebtn" data-id="' + esc(s.id) + '">' + esc(s.name) + "</button> " + s.miss.map(function (m) { return esc(m.label); }).join(", ") + "</div>"; }).join("");
    } else $("whatifDiff").innerHTML = "";
    var schedItems = items.filter(function (it) { return it.kind !== "icu" && (plan.when[it.key] != null || (combos[0] && combos[0].items.some(function (x) { return x.key === it.key; }))); }).slice(0, 12);
    var dragging = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.when;
    if (!dragging) {
      $("schedule").innerHTML = schedItems.map(function (it) {
        var v = plan.when[it.key];
        var label = v == null || v === "" ? "—" : L.monthLabel(+v);
        return '<div class="sched"><span>' + esc(it.label) + '</span><input type="range" min="0" max="36" step="1" data-when="' + esc(it.key) + '" value="' + (v == null || v === "" ? 0 : v) + '" aria-label="' + esc(it.label) + ' month"><span class="loc">' + label + "</span></div>";
      }).join("");
    } else {
      var lab = document.activeElement.parentNode && document.activeElement.parentNode.querySelector(".loc");
      if (lab) lab.textContent = L.monthLabel(+document.activeElement.value);
    }
    var rows = L.timeline(DATA, profile, plan.when, items, 36, c);
    var max = 1; rows.forEach(function (r) { if (r.schools > max) max = r.schools; });
    $("chart").innerHTML = rows.map(function (r) { return '<i style="height:' + Math.max(4, Math.round(100 * r.schools / max)) + '%" title="' + esc(r.label + " · " + r.icu + " mo · " + r.schools) + '"></i>'; }).join("");
    $("milestones").innerHTML = rows.filter(function (r, i) {
      var prev = i ? rows[i - 1].done.length : 0;
      return r.month === 0 || r.done.length > prev || [6, 12, 18, 24].indexOf(r.icu) >= 0;
    }).map(function (r) {
      return '<div class="blockline">' + esc(r.label) + " · " + r.icu + " mo · " + r.schools + (r.done.length ? " · " + esc(r.done.join(", ")) : "") + "</div>";
    }).join("");
    var checks = L.pinnedChecklist(DATA, profile, plan.pins);
    $("pins").innerHTML = checks.map(function (s) {
      return '<article class="card"><div class="panel-head"><h4>' + esc(s.name) + '</h4><button type="button" class="link" data-unpin="' + esc(s.id) + '">Remove</button></div>' +
        (s.miss.length ? '<div class="miss">' + s.miss.map(function (m) { return '<span class="pill bad">' + esc(m.label) + "</span>"; }).join("") + "</div>" : '<span class="pill ok">Ready</span>') + "</article>";
    }).join("");
  }

  document.querySelectorAll(".tabs button").forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll(".tabs button").forEach(function (x) {
        var on = x === b;
        x.classList.toggle("active", on);
        x.setAttribute("aria-selected", on ? "true" : "false");
      });
      document.querySelectorAll(".tab").forEach(function (t) { t.hidden = t.id !== "tab-" + b.dataset.tab; });
      if (window.matchMedia("(max-width: 900px)").matches) {
        var navH = document.querySelector(".nav").offsetHeight;
        var top = document.querySelector(".results").getBoundingClientRect().top;
        if (top > navH + 8) window.scrollTo({ top: window.scrollY + top - navH - 8, behavior: "smooth" });
      }
    };
  });

  fetch("data.json").then(function (r) { return r.json(); }).then(function (d) {
    DATA = d;
    byId = {}; DATA.forEach(function (p) { byId[p.id] = p; });
    $("meta").textContent = d.length + " programs";
    buildProfileUI(); buildFilters(); buildPlan(); render();
    var m = location.hash.match(/^#school\/(.+)$/); if (m) openDetail(decodeURIComponent(m[1]));
    window.addEventListener("hashchange", function () { var h = location.hash.match(/^#school\/(.+)$/); if (h) openDetail(decodeURIComponent(h[1])); });
    window.__ready = true;
  }).catch(function () { document.querySelector(".results").innerHTML = '<p class="empty">Data unavailable.</p>'; });
})();
