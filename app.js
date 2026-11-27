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

  var profile = load(KEY) || L.emptyProfile();
  var base = L.emptyProfile();
  Object.keys(base).forEach(function (k) { if (profile[k] === undefined) profile[k] = base[k]; });
  L.COURSES.forEach(function (c) { if (!profile.courses[c[0]]) profile.courses[c[0]] = { ug: false, grad: false }; });
  L.CERTS.forEach(function (c) { if (profile.certs[c] === undefined) profile.certs[c] = false; });
  var filters = load(FKEY) || { q: "", state: "All", degree: "All", maxTuition: "", show: "all", sort: "name", dir: "asc" };

  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(profile)); localStorage.setItem(FKEY, JSON.stringify(filters)); } catch (e) {} }

  function buildProfileUI() {
    var cc = $("certChecks"), extra = [["gre", "GRE taken"], ["bsn", "BSN degree"]];
    cc.innerHTML = L.CERTS.map(function (c) { return '<label><input type="checkbox" data-cert="' + c + '"> ' + c + '</label>'; }).join("") +
      extra.map(function (e) { return '<label><input type="checkbox" data-flag="' + e[0] + '"> ' + e[1] + '</label>'; }).join("");
    $("courseRows").innerHTML = L.COURSES.map(function (c) {
      return '<tr><td>' + esc(c[1]) + '</td><td><input type="checkbox" aria-label="' + esc(c[1]) + ' undergraduate" data-course="' + c[0] + '" data-level="ug"></td><td><input type="checkbox" aria-label="' + esc(c[1]) + ' graduate" data-course="' + c[0] + '" data-level="grad"></td></tr>';
    }).join("");
    syncProfileUI();
    $("profile").addEventListener("input", onProfileChange);
    $("profile").addEventListener("change", onProfileChange);
    $("bsnPreset").onclick = function () {
      ["statistics", "gen_chem", "ap", "micro", "pharm", "patho", "health_assessment", "research"].forEach(function (k) { profile.courses[k].ug = true; });
      profile.bsn = true; profile.certs.BLS = true; syncProfileUI(); save(); render();
    };
    $("reset").onclick = function () { if (confirm("Reset profile?")) { profile = L.emptyProfile(); syncProfileUI(); save(); render(); } };
    $("toggleProfile").onclick = function () {
      var b = $("profileBody"), hide = !b.hidden; b.hidden = hide; this.textContent = hide ? "Show" : "Hide"; this.setAttribute("aria-expanded", String(!hide));
    };
  }
  function syncProfileUI() {
    $("icu").value = profile.icuMonths; $("icuVal").textContent = icuText(profile.icuMonths);
    $("gpa").value = profile.gpa == null ? "" : profile.gpa; $("sgpa").value = profile.sgpa == null ? "" : profile.sgpa;
    $("shadow").value = profile.shadowHours || "";
    document.querySelectorAll("[data-cert]").forEach(function (el) { el.checked = !!profile.certs[el.dataset.cert]; });
    document.querySelectorAll("[data-flag]").forEach(function (el) { el.checked = !!profile[el.dataset.flag]; });
    document.querySelectorAll("[data-course]").forEach(function (el) { el.checked = !!profile.courses[el.dataset.course][el.dataset.level]; });
    $("incPending").checked = !!profile.includePending; $("incMilitary").checked = !!profile.includeMilitary;
  }
  function icuText(m) { return (+m) + " mo"; }
  function onProfileChange(e) {
    var t = e.target; if (!t || !t.tagName || t.tagName === "BUTTON") return;
    if (t.id === "icu") { profile.icuMonths = +t.value; $("icuVal").textContent = icuText(t.value); }
    else if (t.id === "gpa" || t.id === "sgpa") { var v = parseFloat(t.value); profile[t.id] = isNaN(v) ? null : v; }
    else if (t.id === "shadow") { profile.shadowHours = parseFloat(t.value) || 0; }
    else if (t.dataset.cert) profile.certs[t.dataset.cert] = t.checked;
    else if (t.dataset.flag) profile[t.dataset.flag] = t.checked;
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
    $("qualify").innerHTML = ev.qualify.length ? '<div class="cards">' + ev.qualify.map(card).join("") + "</div>" : '<p class="empty">None</p>';
    $("almost").innerHTML = ev.almost.length ? '<div class="cards">' + ev.almost.map(card).join("") + "</div>" : '<p class="empty">None</p>';
    renderTable();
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
    $("meta").textContent = d.length + " programs";
    buildProfileUI(); buildFilters(); render();
    var m = location.hash.match(/^#school\/(.+)$/); if (m) openDetail(decodeURIComponent(m[1]));
    window.addEventListener("hashchange", function () { var h = location.hash.match(/^#school\/(.+)$/); if (h) openDetail(decodeURIComponent(h[1])); });
    window.__ready = true;
  }).catch(function () { document.querySelector(".results").innerHTML = '<p class="empty">Data unavailable.</p>'; });
})();
