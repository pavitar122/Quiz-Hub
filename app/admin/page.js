"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import { monogram, toneOf } from "@/lib/badge";
import { COLOR_THEMES, applyColorTheme } from "@/lib/themes";
import {
  IconGrid, IconBook, IconUsers, IconLayers, IconUser, IconChart, IconSearch, IconMenu,
  IconDownload, IconPlus, IconArrowRight, IconSparkle,
} from "@/components/Icons";

const EMPTY_FORM = {
  text: "",
  options: ["", "", "", ""],
  correct: 0,
  expl: "",
};
const GROUP_LABELS = {
  civil1: "Civil 1",
  civil2: "Civil 2",
  nontechnical: "Non-Technical",
};
const GROUP_ORDER = ["civil1", "civil2", "nontechnical"];
const PAGE_SIZE = 12;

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
    fetch("/api/questions?meta=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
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
    const d = await fetch(`/api/questions?id=${id}`, {
      cache: "no-store",
    }).then((r) => r.json());
    setEditCat(d.category);
    const meta = {
      title: d.category?.title || "",
      description: d.category?.description || "",
      group: d.category?.group || "civil1",
    };
    setMetaForm(meta);
    setSavedMetaForm(meta);
  };

  // like loadCat but keeps chapter/page/search state, for smooth in-place edits
  const loadCatQuiet = async (id) => {
    const d = await fetch(`/api/questions?id=${id}`, {
      cache: "no-store",
    }).then((r) => r.json());
    setEditCat(d.category);
  };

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
  const openEditModal = (subIdx, q) => {
    const snapshot = {
      text: q.text,
      options: q.options.slice(),
      correct: q.correct,
      expl: q.expl,
    };
    setForm(snapshot);
    setFormErrors({});
    initialFormRef.current = snapshot;
    setQModal({ mode: "edit", subIdx, num: q.num });
  };
  const openDuplicateModal = (subIdx, q) => {
    const snapshot = {
      text: q.text,
      options: q.options.slice(),
      correct: q.correct,
      expl: q.expl,
    };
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
        "Fill in the question, all four options, and an explanation.",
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
        sc.questions.push({ ...payload, num: sc.questions.length + 1 });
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
    const next = (q.correct + 1) % 4;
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
        `/api/questions?id=${editCat.id}`,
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
      <div className="loading-row">
        <span className="spinner"></span> Loading…
      </div>
    );
  if (!user || user.role !== "admin")
    return <div className="empty-note">Not authorized.</div>;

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

  return (
    <>
      <div className="admin-hero">
        <div>
          <span className="dwg-tag">Admin panel</span>
          <h1>
            {view === "dashboard" ? "Dashboard" : view === "users" ? "Users" : "Manage questions"}
          </h1>
          <p>
            {view === "dashboard"
              ? "An at-a-glance view of the question bank and learners."
              : view === "users"
                ? "Account access and learning activity — authentication data is never shown."
                : "Create subjects, organise chapters, and add, edit or remove questions. Every change is saved to MongoDB."}
          </p>
        </div>
        {view !== "users" && (
          <button
            className="btn grad"
            onClick={() => {
              setView("subjects");
              setNewSubjectOpen(true);
              setSidebarOpen(true);
            }}
          >
            <IconPlus size={16} />
            New subject
          </button>
        )}
      </div>

      <div
        className="admin-toplevel-tabs"
        role="tablist"
        aria-label="Admin sections"
      >
        <button
          role="tab"
          aria-selected={view === "dashboard"}
          className={view === "dashboard" ? "active" : ""}
          onClick={() => setView("dashboard")}
        >
          <IconGrid size={16} />
          Dashboard
        </button>
        <button
          role="tab"
          aria-selected={view === "subjects"}
          className={view === "subjects" ? "active" : ""}
          onClick={() => setView("subjects")}
        >
          <IconBook size={16} />
          Subjects
        </button>
        <button
          role="tab"
          aria-selected={view === "users"}
          className={view === "users" ? "active" : ""}
          onClick={() => setView("users")}
        >
          <IconUsers size={16} />
          Users
        </button>
      </div>

      <div className="admin-overview">
        <div className="stat-chip">
          <span className="stat-icon"><IconBook /></span>
          <div className="stat-body">
            <div className="num">{overview.totalSubjects}</div>
            <div className="lab">Subjects</div>
          </div>
        </div>
        <div className="stat-chip">
          <span className="stat-icon teal"><IconLayers /></span>
          <div className="stat-body">
            <div className="num">{overview.totalSubtopics}</div>
            <div className="lab">Chapters</div>
          </div>
        </div>
        <div className="stat-chip">
          <span className="stat-icon amber"><IconSparkle /></span>
          <div className="stat-body">
            <div className="num">{overview.totalQuestions.toLocaleString()}</div>
            <div className="lab">Questions</div>
          </div>
        </div>
        {dashStats ? (
          <div className="stat-chip">
          <span className="stat-icon green"><IconUsers /></span>
          <div className="stat-body">
            <div className="num">{dashStats.totalUsers}</div>
            <div className="lab">Users</div>
          </div>
        </div>
        ) : (
          <div className="stat-chip">
          <span className="stat-icon green"><IconGrid /></span>
          <div className="stat-body">
            <div className="num">{overview.totalGroups}</div>
            <div className="lab">Apps covered</div>
          </div>
        </div>
        )}
        {dashStats && (
          <div className="stat-chip">
          <span className="stat-icon"><IconChart /></span>
          <div className="stat-body">
            <div className="num">{dashStats.activeUsers}</div>
            <div className="lab">Active · 30 days</div>
          </div>
        </div>
        )}
        {dashStats && (
          <div className="stat-chip">
          <span className="stat-icon amber"><IconUser /></span>
          <div className="stat-body">
            <div className="num">{dashStats.inactiveUsers}</div>
            <div className="lab">No activity</div>
          </div>
        </div>
        )}
      </div>

      {msg && (
        <div
          className={`message-banner ${msg.type === "ok" ? "ok" : "err"}`}
          role="status"
          aria-live="polite"
        >
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {view === "dashboard" && (
        <div className="dash-grid">
        <div className="admin-panel">
          <div className="admin-panel-head" style={{ marginBottom: 10 }}>
            <h2 className="admin-panel-title" style={{ fontSize: 18 }}>Recently updated</h2>
          </div>
          {!dashStats ? (
            <div style={{ display: "grid", gap: 8 }}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="skeleton skeleton-line w-100"
                  style={{ height: 46, borderRadius: 10 }}
                />
              ))}
            </div>
          ) : dashStats.recentSubjects?.length ? (
            <div className="recent-list">
              {dashStats.recentSubjects.map((s) => (
                <button
                  key={s.id}
                  className="recent-item"
                  onClick={() => goToSubjects(s.id)}
                >
                  <span className="cat-icon" style={{ "--tone": toneOf(s.title), width: 38, height: 38, borderRadius: 11, fontSize: 12 }}>{monogram(s.title)}</span>
                  <span className="sli-text">
                    <span className="sli-title">{s.title}</span>
                    <span className="sli-meta">
                      {GROUP_LABELS[s.group] || s.group} · updated{" "}
                      {timeAgo(s.updatedAt)}
                    </span>
                  </span>
                  <IconArrowRight className="recent-arrow" size={16} />
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-note">
              No subjects yet — head to the Subjects tab to create one.
            </div>
          )}
          <div className="admin-divider" />
          <div className="btn-row" style={{ marginTop: 0 }}>
            <button className="btn small" onClick={() => goToSubjects()}>
              Manage subjects
            </button>
            <button
              className="btn small secondary"
              onClick={() => {
                setView("subjects");
                setNewSubjectOpen(true);
                setSidebarOpen(true);
              }}
            >
              <IconPlus size={14} /> New subject
            </button>
          </div>
        </div>
        <div className="dash-col">
        <div className="admin-panel">
          <div className="admin-panel-head" style={{ marginBottom: 6 }}>
            <h2 className="admin-panel-title" style={{ fontSize: 18 }}>Daily goal</h2>
            {dailyGoal !== null && <span className="badge neutral">Now {dailyGoal}</span>}
          </div>
          <p className="goal-setting-help">
            How many questions every learner should answer correctly in Test mode each day.
          </p>
          <form
            className="goal-setting-row"
            onSubmit={(e) => {
              e.preventDefault();
              saveDailyGoal();
            }}
          >
            <input
              className="mf-input"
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
            <span className="goal-setting-unit">questions / day</span>
            <button
              className="btn small"
              type="submit"
              disabled={goalSaving || dailyGoal === null || String(dailyGoal) === goalInput.trim()}
            >
              {goalSaving ? "Saving…" : "Save"}
            </button>
          </form>
        </div>
        <div className="admin-panel">
          <div className="admin-panel-head" style={{ marginBottom: 6 }}>
            <h2 className="admin-panel-title" style={{ fontSize: 18 }}>Color theme</h2>
          </div>
          <p className="goal-setting-help">
            Colors for the whole app, for every learner. Light and dark mode both follow it.
          </p>
          <div className="theme-grid" role="radiogroup" aria-label="Color theme">
            {COLOR_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={colorTheme === t.id}
                className={`theme-option ${colorTheme === t.id ? "active" : ""}`}
                disabled={colorTheme === null || !!themeSaving}
                onClick={() => saveColorTheme(t.id)}
              >
                <span
                  className="theme-swatch"
                  style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]} 55%, ${t.swatch[2]})` }}
                />
                <span className="theme-name">{themeSaving === t.id ? "Saving…" : t.name}</span>
                {colorTheme === t.id && <span className="theme-check" aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </div>
        <div className="admin-panel">
          <div className="admin-panel-head" style={{ marginBottom: 16 }}>
            <h2 className="admin-panel-title" style={{ fontSize: 18 }}>Question bank</h2>
            <span className="badge neutral">{overview.totalQuestions.toLocaleString()} total</span>
          </div>
          <div className="dist-list">
            {GROUP_ORDER.map((g) => {
              const list = cats.filter((c) => c.group === g);
              const qs = list.reduce((a, c) => a + totalQuestionsOf(c), 0);
              const pct = overview.totalQuestions ? Math.round((qs / overview.totalQuestions) * 100) : 0;
              return (
                <div key={g} className="dist-row">
                  <div className="dl-top">
                    {GROUP_LABELS[g] || g}
                    <span>{list.length} subjects · {qs.toLocaleString()} Qs</span>
                  </div>
                  <div className="dist-bar"><i style={{ width: pct + "%" }} /></div>
                </div>
              );
            })}
          </div>
          <div className="admin-divider" />
          <div className="admin-panel-sub" style={{ marginBottom: 8 }}>LARGEST SUBJECTS</div>
          <div className="top-subjects">
            {[...cats]
              .sort((a, b) => totalQuestionsOf(b) - totalQuestionsOf(a))
              .slice(0, 5)
              .map((c) => (
                <button key={c.id} className="recent-item" onClick={() => goToSubjects(c.id)}>
                  <span className="cat-icon" style={{ "--tone": toneOf(c.title), width: 34, height: 34, borderRadius: 10, fontSize: 11 }}>{monogram(c.title)}</span>
                  <span className="sli-text">
                    <span className="sli-title">{c.title}</span>
                    <span className="sli-meta">{c.subcats.length} chapters · {totalQuestionsOf(c).toLocaleString()} Qs</span>
                  </span>
                  <IconArrowRight className="recent-arrow" size={16} />
                </button>
              ))}
            {cats.length === 0 && <div className="empty-note" style={{ padding: 12 }}>No subjects yet.</div>}
          </div>
        </div>
        </div>
        </div>
      )}

      {view === "users" && (
        <section
          className="admin-panel users-workspace"
          aria-label="User management"
        >
          <div className="admin-panel-head">
            <div>
              <h2 className="admin-panel-title">Users</h2>
              <div className="admin-panel-sub">
                View account access and learning activity without exposing
                authentication data.
              </div>
            </div>
            <span className="badge neutral">{userPagination.total} total</span>
          </div>
          <div className="filter-bar users-filter-bar">
            <div
              className="searchbar filter-search"
              style={{ marginBottom: 0 }}
            >
              <IconSearch />
              <input
                aria-label="Search users"
                placeholder="Search name or email…"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
            </div>
            <button
              className="btn small secondary"
              onClick={() => refreshUsers(1, userSearch)}
              disabled={usersLoading}
            >
              {usersLoading ? <span className="spinner"></span> : "Refresh"}
            </button>
          </div>
          {usersLoading ? (
            <div className="users-list" aria-label="Loading users">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton skeleton-card user-skeleton" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="empty-note">No users match this search.</div>
          ) : (
            <div className="table-wrap users-table-wrap">
              <table className="admin-table users-table">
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
                  {users.map((item) => {
                    const accuracy = item.progress?.attempted
                      ? Math.round(
                          (item.progress.correct / item.progress.attempted) *
                            100,
                        )
                      : null;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="user-cell">
                            <span className="avatar">
                              {monogram(item.name || item.email)}
                            </span>
                            <span className="sli-text">
                              <strong className="sli-title">{item.name}</strong>
                              <span className="sli-meta">{item.email}</span>
                            </span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge ${item.role === "admin" ? "edited" : "new"}`}
                          >
                            {item.role === "admin" ? "Admin" : "Active"}
                          </span>
                        </td>
                        <td className="mono">
                          {new Date(item.createdAt).toLocaleDateString()}
                        </td>
                        <td className="mono">
                          {item.progress?.attempted || 0}
                        </td>
                        <td className="mono">
                          {accuracy === null ? "—" : `${accuracy}%`}
                        </td>
                        <td className="mono">
                          {item.progress?.updatedAt
                            ? timeAgo(item.progress.updatedAt)
                            : "No activity"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {userPagination.pages > 1 && (
            <div className="pagination users-pagination">
              <button
                className="btn small secondary"
                disabled={userPage <= 1 || usersLoading}
                onClick={() => refreshUsers(userPage - 1, userSearch)}
              >
                Previous
              </button>
              <span className="pagination-label mono">
                Page {userPage} of {userPagination.pages}
              </span>
              <button
                className="btn small secondary"
                disabled={userPage >= userPagination.pages || usersLoading}
                onClick={() => refreshUsers(userPage + 1, userSearch)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}

      {view === "subjects" && (
        <div className="admin-shell">
          {sidebarOpen && (
            <div
              className="sidebar-backdrop"
              onClick={() => setSidebarOpen(false)}
            />
          )}
          {/* Sidebar */}
          <aside className={`admin-sidebar ${sidebarOpen ? "open" : ""}`}>
            <div className="admin-sidebar-head">
              <h3>Subjects ({cats.length})</h3>
              <div className="btn-row" style={{ marginTop: 0 }}>
                <button
                  className="btn small"
                  onClick={() => setNewSubjectOpen((o) => !o)}
                >
                  {newSubjectOpen ? "Cancel" : <><IconPlus size={14} /> New</>}
                </button>
                <button
                  className="sidebar-close"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close subjects panel"
                >
                  ×
                </button>
              </div>
            </div>

            {newSubjectOpen && (
              <div className="form-panel" style={{ marginBottom: 14 }}>
                <div className="form-panel-head">
                  <span className="fp-title">New subject</span>
                </div>
                <div className="mf-field">
                  <label className="mf-label">Title</label>
                  <input
                    className="mf-input"
                    placeholder="e.g. Soil Mechanics"
                    value={newSubject.title}
                    onChange={(e) =>
                      setNewSubject({ ...newSubject, title: e.target.value })
                    }
                  />
                </div>
                <div className="mf-field">
                  <label className="mf-label">Description</label>
                  <input
                    className="mf-input"
                    placeholder="Short description (optional)"
                    value={newSubject.description}
                    onChange={(e) =>
                      setNewSubject({
                        ...newSubject,
                        description: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="mf-field" style={{ marginBottom: 10 }}>
                  <label className="mf-label">App / group</label>
                  <select
                    className="mf-select"
                    value={newSubject.group}
                    onChange={(e) =>
                      setNewSubject({ ...newSubject, group: e.target.value })
                    }
                  >
                    <option value="civil1">Civil 1</option>
                    <option value="civil2">Civil 2</option>
                    <option value="nontechnical">Non-Technical</option>
                  </select>
                </div>
                <div className="btn-row">
                  <button
                    className="btn small"
                    disabled={busy}
                    onClick={handleCreateSubject}
                  >
                    {busy ? (
                      <span className="spinner"></span>
                    ) : (
                      "Create Subject"
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="admin-search">
              <IconSearch size={16} />
              <input
                placeholder="Search subjects…"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
              />
            </div>

            <div className="sidebar-scroll">
              <div className="subject-list">
                {!catsLoaded && (
                  <div style={{ padding: "4px 0 12px" }}>
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="skeleton skeleton-line w-100"
                        style={{
                          height: 40,
                          marginBottom: 8,
                          borderRadius: 10,
                        }}
                      />
                    ))}
                  </div>
                )}
                {catsLoaded && filteredCats.length === 0 && (
                  <div className="empty-note" style={{ padding: "16px 0" }}>
                    {sidebarSearch.trim() ? (
                      <>
                        No subjects match &quot;{sidebarSearch}&quot;.{" "}
                        <button
                          className="link-btn"
                          onClick={() => setSidebarSearch("")}
                        >
                          Clear search
                        </button>
                      </>
                    ) : (
                      "No subjects yet — create one to get started."
                    )}
                  </div>
                )}
                {GROUP_ORDER.filter(
                  (g) => groupedCats[g] && groupedCats[g].length > 0,
                ).map((g) => {
                  const isCollapsed =
                    !!collapsedGroups[g] && !sidebarSearch.trim();
                  const list = groupedCats[g];
                  return (
                    <div key={g} className="group-section">
                      <div
                        className={`group-section-head ${!isCollapsed ? "open" : ""}`}
                        onClick={() => toggleGroup(g)}
                      >
                        <div className="gs-left">
                          <span className="gs-chevron">▶</span>
                          <span className="gs-label">
                            {GROUP_LABELS[g] || g}
                          </span>
                        </div>
                        <span className="gs-count">{list.length}</span>
                      </div>
                      {!isCollapsed && (
                        <div className="group-section-body">
                          {list.map((c) => (
                            <button
                              key={c.id}
                              className={`subject-list-item ${selectedId === c.id ? "active" : ""}`}
                              onClick={() => guardedNav(() => loadCat(c.id))}
                            >
                              <span
                                className="cat-icon"
                                style={{ "--tone": toneOf(c.title), width: 34, height: 34, borderRadius: 10, fontSize: 11, boxShadow: "none" }}
                              >
                                {monogram(c.title)}
                              </span>
                              <span className="sli-text">
                                <span className="sli-title">{c.title}</span>
                                <span className="sli-meta">
                                  {c.subcats.length} chapters ·{" "}
                                  {totalQuestionsOf(c)} Qs
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="admin-divider" />
              <div className="admin-sidebar-head" style={{ marginBottom: 8 }}>
                <h3>Import JSON</h3>
              </div>
              <div className="mf-field" style={{ marginBottom: 10 }}>
                <select
                  className="mf-select"
                  value={importGroup}
                  onChange={(e) => setImportGroup(e.target.value)}
                >
                  <option value="civil1">Civil 1</option>
                  <option value="civil2">Civil 2</option>
                  <option value="nontechnical">Non-Technical</option>
                </select>
              </div>
              <div className="import-drop" style={{ marginBottom: 10 }}>
                <input
                  type="file"
                  accept=".json,.js,.txt"
                  onChange={(e) => handleFileChosen(e.target.files[0])}
                />
              </div>
              {importPreview &&
                (importPreview.error ? (
                  <div
                    className="import-preview err"
                    style={{ marginBottom: 10 }}
                  >
                    {importPreview.error}
                  </div>
                ) : (
                  <div
                    className="import-preview ok"
                    style={{ marginBottom: 10 }}
                  >
                    <strong>{importPreview.title}</strong> ·{" "}
                    {importPreview.subcats} chapter
                    {importPreview.subcats === 1 ? "" : "s"} ·{" "}
                    {importPreview.questions} question
                    {importPreview.questions === 1 ? "" : "s"}
                  </div>
                ))}
              <button
                className="btn small secondary"
                style={{ width: "100%" }}
                disabled={busy || !importFile || importPreview?.error}
                onClick={handleImport}
              >
                {busy ? (
                  <span className="spinner"></span>
                ) : (
                  "Import as New Subject"
                )}
              </button>
            </div>
          </aside>

          {/* Main */}
          <div className="admin-main">
            <button
              className="btn small secondary sidebar-toggle"
              onClick={() => setSidebarOpen(true)}
            >
              <IconMenu size={16} /> Subjects
              {editCat ? ` · ${editCat.title}` : ""}
            </button>
            {!editCat && (
              <div className="empty-state" style={{ padding: "56px 20px" }}>
                <IconBook size={30} />
                <b>Pick a subject to manage</b>
                Select a subject from the list, or create a new one, to start
                managing its chapters and questions.
              </div>
            )}

            {editCat && (
              <>
                <div className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h2 className="admin-panel-title serif">
                        {editCat.title}
                      </h2>
                      <div
                        className="admin-panel-sub"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          className={`copy-chip ${copied ? "copied" : ""}`}
                          onClick={copyId}
                        >
                          {copied ? "Copied ✓" : `ID: ${editCat.id}`}
                        </button>
                        <span>
                          {GROUP_LABELS[editCat.group] || editCat.group} ·{" "}
                          {totalQuestionsOf(editCat)} questions ·{" "}
                          {editCat.subcats.length} chapters
                        </span>
                      </div>
                      {editCat.description && (
                        <p
                          style={{
                            marginTop: 10,
                            fontSize: 14,
                            color: "var(--muted)",
                          }}
                        >
                          {editCat.description}
                        </p>
                      )}
                    </div>
                    <button
                      className="btn small secondary"
                      onClick={() => exportSubject(editCat)}
                    >
                      <IconDownload size={15} /> Export JSON
                    </button>
                  </div>

                  <div className="admin-tabs">
                    <button
                      className={activeTab === "content" ? "active" : ""}
                      onClick={() => guardedNav(() => setActiveTab("content"))}
                    >
                      Questions
                    </button>
                    <button
                      className={activeTab === "settings" ? "active" : ""}
                      onClick={() => setActiveTab("settings")}
                    >
                      Settings
                      {isMetaDirty && (
                        <span className="unsaved-dot" title="Unsaved changes" />
                      )}
                    </button>
                  </div>
                </div>

                {activeTab === "content" && (
                  <div className="admin-panel">
                    <div
                      className="admin-panel-sub"
                      style={{ marginBottom: 10 }}
                    >
                      CHAPTERS
                    </div>

                    <div className="chapter-strip">
                      <button
                        className={`chapter-chip ${activeChapterIdx === null ? "active" : ""}`}
                        onClick={() => setActiveChapterIdx(null)}
                      >
                        All chapters{" "}
                        <span className="chip-count">
                          {totalQuestionsOf(editCat)}
                        </span>
                      </button>
                      {editCat.subcats.map((sc, i) => (
                        <button
                          key={i}
                          className={`chapter-chip ${activeChapterIdx === i ? "active" : ""}`}
                          onClick={() => setActiveChapterIdx(i)}
                        >
                          {sc.name}{" "}
                          <span className="chip-count">
                            {sc.questions.length}
                          </span>
                        </button>
                      ))}
                      <button
                        className="chapter-chip add"
                        onClick={() => setNewChapterOpen((o) => !o)}
                      >
                        {newChapterOpen ? "Cancel" : "+ Add chapter"}
                      </button>
                    </div>

                    {newChapterOpen && (
                      <div
                        className="add-subtopic-row"
                        style={{ marginBottom: 14 }}
                      >
                        <input
                          className="mf-input"
                          autoFocus
                          placeholder="New chapter name…"
                          value={newChapterName}
                          onChange={(e) => setNewChapterName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleAddChapter();
                          }}
                        />
                        <button
                          className="btn small"
                          disabled={busy}
                          onClick={handleAddChapter}
                        >
                          {busy ? <span className="spinner"></span> : "Add"}
                        </button>
                      </div>
                    )}

                    {activeChapter && (
                      <div className="chapter-toolbar">
                        {renaming && renaming.subIdx === activeChapterIdx ? (
                          <div
                            className="subtopic-rename-row"
                            style={{ flex: 1 }}
                          >
                            <input
                              className="mf-input"
                              autoFocus
                              value={renaming.value}
                              onChange={(e) =>
                                setRenaming({
                                  ...renaming,
                                  value: e.target.value,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") submitRename();
                                if (e.key === "Escape") cancelRename();
                              }}
                            />
                            <button
                              className="btn small"
                              disabled={busy}
                              onClick={submitRename}
                            >
                              {busy ? (
                                <span className="spinner"></span>
                              ) : (
                                "Save"
                              )}
                            </button>
                            <button
                              className="btn small ghost"
                              onClick={cancelRename}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <span
                              className="mono"
                              style={{ fontSize: 11.5, color: "var(--muted)" }}
                            >
                              Managing chapter &quot;{activeChapter.name}&quot;
                            </span>
                            <div className="btn-row" style={{ marginTop: 0 }}>
                              <button
                                className="icon-action"
                                onClick={() =>
                                  startRename(
                                    activeChapterIdx,
                                    activeChapter.name,
                                  )
                                }
                              >
                                Rename
                              </button>
                              <button
                                className="icon-action danger"
                                onClick={() =>
                                  requestDeleteSubtopic(activeChapterIdx)
                                }
                              >
                                Delete Chapter
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    <div className="filter-bar">
                      <input
                        ref={qSearchRef}
                        className="mf-input filter-search"
                        placeholder={
                          activeChapter
                            ? `Search within "${activeChapter.name}"…`
                            : "Search all questions in this subject… (press /)"
                        }
                        value={qSearch}
                        onChange={(e) => setQSearch(e.target.value)}
                      />
                      <select
                        className="mf-select sort-select"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        aria-label="Sort questions"
                      >
                        <option value="num">Sort: # (default)</option>
                        <option value="az">Sort: A–Z</option>
                        <option value="za">Sort: Z–A</option>
                      </select>
                      <button className="btn small" onClick={openAddModal}>
                        <IconPlus size={14} /> Add question
                      </button>
                    </div>
                    <div className="admin-hint">
                      Tip: click a row to edit · click the answer letter to set
                      the correct option · press / to search
                    </div>

                    {selectedQs.size > 0 && (
                      <div className="bulk-bar">
                        <span className="mono bulk-bar-label">
                          {selectedQs.size} selected
                        </span>
                        <div className="btn-row" style={{ marginTop: 0 }}>
                          <button
                            className="btn small ghost"
                            onClick={clearSelection}
                          >
                            Clear
                          </button>
                          <button
                            className="btn small danger"
                            onClick={requestBulkDelete}
                          >
                            Delete Selected
                          </button>
                        </div>
                      </div>
                    )}

                    {editCat.subcats.length === 0 ? (
                      <div className="empty-note">
                        No chapters yet — add one above to start adding
                        questions.
                      </div>
                    ) : flatQuestions.length === 0 ? (
                      <div className="empty-note">
                        {qSearch
                          ? `No questions match "${qSearch}".`
                          : "No questions here yet."}
                      </div>
                    ) : (
                      <>
                        <div className="table-wrap">
                          <table className="admin-table qtable">
                            <thead>
                              <tr>
                                <th style={{ width: 36 }}>
                                  <input
                                    type="checkbox"
                                    className="qtable-checkbox"
                                    checked={pageAllSelected}
                                    onChange={toggleSelectPage}
                                    aria-label="Select all on this page"
                                  />
                                </th>
                                <th style={{ width: 54 }}>#</th>
                                {activeChapterIdx === null && (
                                  <th style={{ width: 160 }}>Chapter</th>
                                )}
                                <th>Question</th>
                                <th className="qtable-ans-col">Ans</th>
                                <th className="qtable-actions-col"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {pageItems.map((q) => (
                                <tr
                                  key={`${q.subIdx}-${q.num}`}
                                  className={`qtable-row ${selectedQs.has(qKey(q)) ? "selected" : ""}`}
                                  onClick={() => openEditModal(q.subIdx, q)}
                                >
                                  <td onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      className="qtable-checkbox"
                                      checked={selectedQs.has(qKey(q))}
                                      onChange={() => toggleSelectQ(q)}
                                      aria-label={`Select question ${q.num}`}
                                    />
                                  </td>
                                  <td className="mono qtable-num">{q.num}</td>
                                  {activeChapterIdx === null && (
                                    <td className="qtable-chapter">
                                      {editCat.subcats[q.subIdx].name}
                                    </td>
                                  )}
                                  <td className="qtable-text">
                                    {q.text.slice(0, 130)}
                                    {q.text.length > 130 ? "…" : ""}
                                  </td>
                                  <td className="qtable-ans" onClick={(e) => e.stopPropagation()}>
                                    <button
                                      className="ans-chip"
                                      title="Click to change the correct answer"
                                      aria-label={`Set correct answer for question ${q.num}`}
                                      onClick={() =>
                                        cycleAnswer(q.subIdx, q.num)
                                      }
                                    >
                                      {String.fromCharCode(65 + q.correct)}
                                    </button>
                                  </td>
                                  <td
                                    className="qtable-actions"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="qtable-actions-inner">
                                    <button
                                      className="icon-action"
                                      onClick={() => openEditModal(q.subIdx, q)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      className="icon-action"
                                      onClick={() =>
                                        openDuplicateModal(q.subIdx, q)
                                      }
                                    >
                                      Copy
                                    </button>
                                    <button
                                      className="icon-action danger"
                                      onClick={() =>
                                        requestDeleteQuestion(q.subIdx, q.num)
                                      }
                                    >
                                      Del
                                    </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {totalPages > 1 && (
                          <div className="pagination">
                            <button
                              className="btn small ghost"
                              disabled={page <= 1}
                              onClick={() => setPage((p) => Math.max(1, p - 1))}
                            >
                              ‹ Prev
                            </button>
                            <span className="mono pagination-label">
                              Page {Math.min(page, totalPages)} of {totalPages}{" "}
                              · {flatQuestions.length} questions
                            </span>
                            <button
                              className="btn small ghost"
                              disabled={page >= totalPages}
                              onClick={() =>
                                setPage((p) => Math.min(totalPages, p + 1))
                              }
                            >
                              Next ›
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {activeTab === "settings" && (
                  <div className="admin-panel">
                    <div
                      className="admin-panel-sub"
                      style={{
                        marginBottom: 14,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      SUBJECT DETAILS
                      {isMetaDirty && (
                        <span className="unsaved-badge">Unsaved changes</span>
                      )}
                    </div>
                    <div
                      className="subject-meta-grid"
                      style={{ marginBottom: 6 }}
                    >
                      <div className="mf-field">
                        <label className="mf-label">Title</label>
                        <input
                          className="mf-input"
                          value={metaForm.title}
                          onChange={(e) =>
                            setMetaForm({ ...metaForm, title: e.target.value })
                          }
                        />
                      </div>
                      <div className="mf-field">
                        <label className="mf-label">App / group</label>
                        <select
                          className="mf-select"
                          value={metaForm.group}
                          onChange={(e) =>
                            setMetaForm({ ...metaForm, group: e.target.value })
                          }
                        >
                          <option value="civil1">Civil 1</option>
                          <option value="civil2">Civil 2</option>
                          <option value="nontechnical">Non-Technical</option>
                        </select>
                      </div>
                      <div
                        className="mf-field"
                        style={{ gridColumn: "1 / -1" }}
                      >
                        <label className="mf-label">Description</label>
                        <input
                          className="mf-input"
                          value={metaForm.description}
                          onChange={(e) =>
                            setMetaForm({
                              ...metaForm,
                              description: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                    <div className="btn-row">
                      <button
                        className="btn small"
                        disabled={busy || !isMetaDirty}
                        onClick={saveSubjectMeta}
                      >
                        {busy ? (
                          <span className="spinner"></span>
                        ) : (
                          "Save Changes"
                        )}
                      </button>
                      <button
                        className="btn small ghost"
                        disabled={!isMetaDirty}
                        onClick={() => setMetaForm(savedMetaForm)}
                      >
                        Reset
                      </button>
                    </div>

                    <div className="admin-divider" />

                    <div
                      className="admin-panel-sub"
                      style={{ marginBottom: 12 }}
                    >
                      CHAPTERS ({editCat.subcats.length})
                    </div>
                    <div className="table-wrap" style={{ marginBottom: 4 }}>
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Chapter</th>
                            <th style={{ width: 90 }}>Questions</th>
                            <th style={{ width: 150 }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {editCat.subcats.map((sc, sIdx) => (
                            <tr key={sIdx}>
                              <td>
                                {renaming && renaming.subIdx === sIdx ? (
                                  <div className="subtopic-rename-row">
                                    <input
                                      className="mf-input"
                                      autoFocus
                                      value={renaming.value}
                                      onChange={(e) =>
                                        setRenaming({
                                          ...renaming,
                                          value: e.target.value,
                                        })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") submitRename();
                                        if (e.key === "Escape") cancelRename();
                                      }}
                                    />
                                    <button
                                      className="btn small"
                                      disabled={busy}
                                      onClick={submitRename}
                                    >
                                      {busy ? (
                                        <span className="spinner"></span>
                                      ) : (
                                        "Save"
                                      )}
                                    </button>
                                    <button
                                      className="btn small ghost"
                                      onClick={cancelRename}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  sc.name
                                )}
                              </td>
                              <td className="mono">{sc.questions.length}</td>
                              <td className="qtable-actions">
                                {!(renaming && renaming.subIdx === sIdx) && (
                                  <>
                                    <button
                                      className="icon-action"
                                      onClick={() => startRename(sIdx, sc.name)}
                                    >
                                      Rename
                                    </button>
                                    <button
                                      className="icon-action danger"
                                      onClick={() =>
                                        requestDeleteSubtopic(sIdx)
                                      }
                                    >
                                      Delete
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="admin-divider" />

                    <div className="danger-zone">
                      <div className="danger-zone-title">Danger Zone</div>
                      <p>
                        Permanently deletes &quot;{editCat.title}&quot; and all{" "}
                        {totalQuestionsOf(editCat)} of its questions across{" "}
                        {editCat.subcats.length} chapters. This can&apos;t be
                        undone.
                      </p>
                      <button
                        className="btn small danger"
                        onClick={requestDeleteSubject}
                      >
                        Delete Subject
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <QuestionModal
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
    if (j < 0 || j > 3) return;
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
    <div
      className="modal-overlay"
      ref={overlayRef}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="qmodal-title"
        onKeyDown={onKeyDown}
      >
        <div className="modal-head">
          <div>
            <div className="mono modal-eyebrow">
              {chapterName}
              {mode === "edit" && questionNum != null
                ? ` · Question #${questionNum}`
                : " · New question"}
            </div>
            <h3 id="qmodal-title" className="serif">
              {mode === "edit" ? "Edit Question" : "New Question"}
            </h3>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className={`icon-action ${preview ? "active" : ""}`}
              onClick={() => setPreview((p) => !p)}
              title="Show how students will see this question"
            >
              {preview ? "Edit" : "Preview"}
            </button>
            <button
              className="modal-close"
              onClick={onCancel}
              aria-label="Close"
            >
              ×
            </button>
          </div>
        </div>

        {preview ? (
          <div className="modal-body">
            <div className="q-preview">
              <p
                className="question-text"
                style={{ fontSize: 17, whiteSpace: "pre-line" }}
              >
                {form.text || "Your question text will appear here…"}
              </p>
              <div className="options" style={{ marginBottom: 0 }}>
                {form.options.map((opt, i) => {
                  const isCorrect = (parseInt(form.correct) || 0) === i;
                  return (
                    <div
                      key={i}
                      className={`option-row ${opt.trim() ? "" : "dim"} ${isCorrect && opt.trim() ? "correct" : ""}`}
                    >
                      <span className="option-letter">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span>
                        {opt || `Option ${String.fromCharCode(65 + i)}`}
                      </span>
                      {isCorrect && opt.trim() && (
                        <span className="stamp stamp-ok">✓ Correct</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="q-preview" style={{ marginTop: 10 }}>
              <span
                className="label mono"
                style={{
                  display: "block",
                  marginBottom: 6,
                  fontSize: 10.5,
                  letterSpacing: ".05em",
                  textTransform: "uppercase",
                  color: "var(--accent)",
                }}
              >
                Explanation students see
              </span>
              <span style={{ fontSize: 14, lineHeight: 1.6 }}>
                {form.expl || "—"}
              </span>
            </div>
          </div>
        ) : (
          <div className="modal-body">
            <div className="mf-field">
              <label className="mf-label">Question text</label>
              <textarea
                className={`mf-textarea ${formErrors.text ? "mf-error" : ""}`}
                rows={4}
                placeholder="Question text"
                value={form.text}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
              />
            </div>
            <div className="mf-field">
              <label className="mf-label">
                Options — select the correct one · use ▲▼ to reorder
              </label>
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`mf-option-row ${parseInt(form.correct) === i ? "is-correct" : ""}`}
                >
                  <label className="mf-radio" title="Mark as the correct answer">
                    <input
                      type="radio"
                      name="correct"
                      checked={parseInt(form.correct) === i}
                      onChange={() => setForm({ ...form, correct: i })}
                    />
                    <span className="option-letter">
                      {String.fromCharCode(65 + i)}
                    </span>
                  </label>
                  <textarea
                    rows={1}
                    className={`mf-input mf-option-input ${formErrors[`opt${i}`] ? "mf-error" : ""}`}
                    placeholder={`Option ${String.fromCharCode(65 + i)}`}
                    value={form.options[i]}
                    onChange={(e) => {
                      const o = [...form.options];
                      o[i] = e.target.value;
                      setForm({ ...form, options: o });
                    }}
                  />
                  <div className="opt-tools">
                    <button
                      type="button"
                      className="opt-move"
                      title="Move option up"
                      aria-label={`Move option ${String.fromCharCode(65 + i)} up`}
                      disabled={i === 0}
                      onClick={() => moveOption(i, -1)}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="opt-move"
                      title="Move option down"
                      aria-label={`Move option ${String.fromCharCode(65 + i)} down`}
                      disabled={i === 3}
                      onClick={() => moveOption(i, 1)}
                    >
                      ▼
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mf-field" style={{ marginBottom: 4 }}>
              <label className="mf-label">Explanation</label>
              <textarea
                className={`mf-textarea ${formErrors.expl ? "mf-error" : ""}`}
                rows={3}
                placeholder="Why this answer is correct"
                value={form.expl}
                onChange={(e) => setForm({ ...form, expl: e.target.value })}
              />
            </div>
            <div className="mf-hint">
              Saved permanently to MongoDB · Esc to cancel · Ctrl/Cmd+Enter to
              save
              {mode === "add"
                ? " · Ctrl/Cmd+Shift+Enter to save & add another"
                : ""}
              .
            </div>
          </div>
        )}

        <div className="modal-foot">
          {onDelete && (
            <button className="btn small danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button className="btn small ghost" onClick={onCancel}>
            Cancel
          </button>
          {mode === "add" && (
            <button
              className="btn small secondary"
              disabled={busy}
              onClick={() => onSubmit(true)}
              title="Save this question and start the next one immediately"
            >
              Save &amp; New
            </button>
          )}
          <button
            className="btn small"
            disabled={busy}
            onClick={() => onSubmit(false)}
          >
            {busy ? (
              <span className="spinner"></span>
            ) : mode === "edit" ? (
              "Save Changes"
            ) : (
              "Add Question"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
