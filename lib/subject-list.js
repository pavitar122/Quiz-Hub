// What Home and a folder page share: counting, sorting and describing subjects.

export const catTotal = (cat) => (cat.subcats || []).reduce((s, sc) => s + (sc.count || 0), 0);

const testedChapters = (cat, progress) =>
  cat.subcats.filter((_, i) => progress?.bestScores?.[cat.id]?.[String(i)]).length;
export const donePct = (cat, progress) =>
  (cat.subcats.length ? Math.round((testedChapters(cat, progress) / cat.subcats.length) * 100) : 0);

export function categoryStatus(cat, progress) {
  const tested = testedChapters(cat, progress);
  if (tested === 0) return "new";
  return tested >= cat.subcats.length ? "done" : "progress";
}

export function sortCats(list, sort, progress) {
  const out = list.slice();
  if (sort === "az") out.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === "size") out.sort((a, b) => catTotal(b) - catTotal(a));
  else if (sort === "progress") {
    const done = (c) => testedChapters(c, progress) / (c.subcats.length || 1);
    out.sort((a, b) => done(a) - done(b));
  }
  return out;
}

// A folder with a single subject opens that subject: a list of one is a wasted tap.
export function folderHref(groupId, cats) {
  const inside = cats.filter((c) => c.group === groupId);
  return inside.length === 1 ? `/subject/${inside[0].id}` : `/folder/${groupId}`;
}
