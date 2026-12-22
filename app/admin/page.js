"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import Bar from "@/components/Bar";
import MathText from "@/components/MathText";
import { GROUPS, hasMaths } from "@/lib/subject-rules.mjs";
import { COLOR_THEMES, applyColorTheme } from "@/lib/themes";
import {
  IconSearch, IconMenu, IconDownload, IconPlus, IconArrowRight, IconArrowUp, IconArrowDown,
  IconCheck, IconX, IconEdit, IconCopy, IconTrash, IconChevron,
} from "@/components/Icons";

// How many problems of one subject are listed before "and 12 more".
const PROBLEMS_SHOWN = 6;

const EMPTY_FORM = {
  text: "",
  options: ["", "", "", ""],
  correct: 0,
  expl: "",
};
// Folder names; the ones admins chose replace these when the subjects are loaded.
const GROUP_LABELS = Object.fromEntries(GROUPS.map((g) => [g.id, g.label]));
const GROUP_ORDER = GROUPS.map((g) => g.id);
const PAGE_SIZE = 12;

const answerLetter = (q) => (q.correct < 0 ? "?" : String.fromCharCode(65 + q.correct));

function timeAgo(dateStr) {
  if (!dateStr) return "recently";
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

export default function AdminPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [cats, setCats] = useState([]);
  const [catsLoaded, setCatsLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [editCat, setEditCat] = useState(null);
  const [editProblems, setEditProblems] = useState([]); // what is wrong with editCat, in words
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [dailyGoal, setDailyGoal] = useState(null); // saved value
  const [goalInput, setGoalInput] = useState("");
  const [goalSaving, setGoalSaving] = useState(false);
  const [colorTheme, setColorTheme] = useState(null);
  const [themeSaving, setThemeSaving] = useState(null); // id being saved
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [activeTab, setActiveTab] = useState("content"); // 'content' | 'settings'

  // Top-level admin navigation: an at-a-glance Dashboard, separate from the
  // Subjects workspace (sidebar + editor) below it.
  const [view, setView] = useState("dashboard"); // 'dashboard' | 'subjects' | 'users'
  const [dashStats, setDashStats] = useState(null); // { totalUsers, recentSubjects } | null while loading
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userPage, setUserPage] = useState(1);
  const [userPagination, setUserPagination] = useState({
    page: 1,
    pages: 1,
    total: 0,
  });
  const [sidebarOpen, setSidebarOpen] = useState(false); // mobile/tablet drawer

  // Question list: sort + bulk selection
  const [sortBy, setSortBy] = useState("num"); // 'num' | 'az' | 'za'
  const [selectedQs, setSelectedQs] = useState(() => new Set()); // keys "subIdx-num"

  // Guards a pending navigation (tab switch / subject switch / initial
  // restore) that would discard unsaved Settings-tab edits.
  const [pendingNav, setPendingNav] = useState(null); // () => void

  // Chapter (subtopic) + question browsing state
  const [activeChapterIdx, setActiveChapterIdx] = useState(null); // null = "All chapters"
  const [qSearch, setQSearch] = useState("");
  const [page, setPage] = useState(1);

  // Question modal: { mode:'add'|'edit', subIdx, num? }
  const [qModal, setQModal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [metaForm, setMetaForm] = useState({
    title: "",
    description: "",
    group: "civil1",
  });
  const [savedMetaForm, setSavedMetaForm] = useState({
    title: "",
    description: "",
    group: "civil1",
  });

  const [newSubjectOpen, setNewSubjectOpen] = useState(false);
  const [newSubject, setNewSubject] = useState({
    title: "",
    description: "",
    group: "civil1",
  });

  const [newChapterOpen, setNewChapterOpen] = useState(false);
  const [newChapterName, setNewChapterName] = useState("");
  const [renaming, setRenaming] = useState(null); // { subIdx, value }

  const [importFile, setImportFile] = useState(null);
  const [importGroup, setImportGroup] = useState("civil1");
  const [importPreview, setImportPreview] = useState(null); // { title, subcats, questions } | { error }

  const [msg, setMsg] = useState(null); // { type:'ok'|'err', text }
  const [formErrors, setFormErrors] = useState({}); // field-level highlights for the question modal
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmState, setConfirmState] = useState(null); // { kind, subIdx, num, busy }
  const msgTimer = useRef(null);

  useEffect(() => {
    if (!loading && (!user || user.role !== "admin")) {
      router.push("/");
      return;
    }
    if (user && user.role === "admin") {
      try {
        const savedGroups = JSON.parse(
          localStorage.getItem("qh-admin-collapsed") || "{}",
        );
        setCollapsedGroups(savedGroups);
      } catch {}
      refreshCats();
      refreshDashStats();
      refreshDailyGoal();
    }
  }, [user, loading, router]);

  // Restore the last-viewed subject once the category list has loaded, so
  // reloading the admin panel drops the admin back where they left off.
  useEffect(() => {
    if (!catsLoaded || selectedId || !cats.length) return;
    const lastId = localStorage.getItem("qh-admin-last-subject");
    if (lastId && cats.some((c) => c.id === lastId)) loadCat(lastId);
  }, [catsLoaded, cats]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (view !== "users" || !user || user.role !== "admin") return;
    refreshUsers(1, userSearch);
    // Search is deliberately handled by the explicit effect below so the
    // workspace does not request a page for every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (view !== "users") return;
    const timer = setTimeout(() => refreshUsers(1, userSearch), 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userSearch]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (qModal) {
        requestCloseModal();
        return;
      }
      if (newSubjectOpen) {
        setNewSubjectOpen(false);
        return;
      }
      if (newChapterOpen) {
        setNewChapterOpen(false);
        return;
      }
      if (msg) setMsg(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qModal, form, newSubjectOpen, newChapterOpen, msg]); // eslint-disable-line react-hooks/exhaustive-deps

  // "/" focuses the question search (same convenience as the learner pages).
  const qSearchRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || qModal) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (view === "subjects" && activeTab === "content") {
        e.preventDefault();
        qSearchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, activeTab, qModal]);

  // Lock background scroll while the mobile/tablet subjects drawer is open,
  // and let Escape close it like the other overlays.
  useEffect(() => {
    if (!sidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [sidebarOpen]);

  // Warn before an accidental tab close/refresh drops unsaved Settings edits.
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!isMetaDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }); // intentionally no deps array — always reads the latest dirty flag

  // Cmd/Ctrl+S saves Settings edits in place instead of triggering the
  // browser's "Save Page" dialog.
  useEffect(() => {
    const onKey = (e) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "s" &&
        activeTab === "settings" &&
        isMetaDirty &&
        !busy
      ) {
        e.preventDefault();
        saveSubjectMeta();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // intentionally no deps array — always reads the latest form state

  const flash = (type, text) => {
    setMsg({ type, text });
    if (msgTimer.current) clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(null), 4500);
  };

  // Every mutation goes through this so a failure is always visible instead
  // of silently doing nothing: network errors and non-JSON error pages (e.g.
  // a 500 from a filesystem write that failed) both get turned into a
  // flashed message rather than an uncaught rejection.
  const apiRequest = async (url, options) => {
    let res;
    try {
      res = await fetch(url, { cache: "no-store", ...options });
    } catch {
      flash(
        "err",
        "Couldn't reach the server. Check your connection and try again.",
      );
      return { ok: false, json: null };
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      flash("err", `Server error (${res.status}). The change was not saved.`);
      return { ok: false, json: null };
    }
    return { ok: res.ok, json };
  };

  // The sidebar only needs metadata; full question bodies load when a subject
  // is selected.
  const refreshCats = () =>
    fetch("/api/questions?meta=1&edit=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        (d.groups || []).forEach((g) => { GROUP_LABELS[g.id] = g.label; });
        setCats(d.categories || []);
        setCatsLoaded(true);
      });

  const refreshDashStats = () =>
    fetch("/api/admin/stats", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.error) setDashStats(d);
      })
      .catch(() => {});

  const refreshDailyGoal = () =>
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setDailyGoal(d.dailyGoal);
        setGoalInput(String(d.dailyGoal));
        setColorTheme(d.colorTheme);
      })
      .catch(() => {});

  const saveDailyGoal = async () => {
    const n = Number(goalInput);
    if (!Number.isInteger(n) || n < 1 || n > 5000) {
      flash("err", "Daily goal must be a whole number from 1 to 5000.");
      return;
    }
    setGoalSaving(true);
    const { ok, json } = await apiRequest("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dailyGoal: n }),
    });
    setGoalSaving(false);
    if (ok) {
      setDailyGoal(json.dailyGoal);
      setGoalInput(String(json.dailyGoal));
      flash("ok", `Daily goal set to ${json.dailyGoal} questions.`);
    } else if (json) {
      flash("err", json.error || "Could not save the daily goal.");
    }
  };

  const saveColorTheme = async (id) => {
    if (id === colorTheme || themeSaving) return;
    setThemeSaving(id);
    const { ok, json } = await apiRequest("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ colorTheme: id }),
    });
    setThemeSaving(null);
    if (ok) {
      setColorTheme(json.colorTheme);
      applyColorTheme(json.colorTheme);
      const name = COLOR_THEMES.find((t) => t.id === json.colorTheme)?.name;
      flash("ok", `Color theme set to ${name}. Everyone sees it on their next page load.`);
    } else if (json) {
      flash("err", json.error || "Could not save the color theme.");
    }
  };

  const refreshUsers = async (nextPage = userPage, search = userSearch) => {
    setUsersLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: "20",
      });
      if (search.trim()) params.set("search", search.trim());
      const response = await fetch(`/api/admin/users?${params}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to load users.");
      setUsers(data.users || []);
      setUserPagination(
        data.pagination || { page: nextPage, pages: 1, total: 0 },
      );
      setUserPage(nextPage);
    } catch (error) {
      flash("err", error.message || "Unable to load users.");
    } finally {
      setUsersLoading(false);
    }
  };

  // ?edit=1 also returns unfinished questions and the list of what is wrong.
  const fetchSubject = async (id) => {
    const d = await fetch(`/api/questions?id=${encodeURIComponent(id)}&edit=1`, {
      cache: "no-store",
    }).then((r) => r.json());
    setEditCat(d.category);
    setEditProblems(d.problems || []);
    return d;
  };

  const loadCat = async (id) => {
    setSelectedId(id);
    setActiveTab("content");
    setActiveChapterIdx(null);
    setQSearch("");
    setSortBy("num");
    setSelectedQs(new Set());
    setPage(1);
    setRenaming(null);
    setQModal(null);
    setNewChapterOpen(false);
    setSidebarOpen(false);
    localStorage.setItem("qh-admin-last-subject", id);
    const d = await fetchSubject(id);
    const meta = {
      title: d.category?.title || "",
      description: d.category?.description || "",
      group: d.category?.group || "civil1",
    };
    setMetaForm(meta);
    setSavedMetaForm(meta);
  };

  // like loadCat but keeps chapter/page/search state, for smooth in-place edits
  const loadCatQuiet = (id) => fetchSubject(id);

  const toggleGroup = (g) =>
    setCollapsedGroups((s) => {
      const next = { ...s, [g]: !s[g] };
      try {
        localStorage.setItem("qh-admin-collapsed", JSON.stringify(next));
      } catch {}
      return next;
    });

  // Settings-tab edits are only "unsaved" while that subject's form differs
  // from what's actually on disk — used to warn before it'd be lost.
  const isMetaDirty =
    !!editCat &&
    (metaForm.title !== savedMetaForm.title ||
      metaForm.description !== savedMetaForm.description ||
      metaForm.group !== savedMetaForm.group);

  // Runs `fn` immediately, unless Settings has unsaved edits — in which case
  // it's deferred behind a confirmation so a stray click can't silently
  // discard them.
  const guardedNav = (fn) => {
    if (isMetaDirty) {
      setPendingNav(() => fn);
      return;
    }
    fn();
  };

  const exportSubject = async (cat) => {
    if (!cat) return;
    try {
      const res = await fetch(
        `/api/admin/subjects?action=export&id=${encodeURIComponent(cat.id)}`,
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        flash("err", j.error || "Export failed.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${cat.id}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("ok", `Exported "${cat.title}".`);
    } catch {
      flash("err", "Export failed.");
    }
  };

  const copyId = () => {
    if (!editCat) return;
    navigator.clipboard?.writeText(editCat.id).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // ---------- Question modal ----------
  const initialFormRef = useRef(EMPTY_FORM);
  const isModalDirty =
    !!qModal && JSON.stringify(form) !== JSON.stringify(initialFormRef.current);

  const openAddModal = () => {
    if (!editCat.subcats.length) {
      flash("err", "Add a chapter first.");
      return;
    }
    const subIdx = activeChapterIdx !== null ? activeChapterIdx : 0;
    setForm(EMPTY_FORM);
    setFormErrors({});
    initialFormRef.current = EMPTY_FORM;
    setQModal({ mode: "add", subIdx });
  };
  // A question added by hand can have too few options to show in the form.
  const toForm = (q) => ({
    text: q.text,
    options: q.options.length >= 2 ? q.options.slice() : [...q.options, "", "", "", ""].slice(0, 4),
    correct: Math.max(0, q.correct),
    expl: q.expl,
  });
  const openEditModal = (subIdx, q) => {
    const snapshot = toForm(q);
    setForm(snapshot);
    setFormErrors({});
    initialFormRef.current = snapshot;
    setQModal({ mode: "edit", subIdx, num: q.num });
  };
  const openDuplicateModal = (subIdx, q) => {
    const snapshot = toForm(q);
    setForm(snapshot);
    setFormErrors({});
    // Deliberately does not match `form`'s initial snapshot: a duplicate is
    // pre-filled but still counts as new, unsaved content the admin should
    // be warned about if they try to close without saving.
    initialFormRef.current = EMPTY_FORM;
    setQModal({ mode: "add", subIdx });
    flash("ok", "Duplicated into a new question — edit it, then save.");
  };
  const closeModal = () => {
    setQModal(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
  };
  // Routes every close attempt (X button, Cancel, overlay click, Escape)
  // through here so unsaved edits can't be lost with one stray click.
  const requestCloseModal = () => {
    if (isModalDirty) {
      setConfirmState({ kind: "discardQuestion" });
      return;
    }
    closeModal();
  };

  // Applies a local patch to editCat immediately (the server round-trip for a
  // single question is small); loadCatQuiet() below re-syncs authoritative state.
  const patchEditCat = (fn) =>
    setEditCat((cat) => {
      if (!cat) return cat;
      const next = {
        ...cat,
        subcats: cat.subcats.map((sc) => ({
          ...sc,
          questions: [...sc.questions],
        })),
      };
      fn(next);
      return next;
    });
  const reindexLocal = (sc) =>
    sc.questions.forEach((q, i) => {
      q.num = i + 1;
    });

  const submitForm = async (saveAndNew = false) => {
    if (!qModal) return;
    const payload = { ...form, correct: parseInt(form.correct) || 0 };
    const errors = {};
    if (!payload.text.trim()) errors.text = true;
    payload.options.forEach((o, i) => {
      if (!o.trim()) errors[`opt${i}`] = true;
    });
    if (!payload.expl.trim()) errors.expl = true;
    if (Object.keys(errors).length) {
      setFormErrors(errors);
      flash(
        "err",
        "Fill in the question, every option, and an explanation.",
      );
      return;
    }
    const nonEmptyOptions = payload.options.map((o) => o.trim().toLowerCase());
    if (new Set(nonEmptyOptions).size !== nonEmptyOptions.length) {
      flash(
        "err",
        "Two options are identical — check the options before saving.",
      );
      return;
    }
    setFormErrors({});
    setBusy(true);
    // Targeted endpoint: only this question is sent and mutated server-side,
    // instead of re-sending the whole subject document.
    const { ok, json: j } = await apiRequest("/api/questions/question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: qModal.mode === "edit" ? "update" : "add",
        catId: editCat.id,
        subIdx: qModal.subIdx,
        num: qModal.mode === "edit" ? qModal.num : undefined,
        question: payload,
      }),
    });
    setBusy(false);
    if (!ok) {
      if (j) flash("err", j.error || "Something went wrong.");
      return;
    }

    patchEditCat((next) => {
      const sc = next.subcats[qModal.subIdx];
      if (qModal.mode === "edit") {
        const idx = sc.questions.findIndex((q) => q.num === qModal.num);
        if (idx !== -1) sc.questions[idx] = { ...payload, num: qModal.num };
      } else {
        sc.questions.push({ ...payload, num: Math.max(0, ...sc.questions.map((q) => q.num)) + 1 });
      }
    });

    if (qModal.mode === "edit") {
      flash("ok", "Question updated — saved to MongoDB.");
      closeModal();
    } else if (saveAndNew) {
      initialFormRef.current = EMPTY_FORM;
      setForm(EMPTY_FORM);
      setFormErrors({});
      flash("ok", "Question added — the form is ready for the next one.");
    } else {
      flash("ok", "Question added — saved to MongoDB.");
      closeModal();
    }
    loadCatQuiet(editCat.id);
    refreshCats();
    refreshDashStats();
  };

  const deleteFromModal = () => {
    if (!qModal || qModal.mode !== "edit") return;
    setConfirmState({
      kind: "question",
      subIdx: qModal.subIdx,
      num: qModal.num,
      fromModal: true,
    });
  };

  const requestDeleteQuestion = (subIdx, num) =>
    setConfirmState({ kind: "question", subIdx, num });
  const requestDeleteSubtopic = (subIdx) =>
    setConfirmState({ kind: "subtopic", subIdx });
  const requestDeleteSubject = () => setConfirmState({ kind: "subject" });

  // Quick answer cycling from the question table: click the answer letter to
  // rotate the correct option without opening the editor.
  const cycleAnswer = async (subIdx, num) => {
    if (!editCat) return;
    const q = editCat.subcats[subIdx]?.questions.find((qq) => qq.num === num);
    if (!q) return;
    const next = (q.correct + 1) % (q.options.length || 1);
    patchEditCat((nxt) => {
      const qq = nxt.subcats[subIdx].questions.find((x) => x.num === num);
      if (qq) qq.correct = next;
    });
    const { ok, json: j } = await apiRequest("/api/questions/question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "setAnswer",
        catId: editCat.id,
        subIdx,
        num,
        correct: next,
      }),
    });
    if (!ok) {
      flash("err", j?.error || "Could not change the answer.");
      loadCatQuiet(editCat.id); // roll back to authoritative state
      return;
    }
    flash("ok", `Correct answer set to ${String.fromCharCode(65 + next)}.`);
  };

  const runConfirm = async () => {
    if (!confirmState) return;
    if (confirmState.kind === "discardQuestion") {
      closeModal();
      setConfirmState(null);
      return;
    }
    setConfirmState((s) => ({ ...s, busy: true }));
    if (confirmState.kind === "bulk") {
      const targets = [...selectedQs].map((k) => {
        const [subIdx, num] = k.split("-").map(Number);
        return { subIdx, num };
      });
      const { ok, json: j } = await apiRequest("/api/questions/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulkDelete",
          catId: editCat.id,
          targets,
        }),
      });
      if (!ok) {
        if (j) flash("err", j.error || "Bulk delete failed.");
        setConfirmState(null);
        return;
      }
      flash(
        "ok",
        `Deleted ${selectedQs.size} question${selectedQs.size === 1 ? "" : "s"}.`,
      );
      clearSelection();
      await loadCatQuiet(editCat.id);
      refreshCats();
      refreshDashStats();
    } else if (confirmState.kind === "question") {
      // Targeted delete: the server splices the question and renumbers the chapter.
      const { ok, json: j } = await apiRequest("/api/questions/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          catId: editCat.id,
          subIdx: confirmState.subIdx,
          num: confirmState.num,
        }),
      });
      if (!ok) {
        if (j) flash("err", j.error || "Delete failed.");
        setConfirmState(null);
        return;
      }
      flash("ok", "Question deleted.");
      patchEditCat((next) => {
        const sc = next.subcats[confirmState.subIdx];
        if (!sc) return;
        const idx = sc.questions.findIndex((q) => q.num === confirmState.num);
        if (idx !== -1) sc.questions.splice(idx, 1);
        reindexLocal(sc);
      });
      if (confirmState.fromModal) closeModal();
      await loadCatQuiet(editCat.id);
      refreshCats();
      refreshDashStats();
    } else if (confirmState.kind === "subtopic") {
      // MongoDB Migration: Remove the subcategory from the document
      const updatedCat = { ...editCat };
      updatedCat.subcats.splice(confirmState.subIdx, 1);

      const { ok, json: j } = await apiRequest("/api/questions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedCat),
      });
      if (!ok) {
        if (j) flash("err", j.error || "Delete failed.");
        setConfirmState(null);
        return;
      }
      flash("ok", "Chapter deleted.");
      setActiveChapterIdx(null);
      setPage(1);
      await loadCatQuiet(editCat.id);
      refreshCats();
      refreshDashStats();
    } else if (confirmState.kind === "subject") {
      const { ok, json: j } = await apiRequest(
        `/api/questions?id=${encodeURIComponent(editCat.id)}`,
        { method: "DELETE" },
      );
      if (!ok) {
        if (j) flash("err", j.error || "Delete failed.");
        setConfirmState(null);
        return;
      }
      flash("ok", "Subject deleted.");
      setSelectedId(null);
      setEditCat(null);
      refreshCats();
      refreshDashStats();
    }
    setConfirmState(null);
  };

  const saveSubjectMeta = async () => {
    if (!metaForm.title.trim()) {
      flash("err", "Subject title can't be empty.");
      return;
    }
    setBusy(true);
    const updatedCat = {
      ...editCat,
      title: metaForm.title,
      description: metaForm.description,
      group: metaForm.group,
    };
    const { ok, json: j } = await apiRequest("/api/questions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatedCat),
    });
    setBusy(false);
    if (!ok) {
      if (j) flash("err", j.error || "Update failed.");
      return;
    }
    flash("ok", "Subject details saved.");
    loadCat(editCat.id);
    refreshCats();
    refreshDashStats();
  };

  // Discards the in-progress Settings edit and completes whatever tab/subject
  // switch was waiting on it.
  const discardMetaAndNav = () => {
    setMetaForm(savedMetaForm);
    const fn = pendingNav;
    setPendingNav(null);
    fn && fn();
  };
  const cancelPendingNav = () => setPendingNav(null);

  const handleCreateSubject = async () => {
    if (!newSubject.title.trim()) {
      flash("err", "Give the new subject a title.");
      return;
    }
    setBusy(true);
    const payload = {
      id: newSubject.title
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, ""),
      title: newSubject.title,
      description: newSubject.description,
      group: newSubject.group,
      subcats: [],
    };
    const { ok, json: j } = await apiRequest("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(false);
    if (!ok) {
      if (j) flash("err", j.error || "Could not create subject.");
      return;
    }
    flash("ok", `Created "${j.category.title}".`);
    setNewSubject({ title: "", description: "", group: "civil1" });
    setNewSubjectOpen(false);
    await refreshCats();
    refreshDashStats();
    loadCat(j.category.id);
  };

  const handleAddChapter = async () => {
    if (!newChapterName.trim()) {
      flash("err", "Give the chapter a name.");
      return;
    }
    setBusy(true);
    const updatedCat = { ...editCat };
    updatedCat.subcats.push({ name: newChapterName, questions: [] });
    const { ok, json: j } = await apiRequest("/api/questions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatedCat),
    });
    setBusy(false);
    if (!ok) {
      if (j) flash("err", j.error || "Could not add chapter.");
      return;
    }
    flash("ok", "Chapter added.");
    setNewChapterName("");
    setNewChapterOpen(false);
    await loadCatQuiet(editCat.id);
    setActiveChapterIdx(updatedCat.subcats.length - 1);
    setPage(1);
    refreshCats();
    refreshDashStats();
  };

  const startRename = (subIdx, currentName) =>
    setRenaming({ subIdx, value: currentName });
  const cancelRename = () => setRenaming(null);
  const submitRename = async () => {
    if (!renaming || !renaming.value.trim()) {
      flash("err", "Chapter name can't be empty.");
      return;
    }
    setBusy(true);
    const { ok, json: j } = await apiRequest("/api/admin/subjects", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "renameSubtopic",
        catId: editCat.id,
        subIdx: renaming.subIdx,
        name: renaming.value,
      }),
    });
    setBusy(false);
    if (!ok) {
      if (j) flash("err", j.error || "Rename failed.");
      return;
    }
    flash("ok", "Chapter renamed.");
    setRenaming(null);
    await loadCatQuiet(editCat.id);
    refreshCats();
    refreshDashStats();
  };

  // Shared by the live preview (on file select) and the actual import, so
  // what the admin sees previewed is exactly what gets sent to the server.
  const parseImportText = (text) => {
    let obj;
    try {
      obj = JSON.parse(text);
    } catch {
      try {
        obj = Function("return (" + text + ")")();
      } catch {
        return null;
      }
    }
    if (text.includes("window.QUIZ_CATEGORY")) {
      const m = text.match(/window\.\w+\s*=\s*(\{[\s\S]*\});?/);
      if (m) {
        try {
          obj = JSON.parse(m[1]);
        } catch {
          try {
            obj = eval("(" + m[1] + ")");
          } catch {
            return null;
          }
        }
      }
    }
    return obj;
  };

  const handleFileChosen = async (file) => {
    setImportFile(file || null);
    if (!file) {
      setImportPreview(null);
      return;
    }
    const text = await file.text();
    const obj = parseImportText(text);
    if (!obj || typeof obj !== "object") {
      setImportPreview({ error: "That file isn't valid JSON." });
      return;
    }
    const subcats = Array.isArray(obj.subcats) ? obj.subcats : [];
    if (!subcats.length) {
      setImportPreview({ error: "No chapters/questions found in this file." });
      return;
    }
    const questionCount = subcats.reduce(
      (a, s) => a + (Array.isArray(s.questions) ? s.questions.length : 0),
      0,
    );
    setImportPreview({
      title: obj.title || "(untitled)",
      subcats: subcats.length,
      questions: questionCount,
    });
  };

  const handleImport = async () => {
    if (!importFile) {
      flash("err", "Choose a JSON file to import first.");
      return;
    }
    const text = await importFile.text();
    const obj = parseImportText(text);
    if (!obj) {
      flash("err", "That file isn't valid JSON.");
      return;
    }
    setBusy(true);
    const { ok, json: j } = await apiRequest("/api/admin/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: obj, group: importGroup }),
    });
    setBusy(false);
    if (!ok) {
      if (j) flash("err", j.error || "Import failed.");
      return;
    }
    flash("ok", `Imported "${j.category.title}".`);
    setImportFile(null);
    setImportPreview(null);
    refreshCats();
    refreshDashStats();
  };

  const filteredCats = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return cats;
    return cats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q),
    );
  }, [cats, sidebarSearch]);

  const groupedCats = useMemo(() => {
    const groups = {};
    for (const g of GROUP_ORDER) groups[g] = [];
    filteredCats.forEach((c) => {
      (groups[c.group] ||= []).push(c);
    });
    return groups;
  }, [filteredCats]);

  const totalQuestionsOf = (cat) =>
    cat.subcats.reduce((a, s) => a + (s.questions?.length ?? s.count ?? 0), 0);

  const overview = useMemo(() => {
    const totalSubjects = cats.length;
    const totalSubtopics = cats.reduce((a, c) => a + c.subcats.length, 0);
    const totalQuestions = cats.reduce((a, c) => a + totalQuestionsOf(c), 0);
    const totalGroups = new Set(cats.map((c) => c.group)).size;
    return { totalSubjects, totalSubtopics, totalQuestions, totalGroups };
  }, [cats]);

  // Flattened, filterable, paginated question list for the Content tab.
  // Works across every chapter ("All") or scoped to one — same search box either way.
  const flatQuestions = useMemo(() => {
    if (!editCat) return [];
    let items = [];
    editCat.subcats.forEach((sc, subIdx) => {
      if (activeChapterIdx !== null && subIdx !== activeChapterIdx) return;
      sc.questions.forEach((q) => items.push({ ...q, subIdx }));
    });
    const s = qSearch.trim().toLowerCase();
    if (s)
      items = items.filter(
        (it) => it.text.toLowerCase().includes(s) || String(it.num).includes(s),
      );
    if (sortBy === "az")
      items = [...items].sort((a, b) => a.text.localeCompare(b.text));
    else if (sortBy === "za")
      items = [...items].sort((a, b) => b.text.localeCompare(a.text));
    return items;
  }, [editCat, activeChapterIdx, qSearch, sortBy]);

  useEffect(() => {
    setPage(1);
    setSelectedQs(new Set());
  }, [activeChapterIdx, qSearch, selectedId, sortBy]);

  const totalPages = Math.max(1, Math.ceil(flatQuestions.length / PAGE_SIZE));
  const pageItems = useMemo(() => {
    const p = Math.min(page, totalPages);
    return flatQuestions.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE);
  }, [flatQuestions, page, totalPages]);

  // ---------- Bulk selection (Content tab) ----------
  const qKey = (q) => `${q.subIdx}-${q.num}`;
  const toggleSelectQ = (q) =>
    setSelectedQs((s) => {
      const next = new Set(s);
      const k = qKey(q);
      next.has(k) ? next.delete(k) : next.add(k);
      return next;
    });
  const pageAllSelected =
    pageItems.length > 0 && pageItems.every((q) => selectedQs.has(qKey(q)));
  const toggleSelectPage = () =>
    setSelectedQs((s) => {
      const next = new Set(s);
      if (pageAllSelected) pageItems.forEach((q) => next.delete(qKey(q)));
      else pageItems.forEach((q) => next.add(qKey(q)));
      return next;
    });
  const clearSelection = () => setSelectedQs(new Set());
  const requestBulkDelete = () => {
    if (selectedQs.size) setConfirmState({ kind: "bulk" });
  };

  if (loading)
    return (
      <div className="loading">
        <span className="spinner" /> Loading…
      </div>
    );
  if (!user || user.role !== "admin")
    return <div className="empty">Not authorized.</div>;

  const activeChapter =
    activeChapterIdx !== null && editCat
      ? editCat.subcats[activeChapterIdx]
      : null;
  const modalChapterName =
    qModal && editCat ? editCat.subcats[qModal.subIdx]?.name : "";

  const goToSubjects = (id) => {
    setView("subjects");
    if (id) guardedNav(() => loadCat(id));
  };

  const renameForm = (
    <div className="inline-form">
      <input
        className="field"
        autoFocus
        aria-label="Chapter name"
        value={renaming?.value ?? ""}
        onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") submitRename();
          if (e.key === "Escape") cancelRename();
        }}
      />
      <button className="btn" disabled={busy} onClick={submitRename}>{busy ? <span className="spinner" /> : "Save"}</button>
      <button className="btn ghost" onClick={cancelRename}>Cancel</button>
    </div>
  );

  return (
    <>
      <div className="admin-top">
        <h1>Admin</h1>
        {view !== "users" && (
          <button
            className="btn"
            onClick={() => {
              setView("subjects");
              setNewSubjectOpen(true);
              setSidebarOpen(true);
            }}
          >
            <IconPlus />New subject
          </button>
        )}
      </div>

      <div className="seg admin-nav" role="tablist" aria-label="Admin sections" style={{ "--n": 3, "--at": ["dashboard", "subjects", "users"].indexOf(view) }}>
        {[["dashboard", "Dashboard"], ["subjects", "Subjects"], ["users", "Users"]].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={view === key} className={view === key ? "on" : ""} onClick={() => setView(key)}>{label}</button>
        ))}
      </div>

      {msg && (
        <div className={`notice ${msg.type === "ok" ? "ok" : ""}`} role="status" aria-live="polite">
          <span>{msg.text}</span>
          <button className="icon-btn" onClick={() => setMsg(null)} aria-label="Dismiss"><IconX /></button>
        </div>
      )}

      {view === "dashboard" && (
        <>
          <dl className="stats admin-stats">
            <div><dt>Subjects</dt><dd>{overview.totalSubjects}</dd></div>
            <div><dt>Chapters</dt><dd>{overview.totalSubtopics}</dd></div>
            <div><dt>Questions</dt><dd>{overview.totalQuestions.toLocaleString()}</dd></div>
            {dashStats ? (
              <>
                <div><dt>Users</dt><dd>{dashStats.totalUsers}</dd></div>
                <div><dt>Active · 30 days</dt><dd>{dashStats.activeUsers}</dd></div>
                <div><dt>No activity</dt><dd>{dashStats.inactiveUsers}</dd></div>
              </>
            ) : (
              <div><dt>Apps covered</dt><dd>{overview.totalGroups}</dd></div>
            )}
          </dl>
          {cats.some((c) => c.problems) && (
            <section className="panel">
              <h2>Needs fixing</h2>
              <div>
                {cats.filter((c) => c.problems).map((c) => (
                  <button key={c.id} className="row" onClick={() => goToSubjects(c.id)}>
                    <span className="row-main"><b>{c.title}</b><small>{c.problems.join(" · ")}</small></span>
                    <IconArrowRight />
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="dash">
            <div>
              <section className="panel">
                <div className="head">
                  <h2>Daily goal</h2>
                  {dailyGoal !== null && <span>Now <b>{dailyGoal}</b></span>}
                </div>
                <p className="muted">How many questions every learner should answer correctly in Test mode each day.</p>
                <form className="goal-form" onSubmit={(e) => { e.preventDefault(); saveDailyGoal(); }}>
                  <input
                    className="field"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={5000}
                    step={1}
                    aria-label="Daily goal in questions"
                    value={goalInput}
                    disabled={dailyGoal === null}
                    onChange={(e) => setGoalInput(e.target.value)}
                  />
                  questions a day
                  <button className="btn" type="submit" disabled={goalSaving || dailyGoal === null || String(dailyGoal) === goalInput.trim()}>
                    {goalSaving ? "Saving…" : "Save"}
                  </button>
                </form>
              </section>

              <section className="panel">
                <h2>Color theme</h2>
                <p className="muted">For the whole app and every learner. Light and dark mode both follow it.</p>
                <div className="themes" role="radiogroup" aria-label="Color theme">
                  {COLOR_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={colorTheme === t.id}
                      className={`theme ${colorTheme === t.id ? "on" : ""}`}
                      disabled={colorTheme === null || !!themeSaving}
                      onClick={() => saveColorTheme(t.id)}
                    >
                      <i style={{ background: t.swatch }}>{colorTheme === t.id && <IconCheck size={14} />}</i>
                      {themeSaving === t.id ? "Saving…" : t.name}
                    </button>
                  ))}
                </div>
              </section>

              <section className="panel">
                <div className="head">
                  <h2>Question bank</h2>
                  <span><b>{overview.totalQuestions.toLocaleString()}</b> total</span>
                </div>
                <div className="dist">
                  {GROUP_ORDER.map((g) => {
                    const list = cats.filter((c) => c.group === g);
                    const qs = list.reduce((a, c) => a + totalQuestionsOf(c), 0);
                    return (
                      <div key={g}>
                        <div className="head">
                          <b>{GROUP_LABELS[g] || g}</b>
                          <span>{list.length} subjects · {qs.toLocaleString()} questions</span>
                        </div>
                        <Bar pct={overview.totalQuestions ? Math.round((qs / overview.totalQuestions) * 100) : 0} />
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            <div>
              <section className="panel">
                <h2>Recently updated</h2>
                {!dashStats ? (
                  <div>{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 56 }} />)}</div>
                ) : dashStats.recentSubjects?.length ? (
                  <div>
                    {dashStats.recentSubjects.map((s) => (
                      <button key={s.id} className="row" onClick={() => goToSubjects(s.id)}>
                        <span className="row-main"><b>{s.title}</b><small>{GROUP_LABELS[s.group] || s.group} · updated {timeAgo(s.updatedAt)}</small></span>
                        <IconArrowRight />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No subjects yet. Create one with New subject.</p>
                )}
              </section>

              <section className="panel">
                <h2>Largest subjects</h2>
                <div>
                  {[...cats]
                    .sort((a, b) => totalQuestionsOf(b) - totalQuestionsOf(a))
                    .slice(0, 5)
                    .map((c) => (
                      <button key={c.id} className="row" onClick={() => goToSubjects(c.id)}>
                        <span className="row-main"><b>{c.title}</b><small>{c.subcats.length} chapters · {totalQuestionsOf(c).toLocaleString()} questions</small></span>
                        <IconArrowRight />
                      </button>
                    ))}
                  {cats.length === 0 && <p className="muted">No subjects yet.</p>}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {view === "users" && (
        <section className="panel" aria-label="User management">
          <div className="head">
            <h2>Users</h2>
            <span><b>{userPagination.total}</b> total</span>
          </div>
          <p className="muted">Account access and learning activity. Sign-in data is never shown.</p>
          <div className="tools">
            <label className="search">
              <IconSearch size={20} />
              <input aria-label="Search users" placeholder="Search name or email" value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
            </label>
            <button className="btn secondary" onClick={() => refreshUsers(1, userSearch)} disabled={usersLoading}>
              {usersLoading ? <span className="spinner" /> : "Refresh"}
            </button>
          </div>
          {usersLoading ? (
            <div role="status" aria-label="Loading users">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 56 }} />)}</div>
          ) : users.length === 0 ? (
            <div className="empty">No users match this search.</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th>Answered</th>
                    <th>Accuracy</th>
                    <th>Activity</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id}>
                      <td><b>{item.name}</b><small>{item.email}</small></td>
                      <td><span className={`tag ${item.role === "admin" ? "accent" : ""}`}>{item.role === "admin" ? "Admin" : "Active"}</span></td>
                      <td className="num">{new Date(item.createdAt).toLocaleDateString()}</td>
                      <td className="num">{item.progress?.attempted || 0}</td>
                      <td className="num">{item.progress?.attempted ? `${Math.round((item.progress.correct / item.progress.attempted) * 100)}%` : "—"}</td>
                      <td className="num">{item.progress?.updatedAt ? timeAgo(item.progress.updatedAt) : "No activity"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {userPagination.pages > 1 && (
            <div className="pager">
              <button className="btn secondary" disabled={userPage <= 1 || usersLoading} onClick={() => refreshUsers(userPage - 1, userSearch)}>Previous</button>
              <span>Page {userPage} of {userPagination.pages}</span>
              <button className="btn secondary" disabled={userPage >= userPagination.pages || usersLoading} onClick={() => refreshUsers(userPage + 1, userSearch)}>Next</button>
            </div>
          )}
        </section>
      )}

      {view === "subjects" && (
        <div className="admin-shell">
          {sidebarOpen && <div className="side-shade" onClick={() => setSidebarOpen(false)} />}
          {/* Subject list: a column on wide screens, a drawer on the rest */}
          <aside className={`side ${sidebarOpen ? "open" : ""}`} aria-label="Subjects">
            <div className="head">
              <h2>Subjects <span className="muted">{cats.length}</span></h2>
              <div className="btn-row">
                <button className="btn ghost" onClick={() => setNewSubjectOpen((o) => !o)}>{newSubjectOpen ? "Cancel" : <><IconPlus />New</>}</button>
                <button className="icon-btn side-close" onClick={() => setSidebarOpen(false)} aria-label="Close subjects panel"><IconX size={22} /></button>
              </div>
            </div>

            <label className="search" style={{ flex: "none" }}>
              <IconSearch size={20} />
              <input placeholder="Search subjects" aria-label="Search subjects" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
            </label>

            <div className="side-scroll">
              {newSubjectOpen && (
                <div className="form-box">
                  <b>New subject</b>
                  <div>
                    <label className="label" htmlFor="ns-title">Title</label>
                    <input id="ns-title" className="field" placeholder="e.g. Soil Mechanics" value={newSubject.title} onChange={(e) => setNewSubject({ ...newSubject, title: e.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor="ns-desc">Description</label>
                    <input id="ns-desc" className="field" placeholder="Short description (optional)" value={newSubject.description} onChange={(e) => setNewSubject({ ...newSubject, description: e.target.value })} />
                  </div>
                  <div>
                    <label className="label" htmlFor="ns-group">App / group</label>
                    <GroupSelect id="ns-group" value={newSubject.group} onChange={(group) => setNewSubject({ ...newSubject, group })} />
                  </div>
                  <button className="btn" disabled={busy} onClick={handleCreateSubject}>{busy ? <span className="spinner" /> : "Create subject"}</button>
                </div>
              )}

              {!catsLoaded && [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 48 }} />)}
              {catsLoaded && filteredCats.length === 0 && (
                <p className="muted">
                  {sidebarSearch.trim() ? (
                    <>No subjects match &quot;{sidebarSearch}&quot;. <button className="link-btn" onClick={() => setSidebarSearch("")}>Clear search</button></>
                  ) : "No subjects yet — create one to get started."}
                </p>
              )}
              {GROUP_ORDER.filter((g) => groupedCats[g] && groupedCats[g].length > 0).map((g) => {
                const open = !collapsedGroups[g] || !!sidebarSearch.trim();
                const list = groupedCats[g];
                return (
                  <div key={g}>
                    <button className="side-group" aria-expanded={open} onClick={() => toggleGroup(g)}>
                      <span><IconChevron size={16} />{GROUP_LABELS[g] || g}</span>
                      {list.length}
                    </button>
                    {open && list.map((c) => (
                      <button key={c.id} className={`side-item ${selectedId === c.id ? "on" : ""}`} aria-current={selectedId === c.id || undefined} onClick={() => guardedNav(() => loadCat(c.id))}>
                        <b>{c.title}</b>
                        <small>{c.subcats.length} chapters · {totalQuestionsOf(c)} questions</small>
                      </button>
                    ))}
                  </div>
                );
              })}

              <div className="side-import">
                <b>Import JSON</b>
                <GroupSelect value={importGroup} onChange={setImportGroup} label="Group for the imported subject" />
                <input type="file" accept=".json,.js,.txt" aria-label="File to import" onChange={(e) => handleFileChosen(e.target.files[0])} />
                {importPreview && (importPreview.error ? (
                  <div className="notice" style={{ margin: 0 }}>{importPreview.error}</div>
                ) : (
                  <p className="small-text">
                    <b>{importPreview.title}</b> · {importPreview.subcats} chapter{importPreview.subcats === 1 ? "" : "s"} · {importPreview.questions} question{importPreview.questions === 1 ? "" : "s"}
                  </p>
                ))}
                <button className="btn secondary" disabled={busy || !importFile || importPreview?.error} onClick={handleImport}>
                  {busy ? <span className="spinner" /> : "Import as new subject"}
                </button>
              </div>
            </div>
          </aside>

          <div>
            <button className="btn secondary side-toggle" onClick={() => setSidebarOpen(true)}><IconMenu />{editCat ? "Change subject" : "Choose a subject"}</button>
            {!editCat && (
              <div className="empty">
                <b>Pick a subject to manage</b>
                Select a subject from the list, or create a new one, to start managing its chapters and questions.
              </div>
            )}

            {editCat && (
              <>
                <div className="admin-subject">
                  <h2>{editCat.title}</h2>
                  {editCat.description && <p className="muted">{editCat.description}</p>}
                  <div className="btn-row">
                    <span>{GROUP_LABELS[editCat.group] || editCat.group} · {totalQuestionsOf(editCat)} questions · {editCat.subcats.length} chapters</span>
                    <button className="chip quiet" onClick={copyId}>{copied ? "Copied ✓" : `ID: ${editCat.id}`}</button>
                    <button className="chip" onClick={() => exportSubject(editCat)}><IconDownload />Export JSON</button>
                  </div>
                </div>

                {editProblems.length > 0 && (
                  <section className="panel">
                    <h2>Needs fixing</h2>
                    <p className="muted small-text">The app still works. Questions listed here stay hidden from learners until they are complete.</p>
                    <ul>
                      {editProblems.slice(0, PROBLEMS_SHOWN).map((p) => <li key={p}>{p}</li>)}
                    </ul>
                    {editProblems.length > PROBLEMS_SHOWN && <p className="muted small-text">and {editProblems.length - PROBLEMS_SHOWN} more</p>}
                  </section>
                )}

                <div className="seg" style={{ "--n": 2, "--at": activeTab === "settings" ? 1 : 0 }}>
                  <button className={activeTab === "content" ? "on" : ""} aria-pressed={activeTab === "content"} onClick={() => guardedNav(() => setActiveTab("content"))}>Questions</button>
                  <button className={activeTab === "settings" ? "on" : ""} aria-pressed={activeTab === "settings"} onClick={() => setActiveTab("settings")}>
                    Settings{isMetaDirty && <span className="dot" title="Unsaved changes" />}
                  </button>
                </div>

                {activeTab === "content" && (
                  <section className="panel">
                    <div className="chips">
                      <button className={`chip ${activeChapterIdx === null ? "on" : ""}`} onClick={() => setActiveChapterIdx(null)}>All chapters <small>{totalQuestionsOf(editCat)}</small></button>
                      {editCat.subcats.map((sc, i) => (
                        <button key={i} className={`chip ${activeChapterIdx === i ? "on" : ""}`} onClick={() => setActiveChapterIdx(i)}>{sc.name} <small>{sc.questions.length}</small></button>
                      ))}
                      <button className="chip quiet" onClick={() => setNewChapterOpen((o) => !o)}>{newChapterOpen ? "Cancel" : "+ Add chapter"}</button>
                    </div>

                    {newChapterOpen && (
                      <div className="inline-form">
                        <input
                          className="field"
                          autoFocus
                          placeholder="New chapter name"
                          aria-label="New chapter name"
                          value={newChapterName}
                          onChange={(e) => setNewChapterName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") handleAddChapter(); }}
                        />
                        <button className="btn" disabled={busy} onClick={handleAddChapter}>{busy ? <span className="spinner" /> : "Add"}</button>
                      </div>
                    )}

                    {activeChapter && (
                      <div className="strip">
                        {renaming && renaming.subIdx === activeChapterIdx ? renameForm : (
                          <>
                            <b>{activeChapter.name}</b>
                            <div className="btn-row">
                              <button className="btn ghost" onClick={() => startRename(activeChapterIdx, activeChapter.name)}>Rename</button>
                              <button className="btn ghost" style={{ color: "var(--danger)" }} onClick={() => requestDeleteSubtopic(activeChapterIdx)}>Delete chapter</button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    <div className="tools">
                      <label className="search">
                        <IconSearch size={20} />
                        <input
                          ref={qSearchRef}
                          aria-label="Search questions"
                          placeholder={activeChapter ? "Search in this chapter" : "Search all questions"}
                          value={qSearch}
                          onChange={(e) => setQSearch(e.target.value)}
                        />
                        <kbd>/</kbd>
                      </label>
                      <select className="field" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort questions">
                        <option value="num">Sort: #</option>
                        <option value="az">Sort: A–Z</option>
                        <option value="za">Sort: Z–A</option>
                      </select>
                      <button className="btn" onClick={openAddModal}><IconPlus />Add</button>
                    </div>
                    <p className="muted small-text">Tap a row to edit. Tap the answer letter to change the correct option.</p>

                    {selectedQs.size > 0 && (
                      <div className="strip">
                        <b>{selectedQs.size} selected</b>
                        <div className="btn-row">
                          <button className="btn ghost" onClick={clearSelection}>Clear</button>
                          <button className="btn danger" onClick={requestBulkDelete}>Delete selected</button>
                        </div>
                      </div>
                    )}

                    {editCat.subcats.length === 0 ? (
                      <div className="empty">No chapters yet — add one above to start adding questions.</div>
                    ) : flatQuestions.length === 0 ? (
                      <div className="empty">{qSearch ? `No questions match "${qSearch}".` : "No questions here yet."}</div>
                    ) : (
                      <>
                        <div className="table-wrap">
                          <table className="table">
                            <thead>
                              <tr>
                                <th className="tight"><label className="check"><input type="checkbox" checked={pageAllSelected} onChange={toggleSelectPage} aria-label="Select all on this page" /></label></th>
                                <th>#</th>
                                <th>Question</th>
                                <th>Answer</th>
                                <th className="tight"><span className="sr-only">Actions</span></th>
                              </tr>
                            </thead>
                            <tbody>
                              {pageItems.map((q) => (
                                <tr key={`${q.subIdx}-${q.num}`} className={`pick ${selectedQs.has(qKey(q)) ? "selected" : ""}`} onClick={() => openEditModal(q.subIdx, q)}>
                                  <td className="tight" onClick={(e) => e.stopPropagation()}>
                                    <label className="check"><input type="checkbox" checked={selectedQs.has(qKey(q))} onChange={() => toggleSelectQ(q)} aria-label={`Select question ${q.num}`} /></label>
                                  </td>
                                  <td className="num">{q.num}</td>
                                  <td>
                                    {q.text.slice(0, 130)}{q.text.length > 130 ? "…" : ""}
                                    {activeChapterIdx === null && <small>{editCat.subcats[q.subIdx].name}</small>}
                                  </td>
                                  <td onClick={(e) => e.stopPropagation()}>
                                    <button className="answer-btn" title="Tap to change the correct answer" aria-label={`Correct answer for question ${q.num} is ${answerLetter(q)}. Tap to change`} onClick={() => cycleAnswer(q.subIdx, q.num)}>
                                      {answerLetter(q)}
                                    </button>
                                  </td>
                                  <td className="tight" onClick={(e) => e.stopPropagation()}>
                                    <div className="btn-row">
                                      <button className="icon-btn" title="Edit" aria-label={`Edit question ${q.num}`} onClick={() => openEditModal(q.subIdx, q)}><IconEdit size={20} /></button>
                                      <button className="icon-btn" title="Copy" aria-label={`Copy question ${q.num}`} onClick={() => openDuplicateModal(q.subIdx, q)}><IconCopy size={20} /></button>
                                      <button className="icon-btn" title="Delete" aria-label={`Delete question ${q.num}`} onClick={() => requestDeleteQuestion(q.subIdx, q.num)}><IconTrash size={20} /></button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {totalPages > 1 && (
                          <div className="pager">
                            <button className="btn secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
                            <span>Page {Math.min(page, totalPages)} of {totalPages} · {flatQuestions.length} questions</span>
                            <button className="btn secondary" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</button>
                          </div>
                        )}
                      </>
                    )}
                  </section>
                )}

                {activeTab === "settings" && (
                  <>
                    <section className="panel">
                      <div className="head">
                        <h2>Subject details</h2>
                        {isMetaDirty && <span className="tag accent">Unsaved changes</span>}
                      </div>
                      <div className="form-grid">
                        <div>
                          <label className="label" htmlFor="meta-title">Title</label>
                          <input id="meta-title" className="field" value={metaForm.title} onChange={(e) => setMetaForm({ ...metaForm, title: e.target.value })} />
                        </div>
                        <div>
                          <label className="label" htmlFor="meta-group">App / group</label>
                          <GroupSelect id="meta-group" value={metaForm.group} onChange={(group) => setMetaForm({ ...metaForm, group })} />
                        </div>
                        <div className="wide">
                          <label className="label" htmlFor="meta-desc">Description</label>
                          <input id="meta-desc" className="field" value={metaForm.description} onChange={(e) => setMetaForm({ ...metaForm, description: e.target.value })} />
                        </div>
                      </div>
                      <div className="btn-row">
                        <button className="btn" disabled={busy || !isMetaDirty} onClick={saveSubjectMeta}>{busy ? <span className="spinner" /> : "Save changes"}</button>
                        <button className="btn ghost" disabled={!isMetaDirty} onClick={() => setMetaForm(savedMetaForm)}>Reset</button>
                      </div>
                    </section>

                    <section className="panel">
                      <div className="head"><h2>Chapters</h2><span>{editCat.subcats.length}</span></div>
                      <div>
                        {editCat.subcats.map((sc, sIdx) => (
                          <div key={sIdx} className="row">
                            {renaming && renaming.subIdx === sIdx ? renameForm : (
                              <>
                                <span className="row-main"><b>{sc.name}</b><small>{sc.questions.length} questions</small></span>
                                <button className="btn ghost" onClick={() => startRename(sIdx, sc.name)}>Rename</button>
                                <button className="icon-btn" title="Delete" aria-label={`Delete chapter ${sc.name}`} onClick={() => requestDeleteSubtopic(sIdx)}><IconTrash size={20} /></button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>

                    <section className="panel">
                      <h2>Delete subject</h2>
                      <p className="muted">
                        Permanently deletes &quot;{editCat.title}&quot; and all {totalQuestionsOf(editCat)} of its questions across {editCat.subcats.length} chapters. This can&apos;t be undone.
                      </p>
                      <button className="btn danger" onClick={requestDeleteSubject}>Delete subject</button>
                    </section>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <QuestionModal
        maths={hasMaths(savedMetaForm?.group)}
        open={!!qModal}
        mode={qModal?.mode}
        chapterName={modalChapterName}
        questionNum={qModal?.num}
        form={form}
        setForm={setForm}
        formErrors={formErrors}
        busy={busy}
        onCancel={requestCloseModal}
        onSubmit={submitForm}
        onDelete={qModal?.mode === "edit" ? deleteFromModal : null}
      />

      <ConfirmDialog
        open={!!confirmState}
        title={
          confirmState?.kind === "subject"
            ? "Delete subject?"
            : confirmState?.kind === "subtopic"
              ? "Delete chapter?"
              : confirmState?.kind === "discardQuestion"
                ? "Discard unsaved question?"
                : confirmState?.kind === "bulk"
                  ? `Delete ${selectedQs.size} question${selectedQs.size === 1 ? "" : "s"}?`
                  : "Delete question?"
        }
        message={
          confirmState?.kind === "subject"
            ? `This permanently removes "${editCat?.title}" and every question in it. This can't be undone.`
            : confirmState?.kind === "subtopic"
              ? `This permanently removes the chapter${editCat && confirmState.subIdx != null ? ` and its ${editCat.subcats[confirmState.subIdx]?.questions.length ?? 0} question(s)` : ""}. This can't be undone.`
              : confirmState?.kind === "discardQuestion"
                ? "You've made changes to this question that haven't been saved. Close anyway?"
                : confirmState?.kind === "bulk"
                  ? `This permanently removes the ${selectedQs.size} selected question${selectedQs.size === 1 ? "" : "s"}. This can't be undone.`
                  : "This permanently removes the question. This can't be undone."
        }
        confirmLabel={
          confirmState?.kind === "discardQuestion" ? "Discard" : "Delete"
        }
        danger={confirmState?.kind !== "discardQuestion"}
        busy={!!confirmState?.busy}
        onConfirm={runConfirm}
        onCancel={() => setConfirmState(null)}
      />

      <ConfirmDialog
        open={!!pendingNav}
        title="Discard unsaved changes?"
        message="This subject's details have edits that haven't been saved yet. Leaving now will discard them."
        confirmLabel="Discard & Continue"
        danger={false}
        onConfirm={discardMetaAndNav}
        onCancel={cancelPendingNav}
      />
    </>
  );
}

