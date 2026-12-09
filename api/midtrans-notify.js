import { makeNotifyHandler } from "./_handlers.js";
import { getDb } from "./_firebase.js";
export default makeNotifyHandler({ getDb, fetchFn: (...a) => fetch(...a), env: process.env });
