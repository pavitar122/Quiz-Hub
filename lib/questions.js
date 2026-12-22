import { Subjects } from "@/models/Category";
import { Setting } from "@/models/Setting";
import { connectDB } from "@/lib/db";
import { GROUPS, inEveryGroup, isSubjectId, knownGroup, nameSubjects, outlineSteps, readHead, readOutline, readSubject, slugify } from "@/lib/subject-rules.mjs";

// The folders with the names admins gave them. `original` is the name to go back to.
export async function namedGroups() {
  await connectDB();
  const names = (await Setting.findOne({ key: "folderNames" }).lean())?.value || {};
  return GROUPS.map((g) => ({ ...g, label: names[g.id] || g.label, original: g.label }));
}

// Reads subjects from all folders in one query.
async function findEverywhere(steps) {
  await connectDB();
  return Subjects[GROUPS[0].id].aggregate(inEveryGroup(steps).pipeline);
}

// A subject is found by the id nameSubjects() gives it: its own, or else
// MongoDB's _id, which can be of any type when it was typed in by hand.
async function findStored(id, ...steps) {
  const [own] = nameSubjects(await findEverywhere([{ $match: { id: String(id) } }, ...steps])).filter((doc) => doc.id === id);
  if (own) return own;
  const mongoId = { $convert: { input: "$_id", to: "string", onError: "", onNull: "" } };
  const [doc] = await findEverywhere([{ $match: { $expr: { $eq: [mongoId, String(id)] } } }, ...steps]);
  return doc ? { ...doc, id, typedId: doc.id ?? null } : null;
}
const HEAD = { $project: { id: 1, title: 1 } };

// The document as it is in the database, mistakes included, with its `group`.
export const getStoredSubject = (id) => findStored(id);

export async function getCategoryById(id) {
  const doc = await findStored(id);
  return doc && readSubject(doc);
}

// The category a subject belongs to, or null when there is no such subject.
export const getSubjectGroup = async (id) => (await findStored(id, HEAD))?.group || null;

export const loadAllCategories = async () => nameSubjects(await findEverywhere([])).map(readSubject);

export const loadAllCategoriesMeta = async () => nameSubjects(await findEverywhere(outlineSteps)).map(readOutline);

export async function loadRecentSubjects(limit) {
  const latest = [{ $sort: { updatedAt: -1 } }, { $limit: limit }];
  const docs = await findEverywhere([{ $project: { id: 1, title: 1, updatedAt: 1 } }, ...latest]);
  return nameSubjects(docs).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, limit)
    .map((doc) => ({ ...readHead(doc), updatedAt: doc.updatedAt }));
}

// An id nobody uses yet: "surveying", then "surveying-2", "surveying-3"...
export async function freeSubjectId(wanted, title) {
  const base = isSubjectId(wanted) ? wanted : slugify(wanted || title);
  const taken = new Set((await findEverywhere([HEAD])).map((doc) => doc.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

// Saves a whole subject in the collection of its category. When the category
// was changed, the subject moves: first it is added there, then removed here,
// so it is never in neither.
export async function saveCategory({ _id, group, ...subject }) {
  const stored = await findStored(subject.id, HEAD);
  const to = knownGroup(group);
  const fields = { ...subject };
  if (stored && "typedId" in stored) {
    delete fields.id; // not its own id; only a person can choose one
    if (stored.group !== to) throw new Error('Give this subject its own "id" in MongoDB Compass before you move it.');
  }
  try {
    const saved = await Subjects[to].findOneAndUpdate(stored ? { _id: stored._id } : { id: subject.id }, { $set: fields }, { upsert: true, new: true }).lean();
    if (stored && stored.group !== to) await Subjects[stored.group].deleteOne({ _id: stored._id });
    return { ...saved, id: subject.id, group: to };
  } catch (e) {
    // 121: refused by the rules on the collection (npm run db:setup)
    if (e.code === 121) throw new Error("The database refused this subject because a field is missing or wrong. Nothing was saved.");
    throw e;
  }
}

export async function deleteCategory(id) {
  const stored = await findStored(id, HEAD);
  if (stored) await Subjects[stored.group].deleteOne({ _id: stored._id });
}