function QuestionModal({
  open,
  mode,
  chapterName,
  questionNum,
  maths,
  form,
  setForm,
  formErrors = {},
  busy,
  onCancel,
  onSubmit,
  onDelete,
}) {
  const [preview, setPreview] = useState(false);
  const overlayRef = useRef(null);
  useEffect(() => {
    if (!open) {
      setPreview(false);
      return;
    }
    // a fresh overlay starts scrolled to the top, whatever the page scroll was
    if (overlayRef.current) overlayRef.current.scrollTop = 0;
  }, [open]);
  if (!open) return null;

  // Reorder an option (up/down); the correct-answer index follows the swap.
  const moveOption = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= form.options.length) return;
    const options = [...form.options];
    [options[i], options[j]] = [options[j], options[i]];
    let correct = parseInt(form.correct) || 0;
    if (correct === i) correct = j;
    else if (correct === j) correct = i;
    setForm({ ...form, options, correct });
  };

  const onKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      onSubmit(mode === "add" && e.shiftKey);
    }
  };
  return (
    <div className="overlay" ref={overlayRef} onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="qmodal-title" onKeyDown={onKeyDown}>
        <div className="modal-head">
          <div>
            <h2 id="qmodal-title">{mode === "edit" ? "Edit question" : "New question"}</h2>
            <small>{chapterName}{mode === "edit" && questionNum != null ? ` · Question #${questionNum}` : ""}</small>
          </div>
          <div className="btn-row">
            <button type="button" className="btn ghost" aria-pressed={preview} onClick={() => setPreview((p) => !p)} title="Show how students will see this question">{preview ? "Edit" : "Preview"}</button>
            <button className="icon-btn" onClick={onCancel} aria-label="Close"><IconX size={22} /></button>
          </div>
        </div>

        {preview ? (
          <div className="modal-body">
            <p className="question">{form.text ? <MathText text={form.text} maths={maths} /> : "Your question text will appear here…"}</p>
            <div className="options answered">
              {form.options.map((opt, i) => {
                const ok = (parseInt(form.correct) || 0) === i && !!opt.trim();
                return (
                  <div key={i} className={`option ${ok ? "ok" : ""}`}>
                    <b>{ok ? <IconCheck size={22} /> : String.fromCharCode(65 + i)}</b>
                    <span>{opt ? <MathText text={opt} maths={maths} /> : `Option ${String.fromCharCode(65 + i)}`}</span>
                    {ok && <small>Correct</small>}
                  </div>
                );
              })}
            </div>
            <div className="why">
              <h2>Explanation students see</h2>
              <p>{form.expl ? <MathText text={form.expl} maths={maths} /> : "—"}</p>
            </div>
          </div>
        ) : (
          <div className="modal-body">
            <div>
              <label className="label" htmlFor="q-text">Question text</label>
              <textarea id="q-text" className={`field ${formErrors.text ? "bad" : ""}`} rows={4} placeholder="Question text" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
            </div>
            <div>
              <span className="label">Options — select the correct one, use the arrows to reorder</span>
              {form.options.map((_, i) => {
                const letter = String.fromCharCode(65 + i);
                return (
                  <div key={i} className={`edit-option ${parseInt(form.correct) === i ? "on" : ""}`}>
                    <label className="radio" title="Mark as the correct answer">
                      <input type="radio" name="correct" checked={parseInt(form.correct) === i} onChange={() => setForm({ ...form, correct: i })} />
                      {letter}
                    </label>
                    <textarea
                      rows={1}
                      className={`field ${formErrors[`opt${i}`] ? "bad" : ""}`}
                      placeholder={`Option ${letter}`}
                      aria-label={`Option ${letter}`}
                      value={form.options[i]}
                      onChange={(e) => {
                        const o = [...form.options];
                        o[i] = e.target.value;
                        setForm({ ...form, options: o });
                      }}
                    />
                    <button type="button" className="icon-btn" title="Move option up" aria-label={`Move option ${letter} up`} disabled={i === 0} onClick={() => moveOption(i, -1)}><IconArrowUp /></button>
                    <button type="button" className="icon-btn" title="Move option down" aria-label={`Move option ${letter} down`} disabled={i === form.options.length - 1} onClick={() => moveOption(i, 1)}><IconArrowDown /></button>
                  </div>
                );
              })}
            </div>
            <div>
              <label className="label" htmlFor="q-expl">Explanation</label>
              <textarea id="q-expl" className={`field ${formErrors.expl ? "bad" : ""}`} rows={3} placeholder="Why this answer is correct" value={form.expl} onChange={(e) => setForm({ ...form, expl: e.target.value })} />
            </div>
            <div className="kbd-hint">
              Esc to cancel · Ctrl+Enter to save{mode === "add" ? " · Ctrl+Shift+Enter to save and add another" : ""}
            </div>
          </div>
        )}

        <div className="modal-foot">
          {onDelete && <button className="btn danger" onClick={onDelete}>Delete</button>}
          <div style={{ flex: 1 }} />
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
          {mode === "add" && (
            <button className="btn secondary" disabled={busy} onClick={() => onSubmit(true)} title="Save this question and start the next one immediately">Save &amp; new</button>
          )}
          <button className="btn" disabled={busy} onClick={() => onSubmit(false)}>
            {busy ? <span className="spinner" /> : mode === "edit" ? "Save changes" : "Add question"}
          </button>
        </div>
      </div>
    </div>
  );
}

function GroupSelect({ value, onChange, id, label }) {
  return (
    <select id={id} className="field" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {GROUP_ORDER.map((g) => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
    </select>
  );
}
