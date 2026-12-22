import { loadAllCategories, loadAllCategoriesMeta, getStoredSubject, namedGroups, freeSubjectId, saveCategory, deleteCategory } from "@/lib/questions";
import { forLearners, readSubject, subjectProblems } from "@/lib/subject-rules.mjs";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken, COOKIE_NAME } from "@/lib/auth";

// Keep this route dynamic so admin edits are visible immediately.
export const dynamic = "force-dynamic";
export const revalidate = 0;

function isAdmin() {
  const token = cookies().get(COOKIE_NAME)?.value;
  const payload = token ? verifyToken(token) : null;
  return payload?.role === "admin";
}

const CACHED = { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } };
const NOT_CACHED = { headers: { "Cache-Control": "no-store" } };

export async function GET(req){
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const meta = searchParams.get("meta");
    // ?edit=1 is the admin page's view: unfinished questions are included, or
    // the next save would delete them, and everything that is wrong is listed.
    const edit = searchParams.get("edit") === "1" && isAdmin();

    if(id){
      const doc = await getStoredSubject(id);
      if(!doc) return NextResponse.json({error:"Not found"},{status:404});
      const category = readSubject(doc);
      if(edit) return NextResponse.json({category, problems: subjectProblems(doc)}, NOT_CACHED);
      return NextResponse.json({category: forLearners(category)}, CACHED);
    }

    // Default path (used by the homepage): metadata only — titles,
    // descriptions, and per-subtopic question counts — never the full
    // question/answer bodies. This cuts the homepage payload from several
    // MB to a few KB.
    if(meta !== "0"){
      const [categories, groups] = await Promise.all([loadAllCategoriesMeta(), namedGroups()]);
      if(edit) return NextResponse.json({categories, groups}, NOT_CACHED);
      return NextResponse.json({categories: categories.map(({problems, ...c}) => c), groups}, CACHED);
    }

    // Explicit opt-out (?meta=0) for callers that genuinely need every
    // question body across every category (e.g. admin bulk export).
    const [all, groups] = await Promise.all([loadAllCategories(), namedGroups()]);
    return NextResponse.json({categories: all.map(forLearners), groups}, NOT_CACHED);
  } catch (e) {
    console.error("GET /api/questions failed:", e);
    return NextResponse.json({ error: e.message || "Failed to load questions." }, { status: 500 });
  }
}

// A new subject. It never replaces one that is there: a name already in use gets "-2".
export async function POST(req){
  if (!isAdmin()) return NextResponse.json({ error: "Admin only" }, { status: 403 });
  try {
    const { _id, ...body } = await req.json();
    const id = await freeSubjectId(body.id, body.title);
    const saved = await saveCategory(readSubject({ ...body, id }));
    return NextResponse.json({category: saved});
  } catch (e) {
    return NextResponse.json({error: e.message}, {status: 500});
  }
}

// Saves a whole subject, so one without its chapters would wipe them.
export async function PUT(req){
  if (!isAdmin()) return NextResponse.json({ error: "Admin only" }, { status: 403 });
  try {
    const body = await req.json();
    if (!body?.id || !Array.isArray(body.subcats)) return NextResponse.json({ error: "The subject is incomplete, so nothing was saved." }, { status: 400 });
    const saved = await saveCategory(readSubject(body));
    return NextResponse.json({category: saved});
  } catch (e) {
    return NextResponse.json({error: e.message}, {status: 500});
  }
}

export async function DELETE(req){
  if (!isAdmin()) return NextResponse.json({ error: "Admin only" }, { status: 403 });
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if(!id) return NextResponse.json({error: "ID required"}, {status: 400});
    await deleteCategory(id);
    return NextResponse.json({success: true});
  } catch (e) {
    return NextResponse.json({error: e.message}, {status: 500});
  }
}
