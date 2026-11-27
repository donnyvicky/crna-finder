// Run: node tests/test.js   (from the site folder)
var L = require("../logic.js"), D = require("../data.json"), pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL: " + m); } }
function full() {
  var p = L.emptyProfile(); p.icuMonths = 48; p.gpa = 4; p.sgpa = 4; p.gre = true; p.bsn = true; p.shadowHours = 1000;
  L.CERTS.forEach(function (c) { p.certs[c] = true; });
  Object.keys(p.courses).forEach(function (k) { p.courses[k] = { ug: true, grad: true }; }); p.includeMilitary = true; return p;
}
var F = full(), ev = L.evaluate(D, F);
ok(ev.qualify.length === ev.rows.length, "everything checked -> every counted program qualifies (" + ev.qualify.length + "/" + ev.rows.length + ")");
ok(ev.rows.length === D.filter(function (p) { return !/^Closing/.test(p.status); }).length, "closing programs excluded from counts");
// uncheck ACLS
var a = full(); a.certs.ACLS = false; var ea = L.evaluate(D, a);
var aclsReq = ea.rows.filter(function (r) { return r.p.certs.ACLS.status === "Required"; }).length;
ok(ea.rows.length - ea.qualify.length === aclsReq && aclsReq > 50, "unchecking ACLS removes exactly the " + aclsReq + " ACLS-required programs");
ok(ea.almost.every(function (r) { return r.miss.length === 1 && r.miss[0].key === "cert:ACLS"; }), "those programs list only ACLS as missing");
// each cert and flags
L.CERTS.forEach(function (c) {
  var p = full(); p.certs[c] = false; var n = L.evaluate(D, p).qualify.length;
  var req = D.filter(function (x) { return !/^Closing/.test(x.status) && x.certs[c].status === "Required"; }).length;
  ok(ev.qualify.length - n === req, c + ": removes " + req);
});
var g = full(); g.gre = false; ok(ev.qualify.length - L.evaluate(D, g).qualify.length === D.filter(function (x) { return !/^Closing/.test(x.status) && x.gre === "Required"; }).length, "GRE unchecked removes GRE-required programs");
var b = full(); b.bsn = false; ok(L.evaluate(D, b).rows.every(function (r) { return r.miss.length === 0 || (r.p.bsn === "BSN required" && r.miss[0].key === "bsn"); }), "BSN unchecked only affects BSN-required");
// ICU
var i = full(); i.icuMonths = 12; var ei = L.evaluate(D, i);
ok(ei.qualify.every(function (r) { return r.p.icu.min_months == null || r.p.icu.min_months <= 12; }), "ICU 12: no qualifying program needs >12 months");
ok(ei.rows.filter(function (r) { return r.p.icu.min_months > 12; }).every(function (r) { return r.miss.some(function (m) { return m.key.indexOf("icu:") === 0; }); }), "ICU 12: programs needing >12 flag ICU");
// GPA
var gp = full(); gp.gpa = 3.0; ok(L.evaluate(D, gp).qualify.every(function (r) { return r.p.min_gpa == null || r.p.min_gpa <= 3.0; }), "GPA 3.0 excludes higher-minimum programs");
var sg = full(); sg.sgpa = 3.0; ok(L.evaluate(D, sg).rows.filter(function (r) { return r.p.min_science_gpa > 3.0; }).every(function (r) { return r.miss[0].key === "sgpa"; }), "science GPA threshold");
// shadowing
var sh = full(); sh.shadowHours = 8; var es = L.evaluate(D, sh);
ok(es.rows.every(function (r) { var s = r.p.shadowing; var need = s.status === "Required" ? (s.min_hours || 1) : 0; return (8 >= need) === (r.miss.length === 0); }), "shadowing 8 hrs vs minimum hours");
// course levels
var gradStat = D.filter(function (p) { return (p.prereq_groups || []).some(function (gr) { return gr.length === 1 && gr[0].course === "statistics" && gr[0].level === "grad"; }); });
var ugStat = D.filter(function (p) { return (p.prereq_groups || []).some(function (gr) { return gr.length === 1 && gr[0].course === "statistics" && gr[0].level === "ug"; }); });
var u = full(); u.courses.statistics = { ug: true, grad: false }; var eu = L.evaluate(D, u);
ok(gradStat.length > 0 && gradStat.every(function (p) { return /^Closing/.test(p.status) || eu.almost.some(function (r) { return r.p.id === p.id; }); }), "undergrad-only statistics fails the " + gradStat.length + " graduate-level statistics programs");
ok(ugStat.every(function (p) { return /^Closing/.test(p.status) || eu.qualify.some(function (r) { return r.p.id === p.id; }); }), "undergrad statistics satisfies the " + ugStat.length + " undergrad statistics programs");
var gs = full(); gs.courses.statistics = { ug: false, grad: true }; ok(L.evaluate(D, gs).qualify.length === ev.qualify.length, "graduate statistics satisfies undergraduate requirements");
// "one of" groups
var oneOf = D.filter(function (p) { return (p.prereq_groups || []).some(function (gr) { return gr.length > 1; }); });
if (oneOf.length) { var p0 = oneOf[0], gr = p0.prereq_groups.filter(function (x) { return x.length > 1; })[0]; var o = full(); gr.forEach(function (x) { o.courses[x.course] = { ug: false, grad: false }; }); o.courses[gr[1].course] = { ug: true, grad: true };
  ok(!L.missing(p0, o).some(function (m) { return m.key.indexOf("course:") === 0 && m.label.indexOf(" or ") > 0; }), "'one of' course group satisfied by a single alternative (" + p0.name + ")"); }
