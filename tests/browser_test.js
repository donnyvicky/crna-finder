// Headless check of the real page. Needs: python3 -m http.server 8765 running in site/, and google-chrome.
// Run: node tests/browser_test.js
const { spawn } = require("child_process");
const PORT = 9333, URL0 = "http://127.0.0.1:8765/index.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/crna-chrome", "--window-size=1300,900", "about:blank"], { stdio: "ignore" });
  let tabs; for (let i = 0; i < 40; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch (e) { await sleep(250); } }
  const page = tabs.find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errors = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(JSON.stringify(d.params.args.map(a => a.value))); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr + " -> " + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  await send("Runtime.enable");
  let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL: " + m); } console.log((c ? "ok   " : "FAIL ") + m); };
  const load = async (url) => { await send("Page.navigate", { url }); for (let i = 0; i < 40; i++) { await sleep(250); try { if (await ev("!!window.__ready")) return; } catch (e) {} } throw new Error("page not ready"); };
  await send("Page.enable");
  await load(URL0); await ev("localStorage.clear()"); await load(URL0);
  const nq = () => ev("+document.getElementById('qCount').textContent.replace(/\\D/g,'')");
  const q0 = await nq();
  ok(await ev("document.querySelectorAll('#courseRows input').length") === 24, "24 course checkboxes (12 courses x undergrad/grad)");
  ok(await ev("document.querySelectorAll('#certChecks input').length") === 7, "cert + GRE + BSN checkboxes rendered");
  ok(await ev("document.querySelectorAll('#leverage .bar').length") > 5, "leverage bars rendered");
  ok(await ev("document.querySelector('#assumeBar [data-assume=\"12\"]').classList.contains('on')"), "12 month ICU assumption starts on");
  await ev("document.querySelector('#assumeBar [data-assume=\"18\"]').click()");
  ok(await ev("document.querySelector('#assumeBar [data-assume=\"18\"]').classList.contains('on') && !document.querySelector('#assumeBar [data-assume=\"12\"]').classList.contains('on')"), "ICU assumption switches to 18");
  await ev("document.querySelector('#assumeBar [data-assume=\"18\"]').click()");
  ok(await ev("!document.querySelector('#assumeBar [data-assume=\"18\"]').classList.contains('on')"), "ICU assumption toggles off");
  await ev("document.querySelector('#assumeBar [data-assume=\"12\"]').click()");
  // check everything
  await ev(`(function(){document.getElementById('icu').value=48;document.getElementById('icu').dispatchEvent(new Event('input',{bubbles:true}));
    ['gpa','sgpa'].forEach(function(i){var e=document.getElementById(i);e.value='4';e.dispatchEvent(new Event('input',{bubbles:true}));});
    var s=document.getElementById('shadow');s.value='500';s.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelectorAll('#certChecks input,#courseRows input').forEach(function(c){if(!c.checked)c.click();});})()`);
  const qAll = await nq();
  const counted = await ev("window.CRNA.evaluate([],{}).rows.length===0 && fetch('data.json').then(r=>r.json()).then(d=>d.filter(p=>!/^Closing/.test(p.status)&&!/military/.test(p.status)).length)");
  ok(qAll === counted, `all checked -> qualify for all ${counted} counted programs (got ${qAll}, was ${q0})`);
  ok(await ev("document.getElementById('aCount').textContent.trim()") === "0", "almost list empty when all checked");
  // uncheck ACLS
  await ev("document.querySelector('[data-cert=ACLS]').click()");
  const qNoAcls = await nq(), aNoAcls = await ev("+document.getElementById('aCount').textContent.replace(/\\D/g,'')");
  ok(qNoAcls < qAll && qAll - qNoAcls === aNoAcls, `unchecking ACLS drops ${qAll - qNoAcls} programs into "almost"`);
  ok(await ev("[...document.querySelectorAll('#almost .card .miss')].every(m=>m.textContent.trim()==='ACLS')"), "each almost card says exactly: ACLS");
  // persistence
  await load(URL0);
  ok(await nq() === qNoAcls, "profile persists after reload (localStorage)");
  ok(await ev("document.querySelector('[data-cert=ACLS]').checked") === false && await ev("document.getElementById('icu').value") === "48", "checkbox and slider state restored");
  // table filters
  await ev("document.querySelector('[data-tab=all]').click()");
  const rows = () => ev("document.querySelectorAll('#table tbody tr').length");
  const total = await rows();
  ok(total === 167, "table shows all 167 programs");
  await ev("(function(){var s=document.getElementById('fState');s.value='Texas';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  ok(await ev("[...document.querySelectorAll('#table tbody tr td:nth-child(2)')].every(t=>t.textContent==='Texas')") && await rows() > 0, "state filter works in the page (" + await rows() + " Texas)");
  await ev("(function(){var s=document.getElementById('fState');s.value='All';s.dispatchEvent(new Event('change',{bubbles:true}));var t=document.getElementById('fTuition');t.value='90000';t.dispatchEvent(new Event('input',{bubbles:true}));})()");
  const under = await rows(); ok(under > 0 && under < total, "max tuition filter ($90k: " + under + ")");
  await ev("(function(){var t=document.getElementById('fTuition');t.value='';t.dispatchEvent(new Event('input',{bubbles:true}));var q=document.getElementById('q');q.value='duke';q.dispatchEvent(new Event('input',{bubbles:true}));})()");
  ok(await rows() === 1, "text search 'duke' -> 1 row");
  await ev("(function(){var q=document.getElementById('q');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await ev("document.querySelector('th[data-sort=tuition]').click()");
  ok(await ev("(function(){var v=[...document.querySelectorAll('#table tbody tr td:nth-child(8)')].map(t=>t.textContent).filter(x=>x!=='—').map(x=>+x.replace(/\\D/g,''));return v.length>100&&v.every((x,i)=>!i||v[i-1]<=x)})()"), "clicking Tuition header sorts ascending");
  await ev("(function(){var s=document.getElementById('fShow');s.value='almost';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  ok(await rows() === aNoAcls, "show 'Missing 1–2' matches overview count");
  // detail view
  await ev("(function(){var s=document.getElementById('fShow');s.value='all';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await ev("document.querySelector('#table .namebtn').click()");
  ok(await ev("document.getElementById('detail').open && /Prerequisite courses/.test(document.getElementById('detailBody').textContent) && /Official admissions page/.test(document.getElementById('detailBody').textContent)"), "detail dialog opens with requirements + source link");
  await load(URL0 + "#school/duke-university");
  ok(await ev("document.getElementById('detail').open && /Duke/.test(document.querySelector('#detailBody h2').textContent)"), "deep link #school/duke-university opens Duke");
  ok(await ev("/Graduate/.test(document.getElementById('detailBody').textContent)"), "Duke detail shows graduate-level course requirement");
  // mobile
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await load(URL0);
  ok(await ev("document.documentElement.scrollWidth <= 400"), "no horizontal page overflow at 390px wide");
  await send("Page.captureScreenshot", { format: "png" }).then(r => require("fs").writeFileSync("/tmp/crna-mobile.png", Buffer.from(r.result.data, "base64")));
  await send("Emulation.clearDeviceMetricsOverride");
  await ev("localStorage.clear()"); await load(URL0);
  await send("Page.captureScreenshot", { format: "png" }).then(r => require("fs").writeFileSync("/tmp/crna-desktop.png", Buffer.from(r.result.data, "base64")));
  ok(errors.length === 0, "no JS errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  console.log(`${pass} passed, ${fail} failed`);
  ws.close(); chrome.kill(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
