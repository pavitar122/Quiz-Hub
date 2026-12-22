# Civil Engineering Quiz Hub — Next.js Edition

Converted from the original static HTML quiz app to a full-stack **Next.js 14 (App Router)** application with **MongoDB** backend, authentication, cloud progress sync, and an Admin panel. Questions, users, and progress are all stored in MongoDB (see "Add a Subject from MongoDB Compass" below — this replaced the earlier JSON-file-on-disk approach).

UI: Design System v5 "Calm list, on glass" (`app/globals.css`) — plain lists on see-through panels over soft theme colors, light/dark themes, short touch animations, chapters that turn greener with every finished test, and layouts made for a tablet first (portrait and landscape), then phone and laptop. Logo glyph: Lucide "graduation-cap" (ISC) — see `public/brand/CREDITS.md`.

## Stack
- Next.js 14 + React 18 (App Router, client + server components)
- MongoDB + Mongoose
- JWT (httpOnly cookie) + bcryptjs for auth
- A MongoDB collection for each of the four folders (see "Add a Subject from MongoDB Compass")
- Font self-hosted via `next/font` (Plus Jakarta Sans)

## Folder Structure
```
quiz-app/
├── app/
│   ├── layout.js               Root layout + AuthProvider + Navbar
│   ├── page.js                 Home — goal, continue, folders (admins can rename them)
│   ├── globals.css             Design system v5 (tokens, components, responsive)
│   ├── auth/
│   │   ├── login/page.js
│   │   └── signup/page.js
│   ├── folder/[id]/page.js     Subjects of one folder, with search, filter and sort
│   ├── subject/[id]/page.js    Subject overview — full run, random, bookmarks, smart review, subtopics
│   ├── quiz/[id]/page.js       Quiz engine — test & practice modes, bookmarks, explanations, results
│   ├── admin/page.js           Admin panel — CRUD + mass import
│   └── api/
│       ├── auth/signup, login, logout, me
│       ├── questions           GET categories or single category (from MongoDB)
│       ├── progress            GET/POST cloud progress (bookmarks, missCounts, bestScores, stats)
│       └── admin/subjects, admin/import
├── lib/
│   ├── db.js                   Mongoose connect (cached)
│   ├── api-client.js           Browser requests shared by pages (subjects, settings, progress queue)
│   ├── auth.js                 JWT sign/verify + cookie helpers
│   ├── questions.js            Reads and saves subjects in the four collections; folder names
│   ├── subject-list.js         Totals, progress and sorting for lists of subjects
│   └── subject-rules.mjs       The folders; what a correct subject looks like; safe defaults; rules for MongoDB
├── scripts/db.mjs              npm run db:check, db:backup, db:setup
├── models/
│   ├── User.js                 {name,email,passwordHash,role}
│   └── Progress.js             {userId, bestScores, bookmarks, missCounts, mastery, stats, hiddenCategories}
├── components/               Navbar, Logo, Icons, Bar, SplashScreen (intro), AuthShell, dialogs
├── components/FolderNames.js Dialog for renaming the folders (admins)
├── components/ListenMode.js  Listen & Learn entry, loaded only in listen mode
├── hooks/useListenPlayer.js  Listen & Learn engine (cloud TTS or device voice)
├── components/ReelFeed.js    Listen & Learn screen (one question per swipe)
├── components/ScribbleLayer.js  Temporary pen / finger writing on a question
├── context/AuthContext.js
├── .env.example
└── .env.local
```

## Setup & Run

### 1. Install
```bash
npm install
```

### 2. Configure env
Copy `.env.example` to `.env.local` and fill:

```
MONGODB_URI=mongodb://localhost:27017/quizhub
# or Atlas: mongodb+srv://<user>:<pass>@cluster.mongodb.net/quizhub?retryWrites=true&w=majority
JWT_SECRET=your_long_random_secret_at_least_32_chars
NEXT_PUBLIC_APP_URL=http://localhost:3000
ADMIN_EMAILS=admin@example.com,another@admin.com
```

