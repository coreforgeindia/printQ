// PrintQ server: multi-shop SaaS QR print platform (Windows / macOS / Linux).
// Super Admin manages shops, credentials, quotas & kill-switches (privacy-first: sees aggregate counts/revenue only, never live orders/files).
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const isWin = process.platform === 'win32';
const p2p = isWin ? require('pdf-to-printer') : null;
const PORT = 3000, DIR = __dirname, UP = path.join(DIR, 'uploads'), DB = path.join(DIR, 'data.json');
fs.mkdirSync(UP, { recursive: true });

const lanIp = () => { for (const l of Object.values(os.networkInterfaces())) for (const a of l) if (a.family === 'IPv4' && !a.internal) return a.address; return 'localhost'; };
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return p(d.getDate()) + p(d.getMonth() + 1) + String(d.getFullYear()).slice(2); };
const defaultCap = k => ({ duplex: true, color: k !== 'bw', papers: ['A4', 'A3', 'Legal'], ppm: 25, driver: '', port: '', autoDetected: false });
const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || ('shop-' + Date.now().toString(36));

function newShop(id, name = 'My Xerox Shop', addr = '') {
  return {
    id, name, addr, ownerName: '', phone: '', active: true, suspendReason: '',
    loginUser: id === 'shop-1' ? 'shop1' : id, loginPass: '1234',
    plan: 'Pro', maxDailyOrders: 0, commissionPct: 0,
    publicUrl: '', upiId: '', upiName: name, requirePrepay: false,
    prices: { bw: 2, color: 10, bwSingle: 2, bwDouble: 1.5, colorSingle: 10, colorDouble: 8, A4: 1, A3: 2, Legal: 1.2, double: 0.9 },
    q: { sec: 4, open: true }, retention: 'immediate', mode: 'separate', diagDay: null,
    printers: {
      color: { name: '', st: 'idle', cap: defaultCap('color') },
      bw: { name: '', st: 'idle', cap: defaultCap('bw') },
      mfp: { name: '', st: 'idle', cap: defaultCap('mfp') }
    },
    stats: { totalOrders: 0, completedOrders: 0, totalPages: 0, totalRevenue: 0, collectedRevenue: 0 },
    orders: [], seq: 0, day: stamp()
  };
}

let S = {
  platform: { name: 'PrintQ Cloud', publicBaseUrl: '', maintenanceMode: false, announcement: '', superUser: 'admin', superPass: 'admin123' },
  shops: { 'shop-1': newShop('shop-1', 'My Xerox Shop', '') },
  uploads: {}
};

function normalizeShop(sh) {
  const base = newShop(sh.id || 'shop-1', sh.name || 'My Xerox Shop', sh.addr || '');
  const out = Object.assign(base, sh);
  out.prices = Object.assign(base.prices, sh.prices || {});
  if (sh.prices && sh.prices.bwSingle === undefined) out.prices.bwSingle = out.prices.bw;
  if (sh.prices && sh.prices.colorSingle === undefined) out.prices.colorSingle = out.prices.color;
  out.q = Object.assign(base.q, sh.q || {});
  out.stats = Object.assign(base.stats, sh.stats || {});
  out.printers = {};
  for (const k of ['color', 'bw', 'mfp']) {
    out.printers[k] = Object.assign({ name: '', st: 'idle' }, (sh.printers && sh.printers[k]) || {});
    out.printers[k].cap = Object.assign(defaultCap(k), (sh.printers && sh.printers[k] && sh.printers[k].cap) || {});
  }
  out.orders = Array.isArray(sh.orders) ? sh.orders : [];
  return out;
}

