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
    mode: 'mfp'
  });
  const s2 = newShop('sri-sai-xerox', 'Sri Sai Digital Prints', '100 Feet Rd, Indiranagar');
  Object.assign(s2, {
    ownerName: 'Karthik Reddy', phone: '+91 99001 44556', loginUser: 'saixerox', loginPass: '1234',
    plan: 'Enterprise', maxDailyOrders: 500, commissionPct: 1.5, upiId: 'saixerox@ybl', upiName: 'Sri Sai Digital', requirePrepay: true,
    mode: 'separate'
  });
  const s3 = newShop('campus-copy', 'Campus Copy Hub', 'Near Christ University, Koramangala');
  Object.assign(s3, {
    ownerName: 'Prakash Shetty', phone: '+91 97412 88990', loginUser: 'campus', loginPass: '1234',
    plan: 'Free', maxDailyOrders: 150, commissionPct: 3, upiId: 'campuscopy@paytm', upiName: 'Campus Copy Hub', requirePrepay: false,
    mode: 'separate'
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
    const raw = await env.PRINTQ_KV.get('state_v2', 'json');
    if (raw) return raw;
    const init = initialState();
    await env.PRINTQ_KV.put('state_v2', JSON.stringify(init));
    return init;
  }
  if (!memState) memState = initialState();
  return memState;
}
async function saveState(env, S) {
  if (env && env.PRINTQ_KV) await env.PRINTQ_KV.put('state_v2', JSON.stringify(S));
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
          const testJobs = (bShop.testJobs || []).filter(tj => !tj.pickedAt || Date.now() - tj.pickedAt > 30000).map(tj => { tj.pickedAt = Date.now(); return tj; });
          if (jobs.length || testJobs.length) await saveState(env, S);
          return json({ jobs, testJobs });
        }
        if (p === '/api/bridge/done' && request.method === 'POST') {
          const b = await request.json();
          if (b.testKey) {
            if (bShop.printers[b.testKey]) bShop.printers[b.testKey].st = b.ok ? 'passed' : 'failed';
            bShop.testJobs = (bShop.testJobs || []).filter(tj => tj.key !== b.testKey);
            await saveState(env, S);
            return json({ ok: true });
          }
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
      if (p === '/api/printer-info' && request.method === 'POST') {
        const b = await request.json();
        const br = await getBridge(env, S, sh.id);
        const found = (br?.printers || []).find(x => x.name === b.name);
        return json({ ok: !!(found && found.cap), cap: (found && found.cap) || defaultCap(b.key || 'mfp') });
      }
      if (p === '/api/admin-open' || p === '/api/scan') return json({});
      if (p === '/api/diag' && request.method === 'POST') {
        const b = await request.json();
        const target = getShop(S, b.shopId || u.searchParams.get('shop'));
        if (b.confirm) {
          target.printers[b.confirm].st = 'passed';
        } else {
          const br = await getBridge(env, S, target.id);
          const brOk = br && (Date.now() - br.at < 25000);
          target.diagDay = new Date().toDateString();
          target.testJobs = target.testJobs || [];
          for (const k of (b.keys || ['color', 'bw'])) {
            const pName = target.printers[k]?.name;
            if (!pName || !brOk) {
              if (target.printers[k]) target.printers[k].st = 'failed';
            } else {
              target.printers[k].st = 'testing';
              target.testJobs = target.testJobs.filter(tj => tj.key !== k);
              target.testJobs.push({ key: k, printer: pName, pickedAt: 0 });
            }
          }
        }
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
