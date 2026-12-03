// POST /api/qris  -> membuat QRIS Midtrans untuk satu pesanan CAFELLE
import { makeQrisHandler } from "./_handlers.js";
import { getDb } from "./_firebase.js";
export default makeQrisHandler({ getDb, fetchFn: (...a) => fetch(...a), env: process.env });
