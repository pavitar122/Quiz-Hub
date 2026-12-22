// What a subject document looks like, in one place. The app reads every subject
// through this file, the import and the db scripts check with it, and the rules
// MongoDB itself enforces (subjectSchema) are written here too.
//
// Subjects can be added by hand in MongoDB Compass, so nothing here may trust a
// document: a missing or mistyped field gets a safe value, never an error.

// The folders on Home. Each has its own collection in MongoDB, and a subject
// belongs to the folder whose collection it is in. `group` is added on reading.
// Admins can give a folder another name in the app: see namedGroups().
// `maths`: "a/b" is a fraction here (see fractions.mjs), not a name like TCP/IP.
export const GROUPS = [
  { id: "civil1", collection: "civil_engineering_1", code: "C1", label: "Civil Engineering 1", blurb: "Construction planning, estimating & costing, surveying and core civil subjects.", maths: true },
  { id: "civil2", collection: "civil_engineering_2", code: "C2", label: "Civil Engineering 2", blurb: "Building materials, engineering drawing and allied subjects.", maths: true },
  { id: "nontechnical", collection: "non_technical", code: "NT", label: "Non-Technical", blurb: "Computer awareness, Punjab GK, Rajasthan GK, Punjabi grammar and general sections." },
  { id: "rajasthan_je", collection: "rajasthan_je_pyq", code: "RJ", label: "Rajasthan JE PYQ", blurb: "Technical questions from Rajasthan Junior Engineer (Civil) papers.", maths: true },
];
export const hasMaths = (group) => !!GROUPS.find((g) => g.id === group)?.maths;
export const FOLDER_NAME_MAX = 40;
export const knownGroup = (v) => (GROUPS.some((g) => g.id === v) ? v : GROUPS[0].id);

// One query over all the collections. Returns where to start it and its steps.
export function inEveryGroup(steps) {
  const [first, ...others] = GROUPS.map((g) => ({ coll: g.collection, pipeline: [...steps, { $set: { group: g.id } }] }));
  return { from: first.coll, pipeline: [...first.pipeline, ...others.map((o) => ({ $unionWith: o }))] };
}

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
const MIN_OPTIONS = 2, MAX_OPTIONS = 6;

// ---------- reading single values ----------
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (["string", "number", "boolean"].includes(typeof v) ? String(v) : "");
const blank = (v) => !text(v).trim();
const wholeNumber = (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,9}\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export const isSubjectId = (v) => typeof v === "string" && ID_PATTERN.test(v);
export const slugify = (v) => text(v).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "subject";

// Gives every subject an id of its own. One without a usable id is known by
// MongoDB's own _id, which never changes. So is the newer one of two subjects
// with the same id: MongoDB only refuses that within one collection, and saved
// progress belongs to the subject that was there first. `typedId` keeps what
// was typed.
export function nameSubjects(docs) {
  const mongoId = (doc) => String(doc._id);
  const owner = new Map();
  for (const doc of docs) {
    if (isSubjectId(doc.id) && !(owner.get(doc.id) <= mongoId(doc))) owner.set(doc.id, mongoId(doc));
  }
  return docs.map((doc) => (owner.get(doc.id) === mongoId(doc) ? doc : { ...doc, id: mongoId(doc), typedId: doc.id ?? null }));
}

// ---------- problems, in plain words ----------
// The one definition of a question that can be asked. Null when it is fine.
export function questionProblem(q) {
  if (!isObject(q)) return "is not a question";
  if (blank(q.text)) return 'has no "text"';
  if (!Array.isArray(q.options) || q.options.length < MIN_OPTIONS || q.options.length > MAX_OPTIONS) return `needs a list of ${MIN_OPTIONS} to ${MAX_OPTIONS} "options"`;
  if (q.options.some(blank)) return "has an empty option";
  const correct = wholeNumber(q.correct);
  if (correct === null || correct >= q.options.length) return `needs "correct" as a number from 0 (A) to ${q.options.length - 1} (${String.fromCharCode(64 + q.options.length)})`;
  return null;
}