- `ADMIN_EMAILS`: comma-separated list. Signup with a listed email gets `role=admin` immediately. An **existing** account with a listed email is also auto-promoted the next time it logs in (see `app/api/auth/login/route.js`) — so updating `ADMIN_EMAILS` and logging back in is enough; no manual DB edit required.
- To promote an existing user manually instead: `db.users.updateOne({email:"you@example.com"},{$set:{role:"admin"}})` in Mongo shell.

For a new, empty database, run `npm run db:setup -- --apply` once.

### 3. Dev
```bash
npm run dev
# http://localhost:3000
```

### 4. Build / Start
```bash
npm run build
npm start
```

## Add a Subject from MongoDB Compass

Each folder is a **collection**, and each subject is **one document** in it. Where you add a subject decides its folder in the app:

| Collection in Compass | Folder in the app |
|---|---|
| `civil_engineering_1` | Civil Engineering 1 |
| `civil_engineering_2` | Civil Engineering 2 |
| `non_technical` | Non-Technical |
| `rajasthan_je_pyq` | Rajasthan JE PYQ |

An admin can give the folders other names: **Home → Folders → Edit names**. An empty name goes back to the one above. The collections keep their names. A folder with only one subject opens that subject directly.

### Steps

1. Open Compass and connect to your database.
2. On the left, open the database `quizhub`, then the collection of the folder you want.
3. Press **Add data**, then **Insert document**.
4. Delete everything in the box and paste the sample below.
5. Change `id`, `title` and the questions to your own.
6. Press **Insert**.
7. Wait one minute, then refresh the app twice. The subject is in its folder, ready for Test, Practice and Listen.

### Sample subject (copy all of it)

```json
{
  "id": "soil-testing",
  "title": "Soil Testing",
  "description": "Field and laboratory tests on soil.",
  "subcats": [
    {
      "name": "Field Tests",
      "questions": [
        {
          "num": 1,
          "text": "The standard penetration test is done with a",
          "options": ["Split spoon sampler", "Shelby tube", "Core cutter", "Sand bottle"],
          "correct": 0,
          "expl": "The number of blows needed to drive a split spoon sampler 300 mm is the N value."
        },
        {
          "num": 2,
          "text": "The sand replacement method measures the",
          "options": ["Water content", "Liquid limit", "Field density", "Permeability"],
          "correct": 2,
          "expl": "The volume of the hole is found from the sand that fills it, which gives the density in the field."
        }
      ]
    },
    {
      "name": "Laboratory Tests",
      "questions": [
        {
          "num": 1,
          "text": "Casagrande's apparatus is used to find the",
          "options": ["Plastic limit", "Liquid limit", "Shrinkage limit", "Specific gravity"],
          "correct": 1,
          "expl": "The liquid limit is the water content at which the groove closes in 25 blows."
        }
      ]
    }
  ]
}
```

### What each field means

| Field | Needed | What to write |
|---|---|---|
| `id` | yes | A short name no other subject uses, in any of the four collections. Small letters, numbers and dashes: `soil-testing` |
| `title` | yes | The name shown in the app |
| `description` | no | One line shown under the title |
| `subcats` | yes | The chapters. Each has a `name` and its `questions` |
| `num` | no | 1, 2, 3 and so on, each number once in a chapter |
| `text` | yes | The question |
| `options` | yes | The answers, normally 4 (2 to 6 work) |
| `correct` | yes | Which option is right, **counted from 0**: 0 = A, 1 = B, 2 = C, 3 = D. No quotes |
| `expl` | no | The explanation shown after answering |

Do not change the `id` of a subject, the order of its chapters or the `num` of a question once people have used them. Saved progress points at these three. Adding new chapters and questions at the end is always safe.

To move a subject to another folder, open it in **Admin → Subjects → Settings** and choose the other one.

