#!/usr/bin/env node
// PrintQ Shop Laptop Bridge: connects your local USB/Wi-Fi/LAN printers to your hosted PrintQ cloud domain.
// Usage: node bridge.js --server=https://your-domain.com --user=shop1 --pass=1234
const fs = require('fs'), path = require('path'), os = require('os');
const { execFile } = require('child_process');
const isWin = process.platform === 'win32';
let p2p = null;
if (isWin) { try { p2p = require('pdf-to-printer'); } catch (e) {} }

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const SERVER = (args.server || process.env.PRINTQ_SERVER || 'http://localhost:3000').replace(/\/+$/, '');
const USER = args.user || process.env.PRINTQ_USER || 'shop1';
const PASS = args.pass || process.env.PRINTQ_PASS || '1234';
const headers = { 'Content-Type': 'application/json', 'x-bridge-user': USER, 'x-bridge-pass': PASS };

const runCmd = (bin, a, t = 15000) => new Promise(ok => execFile(bin, a, { timeout: t, maxBuffer: 5e6 }, (e, out) => ok(e ? null : out)));
const ps = (cmd, t = 15000) => runCmd('powershell', ['-NoProfile', '-Command', cmd], t);

async function fetchCap(name) {
  const cap = { duplex: false, color: false, papers: ['A4'], ppm: 25, driver: '', port: '', ok: true, autoDetected: false };
  if (isWin) {
    const safe = name.replace(/'/g, "''");
    const out = await ps(`$p=Get-Printer -Name '${safe}' -ErrorAction SilentlyContinue | Select-Object Name,DriverName,PortName,WorkOffline; $c=Get-PrintConfiguration -PrinterName '${safe}' -ErrorAction SilentlyContinue | Select-Object Color,DuplexingMode; @{printer=$p;config=$c} | ConvertTo-Json -Depth 4 -Compress`);
    if (out) {
      try {
        const j = JSON.parse(out);
        if (j.printer) { cap.driver = j.printer.DriverName || ''; cap.port = j.printer.PortName || ''; cap.ok = !j.printer.WorkOffline; }
        if (j.config) { cap.color = !!j.config.Color; cap.duplex = !!(j.config.DuplexingMode && String(j.config.DuplexingMode) !== 'OneSided'); }
        cap.papers = /a3|wide|tabloid/i.test(cap.driver + ' ' + name) ? ['A4', 'A3', 'Legal'] : ['A4', 'Legal'];
        cap.autoDetected = true;
      } catch (e) {}
    }
  } else {
    const [opts, uriOut] = await Promise.all([runCmd('lpoptions', ['-p', name, '-l']), runCmd('lpstat', ['-v', name])]);
    if (uriOut) { const m = uriOut.match(/device for [^:]+:\s*(.+)/i); if (m) cap.port = m[1].trim(); }
    if (opts) {
      cap.autoDetected = true;
      const lines = opts.split('\n');
      const dup = lines.find(l => /^Duplex\//i.test(l));
      if (dup) cap.duplex = /DuplexNoTumble|DuplexTumble|TwoSided/i.test(dup);
      const col = lines.find(l => /^(ColorModel|ColorMode|CNColorMode|OutputMode)\//i.test(l));
      if (col) cap.color = /RGB|CMYK|Color/i.test(col);
      const pg = lines.find(l => /^PageSize\//i.test(l));
      if (pg) {
        const psList = [];
        if (/\bA4\b/i.test(pg)) psList.push('A4');
        if (/\bA3\b/i.test(pg)) psList.push('A3');
        if (/\bLegal\b/i.test(pg)) psList.push('Legal');
        if (psList.length) cap.papers = psList;
      }
    }
  }
  return cap;
}

async function scanLocalPrinters() {
  const list = [];
  if (isWin) {
    const out = await ps('$p=Get-Printer | Select-Object Name,PortName,DriverName,WorkOffline; @($p) | ConvertTo-Json -Depth 3 -Compress');
    try {
      for (const x of [].concat(JSON.parse(out) || [])) {
        if (/pdf|xps|onenote|fax|document writer|anydesk/i.test(x.Name)) continue;
        const type = /^USB/i.test(x.PortName) ? 'usb' : /^(WSD|IP_|TCP|\d+\.)/i.test(x.PortName) ? 'net' : 'other';
        list.push({ name: x.Name, type, ok: !x.WorkOffline, driver: x.DriverName || '', port: x.PortName || '', cap: await fetchCap(x.Name) });
      }
    } catch (e) {}
  } else {
    const out = await runCmd('lpstat', ['-p', '-v']);
    if (out) {
      const map = {};
      for (const line of out.split('\n')) {
        const pm = line.match(/^printer\s+(\S+)\s+(.+)/);
        if (pm) map[pm[1]] = Object.assign(map[pm[1]] || { name: pm[1], type: 'other', ok: true, port: '' }, { ok: !/disabled/i.test(pm[2]) });
        const vm = line.match(/^device for\s+(\S+):\s+(.+)/);
        if (vm) {
          const uri = vm[2].trim();
          const type = /^usb:/i.test(uri) ? 'usb' : /^(ipp|ipps|socket|lpd|dnssd|http):/i.test(uri) ? 'net' : 'other';
          map[vm[1]] = Object.assign(map[vm[1]] || { name: vm[1], type, ok: true, port: uri }, { type, port: uri });
        }
      }
      for (const p of Object.values(map)) { p.cap = await fetchCap(p.name); list.push(p); }
    }
  }
  return list;
}

async function printFile(file, job) {
  if (isWin && p2p) {
    const opt = { printer: job.printer, copies: job.copies, paperSize: job.paper, orientation: job.orient, monochrome: job.color === 'bw', silent: true };
    if (job.sides === 'double') opt.side = job.orient === 'landscape' ? 'duplexshort' : 'duplexlong';
    if (job.range && job.range.trim()) opt.pages = job.range.replace(/\s/g, '');
    return p2p.print(file, opt);
  }
  const a = ['-d', job.printer, '-n', String(job.copies || 1)];
  if (job.paper) a.push('-o', `media=${job.paper}`);
  if (job.orient === 'landscape') a.push('-o', 'landscape');
  if (job.color === 'bw') a.push('-o', 'ColorModel=Gray');
  if (job.sides === 'double') a.push('-o', job.orient === 'landscape' ? 'sides=two-sided-short-edge' : 'sides=two-sided-long-edge');
  if (job.range && job.range.trim()) a.push('-o', `page-ranges=${job.range.replace(/\s/g, '')}`);
  if (job.nup && job.nup > 1) a.push('-o', `number-up=${job.nup}`);
  a.push(file);
  return new Promise((ok, no) => execFile('lp', a, { timeout: 60000 }, e => e ? no(e) : ok()));
}

async function sync() {
  try {
    const printers = await scanLocalPrinters();
    const r = await fetch(`${SERVER}/api/bridge/sync`, { method: 'POST', headers, body: JSON.stringify({ printers }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    console.log(`[Bridge] Synced ${printers.length} printer(s) with ${SERVER} (Shop: ${j.shopId})`);
  } catch (e) { console.error('[Bridge] Sync error:', e.message); }
}

const TEST_PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 74>>stream\nBT /F1 28 Tf 72 700 Td (PrintQ test page - printer OK) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

async function poll() {
  try {
    const r = await fetch(`${SERVER}/api/bridge/poll`, { headers });
    if (!r.ok) return;
    const { jobs, testJobs } = await r.json();
    for (const tj of testJobs || []) {
      console.log(`[Bridge] Running test print (${tj.key}) -> ${tj.printer}`);
      const tmp = path.join(os.tmpdir(), `pq-test-${tj.key}.pdf`);
      fs.writeFileSync(tmp, TEST_PDF);
      try {
        await printFile(tmp, { printer: tj.printer, copies: 1 });
        await fetch(`${SERVER}/api/bridge/done`, { method: 'POST', headers, body: JSON.stringify({ testKey: tj.key, ok: true }) });
        console.log(`[Bridge] Test print PASSED for ${tj.printer}`);
      } catch (e) {
        await fetch(`${SERVER}/api/bridge/done`, { method: 'POST', headers, body: JSON.stringify({ testKey: tj.key, ok: false, error: e.message }) });
        console.error(`[Bridge] Test print FAILED for ${tj.printer}:`, e.message);
      } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
    }
    for (const job of jobs || []) {
      console.log(`[Bridge] Printing token ${job.token} -> ${job.printer}`);
      try {
        for (const f of job.files) {
          const fr = await fetch(`${SERVER}/api/bridge/file/${encodeURIComponent(f.stored)}`, { headers });
          if (!fr.ok) throw new Error('File download failed');
          const tmp = path.join(os.tmpdir(), `pq-${job.token}-${f.stored}`);
          fs.writeFileSync(tmp, Buffer.from(await fr.arrayBuffer()));
          try { await printFile(tmp, job); } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
        }
        await fetch(`${SERVER}/api/bridge/done`, { method: 'POST', headers, body: JSON.stringify({ token: job.token, ok: true }) });
        console.log(`[Bridge] Completed ${job.token} (temp files deleted)`);
      } catch (e) {
        await fetch(`${SERVER}/api/bridge/done`, { method: 'POST', headers, body: JSON.stringify({ token: job.token, ok: false, error: e.message }) });
        console.error(`[Bridge] Print failed for ${job.token}:`, e.message);
      }
    }
  } catch (e) {}
}

console.log(`PrintQ Laptop Bridge starting...\n  Cloud Server: ${SERVER}\n  Shop User:    ${USER}\n`);
sync();
setInterval(sync, 15000);
setInterval(poll, 3000);