// empty profile: unknowns never block, leverage consistent
var e = L.emptyProfile(), ee = L.evaluate(D, e), lev = L.leverage(D, e);
lev.forEach(function (l) {
  if (l.key.indexOf("icu:") === 0) { var t = +l.key.slice(4); ok(l.needed === ee.rows.filter(function (r) { return r.p.icu.min_months != null && r.p.icu.min_months > 2 && r.p.icu.min_months <= t; }).length, "leverage " + l.label); }
  else ok(l.needed === ee.rows.filter(function (r) { return r.miss.some(function (m) { return m.key === l.key; }); }).length, "leverage " + l.label);
});
// filterRows
var fr = L.filterRows(D, e, { state: "Texas" }); ok(fr.length > 0 && fr.every(function (r) { return r.p.state === "Texas"; }), "state filter");
fr = L.filterRows(D, e, { degree: "DNP" }); ok(fr.every(function (r) { return r.p.degree === "DNP"; }), "degree filter");
fr = L.filterRows(D, e, { maxTuition: 80000 }); ok(fr.length > 0 && fr.every(function (r) { return r.p.fees.total_tuition <= 80000; }), "max tuition filter (" + fr.length + ")");
fr = L.filterRows(D, e, { q: "duke" }); ok(fr.length >= 1 && /Duke/.test(fr[0].p.name), "text search");
fr = L.filterRows(D, e, { sort: "tuition" }); var t = fr.map(function (r) { return r.p.fees.total_tuition; }).filter(function (x) { return x != null; }); ok(t.every(function (x, k) { return !k || t[k - 1] <= x; }), "tuition sort ascending");
fr = L.filterRows(D, e, { sort: "deadline", today: "2026-11-27" }); var dd = fr.map(function (r) { return r.p.deadline_date; }).filter(function (x) { return x && x >= "2026-11-27"; }); ok(dd.every(function (x, k) { return !k || dd[k - 1] <= x; }) && fr[0].p.deadline_date >= "2026-11-27", "deadline sort: soonest upcoming first");
fr = L.filterRows(D, F, { show: "qualify" }); ok(fr.length === ev.qualify.length, "show=qualify matches evaluate");
fr = L.filterRows(D, e, { show: "nogre" }); ok(fr.every(function (r) { return r.p.gre !== "Required"; }), "GRE-not-required filter");