### Fractions

In the Civil Engineering 1, Civil Engineering 2 and Rajasthan JE PYQ folders the app draws a slash in a formula as a real fraction. You type plain text:

| You type | The app shows |
|---|---|
| `wL²/8EI`, `2/3`, `span/250` | a fraction |
| `(a + b)/(c + d)` | a fraction, without the brackets |
| `(1/2)MR²` | ½ and then MR². `1/2MR²` puts MR² under the line |
| `H^(3/2)` | H with the power 3/2. The brackets are needed |
| `stress / strain` | a fraction of words: put spaces around the slash |
| `N/mm²`, `is/are`, `water/cement`, `w/c` | stays as it is |

The rules are in `lib/fractions.mjs`. **Admin → edit a question → Preview** shows the result.

### If something is wrong

Compass refuses a subject with a missing or wrong field and shows a red message. Nothing is saved until it is right.

- **Document failed validation**: press **View error details**. The lines `propertyName` and `description` say which field is wrong and what belongs there. After `missingProperties` you see the names of fields that are not there.
- **Duplicate key**: the `id` is already used in this collection. Give the subject a new one.

If a mistake gets through, the app still works. A question without text, options or a right answer is hidden from learners until it is complete. **Admin → Dashboard → Needs fixing** lists such subjects; open one to see each problem. `npm run db:check` prints the same list and reads only.

### Setting up the collections

This is needed once for every database. It makes the collections with their rules, and copies the subjects of the old collection `categories` into them.

```bash
npm run db:setup               # shows what would happen, changes nothing
npm run db:setup -- --apply    # makes a backup, then does it
```

It can be run again at any time: a subject that was copied before is never overwritten. The old collection stays as it is, and the app no longer reads it. When everything works you can delete it in Compass.

### Backup

`npm run db:backup` saves all subjects in `backups/` (not uploaded to Git), a file for each collection. To bring a subject back, delete the broken document in Compass, then use **Add data → Import JSON or CSV file** with the file of that collection. Subjects that are still there are left alone; Compass lists them as "duplicate key" errors, which is fine here.

## How Questions Are Stored

Subjects live in four MongoDB collections, one for each folder (`models/Category.js`). `lib/questions.js` reads and saves them; `lib/subject-rules.mjs` is the one place that says what a correct subject looks like. The app, the import, the scripts and the database rules all use it. There is no `data/` folder, so the admin page also works on hosts with a read-only disk, such as Vercel.

A new database has no subjects, so Home is empty until you add one in Compass, with **Admin → New subject**, or by importing a JSON file in the admin page. The file has the same shape as the sample above.

### Import Tips
- If the `id` is already used, the import adds `-2`, `-3` and so on. The category is the one you choose in the import form.
- To convert legacy `window.QUIZ_CATEGORY_X = {...};` files: strip the `window.` wrapper and keep the object literal; or export as plain JSON above.
- You can import a file containing `window.QUIZ_CATEGORY_... = {...}` — the importer strips the wrapper automatically.
- After an import the subject is in the admin page at once. Home can show the old list for up to a minute, because browsers keep it that long.

## Auth & Progress (MongoDB)

- **Signup** `POST /api/auth/signup` → creates `User` + empty `Progress`, sets httpOnly `quiz_token` cookie (7d, JWT).
- **Login** `POST /api/auth/login` → verifies bcrypt, sets cookie.
- **Me** `GET /api/auth/me` → reads cookie, returns current user or `null`.
- **Logout** `POST /api/auth/logout` → clears cookie.
- **Progress** `GET /api/progress` → returns cloud progress for logged-in user; `null` if guest (guest can still quiz, but progress not saved).
- **Progress writes** `POST /api/progress` handles:
  - `type: "answer"` — increments `stats`, updates `missCounts` on wrong.
  - `type: "bookmark"` — toggles bookmark.
  - `type: "complete"` — records `bestScores[catId][kind]` and `sessionsCompleted`.
  - `type: "practiceComplete"` — increments sessions.