function seedDemoShops() {
  const s1 = newShop('shop-1', 'Sri Lakshmi Xerox & Prints', '12, MG Road, Bengaluru');
  Object.assign(s1, {
    ownerName: 'Ramesh Kumar', phone: '+91 98450 11223', loginUser: 'shop1', loginPass: '1234',
    plan: 'Pro', commissionPct: 2, upiId: 'lakshmiprints@okicici', upiName: 'Sri Lakshmi Xerox', requirePrepay: true,
    mode: 'mfp', diagDay: new Date().toDateString(),
    printers: {
      color: { name: 'Epson L5290 Color', st: 'passed', cap: { duplex: true, color: true, papers: ['A4', 'Legal'], ppm: 28, driver: 'Epson IPP Class', port: 'dnssd://EPSON_L5290', autoDetected: true } },
      bw: { name: 'HP LaserJet M404dn', st: 'passed', cap: { duplex: true, color: false, papers: ['A4', 'Legal'], ppm: 40, driver: 'HP PCL6', port: 'USB001', autoDetected: true } },
      mfp: { name: 'EPSON_L5290_Series', st: 'passed', cap: { duplex: true, color: true, papers: ['A4', 'A3', 'Legal'], ppm: 30, driver: 'Epson L5290 Series IPPS', port: 'dnssd://EPSON%20L5290', autoDetected: true } }
    },
    stats: { totalOrders: 42, completedOrders: 39, totalPages: 618, totalRevenue: 1840, collectedRevenue: 1715 },
    seq: 4,
    orders: [
      { token: stamp() + '00001', shopId: 'shop-1', custName: 'Ananya Sharma', note: 'Spiral bind after print', files: [{ name: 'Resume_2026.pdf', pages: 3 }], copies: 2, color: 'color', paper: 'A4', sides: 'single', orient: 'portrait', nup: 1, range: '', pages: 6, cost: 60, status: 'completed', paid: true, paymentStatus: 'paid', payMethod: 'upi', utr: '432910482911', at: Date.now() - 45 * 60000, del: 'Files deleted' },
      { token: stamp() + '00002', shopId: 'shop-1', custName: 'Vikram Nair', note: '', files: [{ name: 'Lease_Agreement_Final.pdf', pages: 14 }], copies: 1, color: 'bw', paper: 'Legal', sides: 'double', orient: 'portrait', nup: 1, range: '', pages: 14, cost: 25.2, status: 'printing', paid: true, paymentStatus: 'paid', payMethod: 'upi', utr: '432911883201', at: Date.now() - 8 * 60000, del: null },
      { token: stamp() + '00003', shopId: 'shop-1', custName: 'Meera Iyer', note: 'Print dark contrast', files: [{ name: 'Lab_Manual_Sem4.pdf', pages: 24 }], copies: 1, color: 'bw', paper: 'A4', sides: 'double', orient: 'portrait', nup: 1, range: '1-18', pages: 18, cost: 27, status: 'queued', paid: false, paymentStatus: 'submitted', payMethod: 'upi', utr: '432912554908', at: Date.now() - 3 * 60000, del: null },
      { token: stamp() + '00004', shopId: 'shop-1', custName: 'Rohan Verma', note: '', files: [{ name: 'Architecture_Poster.pdf', pages: 2 }], copies: 3, color: 'color', paper: 'A3', sides: 'single', orient: 'landscape', nup: 1, range: '', pages: 6, cost: 120, status: 'awaiting_payment', paid: false, paymentStatus: 'unpaid', payMethod: 'upi', utr: '', at: Date.now() - 60000, del: null }
    ]
  });

  const s2 = newShop('sri-sai-xerox', 'Sri Sai Digital Prints', '100 Feet Rd, Indiranagar');
  Object.assign(s2, {
    ownerName: 'Karthik Reddy', phone: '+91 99001 44556', loginUser: 'saixerox', loginPass: '1234',
    plan: 'Enterprise', maxDailyOrders: 500, commissionPct: 1.5, upiId: 'saixerox@ybl', upiName: 'Sri Sai Digital', requirePrepay: true,
    mode: 'separate', diagDay: new Date().toDateString(),
    printers: {
      color: { name: 'Canon imageRUNNER C3226', st: 'passed', cap: { duplex: true, color: true, papers: ['A4', 'A3', 'Legal'], ppm: 26, driver: 'Canon UFR II', port: '192.168.1.44', autoDetected: true } },
      bw: { name: 'Kyocera ECOSYS M2040dn', st: 'passed', cap: { duplex: true, color: false, papers: ['A4', 'Legal'], ppm: 40, driver: 'Kyocera KX', port: '192.168.1.45', autoDetected: true } },
      mfp: { name: '', st: 'idle', cap: defaultCap('mfp') }
    },
    stats: { totalOrders: 89, completedOrders: 86, totalPages: 1420, totalRevenue: 4320, collectedRevenue: 4190 },
    seq: 2,
    orders: [
      { token: stamp() + '00001', shopId: 'sri-sai-xerox', custName: 'Divya Menon', note: 'Glossy cover', files: [{ name: 'Pitch_Deck_v3.pdf', pages: 12 }], copies: 2, color: 'color', paper: 'A4', sides: 'double', orient: 'landscape', nup: 1, range: '', pages: 24, cost: 192, status: 'queued', paid: true, paymentStatus: 'paid', payMethod: 'upi', utr: '432919001234', at: Date.now() - 5 * 60000, del: null },
      { token: stamp() + '00002', shopId: 'sri-sai-xerox', custName: 'Siddharth Rao', note: '', files: [{ name: 'Tax_Invoice_Q3.pdf', pages: 4 }], copies: 1, color: 'bw', paper: 'A4', sides: 'single', orient: 'portrait', nup: 1, range: '', pages: 4, cost: 8, status: 'completed', paid: true, paymentStatus: 'paid', payMethod: 'upi', utr: '432918223344', at: Date.now() - 25 * 60000, del: 'Files deleted' }
    ]
  });

  const s3 = newShop('campus-copy', 'Campus Copy Hub', 'Near Christ University, Koramangala');
  Object.assign(s3, {
    ownerName: 'Prakash Shetty', phone: '+91 97412 88990', loginUser: 'campus', loginPass: '1234',
    plan: 'Free', maxDailyOrders: 150, commissionPct: 3, upiId: 'campuscopy@paytm', upiName: 'Campus Copy Hub', requirePrepay: false,
    mode: 'separate', diagDay: new Date().toDateString(),
    printers: {
      color: { name: 'Brother MFC-L8900CDW', st: 'passed', cap: { duplex: true, color: true, papers: ['A4', 'Legal'], ppm: 33, driver: 'Brother BR-Script3', port: 'USB002', autoDetected: true } },
      bw: { name: 'Canon LBP2900B', st: 'passed', cap: { duplex: false, color: false, papers: ['A4'], ppm: 12, driver: 'Canon CAPT', port: 'USB001', autoDetected: true } },
      mfp: { name: '', st: 'idle', cap: defaultCap('mfp') }
    },
    stats: { totalOrders: 64, completedOrders: 63, totalPages: 980, totalRevenue: 2150, collectedRevenue: 2150 },
    seq: 1,
    orders: [
      { token: stamp() + '00001', shopId: 'campus-copy', custName: 'Nikhil Joshi', note: '2-up notes', files: [{ name: 'DBMS_Unit3_Notes.pdf', pages: 36 }], copies: 1, color: 'bw', paper: 'A4', sides: 'single', orient: 'portrait', nup: 2, range: '', pages: 18, cost: 36, status: 'queued', paid: false, paymentStatus: 'unpaid', payMethod: 'counter', utr: '', at: Date.now() - 4 * 60000, del: null }
    ]
  });

  S.shops = { 'shop-1': s1, 'sri-sai-xerox': s2, 'campus-copy': s3 };
}

try {
  const loaded = JSON.parse(fs.readFileSync(DB, 'utf8'));
  if (loaded.shops) {
    S.platform = Object.assign(S.platform, loaded.platform || {});
    S.shops = {};
    for (const [id, sh] of Object.entries(loaded.shops)) S.shops[id] = normalizeShop({ ...sh, id });
    S.uploads = loaded.uploads || {};
  } else if (loaded.shop) {
    S.shops = { 'shop-1': normalizeShop({ id: 'shop-1', name: loaded.shop.name, addr: loaded.shop.addr, prices: loaded.prices, q: loaded.q, retention: loaded.retention, mode: loaded.mode, diagDay: loaded.diagDay, printers: loaded.printers, orders: loaded.orders, seq: loaded.seq, day: loaded.day }) };
    S.uploads = loaded.uploads || {};
  }
} catch (e) {}

if (Object.keys(S.shops).length <= 1 && (!S.shops['shop-1'] || S.shops['shop-1'].orders.length === 0)) {
  seedDemoShops();
  fs.writeFileSync(DB, JSON.stringify(S, null, 1));
}

const save = () => fs.writeFileSync(DB, JSON.stringify(S, null, 1));
const getShop = id => (id && S.shops[id]) || Object.values(S.shops)[0];
const tgt = (sh, o) => sh.mode === 'mfp' ? 'mfp' : o.color === 'color' ? 'color' : 'bw';
const testKeys = sh => sh.mode === 'mfp' ? ['mfp'] : ['color', 'bw'];

function shopQrUrl(sh, req) {
  if (sh.publicUrl && sh.publicUrl.trim()) {
    return sh.publicUrl.trim().replace(/\/+$/, '');
  }
  if (S.platform.publicBaseUrl && S.platform.publicBaseUrl.trim()) {
    const base = S.platform.publicBaseUrl.trim().replace(/\/+$/, '');
    return `${base}/${encodeURIComponent(sh.id)}`;
  }
  if (req && req.headers && req.headers.host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host)) {
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    return `${proto}://${req.headers.host}/${encodeURIComponent(sh.id)}`;
  }
  return `http://${lanIp()}:${PORT}/${encodeURIComponent(sh.id)}`;
}

