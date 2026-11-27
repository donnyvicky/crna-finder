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
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