function headProblems(doc) {
  const out = [];
  const typed = "typedId" in doc ? doc.typedId : doc.id;
  if (!isSubjectId(typed)) out.push('"id" is missing or not allowed: use small letters, numbers and dashes, like soil-mechanics');
  else if ("typedId" in doc) out.push(`"id" ${typed} is already used by another subject: give this one its own`);
  if (blank(doc.title)) out.push('"title" is missing');
  if (!Array.isArray(doc.subcats)) out.push('"subcats" (the list of chapters) is missing');
  return out;
}

// `doc` as nameSubjects() returns it.
export function subjectProblems(doc) {
  const out = headProblems(doc);
  list(doc.subcats).forEach((ch, i) => {
    const where = `Chapter ${i + 1}${blank(ch?.name) ? "" : ` (${text(ch.name)})`}`;
    if (blank(ch?.name)) out.push(`${where}: "name" is missing`);
    if (!Array.isArray(ch?.questions)) out.push(`${where}: "questions" is missing`);
    const seen = new Set();
    list(ch?.questions).forEach((q, j) => {
      const problem = questionProblem(q);
      if (problem) out.push(`${where}, question ${j + 1}: ${problem}`);
      const num = wholeNumber(q?.num);
      if (num !== null && seen.has(num)) out.push(`${where}, question ${j + 1}: "num" ${num} is used twice in this chapter`);
      seen.add(num);
    });
  });
  return out;
}

// ---------- reading a whole subject ----------
export const readHead = (doc) => ({
  id: doc.id,
  title: blank(doc.title) ? "Untitled subject" : text(doc.title),
  description: text(doc.description),
  group: knownGroup(doc.group),
});
const chapterName = (ch, i) => (blank(ch?.name) ? `Chapter ${i + 1}` : text(ch.name));

// Saved progress points at a question by its `num`, so a number that is there
// stays. Missing and repeated ones continue after the highest.
function withNumbers(questions) {
  const used = new Set();
  const kept = questions.map((q) => {
    const num = wholeNumber(q.num);
    if (num === null || used.has(num)) return null;
    used.add(num);
    return num;
  });
  let last = Math.max(0, ...used);
  return questions.map((q, i) => ({ ...q, num: kept[i] ?? ++last }));
}

// Every field the app uses, always of the right type. Nothing is left out, so
// this is also what the admin page edits, saves and exports. Chapters keep
// their place because saved progress points at them by position.
export function readSubject(doc) {
  return {
    ...doc,
    ...readHead(doc),
    subcats: list(doc.subcats).map((ch, i) => ({
      ...(isObject(ch) ? ch : {}),
      name: chapterName(ch, i),
      questions: withNumbers(list(ch?.questions).map((q) => ({
        ...(isObject(q) ? q : {}),
        text: text(q?.text),
        options: (q?.options == null ? [] : [q.options].flat()).map(text),
        correct: wholeNumber(q?.correct) ?? -1, // -1: no answer given
        expl: text(q?.expl),
      }))),
    })),
  };
}

// What a learner gets: the same subject without questions that cannot be asked.
export const forLearners = (subject) => ({
  ...subject,
  subcats: subject.subcats.map((ch) => ({ ...ch, questions: ch.questions.filter((q) => !questionProblem(q)) })),
});

