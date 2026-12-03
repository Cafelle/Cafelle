// Logika server pembayaran. Dependensi (database, fetch, env) disuntikkan supaya bisa diuji.
import { ID_RE, apiBase, authHeader, isProd, makeRef, parseRef, signatureOk, outcome, chargeBody, qrUrlOf, parseWib, qtyOf } from "./_midtrans.js";

function cors(res, env) {
  res.setHeader("Access-Control-Allow-Origin", env.ALLOWED_ORIGIN || "https://cafelle.github.io");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}
const bodyOf = (req) => {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (_) { return {}; }
};

// POST /api/qris  { cafeId, orderId }  ->  { qrUrl, expiresAt, sandbox }
export function makeQrisHandler({ getDb, fetchFn, env }) {
  return async function handler(req, res) {
    cors(res, env);
    if (req.method === "OPTIONS") return res.status(204).end();
    if (req.method === "GET") {   // cek pemasangan: hanya ya/tidak, nilai kunci tidak pernah ditampilkan
      const cek = { MIDTRANS_SERVER_KEY: !!env.MIDTRANS_SERVER_KEY, MIDTRANS_SIGNATURE_KEY: !!env.MIDTRANS_SIGNATURE_KEY,
        FIREBASE_SERVICE_ACCOUNT: !!env.FIREBASE_SERVICE_ACCOUNT, ALLOWED_ORIGIN: env.ALLOWED_ORIGIN || "https://cafelle.github.io (bawaan)" };
      return res.status(200).json({ layanan: "CAFELLE pembayaran otomatis", mode: isProd(env) ? "production (uang sungguhan)" : "sandbox (uji coba)",
        siap: cek.MIDTRANS_SERVER_KEY && cek.FIREBASE_SERVICE_ACCOUNT, cek });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "method" });
    if (!env.MIDTRANS_SERVER_KEY) return res.status(500).json({ error: "config", message: "MIDTRANS_SERVER_KEY belum diisi" });
    const { cafeId, orderId } = bodyOf(req);
    if (!ID_RE.test(cafeId || "") || !ID_RE.test(orderId || "")) return res.status(400).json({ error: "id" });

    const db = await getDb();
    const ref = db.doc(`cafes/${cafeId}/orders/${orderId}`);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "order" });
    const o = snap.data();
    if (o.method !== "midtrans") return res.status(400).json({ error: "method" });
    if (o.payment === "berhasil") return res.status(200).json({ paid: true });
    if (o.status !== "baru") return res.status(409).json({ error: "status" });
    if (!Number.isInteger(o.total) || o.total < 1) return res.status(400).json({ error: "total" });

    const now = Date.now();
    if (o.pg && o.pg.qrUrl && o.pg.expiresAt > now + 30000)          // QR lama masih berlaku: pakai lagi
      return res.status(200).json({ qrUrl: o.pg.qrUrl, expiresAt: o.pg.expiresAt, sandbox: !!o.pg.sandbox });

    const n = ((o.pg && o.pg.n) || 0) + 1, mtRef = makeRef(cafeId, orderId, n);
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    let data = {};
    try {
      const r = await fetchFn(`${apiBase(env)}/v2/charge`, {
        method: "POST",
        headers: {
          Accept: "application/json", "Content-Type": "application/json", Authorization: authHeader(env.MIDTRANS_SERVER_KEY),
          // Midtrans mengirim kabar pembayaran ke server ini (tidak perlu diatur di dashboard)
          "X-Override-Notification": `https://${host}/api/midtrans-notify`
        },
        body: JSON.stringify(chargeBody(o, mtRef))
      });
      data = await r.json();
    } catch (_) { return res.status(502).json({ error: "midtrans", message: "Midtrans tidak bisa dihubungi" }); }

    const qrUrl = qrUrlOf(data);
    if (!qrUrl || !["200", "201"].includes(String(data.status_code)))
      return res.status(502).json({ error: "midtrans", message: String(data.status_message || "Gagal membuat QRIS") });

    const pg = { provider: "midtrans", n, ref: mtRef, txId: String(data.transaction_id || ""), qrUrl,
      sandbox: !isProd(env), expiresAt: parseWib(data.expiry_time) || now + 15 * 60000, status: "pending", at: now };
    await ref.update({ pg });
    return res.status(200).json({ qrUrl, expiresAt: pg.expiresAt, sandbox: pg.sandbox });
  };
}

// POST /api/midtrans-notify  (dipanggil Midtrans)
export function makeNotifyHandler({ getDb, fetchFn, env }) {
  return async function handler(req, res) {
    if (req.method !== "POST") return res.status(405).json({ error: "method" });
    const n = bodyOf(req);
    if (!signatureOk(n, [env.MIDTRANS_SIGNATURE_KEY, env.MIDTRANS_SERVER_KEY])) return res.status(403).json({ error: "signature" });
    const ids = parseRef(n.order_id);
    if (!ids) return res.status(200).json({ ignored: "bukan pesanan CAFELLE" });

    // Tanyakan ulang ke Midtrans: status resmi, bukan hanya isi notifikasi
    let st = {};
    try {
      const r = await fetchFn(`${apiBase(env)}/v2/${encodeURIComponent(n.order_id)}/status`,
        { headers: { Accept: "application/json", Authorization: authHeader(env.MIDTRANS_SERVER_KEY) } });
      st = await r.json();
    } catch (_) { return res.status(502).json({ error: "status" }); }
    if (String(st.order_id) !== String(n.order_id)) return res.status(502).json({ error: "status" });
    const result = outcome(st), now = Date.now();

    const db = await getDb();
    await db.runTransaction(async (tx) => {
      const ref = db.doc(`cafes/${ids.cafeId}/orders/${ids.orderId}`);
      const s = await tx.get(ref);
      if (!s.exists) return;
      const o = s.data();
      const current = o.pg && o.pg.ref === n.order_id;
      if (result === "paid") {
        if (Math.round(Number(st.gross_amount)) !== o.total) { tx.update(ref, { "pg.status": "nominal-tidak-cocok", updatedAt: now }); return; }
        if (o.payment === "berhasil") return;
        tx.update(ref, { payment: "berhasil", "pg.status": "paid", "pg.paidAt": now, updatedAt: now });
      } else if (result === "failed") {
        // QRIS lama yang sudah diganti QRIS baru: abaikan
        if (!current || o.payment === "berhasil") return;
        if (o.status !== "baru") { tx.update(ref, { "pg.status": st.transaction_status, updatedAt: now }); return; }
        // Kedaluwarsa / gagal: batalkan pesanan & kembalikan stok
        const q = qtyOf(o), menuIds = Object.keys(q);
        const menuRefs = menuIds.map((id) => db.doc(`cafes/${ids.cafeId}/menu/${id}`));
        const menus = o.stockTaken ? await Promise.all(menuRefs.map((m) => tx.get(m))) : [];
        menus.forEach((m, i) => {
          if (m.exists) tx.update(menuRefs[i], { stock: Math.min(100000, (m.data().stock || 0) + q[menuIds[i]]), updatedAt: now });
        });
        tx.update(ref, { payment: "gagal", status: "dibatalkan", stockTaken: false, "pg.status": st.transaction_status, updatedAt: now });
      } else if (current) {
        tx.update(ref, { "pg.status": st.transaction_status || "pending", updatedAt: now });
      }
    });
    return res.status(200).json({ ok: true, result });
  };
}