function countRange(r, total) {
  if (!r || !r.trim()) return total; const s = new Set();
  for (const part of r.split(',')) { const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/); if (!m) return null; const a = +m[1], b = m[2] ? +m[2] : a; if (a < 1 || b < a) return null; for (let i = a; i <= Math.min(b, total); i++) s.add(i); }
  return s.size || null;
}

function cost(sh, p, o) {
  const base = o.color === 'color' ? (o.sides === 'double' ? sh.prices.colorDouble : sh.prices.colorSingle) : (o.sides === 'double' ? sh.prices.bwDouble : sh.prices.bwSingle);
  const paperMul = { A4: sh.prices.A4, A3: sh.prices.A3, Legal: sh.prices.Legal }[o.paper] || 1;
  return Math.round(p * base * paperMul * 100) / 100;
}

function pdfPages(file) {
  const t = fs.readFileSync(file).toString('latin1');
  const counts = [...t.matchAll(/\/Count\s+(\d+)/g)].map(m => +m[1]);
  if (counts.length) return Math.max(...counts);
  return Math.max(1, (t.match(/\/Type\s*\/Page[^s]/g) || []).length);
}
function soffice() {
  const c = isWin ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe', 'soffice'] : ['/Applications/LibreOffice.app/Contents/MacOS/soffice', 'soffice'];
  return c.find(p => p === 'soffice' || fs.existsSync(p));
}
const convert = f => new Promise((ok, no) => execFile(soffice(), ['--headless', '--convert-to', 'pdf', '--outdir', UP, f], { timeout: 90000 }, e => e ? no(e) : ok(f.replace(/\.[^.]+$/, '.pdf'))));
const runCmd = (bin, args, t = 15000) => new Promise(ok => execFile(bin, args, { timeout: t, maxBuffer: 5e6 }, (e, out) => ok(e ? null : out)));
const ps = (cmd, t = 15000) => runCmd('powershell', ['-NoProfile', '-Command', cmd], t);

// ---- Sessions for Shop Owner & Super Admin logins
const sessions = new Map();
function getAuth(req) {
  const tok = req.headers['x-auth-token'];
  return tok && sessions.get(tok);
}

