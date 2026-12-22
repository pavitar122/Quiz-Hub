import { NextResponse } from "next/server";
import { getUserFromCookies } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Setting, DEFAULT_DAILY_GOAL, DAILY_GOAL_MIN, DAILY_GOAL_MAX } from "@/models/Setting";
import { FOLDER_NAME_MAX, GROUPS } from "@/lib/subject-rules.mjs";
import { COLOR_THEME_IDS, DEFAULT_COLOR_THEME } from "@/lib/themes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DEFAULTS = { dailyGoal: DEFAULT_DAILY_GOAL, colorTheme: DEFAULT_COLOR_THEME };

async function readSettings() {
  const docs = await Setting.find({ key: { $in: ["dailyGoal", "colorTheme"] } }).lean();
  const byKey = Object.fromEntries(docs.map((d) => [d.key, d.value]));
  const goal = Number(byKey.dailyGoal);
  return {
    dailyGoal: Number.isInteger(goal) && goal >= DAILY_GOAL_MIN ? goal : DEFAULT_DAILY_GOAL,
    colorTheme: COLOR_THEME_IDS.includes(byKey.colorTheme) ? byKey.colorTheme : DEFAULT_COLOR_THEME,
  };
}

// Public: every page reads the daily goal and color theme from here.
export async function GET() {
  try {
    await connectDB();
    return NextResponse.json(await readSettings(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET /api/settings failed:", e);
    return NextResponse.json(DEFAULTS);
  }
}

// Admin only: change the daily goal, the color theme and/or the folder names.
// The names are read with the subjects, see namedGroups() in lib/questions.js.
export async function PUT(req) {
  if (getUserFromCookies()?.role !== "admin") {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  let body;
  try { body = await req.json(); } catch { body = {}; }

  const updates = {};
  if (body.dailyGoal !== undefined) {
    const n = Number(body.dailyGoal);
    if (!Number.isInteger(n) || n < DAILY_GOAL_MIN || n > DAILY_GOAL_MAX) {
      return NextResponse.json(
        { error: `Daily goal must be a whole number from ${DAILY_GOAL_MIN} to ${DAILY_GOAL_MAX}.` },
        { status: 400 }
      );
    }
    updates.dailyGoal = n;
  }
  if (body.colorTheme !== undefined) {
    if (!COLOR_THEME_IDS.includes(body.colorTheme)) {
      return NextResponse.json({ error: "Unknown color theme." }, { status: 400 });
    }
    updates.colorTheme = body.colorTheme;
  }
  if (body.folderNames !== undefined) {
    const names = {};
    for (const g of GROUPS) {
      const name = String(body.folderNames?.[g.id] ?? "").trim().replace(/\s+/g, " ");
      if (name.length > FOLDER_NAME_MAX) {
        return NextResponse.json({ error: `A folder name can have at most ${FOLDER_NAME_MAX} letters.` }, { status: 400 });
      }
      if (name && name !== g.label) names[g.id] = name;
    }
    updates.folderNames = names;
  }
  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  try {
    await connectDB();
    await Promise.all(
      Object.entries(updates).map(([key, value]) =>
        Setting.updateOne({ key }, { $set: { value } }, { upsert: true })
      )
    );
    return NextResponse.json(await readSettings());
  } catch (e) {
    console.error("PUT /api/settings failed:", e);
    return NextResponse.json({ error: e.message || "Could not save settings." }, { status: 500 });
  }
}
