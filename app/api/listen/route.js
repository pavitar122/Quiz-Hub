import { NextResponse } from "next/server";
import { getUserFromCookies } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { ListenNote, ListenSession } from "@/models/Listen";
import { SET_TYPES, setOf } from "@/lib/listen-session";

// Saved Listen & Learn sessions: the place, the answers showing and the
// handwriting. See models/Listen.js.

export const dynamic = "force-dynamic";

// The host sends at most 4.5 MB in one answer; the page asks again for the rest.
const PAGE_CHARS = 3_000_000;
const COLORS = ["ink", "blue", "red"];

const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const isText = (s) => typeof s === "string" && s !== "";
const texts = (list) => (Array.isArray(list) ? list.filter(isText) : []);
const count = (n) => Math.max(0, Math.floor(Number(n)) || 0);

// The unique indexes are what keeps a late save out, so they must be there first.
async function connect() {
  await connectDB();
  await Promise.all([ListenSession.init(), ListenNote.init()]);
}

// A write that only happens when this page has not saved something newer. If it
// has, nothing matches, and adding a second document breaks the unique index.
const unlessNewer = (where, { client, seq }, fields) => ({
  updateOne: {
    filter: { ...where, $nor: [{ client, seq: { $gt: seq } }] },
    update: { $set: { ...fields, client, seq, savedAt: new Date() } },
    upsert: true,
  },
});
async function writeAll(Model, operations) {
  if (!operations.length) return;
  try {
    await Model.bulkWrite(operations, { ordered: false });
  } catch (e) {
    const errors = [].concat(e.writeErrors || []);
    if (e.code !== 11000 || errors.some((w) => w.code !== 11000)) throw e;
  }
}

export async function GET(req) {
  const userId = getUserFromCookies()?.id;
  if (!userId) return bad("Not authenticated", 401);
  const params = new URL(req.url).searchParams;
  const where = { userId, catId: params.get("id") || "", set: params.get("set") || "" };
  const after = params.get("after");
  await connect();

  const session = after ? null : await ListenSession.findOne(where).lean();
  if (!after && !session) return NextResponse.json({ session: null });
  const notes = [];
  let size = 0, next = null;
  const found = ListenNote.find({ ...where, "strokes.0": { $exists: true }, ...(after && { q: { $gt: after } }) }).sort({ q: 1 }).select("q strokes -_id").lean().cursor();
  for await (const note of found) {
    notes.push(note);
    size += note.strokes.reduce((n, s) => n + s.p.length + 20, 0);
    if (size > PAGE_CHARS) { next = note.q; break; }
  }
  return NextResponse.json({ session, notes, next });
}

export async function POST(req) {
  const userId = getUserFromCookies()?.id;
  if (!userId) return bad("Not authenticated", 401);
  const body = await req.json();
  const { catId, type, client } = body;
  const seq = Number(body.seq);
  if (!isText(catId) || !SET_TYPES.includes(type)) return bad("Invalid session");
  if (type === "sub" && !Number.isInteger(body.idx)) return bad("Invalid chapter");
  const where = { userId, catId, set: setOf(type, body.idx) };

  if (body.action === "delete") {
    await connect();
    await Promise.all([ListenSession.deleteOne(where), ListenNote.deleteMany(where)]);
    return NextResponse.json({ ok: true });
  }

  if (!isText(client) || !Number.isFinite(seq)) return bad("Invalid save");
  const notes = (Array.isArray(body.notes) ? body.notes : []).filter((n) => isText(n?.q) && Array.isArray(n.strokes));
  const order = texts(body.order);
  await connect();
  // `saved`: this page knows the session is stored. If it is not there, the
  // learner deleted it, maybe on another device, and it must stay deleted.
  if (body.saved && !(await ListenSession.exists(where))) return bad("This session was deleted", 410);
  await writeAll(ListenNote, notes.map(({ q, strokes }) => unlessNewer({ ...where, q }, { client, seq }, {
    strokes: strokes.filter((s) => COLORS.includes(s?.c) && isText(s.p)).map(({ c, p }) => ({ c, p })),
  })));
  await writeAll(ListenSession, [unlessNewer(where, { client, seq }, {
    type,
    ...(type === "sub" && { idx: body.idx }),
    ...(order.length && { order }),
    at: isText(body.at) ? body.at : "",
    pos: count(body.pos),
    total: count(body.total),
    done: !!body.done,
    revealed: texts(body.revealed),
    written: count(body.written),
  })]);
  return NextResponse.json({ ok: true });
}