// ---------- outline: names and counts, made by the database ----------
// Counts exactly the questions that questionProblem() accepts.
const dbIsA = (v, ...types) => ({ $in: [{ $type: v }, types] });
const dbText = (v) => ({ $cond: [dbIsA(v, "string", "int", "long", "double", "bool"), { $trim: { input: { $toString: v } } }, ""] });
const dbWholeNumber = (v) => ({ $switch: {
  branches: [
    { case: dbIsA(v, "int", "long", "double"), then: v },
    { case: { $and: [dbIsA(v, "string"), { $regexMatch: { input: dbText(v), regex: "^[0-9]{1,9}$" } }] }, then: { $toInt: dbText(v) } },
  ],
  default: -1,
} });
const dbListOr = (v, otherwise) => ({ $cond: [{ $isArray: v }, v, otherwise] });
const dbUsable = {
  $let: {
    vars: {
      options: { $map: { input: dbListOr("$$q.options", []), as: "o", in: dbText("$$o") } },
      correct: dbWholeNumber("$$q.correct"),
    },
    in: { $and: [
      { $ne: [dbText("$$q.text"), ""] },
      { $gte: [{ $size: "$$options" }, MIN_OPTIONS] }, { $lte: [{ $size: "$$options" }, MAX_OPTIONS] },
      { $not: { $in: ["", "$$options"] } },
      { $gte: ["$$correct", 0] }, { $lt: ["$$correct", { $size: "$$options" }] }, { $eq: ["$$correct", { $floor: "$$correct" }] },
    ] },
  },
};
export const outlineSteps = [{
  $project: {
    id: 1, title: 1, description: 1,
    subcats: { $cond: [{ $isArray: "$subcats" }, {
      $map: { input: "$subcats", as: "ch", in: { $let: {
        vars: { questions: dbListOr("$$ch.questions", []) },
        in: {
          name: "$$ch.name",
          all: { $size: "$$questions" },
          count: { $size: { $filter: { input: "$$questions", as: "q", cond: dbUsable } } },
        },
      } } },
    }, null] },
  },
}];

export function readOutline(doc) {
  const chapters = list(doc.subcats);
  const skipped = chapters.reduce((n, ch) => n + ch.all - ch.count, 0);
  const problems = headProblems(doc);
  if (skipped) problems.push(`${skipped} question${skipped === 1 ? " is" : "s are"} not shown to learners because something is missing`);
  return {
    ...readHead(doc),
    subcats: chapters.map((ch, i) => ({ name: chapterName(ch, i), count: ch.count })),
    ...(problems.length ? { problems } : {}),
  };
}

// ---------- rules for MongoDB ----------
// With these on the collections, Compass refuses a wrong document and shows the
// descriptions below. `npm run db:setup` puts them there.
const filled = (description) => ({ bsonType: ["string", "number"], pattern: "\\S", description });
export const subjectSchema = {
  bsonType: "object",
  title: "Quiz Hub subject",
  required: ["id", "title", "subcats"],
  properties: {
    id: { bsonType: "string", pattern: ID_PATTERN.source, description: "id: a short name nobody else uses. Small letters, numbers and dashes only, like soil-mechanics." },
    title: filled("title: the name shown in the app."),
    description: { bsonType: ["string", "null"], description: "description: one line of text, or leave it out." },
    subcats: {
      bsonType: "array",
      description: "subcats: the list of chapters.",
      items: {
        bsonType: "object",
        required: ["name", "questions"],
        properties: {
          name: filled("name: the name of the chapter."),
          questions: {
            bsonType: "array",
            description: "questions: the list of questions in this chapter.",
            items: {
              bsonType: "object",
              required: ["text", "options", "correct"],
              properties: {
                num: { bsonType: "number", minimum: 0, multipleOf: 1, description: "num: 1, 2, 3 and so on, each number once in a chapter." },
                text: filled("text: the question itself."),
                options: { bsonType: "array", minItems: MIN_OPTIONS, maxItems: MAX_OPTIONS, items: filled("options: none of them empty."), description: `options: ${MIN_OPTIONS} to ${MAX_OPTIONS} answers, normally 4.` },
                correct: { bsonType: "number", minimum: 0, maximum: MAX_OPTIONS - 1, multipleOf: 1, description: "correct: the number of the right option. 0 = A, 1 = B, 2 = C, 3 = D. No quotes." },
                expl: { bsonType: ["string", "null"], description: "expl: the explanation, as text." },
              },
            },
          },
        },
      },
    },
  },
};
