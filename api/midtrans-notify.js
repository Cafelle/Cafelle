// POST /api/midtrans-notify  -> kabar pembayaran dari Midtrans; menandai pesanan lunas / batal otomatis
import { makeNotifyHandler } from "./_handlers.js";
import { getDb } from "./_firebase.js";
export default makeNotifyHandler({ getDb, fetchFn: (...a) => fetch(...a), env: process.env });
