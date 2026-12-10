// PrintQ Cloudflare Worker (workerd)
// Deploy with: npx wrangler deploy
// Local dev:   npx wrangler dev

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

function initialState() {
  const s1 = newShop('shop-1', 'Sri Lakshmi Xerox & Prints', '12, MG Road, Bengaluru');
  Object.assign(s1, {
    ownerName: 'Ramesh Kumar', phone: '+91 98450 11223', loginUser: 'shop1', loginPass: '1234',
    plan: 'Pro', commissionPct: 2, upiId: 'lakshmiprints@okicici', upiName: 'Sri Lakshmi Xerox', requirePrepay: true,
    mode: 'mfp', diagDay: new Date().toDateString(),
    printers: {
      color: { name: 'Epson L5290 Color', st: 'passed', cap: { duplex: true, color: true, papers: ['A4', 'Legal'], ppm: 28, driver: 'Epson IPP', port: 'dnssd://EPSON_L5290', autoDetected: true } },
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
      { token: stamp() + '00001', shopId: 'sri-sai-xerox', custName: 'Divya Menon', note: 'Glossy cover', files: [{ name: 'Pitch_Deck_v3.pdf', pages: 12 }], copies: 2, color: 'color', paper: 'A4', sides: 'double', orient: 'landscape', nup: 1, range: '', pages: 24, cost: 192, status: 'queued', paid: true, paymentStatus: 'paid', payMethod: 'upi', utr: '432919001234', at: Date.now() - 5 * 60000, del: null }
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
  return {
    platform: { name: 'PrintQ Cloud', publicBaseUrl: '', maintenanceMode: false, announcement: '', superUser: 'admin', superPass: 'admin123' },
    shops: { 'shop-1': s1, 'sri-sai-xerox': s2, 'campus-copy': s3 },
    uploads: {}, sessions: {}, bridges: {}
  };
}

let memState = null;
const memFiles = new Map();
const memMeta = new Map();
const memBridges = new Map();
async function putTempFile(env, key, buf) {
  if (env && env.PRINTQ_KV) await env.PRINTQ_KV.put('file:' + key, buf, { expirationTtl: 7200 });
  else memFiles.set(key, buf);
}
async function getTempFile(env, key) {
  if (env && env.PRINTQ_KV) return env.PRINTQ_KV.get('file:' + key, 'arrayBuffer');
  return memFiles.get(key) || null;
}
async function delTempFile(env, key) {
  if (env && env.PRINTQ_KV) await env.PRINTQ_KV.delete('file:' + key);
  else memFiles.delete(key);
}
async function putUploadMeta(env, id, meta) {
  if (env && env.PRINTQ_KV) await env.PRINTQ_KV.put('upload:' + id, JSON.stringify(meta), { expirationTtl: 7200 });
  else memMeta.set(id, meta);
}
async function getUploadMeta(env, S, id) {
  if (S.uploads && S.uploads[id]) return S.uploads[id];
  if (env && env.PRINTQ_KV) return env.PRINTQ_KV.get('upload:' + id, 'json');
  return memMeta.get(id) || null;
}
async function putBridge(env, shopId, data) {
  if (env && env.PRINTQ_KV) await env.PRINTQ_KV.put('bridge:' + shopId, JSON.stringify(data), { expirationTtl: 120 });
  else memBridges.set(shopId, data);
}
async function getBridge(env, S, shopId) {
  if (env && env.PRINTQ_KV) return (await env.PRINTQ_KV.get('bridge:' + shopId, 'json')) || S.bridges[shopId];
  return memBridges.get(shopId) || S.bridges[shopId];
}
async function loadState(env) {
  if (env && env.PRINTQ_KV) {
    const raw = await env.PRINTQ_KV.get('state', 'json');
    if (raw) return raw;
    const init = initialState();
    await env.PRINTQ_KV.put('state', JSON.stringify(init));
    return init;
  }
  if (!memState) memState = initialState();
  return memState;
}
async function saveState(env, S) {
  if (env && env.PRINTQ_KV) await env.PRINTQ_KV.put('state', JSON.stringify(S));
  else memState = S;
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const tgt = (sh, o) => sh.mode === 'mfp' ? 'mfp' : o.color === 'color' ? 'color' : 'bw';
const getShop = (S, id) => (id && S.shops[id]) || Object.values(S.shops)[0];

function shopQrUrl(S, sh, reqUrl) {
  if (sh.publicUrl && sh.publicUrl.trim()) return sh.publicUrl.trim().replace(/\/+$/, '');
  const base = (S.platform.publicBaseUrl || '').trim().replace(/\/+$/, '') || reqUrl.origin;
  return `${base}/${encodeURIComponent(sh.id)}`;
}

function countRange(r, total) {
  if (!r || !r.trim()) return total; const s = new Set();
  for (const part of r.split(',')) { const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/); if (!m) return null; const a = +m[1], b = m[2] ? +m[2] : a; if (a < 1 || b < a) return null; for (let i = a; i <= Math.min(b, total); i++) s.add(i); }
  return s.size || null;
}

function cost(sh, p, o) {
  const base = o.color === 'color' ? (o.sides === 'double' ? sh.prices.colorDouble : sh.prices.colorSingle) : (o.sides === 'double' ? sh.prices.bwDouble : sh.prices.bwSingle);
  const mul = { A4: sh.prices.A4, A3: sh.prices.A3, Legal: sh.prices.Legal }[o.paper] || 1;
  return Math.round(p * base * mul * 100) / 100;
}

function shopSummary(S, sh, reqUrl) {
  const valid = sh.orders.filter(o => o.status !== 'cancelled');
  return {
    id: sh.id, name: sh.name, addr: sh.addr, ownerName: sh.ownerName, phone: sh.phone,
    active: sh.active, suspendReason: sh.suspendReason || '',
    loginUser: sh.loginUser, loginPass: sh.loginPass,
    plan: sh.plan || 'Pro', maxDailyOrders: sh.maxDailyOrders || 0, commissionPct: sh.commissionPct || 0,
    publicUrl: sh.publicUrl || '', url: shopQrUrl(S, sh, reqUrl), open: sh.q.open, upiConfigured: !!sh.upiId,
    stats: sh.stats, todayOrders: valid.length,
    todayCompleted: valid.filter(o => o.status === 'completed').length,
    todayPages: valid.reduce((a, o) => a + (o.pages || 0), 0),
    todayRevenue: valid.reduce((a, o) => a + (o.cost || 0), 0),
    todayCollected: valid.filter(o => o.paid).reduce((a, o) => a + (o.cost || 0), 0)
  };
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url), p = u.pathname;
    if (!p.startsWith('/api/')) {
      if (env && env.ASSETS) {
        if (p === '/qrcode.js') return env.ASSETS.fetch(request);
        return env.ASSETS.fetch(new Request(new URL('/index.html', u.origin), request));
      }
      return new Response('Static assets binding missing', { status: 404 });
    }

    const S = await loadState(env);
    const tok = request.headers.get('x-auth-token');
    const auth = tok && S.sessions[tok];
    const sh = getShop(S, u.searchParams.get('shop'));
    const canShopAdmin = !!(auth && ((auth.role === 'shop' && auth.shopId === sh.id) || auth.role === 'super'));
    const canSuperAdmin = !!(auth && auth.role === 'super');

    try {
      if (p === '/api/auth/login' && request.method === 'POST') {
        const b = await request.json();
        if (b.role === 'super') {
          if (b.user === S.platform.superUser && b.pass === S.platform.superPass) {
            const t = crypto.randomUUID(); S.sessions[t] = { role: 'super' }; await saveState(env, S);
            return json({ token: t, role: 'super' });
          }
          return json({ error: 'Invalid Super Admin credentials' }, 401);
        }
        const match = Object.values(S.shops).find(x => x.loginUser === b.user && x.loginPass === b.pass);
        if (!match) return json({ error: 'Invalid shop username or password' }, 401);
        if (!match.active || S.platform.maintenanceMode) return json({ error: match.suspendReason || 'Shop disabled by Super Admin' }, 403);
        const t = crypto.randomUUID(); S.sessions[t] = { role: 'shop', shopId: match.id }; await saveState(env, S);
        return json({ token: t, role: 'shop', shopId: match.id });
      }

      if (p === '/api/state') {
        const br = await getBridge(env, S, sh.id);
        const brOk = br && (Date.now() - br.at < 25000);
        const o = canShopAdmin ? sh.orders : sh.orders.map(x => ({ token: x.token, status: x.status, paid: x.paid, paymentStatus: x.paymentStatus, cost: x.cost, color: x.color, pages: x.pages, at: x.at }));
        const payload = {
          shopId: sh.id, maintenanceMode: !!S.platform.maintenanceMode, announcement: S.platform.announcement || '',
          shop: { id: sh.id, name: sh.name, addr: sh.addr, phone: sh.phone, active: sh.active, suspendReason: sh.suspendReason || '', publicUrl: sh.publicUrl, url: shopQrUrl(S, sh, u), upiId: sh.upiId || '', upiName: sh.upiName || sh.name, requirePrepay: !!sh.requirePrepay, bridgeConnected: !!brOk, bridgeAt: brOk ? br.at : 0 },
          prices: sh.prices, q: sh.q, retention: sh.retention, mode: sh.mode, diagDay: sh.diagDay, printers: sh.printers,
          orders: o, isShop: canShopAdmin, isSuper: canSuperAdmin, isLocal: false,
          scan: canShopAdmin && brOk ? { running: false, done: true, installed: br.printers || [], network: [], usb: [], at: br.at, viaBridge: true } : undefined
        };
        if (canSuperAdmin) {
          payload.platform = S.platform;
          payload.allShops = Object.values(S.shops).map(x => shopSummary(S, x, u));
        }
        return json(payload);
      }

      if (p === '/api/upload' && request.method === 'POST') {
        const name = decodeURIComponent(request.headers.get('x-filename') || 'file.pdf');
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        const buf = await request.arrayBuffer();
        let pages = 1;
        if (/\.pdf$/i.test(name)) {
          const text = new TextDecoder('latin1').decode(buf);
          const counts = [...text.matchAll(/\/Count\s+(\d+)/g)].map(m => +m[1]);
          pages = counts.length ? Math.max(...counts) : Math.max(1, (text.match(/\/Type\s*\/Page[^s]/g) || []).length);
        }
        const ext = (name.match(/\.[a-z0-9]+$/i) || ['.bin'])[0].toLowerCase();
        const stored = id + ext;
        await putTempFile(env, stored, buf);
        await putUploadMeta(env, id, { id, name, pages, stored, size: buf.byteLength });
        return json({ id, name, pages });
      }

      if (p === '/api/order' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        if (S.platform.maintenanceMode || !target.active) return json({ error: 'Shop is currently disabled' }, 403);
        if (!target.q.open) return json({ error: 'Shop is closed' }, 400);
        if (!String(b.custName || '').trim()) return json({ error: 'Please enter your name before placing an order' }, 400);
        const o0 = {
          copies: Math.max(1, Math.min(99, +b.copies || 1)), color: b.color === 'color' ? 'color' : 'bw',
          paper: ['A4', 'A3', 'Legal'].includes(b.paper) ? b.paper : 'A4', sides: b.sides === 'double' ? 'double' : 'single',
          orient: b.orient === 'landscape' ? 'landscape' : 'portrait', nup: [1, 2, 4].includes(+b.nup) ? +b.nup : 1,
          range: String(b.range || ''), custName: String(b.custName || '').slice(0, 60), note: String(b.note || '').slice(0, 160)
        };
        const files = (await Promise.all((b.files || []).map(f => getUploadMeta(env, S, f.id)))).filter(Boolean);
        if (!files.length) return json({ error: 'No files' }, 400);
        let pages = 0; for (const f of files) { const c = countRange(o0.range, f.pages); if (c === null) return json({ error: 'Bad page range' }, 400); pages += Math.ceil(c / o0.nup); }
        pages *= o0.copies;
        const totalCost = cost(target, pages, o0);
        target.seq++;
        const needsUpi = !!(target.upiId && target.requirePrepay);
        const o = { token: stamp() + String(target.seq).padStart(5, '0'), shopId: target.id, files: files.map(f => ({ name: f.name, pages: f.pages, stored: f.stored })), ...o0, pages, cost: totalCost, status: needsUpi ? 'awaiting_payment' : 'queued', paid: false, paymentStatus: 'unpaid', payMethod: needsUpi ? 'upi' : 'counter', utr: '', at: Date.now(), del: null };
        target.orders.push(o);
        target.stats.totalOrders++; target.stats.totalPages += pages; target.stats.totalRevenue = Math.round((target.stats.totalRevenue + totalCost) * 100) / 100;
        await saveState(env, S);
        return json(o);
      }

      if (p === '/api/pay-submit' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        const o = target.orders.find(x => x.token === b.token);
        if (!o) return json({ error: 'Order not found' }, 404);
        o.paymentStatus = 'submitted'; o.payMethod = 'upi'; o.utr = String(b.utr || '').trim().slice(0, 40);
        if (o.status === 'awaiting_payment') o.status = 'queued';
        await saveState(env, S);
        return json(o);
      }

      if (p === '/api/cancel' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        const o = target.orders.find(x => x.token === b.token);
        if (!o) return json({ error: 'Order not found' }, 404);
        o.status = 'cancelled'; o.del = 'Cancelled & deleted';
        await saveState(env, S);
        return json({});
      }

      if (p.startsWith('/api/bridge/')) {
        const bu = request.headers.get('x-bridge-user'), bp = request.headers.get('x-bridge-pass');
        const bShop = (bu && bp && Object.values(S.shops).find(x => x.loginUser === bu && x.loginPass === bp)) || (auth && auth.role === 'shop' && S.shops[auth.shopId]);
        if (!bShop) return json({ error: 'Invalid bridge credentials' }, 401);
        if (p === '/api/bridge/sync' && request.method === 'POST') {
          const b = await request.json();
          await putBridge(env, bShop.id, { at: Date.now(), printers: Array.isArray(b.printers) ? b.printers : [] });
          return json({ ok: true, shopId: bShop.id });
        }
        if (p === '/api/bridge/poll') {
          const cur = (await getBridge(env, S, bShop.id)) || { at: Date.now(), printers: [] };
          cur.at = Date.now();
          await putBridge(env, bShop.id, cur);
          const jobs = bShop.orders.filter(o => o.status === 'printing' && (!o.bridgePickedAt || Date.now() - o.bridgePickedAt > 60000)).map(o => { o.bridgePickedAt = Date.now(); return { token: o.token, printer: bShop.printers[tgt(bShop, o)].name, copies: o.copies, paper: o.paper, orient: o.orient, color: o.color, sides: o.sides, range: o.range, nup: o.nup || 1, files: o.files }; });
          if (jobs.length) await saveState(env, S);
          return json({ jobs });
        }
        if (p === '/api/bridge/done' && request.method === 'POST') {
          const b = await request.json();
          const o = bShop.orders.find(x => x.token === b.token);
          if (o) {
            o.status = b.ok ? 'completed' : 'failed';
            if (b.ok) {
              o.del = 'Files deleted';
              bShop.stats.completedOrders++;
              for (const f of o.files || []) if (f.stored) await delTempFile(env, f.stored);
            } else o.error = b.error;
            await saveState(env, S);
          }
          return json({ ok: true });
        }
        const bm = p.match(/^\/api\/bridge\/file\/(.+)$/);
        if (bm) {
          const buf = await getTempFile(env, decodeURIComponent(bm[1]));
          if (!buf) return new Response('Deleted', { status: 404 });
          return new Response(buf, { status: 200 });
        }
      }

      if (!canShopAdmin) return json({ error: 'Shop Admin login required' }, 403);
      if (p === '/api/printers') { const br = await getBridge(env, S, sh.id); return json((br?.printers || []).map(x => x.name)); }
      if (p === '/api/admin-open' || p === '/api/scan') return json({});
      if (p === '/api/diag' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        if (b.confirm) target.printers[b.confirm].st = 'passed';
        else (b.keys || ['color', 'bw']).forEach(k => { if (target.printers[k]?.name) target.printers[k].st = 'passed'; });
        await saveState(env, S);
        return json({});
      }
      if (p === '/api/settings' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        Object.assign(target, { name: b.shop.name, addr: b.shop.addr, phone: b.shop.phone || '', publicUrl: b.shop.publicUrl || '', upiId: String(b.shop.upiId || '').trim(), upiName: String(b.shop.upiName || b.shop.name || '').trim(), requirePrepay: !!b.shop.requirePrepay });
        Object.assign(target.prices, b.prices);
        Object.assign(target.q, b.q); target.retention = b.retention; target.mode = b.mode;
        for (const k of ['color', 'bw', 'mfp']) if (b.printers[k]) Object.assign(target.printers[k], b.printers[k]);
        await saveState(env, S);
        return json({});
      }
      if (p === '/api/act' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        const o = target.orders.find(x => x.token === b.token);
        if (!o) return json({}, 404);
        if (b.a === 'confirm_pay_print' || b.a === 'paid') {
          if (b.a === 'confirm_pay_print' && !o.paid) { o.paid = true; o.paymentStatus = 'paid'; target.stats.collectedRevenue += (o.cost || 0); }
          if (b.a === 'paid') { o.paid = !o.paid; o.paymentStatus = o.paid ? 'paid' : 'unpaid'; target.stats.collectedRevenue = Math.max(0, target.stats.collectedRevenue + (o.paid ? o.cost : -o.cost)); }
        }
        if (['confirm_pay_print', 'start', 'resume', 'retry', 'reprint'].includes(b.a)) { o.status = 'printing'; o.error = null; }
        if (b.a === 'pause') o.status = 'paused';
        if (b.a === 'fail') o.status = 'failed';
        if (b.a === 'done') { o.status = 'completed'; o.del = 'Files deleted'; target.stats.completedOrders++; for (const f of o.files || []) if (f.stored) await delTempFile(env, f.stored); }
        if (b.a === 'cancel') { o.status = 'cancelled'; o.del = 'Cancelled'; for (const f of o.files || []) if (f.stored) await delTempFile(env, f.stored); }
        if (b.a === 'delete') { for (const f of o.files || []) if (f.stored) await delTempFile(env, f.stored); target.orders = target.orders.filter(x => x.token !== b.token); }
        await saveState(env, S);
        return json({});
      }

      const fm = p.match(/^\/api\/file\/(.+)$/);
      if (fm) {
        const buf = await getTempFile(env, decodeURIComponent(fm[1]));
        if (!buf) return new Response('Deleted', { status: 404 });
        return new Response(buf, { status: 200 });
      }

      if (p.startsWith('/api/super/')) {
        if (!canSuperAdmin) return json({ error: 'Super Admin access required' }, 403);
        if (p === '/api/super/platform' && request.method === 'POST') {
          Object.assign(S.platform, await request.json()); await saveState(env, S); return json(S.platform);
        }
        if (p === '/api/super/shop/create' && request.method === 'POST') {
          const b = await request.json();
          let id = slugify(b.id || b.name); let i = 2; while (S.shops[id]) id = slugify(b.name) + '-' + i++;
          const c = newShop(id, b.name, b.addr); Object.assign(c, { ownerName: b.ownerName || '', phone: b.phone || '', loginUser: b.loginUser || id, loginPass: b.loginPass || '1234', plan: b.plan || 'Pro', maxDailyOrders: +b.maxDailyOrders || 0, commissionPct: +b.commissionPct || 0 });
          S.shops[id] = c; await saveState(env, S); return json(shopSummary(S, c, u));
        }
        if (p === '/api/super/shop/update' && request.method === 'POST') {
          const b = await request.json(); const t = S.shops[b.id]; if (!t) return json({ error: 'Not found' }, 404);
          Object.assign(t, b); if (b.open !== undefined) t.q.open = !!b.open;
          if (b.resetStats) t.stats = { totalOrders: 0, completedOrders: 0, totalPages: 0, totalRevenue: 0, collectedRevenue: 0 };
          await saveState(env, S); return json(shopSummary(S, t, u));
        }
        if (p === '/api/super/shop/delete' && request.method === 'POST') {
          const b = await request.json(); delete S.shops[b.id]; await saveState(env, S); return json({});
        }
        if (p === '/api/super/toggle-all' && request.method === 'POST') {
          const b = await request.json(); for (const x of Object.values(S.shops)) x.active = !!b.active; await saveState(env, S); return json({});
        }
      }
      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }
  }
};
