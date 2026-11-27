/* CRNA Program Finder — matching, recency, and plan search (browser and Node). */
(function (root) {
  var COURSES = [
    ["pharm", "Pharmacology"], ["patho", "Pathophysiology"], ["gen_chem", "General / college chemistry"],
    ["organic_chem", "Organic chemistry"], ["biochem", "Biochemistry"], ["statistics", "Statistics"],
    ["ap", "Anatomy & physiology"], ["micro", "Microbiology"], ["health_assessment", "Health / physical assessment"],
    ["research", "Research"], ["physics", "Physics"], ["math", "College algebra / math"]
  ];
  var CNAME = {}; COURSES.forEach(function (c) { CNAME[c[0]] = c[1]; });
  var CERTS = ["CCRN", "ACLS", "PALS", "BLS", "NRP"];
  var SCIENCE = { pharm: 1, patho: 1, gen_chem: 1, organic_chem: 1, biochem: 1, ap: 1, micro: 1, physics: 1 };
  var AS_OF_YEAR = 2026;

  function emptyProfile() {
    var courses = {}; COURSES.forEach(function (c) { courses[c[0]] = { ug: false, grad: false, year: null }; });
    return { icuMonths: 2, gpa: null, sgpa: null, gre: false, bsn: false, shadowHours: 0, asOfYear: AS_OF_YEAR,
      certs: { CCRN: false, ACLS: false, PALS: false, BLS: false, NRP: false }, courses: courses,
      includePending: true, includeMilitary: false };
  }

  function courseOk(profile, alt, program) {
    var h = (profile.courses || {})[alt.course] || {};
    var levelOk = !!h.grad || (alt.level !== "grad" && !!h.ug);
    if (!levelOk) return false;
    var rec = program && program.courses && program.courses[alt.course];
    var years = rec && rec.recency_years;
    if (years == null || years === "") return true;
    if (h.year == null || h.year === "") return true;
    var asOf = profile.asOfYear || AS_OF_YEAR;
    return (asOf - Number(h.year)) <= Number(years);
  }
  function groupKey(g) { return "course:" + g.map(function (a) { return a.course + "@" + a.level; }).sort().join("|"); }
  function groupLabel(g) {
    return g.map(function (a) { return (CNAME[a.course] || a.course) + (a.level === "grad" ? " (graduate/advanced)" : ""); }).join(" or ");
  }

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
      if (!g.some(function (a) { return courseOk(profile, a, p); })) out.push({ key: groupKey(g), label: groupLabel(g) });
    });
    return out;
  }

  function included(p, profile) {
    if (/^Closing/.test(p.status || "")) return false;
    if (!profile.includePending && /^New/.test(p.status || "")) return false;
    if (!profile.includeMilitary && /military/.test(p.status || "")) return false;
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

  function filterRows(data, profile, f) {
    var q = (f.q || "").trim().toLowerCase();
    var rows = data.map(function (p) { return { p: p, miss: missing(p, profile), inc: included(p, profile) }; }).filter(function (r) {
      var p = r.p;
      if (f.state && f.state !== "All" && p.state !== f.state) return false;
      if (f.degree && f.degree !== "All" && p.degree !== f.degree) return false;
      if (f.maxTuition != null && f.maxTuition !== "" && !(p.fees && p.fees.total_tuition != null && p.fees.total_tuition <= Number(f.maxTuition))) return false;
      if (q && (p.name + " " + (p.city || "") + " " + (p.state || "")).toLowerCase().indexOf(q) < 0) return false;
      if (f.show === "qualify" && !(r.inc && r.miss.length === 0)) return false;
      if (f.show === "almost" && !(r.inc && r.miss.length > 0 && r.miss.length <= 2)) return false;
      if (f.show === "nogre" && r.p.gre === "Required") return false;
      if (f.show === "noccrn" && r.p.certs && r.p.certs.CCRN && r.p.certs.CCRN.status === "Required") return false;
      return true;
    });
    var dir = f.dir === "desc" ? -1 : 1, s = f.sort || "name";
    function val(r) {
      var p = r.p, fees = p.fees || {};
      if (s === "tuition") return fees.total_tuition == null ? Infinity : fees.total_tuition;
      if (s === "deadline") { var today = f.today || new Date().toISOString().slice(0, 10); return !p.deadline_date ? "9999" : p.deadline_date < today ? "9998-" + p.deadline_date : p.deadline_date; }
      if (s === "missing") return r.miss.length;
      if (s === "icu") return !p.icu || p.icu.min_months == null ? 999 : p.icu.min_months;
      if (s === "state") return (p.state || "") + p.name;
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

  function courseYearFit(data, course, year, asOf) {
    asOf = asOf || AS_OF_YEAR;
    var age = asOf - Number(year);
    var works = [], expired = [], unlimited = [];
    (data || []).forEach(function (p) {
      var used = (p.prereq_groups || []).some(function (g) { return g.some(function (a) { return a.course === course; }); });
      if (!used) return;
      var rec = p.courses && p.courses[course];
      var years = rec && rec.recency_years;
      var row = { id: p.id, name: p.name, state: p.state };
      if (years == null || years === "") unlimited.push(row);
      else if (age <= Number(years)) works.push(row);
      else expired.push(row);
    });
    return { works: works, expired: expired, unlimited: unlimited };
  }

  var YEAR_RE = /(?:within|during|in the|over the|last|past|previous|no more than)\s*(?:the\s+)?(?:last\s+|past\s+)?(\d{1,2}|two|three|five|seven|eight|ten|fifteen)\s*(?:years|yrs)/ig;
  var WORD_N = { two: 2, three: 3, five: 5, seven: 7, eight: 8, ten: 10, fifteen: 15 };
  function numWord(v) { return WORD_N[String(v).toLowerCase()] || +v; }
  function hardLimits(sentence) {
    var out = [], re = new RegExp(YEAR_RE.source, "ig"), m;
    while ((m = re.exec(sentence))) {
      var n = numWord(m[1]);
      if (!(n >= 1 && n <= 20)) continue;
      var window = sentence.slice(Math.max(0, m.index - 36), Math.min(sentence.length, m.index + m[0].length + 48)).toLowerCase();
      out.push({ years: n, soft: /prefer|recommend|suggest/.test(window) });
    }
    return out;
  }
  function explicitNone(sentence) {
    return /no (?:expiration|time limit|recency)|(?:do(?:es)? not|never) expire|no age (?:limit|restriction)/i.test(sentence);
  }
  function mentioned(sentence) {
    var s = sentence || "", keys = [];
    function add(k) { if (keys.indexOf(k) < 0) keys.push(k); }
    if (/organic/i.test(s)) add("organic_chem");
    if (/biochem/i.test(s)) add("biochem");
    var stripped = s.replace(/organic(?:\s+chem\w*)?/gi, " ").replace(/biochem\w*/gi, " ");
    if (/(?:general|college|inorganic|introductory)\s+chem/i.test(s) || /chem/i.test(stripped)) add("gen_chem");
    if (/\bstatistics\b|\bbiostat/i.test(s) || /\bstats\b/i.test(s)) add("statistics");
    if (/anatomy|physiology|a\s*&\s*p|a\s+and\s+p/i.test(s)) add("ap");
    if (/microbiolog/i.test(s)) add("micro");
    if (/pharmacolog/i.test(s)) add("pharm");
    if (/pathophys/i.test(s)) add("patho");
    if (/physics/i.test(s)) add("physics");
    if (/research/i.test(s)) add("research");
    if (/health assessment|physical assessment/i.test(s)) add("health_assessment");
    if (/algebra|(?:college )?math/i.test(s)) add("math");
    return keys;
  }
  function skipExperience(sentence) {
    return /experience|employment|work history|critical care|licens/i.test(sentence) && !mentioned(sentence).length && !/prereq|course|science/i.test(sentence);
  }
  function splitClauses(text) {
    var parts = [], buf = "", depth = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === "(") depth++;
      else if (ch === ")" && depth) depth--;
      else if (depth === 0 && (ch === ";" || ch === "." || ch === "\n")) {
        if (buf.trim()) parts.push(buf.trim());
        buf = "";
        continue;
      }
      buf += ch;
    }
    if (buf.trim()) parts.push(buf.trim());
    return parts;
  }
  function badRecencyContext(wording) {
    return /crime|fire statistic|campus safety|clery|gpa types considered|what icu experience|institutional polic/i.test(wording || "");
  }
  function pushHit(hits, clause, limits, soft, none, courses, wording) {
    if (badRecencyContext(wording) || badRecencyContext(clause)) return;
    var science = /\bscience\b/i.test(clause) && !/science\s+gpa/i.test(clause);
    hits.push({
      years: limits.length ? Math.max.apply(null, limits.map(function (x) { return x.years; })) : null,
      soft: soft.length ? Math.max.apply(null, soft.map(function (x) { return x.years; })) : null,
      none: none && !limits.length,
      courses: courses,
      science: science,
      all: !courses.length && /prereq/i.test(clause),
      wording: String(wording || clause).replace(/\s+/g, " ").trim().slice(0, 240)
    });
  }
  function windowHits(raw, hits) {
    var re = /(?:within|during|in the|over the|last|past|previous|no more than)\s*(?:the\s+)?(?:last\s+|past\s+)?(?:\d{1,2}|two|three|five|seven|eight|ten|fifteen)\s*(?:years|yrs)/ig;
    var m;
    while ((m = re.exec(raw))) {
      var start = Math.max(0, m.index - 70);
      var end = Math.min(raw.length, m.index + m[0].length + 40);
      var window = raw.slice(start, end).replace(/\s+/g, " ").trim();
      if (skipExperience(window) || badRecencyContext(window)) continue;
      if (/transfer course|for transfer|accepted for transfer/i.test(window)) continue;
      if (/critical care|icu experience|gre (?:is |score|exam)|registered nurse|full-time|work experience/i.test(window)) continue;
      var limits = hardLimits(window).filter(function (x) { return !x.soft; });
      var soft = hardLimits(window).filter(function (x) { return x.soft; });
      if (!limits.length && !soft.length) continue;
      var near = raw.slice(Math.max(0, m.index - 55), Math.min(raw.length, m.index + m[0].length + 24));
      var courses = mentioned(near);
      pushHit(hits, window, limits, soft, false, courses, window);
    }
  }
  /* Short notes can attach a trailing limit to courses named above it. Long pages only use a local window. */
  function extractRecency(text, opts) {
    var hits = [];
    if (!text) return hits;
    opts = opts || {};
    var raw = String(text);
    if (raw.length > 700) { windowHits(raw, hits); return hits; }
    var inherit = !!opts.inherit;
    var paren = /\(([^)]{0,320})\)/g, m;
    while ((m = paren.exec(raw))) {
      var inner = m[1];
      if (skipExperience(inner)) continue;
      var limits = hardLimits(inner).filter(function (x) { return !x.soft; });
      var soft = hardLimits(inner).filter(function (x) { return x.soft; });
      var none = explicitNone(inner);
      if (!limits.length && !soft.length && !none) continue;
      var before = raw.slice(Math.max(0, m.index - 100), m.index);
      var cut = Math.max(before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf("."));
      if (cut >= 0) before = before.slice(cut + 1);
      var courses = mentioned(inner);
      if (!courses.length) courses = mentioned(before);
      pushHit(hits, inner + " " + before, limits, soft, none, courses, before.replace(/\s+/g, " ").trim() + " (" + inner.replace(/\s+/g, " ").trim() + ")");
    }
    var seen = [];
    splitClauses(raw.replace(/\([^)]*\)/g, " ")).forEach(function (clause) {
      if (skipExperience(clause)) return;
      var limits = hardLimits(clause).filter(function (x) { return !x.soft; });
      var soft = hardLimits(clause).filter(function (x) { return x.soft; });
      var none = explicitNone(clause);
      var named = mentioned(clause);
      if (named.length) named.forEach(function (k) { if (seen.indexOf(k) < 0) seen.push(k); });
      if (!limits.length && !soft.length && !none) return;
      var courses = named;
      if (!courses.length && inherit) courses = seen.slice();
      pushHit(hits, clause, limits, soft, none, courses, clause);
    });
    return hits;
  }

  function programCourseKeys(program) {
    var keys = Object.keys(program.courses || {});
    (program.prereq_groups || []).forEach(function (g) { g.forEach(function (a) { if (keys.indexOf(a.course) < 0) keys.push(a.course); }); });
    return keys;
  }
  function ensureCourse(program, key) {
    program.courses = program.courses || {};
    if (!program.courses[key]) return null;
    return program.courses[key];
  }
  function blankRecency(program) {
    Object.keys(program.courses || {}).forEach(function (k) {
      var c = program.courses[k];
      c.recency_years = null;
      c.recency_wording = "not found";
      c.recency = "not found";
      delete c._recSpec;
      delete c._soft;
    });
  }
  function paintRecency(c) {
    if (c.recency_years != null) c.recency = "Within " + c.recency_years + " yrs";
    else if (c._soft) c.recency = "Preferred within " + c._soft + " yrs";
    else if (c.recency_wording && c.recency_wording !== "not found" && /no expiration|no time limit|does not expire|no limit|no age/i.test(c.recency_wording)) c.recency = "No limit";
    else c.recency = "not found";
  }
  function writeRecency(c, hit, spec) {
    if (!c) return;
    var prev = c._recSpec || 0;
    if (hit.years != null) {
      if (spec < prev && c.recency_years != null) return;
      if (spec === prev && c.recency_years != null && c.recency_years <= hit.years) return;
      c.recency_years = hit.years;
      c.recency_wording = hit.wording || "not found";
      c._recSpec = spec;
      delete c._soft;
    } else if (hit.none) {
      if (c.recency_years != null && prev >= spec) return;
      if (prev > spec) return;
      c.recency_years = null;
      c.recency_wording = hit.wording || "No limit stated";
      c._recSpec = spec;
    } else if (hit.soft && c.recency_years == null && !c._soft) {
      c._soft = hit.soft;
      if (!c.recency_wording || c.recency_wording === "not found") c.recency_wording = hit.wording || "not found";
    }
    paintRecency(c);
  }
  function applyRecencyHits(program, hits, spec, boundCourse) {
    var keys = programCourseKeys(program);
    hits.forEach(function (hit) {
      var targets = hit.courses.filter(function (k) { return keys.indexOf(k) >= 0; });
      if (!targets.length && boundCourse && keys.indexOf(boundCourse) >= 0 && (hit.years != null || hit.none || hit.soft)) targets = [boundCourse];
      if (!targets.length && hit.science) targets = keys.filter(function (k) { return SCIENCE[k]; });
      if (!targets.length && hit.all) targets = keys.slice();
      targets.forEach(function (k) { writeRecency(ensureCourse(program, k), hit, boundCourse ? Math.max(spec, 3) : spec); });
    });
  }
  function finishRecency(program) {
    Object.keys(program.courses || {}).forEach(function (k) {
      var c = program.courses[k];
      paintRecency(c);
      delete c._recSpec;
      delete c._soft;
      if (c.recency_years == null && (!c.recency_wording || c.recency === "not found")) c.recency_wording = "not found";
    });
  }

  function passesConstraints(p, c) {
    c = c || {};
    if (c.noGre && p.gre === "Required") return false;
    if (c.degree && c.degree !== "All" && p.degree !== c.degree) return false;
    if (c.states && c.states.length && c.states.indexOf(p.state) < 0) return false;
    if (c.maxTuition != null && c.maxTuition !== "" && !(p.fees && p.fees.total_tuition != null && p.fees.total_tuition <= Number(c.maxTuition))) return false;
    return true;
  }
  function poolOf(data, profile, constraints) {
    return data.filter(function (p) { return included(p, profile) && passesConstraints(p, constraints); });
  }
  function cloneProfile(profile) { return JSON.parse(JSON.stringify(profile)); }
  /* Planner assumption: treat ICU months as at least `months`, without changing the saved profile. */
  function withAssumedIcu(profile, months) {
    var p = cloneProfile(profile);
    if (months == null || months === false || months === "") return p;
    var n = Number(months);
    if (!(n >= 0)) return p;
    p.icuMonths = Math.max(Number(p.icuMonths) || 0, n);
    return p;
  }
  function applyItem(profile, item) {
    if (item.kind === "cert") profile.certs[item.cert] = true;
    else if (item.kind === "gre") profile.gre = true;
    else if (item.kind === "bsn") profile.bsn = true;
    else if (item.kind === "icu") profile.icuMonths = Math.max(Number(profile.icuMonths) || 0, item.months);
    else if (item.kind === "gpa") profile.gpa = Math.max(Number(profile.gpa) || 0, item.value);
    else if (item.kind === "sgpa") profile.sgpa = Math.max(Number(profile.sgpa) || 0, item.value);
    else if (item.kind === "shadow") profile.shadowHours = Math.max(Number(profile.shadowHours) || 0, item.hours);
    else if (item.kind === "course") {
      var slot = profile.courses[item.course] || (profile.courses[item.course] = { ug: false, grad: false, year: null });
      slot[item.level] = true;
      slot.year = profile.asOfYear || AS_OF_YEAR;
    }
  }
  function applyItems(profile, items) {
    var p = cloneProfile(profile);
    (items || []).forEach(function (it) { applyItem(p, it); });
    return p;
  }
  function qualifyingIds(data, profile, constraints) {
    var ids = [];
    poolOf(data, profile, constraints).forEach(function (p) { if (!missing(p, profile).length) ids.push(p.id); });
    return ids;
  }
  function defaultEffort(item) {
    if (!item) return { days: 30, cost: 0, difficulty: 2 };
    if (item.kind === "cert") {
      if (item.cert === "CCRN") return { days: 90, cost: 325, difficulty: 4 };
      if (item.cert === "BLS" || item.cert === "NRP") return { days: 1, cost: 150, difficulty: 1 };
      return { days: 2, cost: 200, difficulty: 2 };
    }
    if (item.kind === "gre") return { days: 60, cost: 220, difficulty: 3 };
    if (item.kind === "bsn") return { days: 540, cost: 8000, difficulty: 5 };
    if (item.kind === "course") return { days: 120, cost: 900, difficulty: 3 };
    if (item.kind === "shadow") return { days: Math.max(1, Math.round((item.hours || 8) / 4)), cost: 0, difficulty: 2 };
    if (item.kind === "icu") return { days: Math.max(30, (item.months - (item.fromMonths || 0)) * 30), cost: 0, difficulty: 1 };
    if (item.kind === "gpa" || item.kind === "sgpa") return { days: 120, cost: 900, difficulty: 4 };
    return { days: 30, cost: 0, difficulty: 2 };
  }
  function effortOf(item, overrides) {
    var base = defaultEffort(item);
    var over = overrides && overrides[item.key];
    if (over) {
      if (over.days != null && over.days !== "") base.days = Number(over.days);
      if (over.cost != null && over.cost !== "") base.cost = Number(over.cost);
      if (over.difficulty != null && over.difficulty !== "") base.difficulty = Number(over.difficulty);
    }
    var score = Number(base.days) + Number(base.cost) / 50 + Number(base.difficulty) * 5;
    base.score = score > 0 ? score : 1;
    return base;
  }
  function comboEffort(items, overrides) {
    return (items || []).reduce(function (s, it) { return s + effortOf(it, overrides).score; }, 0) || 1;
  }

  function itemsFor(data, profile, constraints) {
    var pool = poolOf(data, profile, constraints);
    var items = [], seen = {};
    function push(it) { if (seen[it.key]) return; seen[it.key] = 1; items.push(it); }
    var icuNeed = {}, gpaNeed = {}, sgpaNeed = {}, shadowNeed = {}, courseNeed = {};
    pool.forEach(function (p) {
      if (p.icu && p.icu.min_months != null && p.icu.min_months > Number(profile.icuMonths)) icuNeed[p.icu.min_months] = 1;
      if (profile.gpa != null && p.min_gpa != null && p.min_gpa > Number(profile.gpa)) gpaNeed[p.min_gpa] = 1;
      if (profile.sgpa != null && p.min_science_gpa != null && p.min_science_gpa > Number(profile.sgpa)) sgpaNeed[p.min_science_gpa] = 1;
      if (p.shadowing && p.shadowing.status === "Required") {
        var hrs = p.shadowing.min_hours || 1;
        if (Number(profile.shadowHours || 0) < hrs) shadowNeed[hrs] = 1;
      }
      (p.prereq_groups || []).forEach(function (g) {
        if (g.some(function (a) { return courseOk(profile, a, p); })) return;
        g.forEach(function (a) {
          var slot = courseNeed[a.course] || (courseNeed[a.course] = { grad: false, ug: false });
          if (a.level === "grad") slot.grad = true; else slot.ug = true;
        });
      });
      CERTS.forEach(function (c) {
        if (p.certs && p.certs[c] && p.certs[c].status === "Required" && !profile.certs[c]) push({ key: "cert:" + c, kind: "cert", cert: c, label: c, family: null });
      });
      if (p.gre === "Required" && !profile.gre) push({ key: "gre", kind: "gre", label: "GRE", family: null });
      if (p.bsn === "BSN required" && !profile.bsn) push({ key: "bsn", kind: "bsn", label: "BSN", family: null });
    });
    Object.keys(icuNeed).map(Number).sort(function (a, b) { return a - b; }).forEach(function (m) {
      push({ key: "icu:" + m, kind: "icu", months: m, fromMonths: Number(profile.icuMonths) || 0, label: "ICU " + m + " mo", family: "icu" });
    });
    Object.keys(gpaNeed).map(Number).sort(function (a, b) { return a - b; }).forEach(function (v) {
      push({ key: "gpa:" + v, kind: "gpa", value: v, label: "GPA " + v.toFixed(2), family: "gpa" });
    });
    Object.keys(sgpaNeed).map(Number).sort(function (a, b) { return a - b; }).forEach(function (v) {
      push({ key: "sgpa:" + v, kind: "sgpa", value: v, label: "Science " + v.toFixed(2), family: "sgpa" });
    });
    Object.keys(shadowNeed).map(Number).sort(function (a, b) { return a - b; }).forEach(function (h) {
      push({ key: "shadow:" + h, kind: "shadow", hours: h, label: h <= 1 ? "Shadowing" : "Shadow " + h + " hrs", family: "shadow" });
    });
    Object.keys(courseNeed).forEach(function (course) {
      var need = courseNeed[course];
      var level = need.grad ? "grad" : "ug";
      push({ key: "course:" + course + "@" + level, kind: "course", course: course, level: level, label: (CNAME[course] || course) + (level === "grad" ? " grad" : ""), family: null });
    });
    return items;
  }
  function compatible(list) {
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var f = list[i].family;
      if (!f) continue;
      if (seen[f]) return false;
      seen[f] = 1;
    }
    return true;
  }
  function scoreSet(data, profile, items, constraints) {
    return qualifyingIds(data, applyItems(profile, items), constraints);
  }
  function bestCombos(data, profile, opts) {
    opts = opts || {};
    var n = Math.max(1, Math.min(6, opts.n || 1));
    var constraints = opts.constraints || {};
    var overrides = opts.efforts || {};
    var limit = opts.limit || 5;
    var items = (opts.items || itemsFor(data, profile, constraints)).slice();
    if (!items.length) return [];
    function pack(list, ids) {
      var effort = comboEffort(list, overrides);
      return { items: list.map(function (it) { return { key: it.key, label: it.label, kind: it.kind }; }), schools: ids.length, ids: ids, effort: Math.round(effort * 10) / 10, perEffort: ids.length / effort };
    }
    var ranked = [];
    function consider(list) {
      if (!list.length || !compatible(list)) return;
      ranked.push(pack(list, scoreSet(data, profile, list, constraints)));
    }
    var useExact = !!opts.exact || combCount(items.length, Math.min(n, items.length)) <= 2500;
    if (useExact) {
      for (var size = 1; size <= Math.min(n, items.length); size++) {
        walk(items, size, [], 0, consider);
        if (ranked.length > 20000) break;
      }
    } else {
      var beam = [{ items: [] }];
      for (var depth = 0; depth < n; depth++) {
        var next = [];
        beam.forEach(function (b) {
          items.forEach(function (it) {
            if (b.items.some(function (x) { return x.key === it.key; })) return;
            var acc = b.items.concat([it]);
            if (!compatible(acc)) return;
            var ids = scoreSet(data, profile, acc, constraints);
            next.push({ items: acc, schools: ids.length, ids: ids });
          });
        });
        next.sort(function (a, b) { return b.schools - a.schools; });
        var seenB = {}, uniq = [];
        next.forEach(function (c) {
          var k = c.items.map(function (i) { return i.key; }).sort().join("|");
          if (seenB[k]) return;
          seenB[k] = 1;
          uniq.push(c);
          ranked.push(pack(c.items, c.ids));
        });
        beam = uniq.slice(0, 40);
        if (!beam.length) break;
      }
    }
    if (opts.objective === "effort") ranked.sort(function (a, b) { return b.perEffort - a.perEffort || b.schools - a.schools; });
    else ranked.sort(function (a, b) { return b.schools - a.schools || a.items.length - b.items.length || a.effort - b.effort; });
    var out = [], seenK = {};
    ranked.forEach(function (r) {
      var k = r.items.map(function (i) { return i.key; }).sort().join("|");
      if (seenK[k]) return;
      seenK[k] = 1;
      out.push(r);
    });
    return out.slice(0, limit);
  }
  function combCount(k, n) {
    if (n > k) return 0;
    var c = 1;
    for (var i = 0; i < n; i++) c = c * (k - i) / (i + 1);
    return c;
  }
  function walk(items, n, acc, start, fn) {
    if (acc.length === n) { fn(acc.slice()); return; }
    for (var i = start; i < items.length; i++) {
      acc.push(items[i]);
      if (compatible(acc)) walk(items, n, acc, i + 1, fn);
      acc.pop();
    }
  }
  function rankItems(data, profile, constraints, efforts) {
    var items = itemsFor(data, profile, constraints);
    var base = qualifyingIds(data, profile, constraints).length;
    return items.map(function (it) {
      var ids = scoreSet(data, profile, [it], constraints);
      var e = effortOf(it, efforts);
      var gained = Math.max(0, ids.length - base);
      return { key: it.key, label: it.label, kind: it.kind, schools: gained, effort: e, perEffort: gained / e.score, ids: ids };
    }).sort(function (a, b) { return b.perEffort - a.perEffort || b.schools - a.schools; });
  }
  function whatIf(data, profile, keys, constraints, items) {
    items = items || itemsFor(data, profile, constraints);
    var picked = items.filter(function (it) { return keys.indexOf(it.key) >= 0; });
    var before = {};
    qualifyingIds(data, profile, constraints).forEach(function (id) { before[id] = 1; });
    var afterProfile = applyItems(profile, picked);
    var after = {};
    qualifyingIds(data, afterProfile, constraints).forEach(function (id) { after[id] = 1; });
    var byId = {};
    data.forEach(function (p) { byId[p.id] = p; });
    var added = Object.keys(after).filter(function (id) { return !before[id]; }).map(function (id) { return { id: id, name: byId[id].name, state: byId[id].state }; });
    var blocked = poolOf(data, profile, constraints).filter(function (p) { return !after[p.id]; }).map(function (p) {
      return { id: p.id, name: p.name, state: p.state, miss: missing(p, afterProfile) };
    });
    added.sort(function (a, b) { return a.name.localeCompare(b.name); });
    blocked.sort(function (a, b) { return a.miss.length - b.miss.length || a.name.localeCompare(b.name); });
    return { added: added, blocked: blocked };
  }
  function monthLabel(offset) {
    var d = new Date(Date.UTC(2026, 10, 1));
    d.setUTCMonth(d.getUTCMonth() + offset);
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months[d.getUTCMonth()] + " " + d.getUTCFullYear();
  }
  function timeline(data, profile, when, items, months, constraints) {
    when = when || {};
    items = items || [];
    months = months == null ? 36 : months;
    var byKey = {};
    items.forEach(function (it) { byKey[it.key] = it; });
    var rows = [];
    for (var t = 0; t <= months; t++) {
      var p = cloneProfile(profile);
      p.icuMonths = (Number(profile.icuMonths) || 0) + t;
      var done = [];
      Object.keys(when).forEach(function (k) {
        if (when[k] == null || when[k] === "" || Number(when[k]) > t) return;
        var it = byKey[k];
        if (!it || it.kind === "icu") return;
        applyItem(p, it);
        done.push(it.label);
      });
      rows.push({ month: t, label: monthLabel(t), icu: p.icuMonths, schools: qualifyingIds(data, p, constraints).length, done: done });
    }
    return rows;
  }
  function pinnedChecklist(data, profile, ids) {
    var want = {};
    (ids || []).forEach(function (id) { want[id] = 1; });
    return data.filter(function (p) { return want[p.id]; }).map(function (p) {
      return { id: p.id, name: p.name, state: p.state, miss: missing(p, profile) };
    });
  }

  var api = {
    COURSES: COURSES, CNAME: CNAME, CERTS: CERTS, SCIENCE: SCIENCE, AS_OF_YEAR: AS_OF_YEAR,
    emptyProfile: emptyProfile, missing: missing, included: included, evaluate: evaluate, leverage: leverage, filterRows: filterRows, groupLabel: groupLabel,
    courseOk: courseOk, courseYearFit: courseYearFit, extractRecency: extractRecency, blankRecency: blankRecency,
    applyRecencyHits: applyRecencyHits, finishRecency: finishRecency,
    passesConstraints: passesConstraints, itemsFor: itemsFor, applyItems: applyItems, qualifyingIds: qualifyingIds, withAssumedIcu: withAssumedIcu,
    defaultEffort: defaultEffort, effortOf: effortOf, bestCombos: bestCombos, rankItems: rankItems, whatIf: whatIf,
    timeline: timeline, monthLabel: monthLabel, pinnedChecklist: pinnedChecklist, compatible: compatible
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CRNA = api;
})(this);
