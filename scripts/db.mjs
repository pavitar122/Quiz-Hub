// Looks after the subjects in the database. See "Add a subject from MongoDB
// Compass" in README.md.
//
//   npm run db:check              list the subjects of each category and what is wrong (reads only)
//   npm run db:backup             save all subjects to files in backups/ (reads only)
//   npm run db:setup              show what setting up the collections would do (reads only)
//   npm run db:setup -- --apply   back up, then do it
import { mkdirSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import mongoose from "mongoose";
import { GROUPS, inEveryGroup, nameSubjects, subjectProblems, subjectSchema } from "../lib/subject-rules.mjs";

const { MongoClient, BSON } = mongoose.mongo;
// Before December 2026 all subjects were in this one collection, each with its
// category in the field `group`.
const OLD = "categories";
const PROBLEMS_SHOWN = 10;
const RULES = { validator: { $jsonSchema: subjectSchema }, validationLevel: "moderate", validationAction: "error" };
const plural = (n, word) => `${n.toLocaleString("en-IN")} ${word}${n === 1 ? "" : "s"}`;
const asText = (doc) => BSON.EJSON.stringify(doc, { relaxed: true });

async function readAll(db) {
  const { from, pipeline } = inEveryGroup([]);
  return nameSubjects(await db.collection(from).aggregate(pipeline).toArray());
}

// Subjects of the old collection, and which of them are not in a new one yet.
async function readOld(db, subjects) {
  const old = await db.collection(OLD).find().toArray();
  const copied = new Map(subjects.map((s) => [String(s._id), s]));
  return { old, copied, waiting: old.filter((s) => !copied.has(String(s._id))) };
}

async function check(db) {
  const subjects = await readAll(db);
  for (const g of GROUPS) {
    const mine = subjects.filter((s) => s.group === g.id).sort((a, b) => String(a.title).localeCompare(String(b.title)));
    console.log(`\n${g.label}  (collection ${g.collection})  ${plural(mine.length, "subject")}`);
    for (const s of mine) {
      const chapters = Array.isArray(s.subcats) ? s.subcats : [];
      const questions = chapters.reduce((n, ch) => n + (Array.isArray(ch?.questions) ? ch.questions.length : 0), 0);
      console.log(`  ${s.title}  [${s.id}]  ${plural(chapters.length, "chapter")}, ${plural(questions, "question")}`);
    }
  }
  const wrong = subjects.map((s) => [s, subjectProblems(s)]).filter(([, problems]) => problems.length);
  console.log(wrong.length ? "\nNeeds fixing:" : "\nEverything is fine.");
  for (const [s, problems] of wrong) {
    console.log(`\n  ${s.title}  [${s.id}]`);
    problems.slice(0, PROBLEMS_SHOWN).forEach((p) => console.log(`    - ${p}`));
    if (problems.length > PROBLEMS_SHOWN) console.log(`    and ${problems.length - PROBLEMS_SHOWN} more`);
  }
  const { waiting } = await readOld(db, subjects);
  if (waiting.length) console.log(`\nThe app does not show ${plural(waiting.length, "subject")} in the old collection "${OLD}": ${waiting.map((s) => s.title).join(", ")}.\nTo copy them: npm run db:setup`);
}

// A file per collection, which Compass can put back with Add data > Import.
async function backup(db) {
  const folder = `backups/${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}`;
  mkdirSync(folder, { recursive: true });
  for (const name of [...GROUPS.map((g) => g.collection), OLD]) {
    const docs = await db.collection(name).find({}, { promoteValues: false }).toArray();
    if (!docs.length) continue;
    writeFileSync(`${folder}/${name}.json`, BSON.EJSON.stringify(docs, null, 1, { relaxed: false }));
    console.log(`Backup: ${plural(docs.length, "subject")} of ${name} saved in ${folder}/${name}.json`);
  }
}

async function setup(db, apply) {
  const there = new Map((await db.listCollections().toArray()).map((c) => [c.name, c.options]));
  const { waiting } = await readOld(db, await readAll(db));
  const refused = await db.collection(OLD).find({ $or: [{ $nor: [RULES.validator] }, { group: { $nin: GROUPS.map((g) => g.id) } }] }).project({ _id: 1 }).toArray();
  const no = new Set(refused.map((s) => String(s._id)));
  const ready = waiting.filter((s) => !no.has(String(s._id)));

  for (const g of GROUPS) {
    const todo = !there.has(g.collection) ? "will be made" : isDeepStrictEqual(there.get(g.collection).validator, RULES.validator) ? "is there" : "is there, gets new rules";
    const mine = ready.filter((s) => s.group === g.id);
    console.log(`\n${g.label}: collection ${g.collection} ${apply ? "" : todo}`);
    if (mine.length) console.log(`  ${plural(mine.length, "subject")} to copy: ${mine.map((s) => s.title).join(", ")}`);
  }
  const stuck = waiting.filter((s) => no.has(String(s._id)));
  if (stuck.length) console.log(`\nNot copied until they are fixed in "${OLD}":\n${stuck.map((s) => `  ${s.title}: ${[...(GROUPS.some((g) => g.id === s.group) ? [] : [`"group" is not ${GROUPS.map((g) => g.id).join(", ")}`]), ...subjectProblems(s)].join("; ")}`).join("\n")}`);
  if (!apply) {
    console.log(`\nNothing was changed. To do this: npm run db:setup -- --apply\nThe old collection "${OLD}" stays as it is.`);
    return;
  }

  console.log("");
  await backup(db);
  for (const g of GROUPS) {
    if (!there.has(g.collection)) await db.createCollection(g.collection, RULES);
    else if (!isDeepStrictEqual(there.get(g.collection).validator, RULES.validator)) await db.command({ collMod: g.collection, ...RULES });
    await db.collection(g.collection).createIndex({ id: 1 }, { unique: true });
    const ids = ready.filter((s) => s.group === g.id).map((s) => s._id);
    if (!ids.length) continue;
    // promoteValues: false keeps the exact type of every number.
    const copies = await db.collection(OLD).find({ _id: { $in: ids } }, { projection: { group: 0 }, promoteValues: false }).toArray();
    await db.collection(g.collection).insertMany(copies);
  }

  const { old, copied } = await readOld(db, await readAll(db));
  const same = old.filter((s) => asText(copied.get(String(s._id))) === asText((({ group, ...rest }) => ({ ...rest, group }))(s)));
  console.log(`\nDone. ${same.length} of ${plural(old.length, "old subject")} are in their own category and exactly the same.`);
  const different = old.filter((s) => !same.includes(s) && copied.has(String(s._id)));
  if (different.length) console.log(`Changed since they were copied (the new ones are used): ${different.map((s) => s.title).join(", ")}`);
}

const [command, ...options] = process.argv.slice(2);
if (!["check", "backup", "setup"].includes(command)) {
  console.log("Use: npm run db:check, npm run db:backup or npm run db:setup");
  process.exit(1);
}
if (!process.env.MONGODB_URI) process.loadEnvFile(".env.local");

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
try {
  const db = client.db(process.env.MONGODB_DB_NAME || "quizhub");
  if (command === "check") await check(db);
  if (command === "backup") await backup(db);
  if (command === "setup") await setup(db, options.includes("--apply"));
} catch (e) {
  // Not allowed: a login that only reads and writes can make a collection with
  // rules, but not change the rules of one that is there.
  if (e.code === 13 || e.codeName === "AtlasError") console.error("\nStopped: the database login in .env.local is not allowed to change rules. In MongoDB Atlas, open Database Access, edit that user and add the role dbAdmin, then run this again.");
  else console.error(`\nThat did not work: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