function fixture(o) {
  var certs = {};
  L.CERTS.forEach(function (c) { certs[c] = { status: "Not required" }; });
  if (o.cert) certs[o.cert] = { status: "Required" };
  var courses = o.courses || {};
  return {
    id: o.id, name: o.name || o.id, state: o.state || "Texas", city: "Austin", degree: o.degree || "DNP",
    status: o.status || "Accredited (COA list Jul 2026)",
    icu: { min_months: o.icu == null ? null : o.icu },
    min_gpa: o.minGpa == null ? null : o.minGpa, min_science_gpa: o.minSgpa == null ? null : o.minSgpa,
    gre: o.gre || "Not required", bsn: o.bsn || "not found",
    shadowing: { status: o.shadow ? "Required" : "Not required", min_hours: o.shadow || null },
    certs: certs, prereq_groups: o.groups || [], courses: courses,
    fees: { total_tuition: o.tuition == null ? 80000 : o.tuition }
  };
}
var recSchool = fixture({ id: "rec", groups: [[{ course: "statistics", level: "ug" }]], courses: { statistics: { recency_years: 5, recency_wording: "within 5 years", recency: "Within 5 yrs" } } });
var rp = L.emptyProfile();
rp.courses.statistics = { ug: true, grad: false, year: 2020 };
ok(L.missing(recSchool, rp).some(function (m) { return m.key.indexOf("course:") === 0; }), "course from 2020 fails a 5-year limit");
rp.courses.statistics.year = 2023;
ok(!L.missing(recSchool, rp).some(function (m) { return m.key.indexOf("course:") === 0; }), "course from 2023 meets a 5-year limit");
rp.courses.statistics.year = null;
ok(!L.missing(recSchool, rp).length, "checked course with no year does not fail recency");
recSchool.courses.statistics.recency_years = null;
rp.courses.statistics.year = 1999;
ok(!L.missing(recSchool, rp).length, "unstated recency does not block");
recSchool.courses.statistics.recency_years = 5;
var fitOld = L.courseYearFit([recSchool], "statistics", 2020, 2026);
var fitNew = L.courseYearFit([recSchool], "statistics", 2024, 2026);
ok(fitOld.expired.length === 1 && fitOld.works.length === 0, "2020 is too old for the 5-year school");
ok(fitNew.works.length === 1, "2024 still works");
var org = L.extractRecency("Organic chemistry within 5 yrs of matriculation");
ok(org.some(function (h) { return h.years === 5 && h.courses.indexOf("organic_chem") >= 0; }), "parser reads organic chemistry within 5 yrs");
ok(!L.extractRecency("crime and fire statistics for the past three years").some(function (h) { return h.courses.indexOf("statistics") >= 0 && h.years; }), "crime statistics are not a course limit");
var pref = L.extractRecency("chemistry within 5 yrs highly recommended");
ok(pref.length && pref[0].years == null && pref[0].soft === 5, "recommended recency is not a hard limit");
var noneH = L.extractRecency("There is no expiration for previous prerequisite courses", { inherit: true });
ok(noneH.some(function (h) { return h.none; }), "explicit no expiration is captured");