All progress is per-user, stored in `Progress` collection (one doc per user). UI reads `progress.bestScores`, `progress.bookmarks`, `progress.missCounts`, `progress.stats` to render status chips, filters, and Smart Review queues.

## Admin Panel (`/admin`)

- Guarded: only `role=admin` can access (redirects otherwise). Check `lib/auth.js`.
- **Create Subject**: title, description and category. A title that is already used gets its own id (`surveying-2`), so nothing is replaced.
- **Question CRUD** per selected subject:
  - Add: pick subtopic, fill text/4 options/correct/expl → `POST /api/admin/subjects {action:"addQuestion"}`.
  - Edit: loads question into form, Save Edit → `POST {action:"editQuestion"}`.
  - Delete: `DELETE /api/admin/subjects {catId, subIdx, num}`.
  - Delete Subject: `DELETE /api/admin/subjects?id=<id>` removes the subject from the database.
- **Mass Import JSON**: choose target group, pick `.json`/`.js`/`.txt` file, click Mass Import → `POST /api/admin/import`. The file is checked with the rules above, then saved as a new subject in the chosen category. Example error: `Q3 in "Basics" needs a list of 2 to 6 "options"`.

## Quiz Engine

- `app/quiz/[id]/page.js` builds queues client-side:
  - `type=full` → all questions in order.
  - `type=random` → shuffle, 30 max.
  - `type=sub&idx=N` → subtopic N.
  - `type=bookmarked` / `type=missed` → rebuilt from cloud `progress` (requires login; else empty).
- Test Mode: linear, score, review missed at end.
- Practice Mode: missed questions re-inserted at random later positions until mastered; tracks `mastered`, `attempts`, `retryCounts`.
- Bookmarks toggle via `/api/progress` bookmark endpoint; auth optional (fails silently if not logged in).
- Result page offers Retry / Back to Subject / Home.

## Saved Listen & Learn Sessions (Resume Where You Left Off)

While a logged-in learner uses Listen & Learn, the session saves itself online: the
question on screen, the answers that are showing and the handwriting. It saves about a
second after the last change, and at once when the page is left. Only opening a set
saves nothing.

- **What is kept:** one session for each set of questions (every chapter, full subject,
  random, bookmarked, missed). Shuffled sets keep their order.
- **Where:** `listensessions` has a small document per session, `listennotes` one per
  question with writing, so a save only sends the pages that changed
  (`models/Listen.js`, `/api/listen`, `hooks/useListenSaver.js`).
- **Late saves:** each save carries the open page and a number; an older save of the same
  page never replaces a newer one.
- **No connection:** the screen says "Not saved" and tries again until it works.
- **Where it appears:** "Continue" on Home, the saved sessions on the subject page, and a
  question when the same set is opened again. "Start again" and "Delete" remove the
  writing, after asking.
- **Delete is final:** the session and its handwriting leave the database. A page that is
  still open on another device cannot save it again; it shows "Session deleted".
- **Guests** can listen and write, but nothing is saved.

Practice sessions are not saved, online or on the device. Sessions saved before December
2026 are still in the `checkpoints` field of `progresses`, which the app no longer reads.

## Listen & Learn — Cloud Text-to-Speech (optional but recommended)

The player speaks every question as *Question → Options → Answer → Explanation* with
natural pauses, exactly **two selectable voices** (Indian English — Female / Male),
speed control (0.75×–2×), preview, auto-advance, and a live batch timer showing
elapsed time, estimated total duration, and remaining time for the selected batch.

**Why cloud TTS:** browser SpeechSynthesis voices differ per device/OS, so Android
Chrome and desktop Chrome can never sound the same. Configure a provider to get the
same two neural voices everywhere:

