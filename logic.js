/* CRNA Program Finder — pure matching logic (works in the browser and in Node). */
(function (root) {
  var COURSES = [
    ["pharm", "Pharmacology"], ["patho", "Pathophysiology"], ["gen_chem", "General / college chemistry"],
    ["organic_chem", "Organic chemistry"], ["biochem", "Biochemistry"], ["statistics", "Statistics"],
    ["ap", "Anatomy & physiology"], ["micro", "Microbiology"], ["health_assessment", "Health / physical assessment"],
    ["research", "Research"], ["physics", "Physics"], ["math", "College algebra / math"]
  ];
  var CNAME = {}; COURSES.forEach(function (c) { CNAME[c[0]] = c[1]; });
  var CERTS = ["CCRN", "ACLS", "PALS", "BLS", "NRP"];

  function emptyProfile() {
    var courses = {}; COURSES.forEach(function (c) { courses[c[0]] = { ug: false, grad: false }; });
    return { icuMonths: 2, gpa: null, sgpa: null, gre: false, bsn: false, shadowHours: 0,
      certs: { CCRN: false, ACLS: false, PALS: false, BLS: false, NRP: false }, courses: courses,
      includePending: true, includeMilitary: false };
  }

  function courseOk(profile, alt) {
    var h = (profile.courses || {})[alt.course] || {};
    return !!h.grad || (alt.level !== "grad" && !!h.ug);
  }
  function groupKey(g) { return "course:" + g.map(function (a) { return a.course + "@" + a.level; }).sort().join("|"); }
  function groupLabel(g) {
    return g.map(function (a) { return (CNAME[a.course] || a.course) + (a.level === "grad" ? " (graduate/advanced)" : ""); }).join(" or ");
  }

  /* Returns the list of unmet requirements. Unknown ("not found") requirements never block. */
  function missing(p, profile) {
    var out = [];
    var icu = p.icu && p.icu.min_months;
    if (icu != null && Number(profile.icuMonths) < icu) out.push({ key: "icu:" + icu, label: "ICU " + icu + " months" });
    if (profile.gpa != null && p.min_gpa != null && Number(profile.gpa) < p.min_gpa) out.push({ key: "gpa", label: "GPA " + p.min_gpa.toFixed(2) });
    if (profile.sgpa != null && p.min_science_gpa != null && Number(profile.sgpa) < p.min_science_gpa) out.push({ key: "sgpa", label: "Science GPA " + p.min_science_gpa.toFixed(2) });
    CERTS.forEach(function (c) {
      var s = p.certs && p.certs[c] && p.certs[c].status;
      if (s === "Required" && !profile.certs[c]) out.push({ key: "cert:" + c, label: c });
    });
    if (p.gre === "Required" && !profile.gre) out.push({ key: "gre", label: "GRE" });
    if (p.shadowing && p.shadowing.status === "Required") {
      var need = p.shadowing.min_hours || 1;
      if (Number(profile.shadowHours || 0) < need) out.push({ key: "shadow", label: p.shadowing.min_hours ? "Shadowing " + p.shadowing.min_hours + " hrs" : "CRNA shadowing" });
    }
    if (p.bsn === "BSN required" && !profile.bsn) out.push({ key: "bsn", label: "BSN" });
    (p.prereq_groups || []).forEach(function (g) {
      if (!g.some(function (a) { return courseOk(profile, a); })) out.push({ key: groupKey(g), label: groupLabel(g) });
    });
    return out;
  }

  function included(p, profile) {
    if (/^Closing/.test(p.status)) return false;
    if (!profile.includePending && /^New/.test(p.status)) return false;
    if (!profile.includeMilitary && /military/.test(p.status)) return false;
    return true;
  }

  function evaluate(data, profile) {
    var rows = data.filter(function (p) { return included(p, profile); }).map(function (p) { return { p: p, miss: missing(p, profile) }; });
    return {
      rows: rows,
      qualify: rows.filter(function (r) { return r.miss.length === 0; }),
      almost: rows.filter(function (r) { return r.miss.length > 0 && r.miss.length <= 2; })
        .sort(function (a, b) { return a.miss.length - b.miss.length || a.p.name.localeCompare(b.p.name); })
    };
  }

  /* Leverage: for every unmet requirement, how many counted programs need it and how many it alone would unlock.
     ICU thresholds are cumulative (reaching 24 months also covers 12 and 18). */
  function leverage(data, profile) {
    var ev = evaluate(data, profile), m = {};
    function add(key, label, r, alone) {
      if (!m[key]) m[key] = { key: key, label: label, needed: 0, unlocks: 0 };
      m[key].needed++; if (alone) m[key].unlocks++;
    }
    var icuLevels = {};
    ev.rows.forEach(function (r) {
      r.miss.forEach(function (x) { if (x.key.indexOf("icu:") === 0) icuLevels[+x.key.slice(4)] = 1; });
    });
    Object.keys(icuLevels).map(Number).sort(function (a, b) { return a - b; }).forEach(function (t) {
      var key = "icu:" + t;
      ev.rows.forEach(function (r) {
        var icu = r.miss.filter(function (x) { return x.key.indexOf("icu:") === 0; })[0];
        if (icu && +icu.key.slice(4) <= t) add(key, "Reach " + t + " months of ICU", r, r.miss.length === 1);
      });
    });
    ev.rows.forEach(function (r) {
      r.miss.forEach(function (x) { if (x.key.indexOf("icu:") !== 0) add(x.key, x.label, r, r.miss.length === 1); });
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.needed - a.needed || b.unlocks - a.unlocks; });
  }

  /* Table filters: {q, state, degree, maxTuition, onlyQualify, onlyAlmost, sort, dir} */
  function filterRows(data, profile, f) {
    var q = (f.q || "").trim().toLowerCase();
    var rows = data.map(function (p) { return { p: p, miss: missing(p, profile), inc: included(p, profile) }; }).filter(function (r) {
      var p = r.p;
      if (f.state && f.state !== "All" && p.state !== f.state) return false;
      if (f.degree && f.degree !== "All" && p.degree !== f.degree) return false;
      if (f.maxTuition != null && f.maxTuition !== "" && !(p.fees.total_tuition != null && p.fees.total_tuition <= Number(f.maxTuition))) return false;
      if (q && (p.name + " " + p.city + " " + p.state).toLowerCase().indexOf(q) < 0) return false;
      if (f.show === "qualify" && !(r.inc && r.miss.length === 0)) return false;
      if (f.show === "almost" && !(r.inc && r.miss.length > 0 && r.miss.length <= 2)) return false;
      if (f.show === "nogre" && r.p.gre === "Required") return false;
      if (f.show === "noccrn" && r.p.certs.CCRN.status === "Required") return false;
      return true;
    });
    var dir = f.dir === "desc" ? -1 : 1, s = f.sort || "name";
    function val(r) {
      var p = r.p;
      if (s === "tuition") return p.fees.total_tuition == null ? Infinity : p.fees.total_tuition;
      if (s === "deadline") { var today = f.today || new Date().toISOString().slice(0, 10); return !p.deadline_date ? "9999" : p.deadline_date < today ? "9998-" + p.deadline_date : p.deadline_date; }
      if (s === "missing") return r.miss.length;
      if (s === "icu") return p.icu.min_months == null ? 999 : p.icu.min_months;
      if (s === "state") return p.state + p.name;
      return p.name;
    }
    rows.sort(function (a, b) {
      var x = val(a), y = val(b);
      if (x === Infinity && y === Infinity) return 0;
      if (x === Infinity) return 1; if (y === Infinity) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
    return rows;
  }

  var api = { COURSES: COURSES, CNAME: CNAME, CERTS: CERTS, emptyProfile: emptyProfile, missing: missing, included: included, evaluate: evaluate, leverage: leverage, filterRows: filterRows, groupLabel: groupLabel };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CRNA = api;
})(this);