var comboData = [
  fixture({ id: "a", cert: "ACLS" }), fixture({ id: "b", cert: "ACLS" }),
  fixture({ id: "c", cert: "CCRN" }), fixture({ id: "d", gre: "Required" })
];
var cp = L.emptyProfile(); cp.icuMonths = 36; cp.gpa = 4; cp.sgpa = 4; cp.bsn = true; cp.shadowHours = 100;
var cItems = L.itemsFor(comboData, cp, {});
function bruteMax(data, profile, items, n, constraints) {
  var best = 0;
  function rec(start, acc) {
    if (acc.length && L.compatible(acc)) {
      var s = L.qualifyingIds(data, L.applyItems(profile, acc), constraints || {}).length;
      if (s > best) best = s;
    }
    if (acc.length === n) return;
    for (var i = start; i < items.length; i++) { acc.push(items[i]); rec(i + 1, acc); acc.pop(); }
  }
  rec(0, []);
  return best;
}
var top1 = L.bestCombos(comboData, cp, { n: 1, exact: true });
ok(top1[0].schools === 2 && top1[0].items[0].key === "cert:ACLS", "budget 1 picks ACLS, two schools");
ok(top1[0].schools === bruteMax(comboData, cp, cItems, 1), "budget 1 matches brute force");
var top2 = L.bestCombos(comboData, cp, { n: 2, exact: true });
ok(top2[0].schools === bruteMax(comboData, cp, cItems, 2), "budget 2 matches brute force");
ok(top2[0].schools === 3, "budget 2 opens three schools");
var noGre = L.bestCombos(comboData, cp, { n: 1, exact: true, constraints: { noGre: true } });
ok(noGre[0].ids.indexOf("d") < 0, "no GRE drops the GRE school");
var priced = [fixture({ id: "cheap", cert: "BLS", tuition: 40000 }), fixture({ id: "dear", cert: "BLS", tuition: 150000 })];
var priceTop = L.bestCombos(priced, cp, { n: 1, exact: true, constraints: { maxTuition: 50000 } });
ok(priceTop[0].schools === 1 && priceTop[0].ids[0] === "cheap", "max tuition keeps the cheaper school");
var aclsE = L.defaultEffort({ kind: "cert", cert: "ACLS" });
var ccrnE = L.defaultEffort({ kind: "cert", cert: "CCRN" });
var courseE = L.defaultEffort({ kind: "course" });
var greE = L.defaultEffort({ kind: "gre" });
ok(aclsE.days <= 2 && aclsE.cost >= 150 && aclsE.cost <= 250, "ACLS default is a short cheap course");
ok(ccrnE.cost >= 250 && ccrnE.cost <= 365, "CCRN default includes the exam fee");
ok(courseE.days >= 90 && courseE.cost >= 300 && courseE.cost <= 1500, "college course default is a semester");
ok(greE.cost === 220 && greE.days >= 30 && greE.days <= 120, "GRE default");
var ranked = L.rankItems(comboData, cp, {});
ok(ranked.length && ranked.every(function (r, i) { return !i || ranked[i - 1].perEffort >= r.perEffort; }), "items sort by schools per effort");
var needs = fixture({ id: "needs", cert: "ACLS" });
var bare = L.emptyProfile();
var aclsItem = L.itemsFor([needs], bare, {}).filter(function (it) { return it.key === "cert:ACLS"; })[0];
var line = L.timeline([needs], bare, { "cert:ACLS": 4 }, [aclsItem], 6, {});
ok(line[0].icu === 2 && line[0].schools === 0 && line[4].schools === 1 && line[3].schools === 0, "timeline completes ACLS at month 4");
ok(line[10 - 10].label === "Nov 2026" && line[4].label.indexOf("2027") > 0, "timeline starts Nov 2026");
var icuOnly = fixture({ id: "icu12", icu: 12 });
var icuLine = L.timeline([icuOnly], bare, {}, [], 12, {});
ok(icuLine[0].schools === 0 && icuLine[10].icu === 12 && icuLine[10].schools === 1, "ICU 12 arrives 10 months after a 2-month start");
var diff = L.whatIf([needs], bare, ["cert:ACLS"], {}, [aclsItem]);
ok(diff.added.length === 1 && diff.added[0].id === "needs" && diff.blocked.length === 0, "what-if shows the school ACLS adds");
var pins = L.pinnedChecklist([needs], bare, ["needs"]);
ok(pins[0].miss.some(function (m) { return m.key === "cert:ACLS"; }), "pinned school lists ACLS");
var realP = L.emptyProfile(); realP.gpa = 3.2; realP.sgpa = 3.2; realP.bsn = true; realP.certs.BLS = true;
var realC = { noGre: true };
var realItems = L.itemsFor(D, realP, realC);
var realTop = L.bestCombos(D, realP, { n: 2, exact: true, constraints: realC, items: realItems });
ok(realTop[0].schools === bruteMax(D, realP, realItems, 2, realC), "real programs, budget 2 matches brute force (" + realItems.length + " items)");
var rawIcu = L.emptyProfile();
ok(rawIcu.icuMonths === 2, "a new profile starts at 2 ICU months");
var assumed12 = L.withAssumedIcu(rawIcu, 12);
ok(assumed12.icuMonths === 12 && rawIcu.icuMonths === 2, "12 month assumption leaves the saved profile at 2");
ok(L.withAssumedIcu(rawIcu, null).icuMonths === 2, "assumption off keeps current ICU months");
var already24 = L.emptyProfile(); already24.icuMonths = 24;
ok(L.withAssumedIcu(already24, 12).icuMonths === 24, "assumption never lowers ICU months already earned");
var only12 = fixture({ id: "only12", icu: 12 });
var ready = L.emptyProfile(); ready.gpa = 4; ready.sgpa = 4; ready.bsn = true; ready.shadowHours = 100;
L.CERTS.forEach(function (c) { ready.certs[c] = true; });
ok(L.qualifyingIds([only12], ready, {}).length === 0, "2 ICU months does not open a 12 month school");
ok(L.qualifyingIds([only12], L.withAssumedIcu(ready, 12), {}).length === 1, "assuming 12 ICU months opens that school");
ok(L.itemsFor([only12], ready, {}).some(function (it) { return it.key === "icu:12"; }), "without the assumption, 12 month ICU is still a step");
ok(!L.itemsFor([only12], L.withAssumedIcu(ready, 12), {}).some(function (it) { return it.kind === "icu" && it.months <= 12; }), "with the assumption, 12 month ICU is not offered again");
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