```env
# Azure Speech (preferred) — create a Speech Service resource in the Azure portal
AZURE_TTS_KEY=your_key
AZURE_TTS_REGION=centralindia   # e.g. centralindia / eastus / westeurope
# Female voice: en-IN-NeerjaNeural · Male voice: en-IN-PrabhatNeural

# or Google Cloud Text-to-Speech
GOOGLE_TTS_API_KEY=your_api_key
# Female voice: en-IN-Neural2-C · Male voice: en-IN-Neural2-B
```

- Keys stay server-side; the browser only ever talks to `/api/tts`.
- Audio is cached on disk (`.tts-cache/`, git-ignored) keyed by provider+voice+text,
  plus a small hot in-memory map — repeated playback never re-bills the provider.
- Voice + speed preferences sync with the account (`prefs` on the Progress document);
  guests persist them in `localStorage`.
- **Without a provider** the app falls back to the device speech engine, pinned to the
  best available Indian-English voices, so the feature still works everywhere.

## Errors Fixed from Original App

Checked `js/app.js`, `index.html`, `data/*.js` and `css/styles.css`:

- **Missing category registry entries**: Original `CATEGORY_SOURCE_INFO` listed only 7 ids, but `index.html` loads 21 data files. Fixed by converting all 21 files to JSON and loading them dynamically via `lib/questions.js:65` (`loadAllCategories()` reads all `.json` in data folders) — no manual registry needed; icons/groups mapped centrally.
- **Stale/mismatched varNames & paths**: e.g., `building-construction.js` exported `QUIZ_CATEGORY_BUIC` but `CATEGORY_SOURCE_INFO` expected `QUIZ_CATEGORY_BMCT` at wrong path; `soil-and-foundation.js` `id=geotech2` not `soil-and-foundation`; `rcc.js`, `steel.js`, `fluid_mechanics.js`, etc. missed entirely. Fixed by normalizing all to JSON with correct `id` from file content.
- **Inconsistent id quoting**: Some files used `"id": "building-construction"` (JSON style) vs `id: "cpm"` (JS style). Converter (`vm` sandbox) handles both; new JSON is normalized.
- **RAW_CATEGORIES included 21 categories but CATEGORY_SOURCE_INFO export path broken** for most — "Export Data File" would write wrong `varName`/`path`. Now `saveCategory()` writes JSON directly to disk with correct folder.
- **Hidden subjects / overrides stored only in localStorage** — not portable across devices. Migrated to MongoDB `Progress.hiddenCategories` + server progress (optional guest fallback via localStorage could be re-added if needed).
- **No group validation**: original `validGroupId()` could leave `activeApp` stale after renames. Now groups are fixed in `lib/questions.js` and Home defaults to `civil1`.
- **Potential file-size limit missing for import**: Added 3MB check in original; admin import validates size server-side and shape validation reports exact field errors.
- **Theme persistence**: kept via `localStorage` + `body.dark` toggle in `components/Navbar.js`.
- **Missing `data/` JSON handling**: Created conversion script (was `convert.js`) to generate `.json` alongside legacy `.js`; next build reads only `.json`, old `.js` kept for reference but ignored.

## Legacy Files Kept

- `index.html`, `css/styles.css`, `js/app.js`, `data/*.js` remain in repo for reference / fallback. Next.js ignores them; active app uses `app/` + `data/*.json`.

## Scripts

- `npm run dev` — dev server (requires `MONGODB_URI`); compiles pages as you open them, so it is much slower than the real app
- `npm run build` — production build (will warn if `MONGODB_URI` not set, but build still succeeds for pages that don't need DB at build time)
- `npm start` — production start
- `npm run db:check`, `db:backup`, `db:setup` — look after the subjects in the database (see "Add a Subject from MongoDB Compass")

## Deployment Notes

- Set `MONGODB_URI` to Atlas in production env.
- Set `JWT_SECRET` to a long random value (32+ chars) — same across all instances.
- Subjects, users and progress are all in MongoDB, so no writable disk is needed.