// ---- Optional Cloudflare Quick Tunnel
let tunnel = { running: false, url: '', proc: null, error: '' };
function startTunnel() {
  return new Promise(resolve => {
    if (tunnel.running && tunnel.url) return resolve({ ok: true, url: tunnel.url });
    tunnel.error = '';
    try {
      const p = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${PORT}`, '--no-autoupdate']);
      tunnel.proc = p; tunnel.running = true; let settled = false;
      const onData = d => {
        const m = d.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
        if (m && !settled) { settled = true; tunnel.url = m[0]; S.platform.publicBaseUrl = m[0]; save(); resolve({ ok: true, url: m[0] }); }
      };
      p.stdout.on('data', onData); p.stderr.on('data', onData);
      p.on('error', () => { tunnel.running = false; tunnel.proc = null; if (!settled) { settled = true; tunnel.error = 'cloudflared not installed'; resolve({ ok: false, error: 'cloudflared is not installed on this PC. Install it or paste any public web URL.' }); } });
      p.on('exit', () => { tunnel.running = false; tunnel.proc = null; tunnel.url = ''; });
      setTimeout(() => { if (!settled) { settled = true; resolve({ ok: false, error: 'Tunnel timed out starting.' }); } }, 12000);
    } catch (e) { tunnel.running = false; resolve({ ok: false, error: 'Could not start tunnel.' }); }
  });
}
function stopTunnel() { if (tunnel.proc) { try { tunnel.proc.kill(); } catch (e) {} } tunnel = { running: false, url: '', proc: null, error: '' }; }

// ---- Printer discovery & auto-configuration
let scan = { running: false, done: false, installed: [], network: [], usb: [], at: null };
const probe = (ip, port) => new Promise(ok => { const c = net.connect({ host: ip, port, timeout: 600 }, () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); c.on('timeout', () => { c.destroy(); ok(false); }); });

async function fetchPrinterDetails(name) {
  if (!name) return null;
  const cap = { duplex: false, color: false, papers: ['A4'], ppm: 25, driver: '', port: '', ok: true, autoDetected: false };
  if (isWin) {
    const safe = name.replace(/'/g, "''");
    const out = await ps(`$p=Get-Printer -Name '${safe}' -ErrorAction SilentlyContinue | Select-Object Name,DriverName,PortName,WorkOffline,PrinterStatus; $c=Get-PrintConfiguration -PrinterName '${safe}' -ErrorAction SilentlyContinue | Select-Object Color,DuplexingMode,PaperSize; @{printer=$p;config=$c} | ConvertTo-Json -Depth 4 -Compress`);
    if (out) {
      try {
        const j = JSON.parse(out);
        if (j.printer) { cap.driver = j.printer.DriverName || ''; cap.port = j.printer.PortName || ''; cap.ok = !j.printer.WorkOffline; }
        if (j.config) { cap.color = !!j.config.Color; cap.duplex = !!(j.config.DuplexingMode && String(j.config.DuplexingMode) !== 'OneSided'); }
        const drv = (cap.driver + ' ' + name).toLowerCase();
        if (/color|colour|c\d{3}|deskjet|ink|pixma|ecotank|laserjet pro color|mfp/i.test(drv)) cap.color = true;
        cap.papers = /a3|wide|tabloid/i.test(drv) ? ['A4', 'A3', 'Legal'] : ['A4', 'Legal'];
        cap.autoDetected = true;
      } catch (e) {}
    }
  } else {
    const [opts, uriOut, statOut] = await Promise.all([runCmd('lpoptions', ['-p', name, '-l']), runCmd('lpstat', ['-v', name]), runCmd('lpstat', ['-l', '-p', name])]);
    if (uriOut) { const m = uriOut.match(/device for [^:]+:\s*(.+)/i); if (m) cap.port = m[1].trim(); }
    if (statOut) { cap.ok = !/disabled|paused/i.test(statOut); const dm = statOut.match(/Description:\s*(.+)/i); if (dm) cap.driver = dm[1].trim(); }
    if (opts) {
      cap.autoDetected = true;
      const lines = opts.split('\n');
      const dupLine = lines.find(l => /^Duplex\//i.test(l));
      if (dupLine) cap.duplex = /DuplexNoTumble|DuplexTumble|TwoSided/i.test(dupLine);
      const colLine = lines.find(l => /^(ColorModel|ColorMode|CNColorMode|OutputMode)\//i.test(l));
      if (colLine) cap.color = /RGB|CMYK|Color/i.test(colLine);
      const pageLine = lines.find(l => /^PageSize\//i.test(l));
      if (pageLine) {
        const psList = [];
        if (/\bA4\b/i.test(pageLine)) psList.push('A4');
        if (/\bA3\b/i.test(pageLine)) psList.push('A3');
        if (/\bLegal\b/i.test(pageLine)) psList.push('Legal');
        if (psList.length) cap.papers = psList;
      }
    }
  }
  return cap;
}

async function listInstalledPrinters() {
  if (isWin) {
    const hosts = new Set(), installed = [];
    const out = await ps("$p=Get-Printer | Select-Object Name,PortName,DriverName,WorkOffline; $o=Get-PrinterPort | Select-Object Name,PrinterHostAddress; @{printers=@($p);ports=@($o)} | ConvertTo-Json -Depth 4 -Compress");
    try {
      const j = JSON.parse(out); const ports = {};
      [].concat(j.ports || []).forEach(x => { if (x.PrinterHostAddress) { ports[x.Name] = x.PrinterHostAddress; hosts.add(x.PrinterHostAddress); } });
      [].concat(j.printers || []).forEach(x => {
        if (/pdf|xps|onenote|fax|document writer|anydesk/i.test(x.Name)) return;
        const type = /^USB/i.test(x.PortName) ? 'usb' : (ports[x.PortName] || /^(WSD|IP_|TCP|\d+\.)/i.test(x.PortName)) ? 'net' : 'other';
        installed.push({ name: x.Name, type, ok: !x.WorkOffline, driver: x.DriverName || '', port: x.PortName || '' });
      });
    } catch (e) {}
    return { installed, hosts };
  } else {
    const installed = [], hosts = new Set();
    const out = await runCmd('lpstat', ['-p', '-v']);
    if (out) {
      const map = {};
      for (const line of out.split('\n')) {
        const pm = line.match(/^printer\s+(\S+)\s+(.+)/);
        if (pm) map[pm[1]] = Object.assign(map[pm[1]] || { name: pm[1], type: 'other', ok: true, driver: '', port: '' }, { ok: !/disabled/i.test(pm[2]) });
        const vm = line.match(/^device for\s+(\S+):\s+(.+)/);
        if (vm) {
          const uri = vm[2].trim();
          const type = /^usb:/i.test(uri) ? 'usb' : /^(ipp|ipps|socket|lpd|dnssd|http):/i.test(uri) ? 'net' : 'other';
          const ipm = uri.match(/(\d+\.\d+\.\d+\.\d+)/);
          if (ipm) hosts.add(ipm[1]);
          map[vm[1]] = Object.assign(map[vm[1]] || { name: vm[1], type, ok: true, driver: '', port: uri }, { type, port: uri });
        }
      }
      installed.push(...Object.values(map));
    }
    return { installed, hosts };
  }
}

async function runScan() {
  if (scan.running) return; scan.running = true; scan.done = false;
  try {
    const { installed, hosts } = await listInstalledPrinters();
    for (const p of installed) { const d = await fetchPrinterDetails(p.name); if (d) p.cap = d; }
    scan.installed = installed;
    const mine = lanIp(), found = [];
    if (mine !== 'localhost') {
      const base = mine.split('.').slice(0, 3).join('.');
      const ips = Array.from({ length: 254 }, (_, i) => base + '.' + (i + 1)).filter(ip => ip !== mine && !hosts.has(ip));
      for (let i = 0; i < ips.length; i += 64) await Promise.all(ips.slice(i, i + 64).map(async ip => { const r = await Promise.all([9100, 631, 515].map(p => probe(ip, p))); if (r.some(Boolean)) found.push({ ip }); }));
    }
    scan.network = found.sort((a, b) => a.ip.localeCompare(b.ip, undefined, { numeric: true }));
    if (isWin) {
      const u = await ps("Get-PnpDevice -PresentOnly | Where-Object { $_.Status -eq 'Error' -and $_.InstanceId -like 'USB*' } | Select-Object FriendlyName | ConvertTo-Json -Compress");
      try { scan.usb = [].concat(JSON.parse(u) || []).map(x => x.FriendlyName).filter(Boolean); } catch (e) { scan.usb = []; }
    } else scan.usb = [];
  } catch (e) {}
  scan.running = false; scan.done = true; scan.at = Date.now();
}

async function addNetPrinter(ip) {
  if (isWin) {
    const out = await ps(`$ip='${ip}';$port="IP_$ip";if(-not (Get-PrinterPort -Name $port -ErrorAction SilentlyContinue)){Add-PrinterPort -Name $port -PrinterHostAddress $ip};$d0=$false;foreach($d in 'Microsoft IPP Class Driver','Microsoft PCL6 Class Driver','Generic / Text Only'){try{Add-Printer -Name "Network printer $ip" -DriverName $d -PortName $port -ErrorAction Stop;$d0=$true;break}catch{}};if($d0){'OK'}else{'FAIL'}`, 60000);
    return !!(out && out.includes('OK'));
  } else {
    const out = await runCmd('lpadmin', ['-p', `Network_printer_${ip.replace(/\./g, '_')}`, '-E', '-v', `ipp://${ip}/ipp/print`, '-m', 'everywhere'], 30000);
    return out !== null;
  }
}

const TEST_PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 74>>stream\nBT /F1 28 Tf 72 700 Td (PrintQ test page - printer OK) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

async function sendToPrinter(file, opt) {
  if (isWin && p2p) return p2p.print(file, opt);
  const args = ['-d', opt.printer, '-n', String(opt.copies || 1)];
  if (opt.paperSize) args.push('-o', `media=${opt.paperSize}`);
  if (opt.orientation === 'landscape') args.push('-o', 'landscape');
  if (opt.monochrome) args.push('-o', 'ColorModel=Gray');
  if (opt.side === 'duplexlong') args.push('-o', 'sides=two-sided-long-edge');
  if (opt.side === 'duplexshort') args.push('-o', 'sides=two-sided-short-edge');
  if (opt.pages) args.push('-o', `page-ranges=${opt.pages}`);
  if (opt.nup && opt.nup > 1) args.push('-o', `number-up=${opt.nup}`);
  args.push(file);
  return new Promise((ok, no) => execFile('lp', args, { timeout: 60000 }, e => e ? no(e) : ok()));
}

async function diag(sh, keys) {
  keys.forEach(k => sh.printers[k].st = 'testing'); sh.diagDay = new Date().toDateString(); save();
  const installed = isWin && p2p ? await p2p.getPrinters().catch(() => []) : (await listInstalledPrinters()).installed;
  for (const k of keys) {
    const name = sh.printers[k].name;
    if (!name || !installed.some(p => p.name === name)) { sh.printers[k].st = 'failed'; continue; }
    try {
      const f = path.join(UP, `test-${sh.id}-${k}.pdf`); fs.writeFileSync(f, TEST_PDF);
      await sendToPrinter(f, { printer: name, copies: 1 });
      await new Promise(r => setTimeout(r, 2500));
      if (isWin) {
        const out = await ps(`Get-Printer -Name '${name.replace(/'/g, "''")}' | Select-Object PrinterStatus,WorkOffline | ConvertTo-Json`);
        let ok = false; try { const j = JSON.parse(out); ok = !j.WorkOffline && (j.PrinterStatus === 0 || j.PrinterStatus === 'Normal'); } catch (e) {}
        sh.printers[k].st = ok ? 'passed' : 'review';
      } else {
        const stat = await runCmd('lpstat', ['-p', name]);
        sh.printers[k].st = stat && !/disabled/i.test(stat) ? 'passed' : 'review';
      }
    } catch (e) { sh.printers[k].st = 'failed'; }
  }
  save();
}

const bridges = new Map();
const bridgeActive = id => { const b = bridges.get(id); return b && (Date.now() - b.at < 25000) ? b : null; };

async function printOrder(sh, o) {
  if (bridgeActive(sh.id)) {
    // Shop Laptop Bridge will pick up this job, download temp file, print locally, and trigger deletion
    o.bridgePickedAt = 0;
    save();
    return;
  }
  const name = sh.printers[tgt(sh, o)].name;
  try {
    for (const f of o.files) {
      const file = f.pdf || path.join(UP, f.stored);
      if (!fs.existsSync(file)) throw new Error('File missing');
      const opt = { printer: name, copies: o.copies, paperSize: o.paper, orientation: o.orient, monochrome: o.color === 'bw', silent: true, nup: o.nup || 1 };
      if (o.sides === 'double') opt.side = o.orient === 'landscape' ? 'duplexshort' : 'duplexlong';
      if (o.range && o.range.trim()) opt.pages = o.range.replace(/\s/g, '');
      await sendToPrinter(file, opt);
    }
    if (o.status === 'printing') finish(sh, o);
  } catch (e) { o.status = 'failed'; o.error = String(e.message || e); }
  save();
}
function finish(sh, o) {
  if (o.status !== 'completed') {
    o.status = 'completed';
    sh.stats.completedOrders = (sh.stats.completedOrders || 0) + 1;
  }
  if (sh.retention === 'immediate') { wipe(o); o.del = 'Files deleted'; }
  else { const h = sh.retention === '1h' ? 1 : 24; o.delAt = Date.now() + h * 3600e3; o.del = 'Files deleted after ' + (h === 1 ? '1 hour' : '24 hours'); }
}
function wipe(o) { o.files.forEach(f => { [f.stored && path.join(UP, f.stored), f.pdf].forEach(p => { try { p && fs.unlinkSync(p) } catch (e) {} }); }); o.delAt = null; }

setInterval(() => {
  for (const sh of Object.values(S.shops)) sh.orders.forEach(o => { if (o.delAt && Date.now() > o.delAt) wipe(o); });
  save();
}, 60000);

function shopSummary(sh) {
  const valid = sh.orders.filter(o => o.status !== 'cancelled');
  const todayOrders = valid.length;
  const todayCompleted = valid.filter(o => o.status === 'completed').length;
  const todayPages = valid.reduce((a, o) => a + (o.pages || 0), 0);
  const todayRevenue = valid.reduce((a, o) => a + (o.cost || 0), 0);
  const todayCollected = valid.filter(o => o.paid).reduce((a, o) => a + (o.cost || 0), 0);
  return {
    id: sh.id, name: sh.name, addr: sh.addr, ownerName: sh.ownerName, phone: sh.phone,
    active: sh.active, suspendReason: sh.suspendReason || '',
    loginUser: sh.loginUser, loginPass: sh.loginPass,
    plan: sh.plan || 'Pro', maxDailyOrders: sh.maxDailyOrders || 0, commissionPct: sh.commissionPct || 0,
    publicUrl: sh.publicUrl || '', url: shopQrUrl(sh), open: sh.q.open,
    upiConfigured: !!sh.upiId,
    stats: sh.stats,
    todayOrders, todayCompleted, todayPages, todayRevenue, todayCollected
  };
}

const hasProxy = r => !!(r.headers['x-forwarded-for'] || r.headers['cf-connecting-ip'] || r.headers['x-real-ip'] || r.headers['forwarded']);
const isLocal = r => !hasProxy(r) && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(r.socket.remoteAddress);
const body = r => new Promise(ok => { const b = []; let n = 0; r.on('data', c => { n += c.length; if (n < 150e6) b.push(c) }); r.on('end', () => ok(Buffer.concat(b))); });
const send = (res, code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname, local = isLocal(req), auth = getAuth(req);
  const shopId = u.searchParams.get('shop');
  const sh = getShop(shopId);
  const canShopAdmin = !!(auth && ((auth.role === 'shop' && auth.shopId === sh.id) || auth.role === 'super'));
  const canSuperAdmin = !!(auth && auth.role === 'super');

  try {
    for (const s0 of Object.values(S.shops)) {
      if (s0.day !== stamp()) { s0.day = stamp(); s0.seq = 0; s0.orders = s0.orders.filter(o => o.delAt || !['completed', 'failed', 'cancelled'].includes(o.status)); }
    }
    if (req.method === 'GET' && !p.startsWith('/api/')) {
      const staticFile = path.join(DIR, 'public', path.basename(p));
      if (p !== '/' && p.includes('.') && fs.existsSync(staticFile)) {
        return send(res, 200, fs.readFileSync(staticFile), p.endsWith('.js') ? 'text/javascript' : 'text/html');
      }
      return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'index.html')), 'text/html');
    }

    if (p === '/api/auth/login' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString());
      if (b.role === 'super') {
        if (b.user === S.platform.superUser && b.pass === S.platform.superPass) {
          const tok = crypto.randomBytes(24).toString('hex');
          sessions.set(tok, { role: 'super' });
          return send(res, 200, { token: tok, role: 'super' });
        }
        return send(res, 401, { error: 'Invalid Super Admin credentials' });
      }
      const match = Object.values(S.shops).find(x => x.loginUser === b.user && x.loginPass === b.pass);
      if (!match) return send(res, 401, { error: 'Invalid shop username or password' });
      if (!match.active || S.platform.maintenanceMode) return send(res, 403, { error: match.suspendReason || 'This shop account is currently disabled by Super Admin' });
      const tok = crypto.randomBytes(24).toString('hex');
      sessions.set(tok, { role: 'shop', shopId: match.id });
      return send(res, 200, { token: tok, role: 'shop', shopId: match.id });
    }

    if (p === '/api/state') {
      const qrUrl = shopQrUrl(sh, req);
      const br = bridgeActive(sh.id);
      const effectiveScan = canShopAdmin ? (br ? { running: false, done: true, installed: br.printers || [], network: [], usb: [], at: br.at, viaBridge: true } : scan) : undefined;
      const o = canShopAdmin ? sh.orders : sh.orders.map(x => ({ token: x.token, status: x.status, paid: x.paid, paymentStatus: x.paymentStatus, cost: x.cost, color: x.color, pages: x.pages, at: x.at }));
      const payload = {
        shopId: sh.id,
        maintenanceMode: !!S.platform.maintenanceMode,
        announcement: S.platform.announcement || '',
        shop: {
          id: sh.id, name: sh.name, addr: sh.addr, phone: sh.phone, active: sh.active, suspendReason: sh.suspendReason || '',
          publicUrl: sh.publicUrl, url: qrUrl, upiId: sh.upiId || '', upiName: sh.upiName || sh.name, requirePrepay: !!sh.requirePrepay,
          bridgeConnected: !!br, bridgeAt: br ? br.at : 0
        },
        prices: sh.prices, q: sh.q, retention: sh.retention, mode: sh.mode, diagDay: sh.diagDay, printers: sh.printers,
        orders: o, isShop: canShopAdmin, isSuper: canSuperAdmin, isLocal: local, scan: effectiveScan
      };
      if (canSuperAdmin) {
        payload.platform = S.platform;
        payload.tunnel = { running: tunnel.running, url: tunnel.url, error: tunnel.error };
        payload.allShops = Object.values(S.shops).map(shopSummary);
      }
      return send(res, 200, payload);
    }

    if (p === '/api/upload' && req.method === 'POST') {
      const name = decodeURIComponent(req.headers['x-filename'] || 'file'), ext = path.extname(name).toLowerCase();
      if (!['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg'].includes(ext)) return send(res, 400, { error: 'Unsupported file type' });
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7), stored = id + ext, file = path.join(UP, stored);
      fs.writeFileSync(file, await body(req)); let pages = 1, pdf = null;
      if (ext === '.pdf') pages = pdfPages(file);
      else if (ext === '.doc' || ext === '.docx') {
        if (!soffice()) { fs.unlinkSync(file); return send(res, 400, { error: 'Word files need LibreOffice on the shop PC. Please upload a PDF.' }); }
        try { pdf = await convert(file); pages = pdfPages(pdf); } catch (e) { return send(res, 400, { error: 'Could not read this Word file. Please upload a PDF.' }); }
      }
      S.uploads = S.uploads || {}; S.uploads[id] = { stored, pdf, pages, name };
      return send(res, 200, { id, name, pages });
    }

    if (p === '/api/order' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString());
      const targetShop = getShop(b.shopId || shopId);
      if (S.platform.maintenanceMode || !targetShop.active) return send(res, 403, { error: targetShop.suspendReason || 'This shop is currently disabled' });
      if (!targetShop.q.open) return send(res, 400, { error: 'Shop is closed' });
      if (targetShop.maxDailyOrders > 0 && targetShop.orders.filter(x => x.status !== 'cancelled').length >= targetShop.maxDailyOrders) {
        return send(res, 400, { error: 'Shop has reached its daily order limit' });
      }
      if (!String(b.custName || '').trim()) return send(res, 400, { error: 'Please enter your name before placing an order' });
      const o0 = {
        copies: Math.max(1, Math.min(99, +b.copies || 1)),
        color: b.color === 'color' ? 'color' : 'bw',
        paper: ['A4', 'A3', 'Legal'].includes(b.paper) ? b.paper : 'A4',
        sides: b.sides === 'double' ? 'double' : 'single',
        orient: b.orient === 'landscape' ? 'landscape' : 'portrait',
        nup: [1, 2, 4].includes(+b.nup) ? +b.nup : 1,
        range: String(b.range || ''),
        custName: String(b.custName || '').slice(0, 60),
        note: String(b.note || '').slice(0, 160)
      };
      const pr = targetShop.printers[tgt(targetShop, o0)];
      if (pr.st !== 'passed') return send(res, 400, { error: 'That printer is unavailable today' });
      const cap = pr.cap || defaultCap(tgt(targetShop, o0));
      if (o0.sides === 'double' && !cap.duplex) return send(res, 400, { error: 'Selected printer does not support front & back (duplex) printing' });
      if (o0.color === 'color' && !cap.color) return send(res, 400, { error: 'Selected printer does not support colour printing' });
      if (Array.isArray(cap.papers) && !cap.papers.includes(o0.paper)) return send(res, 400, { error: `Selected printer does not support ${o0.paper} paper` });
      const files = (b.files || []).map(f => (S.uploads || {})[f.id]).filter(Boolean);
      if (!files.length) return send(res, 400, { error: 'No files' });
      let pages = 0; for (const f of files) { const c = countRange(o0.range, f.pages); if (c === null) return send(res, 400, { error: 'Bad page range' }); pages += Math.ceil(c / o0.nup); }
      pages *= o0.copies;
      const totalCost = cost(targetShop, pages, o0);
      targetShop.seq++;
      const needsUpi = !!(targetShop.upiId && targetShop.requirePrepay);
      const o = {
        token: stamp() + String(targetShop.seq).padStart(5, '0'), shopId: targetShop.id,
        files: files.map(f => ({ name: f.name, pages: f.pages, stored: f.stored, pdf: f.pdf })),
        ...o0, pages, cost: totalCost,
        status: needsUpi ? 'awaiting_payment' : 'queued',
        paid: false, paymentStatus: 'unpaid', payMethod: needsUpi ? 'upi' : 'counter', utr: '',
        at: Date.now(), del: null
      };
      targetShop.orders.push(o);
      targetShop.stats.totalOrders = (targetShop.stats.totalOrders || 0) + 1;
      targetShop.stats.totalPages = (targetShop.stats.totalPages || 0) + pages;
      targetShop.stats.totalRevenue = Math.round(((targetShop.stats.totalRevenue || 0) + totalCost) * 100) / 100;
      save(); return send(res, 200, o);
    }

    if (p === '/api/pay-submit' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString());
      const targetShop = getShop(b.shopId || shopId);
      const o = targetShop.orders.find(x => x.token === b.token);
      if (!o) return send(res, 404, { error: 'Order not found' });
      o.paymentStatus = 'submitted';
      o.payMethod = 'upi';
      o.utr = String(b.utr || '').trim().slice(0, 40);
      if (o.status === 'awaiting_payment') o.status = 'queued';
      save(); return send(res, 200, o);
    }

    if (p === '/api/cancel' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString());
      const targetShop = getShop(b.shopId || shopId);
      const o = targetShop.orders.find(x => x.token === b.token);
      if (!o) return send(res, 404, { error: 'Order not found' });
      if (!['queued', 'awaiting_payment'].includes(o.status)) return send(res, 400, { error: 'Only waiting orders can be cancelled' });
      o.status = 'cancelled'; wipe(o); o.del = 'Cancelled & deleted'; save(); return send(res, 200, {});
    }

    // ---- Cloud-to-Laptop Print Bridge endpoints (for hosted domain -> shop laptop printer)
    if (p.startsWith('/api/bridge/')) {
      const bu = req.headers['x-bridge-user'], bp = req.headers['x-bridge-pass'];
      const bShop = (bu && bp && Object.values(S.shops).find(x => x.loginUser === bu && x.loginPass === bp)) || (auth && auth.role === 'shop' && S.shops[auth.shopId]);
      if (!bShop) return send(res, 401, { error: 'Invalid bridge credentials' });
      if (!bShop.active || S.platform.maintenanceMode) return send(res, 403, { error: 'Shop disabled' });
      if (p === '/api/bridge/sync' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        const printers = Array.isArray(b.printers) ? b.printers : [];
        bridges.set(bShop.id, { at: Date.now(), printers });
        return send(res, 200, { ok: true, shopId: bShop.id });
      }
      if (p === '/api/bridge/poll') {
        const cur = bridges.get(bShop.id) || { at: Date.now(), printers: [] };
        cur.at = Date.now(); bridges.set(bShop.id, cur);
        const jobs = bShop.orders.filter(o => o.status === 'printing' && (!o.bridgePickedAt || Date.now() - o.bridgePickedAt > 60000)).map(o => {
          o.bridgePickedAt = Date.now();
          return {
            token: o.token, printer: bShop.printers[tgt(bShop, o)].name,
            copies: o.copies, paper: o.paper, orient: o.orient, color: o.color, sides: o.sides, range: o.range, nup: o.nup || 1,
            files: o.files.map(f => ({ name: f.name, stored: f.pdf ? path.basename(f.pdf) : f.stored }))
          };
        });
        save();
        return send(res, 200, { jobs });
      }
      if (p === '/api/bridge/done' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        const o = bShop.orders.find(x => x.token === b.token);
        if (o) {
          if (b.ok) finish(bShop, o);
          else { o.status = 'failed'; o.error = String(b.error || 'Bridge print failed'); }
          save();
        }
        return send(res, 200, { ok: true });
      }
      const bm = p.match(/^\/api\/bridge\/file\/(.+)$/);
      if (bm) {
        const fp = path.join(UP, path.basename(bm[1]));
        if (!fs.existsSync(fp)) return send(res, 404, 'Deleted', 'text/plain');
        res.writeHead(200); return res.end(fs.readFileSync(fp));
      }
    }

    if (!canShopAdmin) return send(res, 403, { error: 'Shop Admin login required' });

    if (p === '/api/printers') {
      const list = isWin && p2p ? await p2p.getPrinters().catch(() => []) : (await listInstalledPrinters()).installed;
      return send(res, 200, list.map(x => x.name));
    }
    if (p === '/api/printer-info' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString());
      if (!b.name) return send(res, 400, { error: 'Printer name required' });
      const cap = await fetchPrinterDetails(b.name);
      return send(res, 200, { ok: !!cap, cap: cap || defaultCap(b.key || 'mfp') });
    }
    if (p === '/api/admin-open') {
      const b = req.method === 'POST' ? JSON.parse((await body(req)).toString() || '{}') : {};
      const targetShop = getShop(b.shopId || shopId);
      (async () => { if (Date.now() - (scan.at || 0) > 600000) await runScan(); if (targetShop.diagDay !== new Date().toDateString()) diag(targetShop, testKeys(targetShop)); })();
      return send(res, 200, {});
    }
    if (p === '/api/scan') { runScan(); return send(res, 200, {}); }
    if (p === '/api/addprinter') { const b = JSON.parse((await body(req)).toString()); if (!/^\d+\.\d+\.\d+\.\d+$/.test(b.ip)) return send(res, 400, { error: 'Bad address' }); const ok = await addNetPrinter(b.ip); await runScan(); return ok ? send(res, 200, {}) : send(res, 400, { error: 'Could not add printer.' }); }
    if (p === '/api/diag') {
      const b = JSON.parse((await body(req)).toString());
      const targetShop = getShop(b.shopId || shopId);
      if (b.confirm) { targetShop.printers[b.confirm].st = 'passed'; save(); } else diag(targetShop, b.keys || testKeys(targetShop));
      return send(res, 200, {});
    }
    if (p === '/api/settings') {
      const b = JSON.parse((await body(req)).toString());
      const targetShop = getShop(b.shopId || shopId);
      Object.assign(targetShop, {
        name: b.shop.name, addr: b.shop.addr, phone: b.shop.phone || '', publicUrl: b.shop.publicUrl || '',
        upiId: String(b.shop.upiId || '').trim(), upiName: String(b.shop.upiName || b.shop.name || '').trim(),
        requirePrepay: !!b.shop.requirePrepay
      });
      Object.assign(targetShop.prices, b.prices);
      targetShop.prices.bw = targetShop.prices.bwSingle; targetShop.prices.color = targetShop.prices.colorSingle;
      Object.assign(targetShop.q, b.q); targetShop.retention = b.retention;
      for (const k of ['color', 'bw', 'mfp']) {
        if (!b.printers[k]) continue;
        if (targetShop.printers[k].name !== b.printers[k].name) targetShop.printers[k].st = 'idle';
        targetShop.printers[k].name = b.printers[k].name || '';
        if (b.printers[k].cap) targetShop.printers[k].cap = Object.assign(defaultCap(k), b.printers[k].cap);
      }
      if (targetShop.mode !== b.mode) { targetShop.mode = b.mode; diag(targetShop, testKeys(targetShop)); }
      save(); return send(res, 200, {});
    }
    if (p === '/api/act') {
      const b = JSON.parse((await body(req)).toString());
      const targetShop = getShop(b.shopId || shopId);
      const o = targetShop.orders.find(x => x.token === b.token); if (!o) return send(res, 404, {});
      if (b.a === 'confirm_pay_print') {
        if (!o.paid) { o.paid = true; o.paymentStatus = 'paid'; targetShop.stats.collectedRevenue = Math.round(((targetShop.stats.collectedRevenue || 0) + (o.cost || 0)) * 100) / 100; }
        if (targetShop.printers[tgt(targetShop, o)].st !== 'passed') return send(res, 400, { error: 'Payment confirmed, but printer has not passed its test' });
        o.status = 'printing'; o.error = null; printOrder(targetShop, o);
      }
      if (['start', 'resume', 'retry', 'reprint'].includes(b.a)) {
        if (targetShop.printers[tgt(targetShop, o)].st !== 'passed') return send(res, 400, { error: 'Printer has not passed its test' });
        o.status = 'printing'; o.error = null; printOrder(targetShop, o);
      }
      if (b.a === 'pause') o.status = 'paused';
      if (b.a === 'fail') o.status = 'failed';
      if (b.a === 'done') finish(targetShop, o);
      if (b.a === 'paid') {
        o.paid = !o.paid;
        o.paymentStatus = o.paid ? 'paid' : (o.utr ? 'submitted' : 'unpaid');
        const delta = o.paid ? (o.cost || 0) : -(o.cost || 0);
        targetShop.stats.collectedRevenue = Math.max(0, Math.round(((targetShop.stats.collectedRevenue || 0) + delta) * 100) / 100);
      }
      if (b.a === 'cancel') { o.status = 'cancelled'; wipe(o); o.del = 'Cancelled'; }
      if (b.a === 'delete') { wipe(o); targetShop.orders = targetShop.orders.filter(x => x.token !== b.token); }
      save(); return send(res, 200, {});
    }

    // ---- Super Admin endpoints (aggregate stats & credentials only — NO order details)
    if (p.startsWith('/api/super/')) {
      if (!canSuperAdmin) return send(res, 403, { error: 'Super Admin access required' });
      if (p === '/api/super/platform' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        if (b.name !== undefined) S.platform.name = String(b.name || 'PrintQ Cloud');
        if (b.publicBaseUrl !== undefined) S.platform.publicBaseUrl = String(b.publicBaseUrl || '').trim();
        if (b.maintenanceMode !== undefined) S.platform.maintenanceMode = !!b.maintenanceMode;
        if (b.announcement !== undefined) S.platform.announcement = String(b.announcement || '');
        if (b.superUser !== undefined && b.superUser.trim()) S.platform.superUser = b.superUser.trim();
        if (b.superPass !== undefined && b.superPass.trim()) S.platform.superPass = b.superPass.trim();
        save(); return send(res, 200, S.platform);
      }
      if (p === '/api/super/tunnel' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        if (b.action === 'stop') { stopTunnel(); return send(res, 200, { running: false, url: '' }); }
        const r = await startTunnel();
        return r.ok ? send(res, 200, r) : send(res, 400, r);
      }
      if (p === '/api/super/shop/create' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        const name = String(b.name || '').trim();
        if (!name) return send(res, 400, { error: 'Shop name is required' });
        let id = slugify(b.id || name);
        let idx = 2; while (S.shops[id]) id = slugify(name) + '-' + idx++;
        const created = newShop(id, name, String(b.addr || ''));
        created.ownerName = String(b.ownerName || '');
        created.phone = String(b.phone || '');
        created.loginUser = String(b.loginUser || id).trim();
        created.loginPass = String(b.loginPass || '1234').trim();
        created.plan = String(b.plan || 'Pro');
        created.maxDailyOrders = Math.max(0, +b.maxDailyOrders || 0);
        created.commissionPct = Math.max(0, Math.min(100, +b.commissionPct || 0));
        created.publicUrl = String(b.publicUrl || '').trim();
        if (b.bwSingle !== undefined) created.prices.bwSingle = +b.bwSingle;
        if (b.bwDouble !== undefined) created.prices.bwDouble = +b.bwDouble;
        if (b.colorSingle !== undefined) created.prices.colorSingle = +b.colorSingle;
        if (b.colorDouble !== undefined) created.prices.colorDouble = +b.colorDouble;
        S.shops[id] = created; save();
        return send(res, 200, shopSummary(created));
      }
      if (p === '/api/super/shop/update' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        const target = S.shops[b.id]; if (!target) return send(res, 404, { error: 'Shop not found' });
        for (const k of ['name', 'addr', 'ownerName', 'phone', 'suspendReason', 'plan']) if (b[k] !== undefined) target[k] = String(b[k]);
        if (b.loginUser !== undefined && b.loginUser.trim()) target.loginUser = b.loginUser.trim();
        if (b.loginPass !== undefined && b.loginPass.trim()) target.loginPass = b.loginPass.trim();
        if (b.publicUrl !== undefined) target.publicUrl = String(b.publicUrl).trim();
        if (b.active !== undefined) target.active = !!b.active;
        if (b.open !== undefined) target.q.open = !!b.open;
        if (b.maxDailyOrders !== undefined) target.maxDailyOrders = Math.max(0, +b.maxDailyOrders || 0);
        if (b.commissionPct !== undefined) target.commissionPct = Math.max(0, Math.min(100, +b.commissionPct || 0));
        if (b.resetStats) target.stats = { totalOrders: 0, completedOrders: 0, totalPages: 0, totalRevenue: 0, collectedRevenue: 0 };
        save(); return send(res, 200, shopSummary(target));
      }
      if (p === '/api/super/shop/delete' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        if (Object.keys(S.shops).length <= 1) return send(res, 400, { error: 'Cannot delete the last shop' });
        if (!S.shops[b.id]) return send(res, 404, { error: 'Shop not found' });
        S.shops[b.id].orders.forEach(wipe);
        delete S.shops[b.id]; save(); return send(res, 200, {});
      }
      if (p === '/api/super/toggle-all' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString());
        for (const sh of Object.values(S.shops)) sh.active = !!b.active;
        save(); return send(res, 200, {});
      }
    }

    const m = p.match(/^\/api\/file\/(.+)$/);
    if (m) {
      let f = null;
      for (const s0 of Object.values(S.shops)) {
        const ord = s0.orders.find(x => x.files.some(ff => ff.stored === m[1]));
        if (ord) { f = ord.files.find(ff => ff.stored === m[1]); break; }
      }
      const fp = path.join(UP, path.basename(m[1]));
      if (!f || !fs.existsSync(fp)) return send(res, 404, 'Deleted', 'text/plain');
      res.writeHead(200); return res.end(fs.readFileSync(fp));
    }
    send(res, 404, {});
  } catch (e) { send(res, 500, { error: String(e.message || e) }); }
}).listen(PORT, '0.0.0.0', () => {
  console.log('\n  PrintQ is running.\n  Super Admin:           http://localhost:' + PORT + '/#superadmin\n  Shop admin (this PC):  http://localhost:' + PORT + '/#admin\n  Customers (local):     http://localhost:' + PORT + '/\n  Keep this window open while the shop is open.\n');
});
