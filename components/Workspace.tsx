"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  FileQuestion,
  FolderKanban,
  History as HistoryIcon,
  LayoutDashboard,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  Bank,
  BankFile,
  BankMastery,
  Question,
  Rating,
  Session,
  Store,
} from "@/lib/core/model";
import { equalAnswers } from "@/lib/core/model";
import { ConfirmModal } from "./Modal";
import QuestionModal, { createFreshQuestion } from "./QuestionModal";
import BankFormModal from "./BankFormModal";
import BatchImportModal from "./BatchImportModal";
import MasteryPieChart from "./MasteryPieChart";

type View = "home" | "banks" | "practice" | "review" | "history" | "settings";

type Snapshot = Store & {
  queue: {
    due: Question[];
    newCount: number;
    remainingNew: number;
    questions: Question[];
  };
  mastery: Record<string, BankMastery>;
};

type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
};

async function api<T>(body?: unknown): Promise<T> {
  const response = await fetch(
    "/api/workspace",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "操作失敗");
  return result;
}

function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const MODE_LABELS: Record<Session["mode"], string> = {
  quiz: "一般小考",
  wrong: "錯題重練",
  endless: "無盡練習",
};

const RATING_LABELS: Record<Rating, string> = {
  again: "重新學習",
  hard: "困難",
  good: "普通",
  easy: "容易",
};

export default function Workspace({
  initialView = "home",
}: {
  initialView?: View;
}) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>(initialView);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Bank CRUD states
  const [bankId, setBankId] = useState("");
  const [bankScreen, setBankScreen] = useState<"list" | "detail">("list");
  const [filter, setFilter] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [masteryFilter, setMasteryFilter] = useState<
    "all" | "normal" | "mastered"
  >("all");
  const [expandedExplanations, setExpandedExplanations] = useState<
    Record<string, boolean>
  >({});

  // Modals
  const [bankModal, setBankModal] = useState<
    | { mode: "create"; initialTab: "empty" | "text" | "json" }
    | { mode: "edit"; bank: Bank }
    | null
  >(null);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [questionModal, setQuestionModal] = useState<{
    question: Question;
    isNew: boolean;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  // Practice states
  const [practiceBankId, setPracticeBankId] = useState("");
  const [practiceCount, setPracticeCount] = useState("10");
  const [practiceMode, setPracticeMode] = useState<Session["mode"]>("quiz");
  const [practiceOptionOrder, setPracticeOptionOrder] = useState<
    "default" | "random"
  >("default");
  const [practiceStrategy, setPracticeStrategy] = useState<
    "weighted" | "random"
  >("weighted");
  const [examId, setExamId] = useState("");
  const [index, setIndex] = useState(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Review states
  const [reviewId, setReviewId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);

  // Restore states
  const [restore, setRestore] = useState<unknown>(null);
  const [restoreFileName, setRestoreFileName] = useState("");
  const [restoreSummary, setRestoreSummary] = useState("");

  useEffect(() => {
    let alive = true;
    api<Snapshot>()
      .then((s) => {
        if (alive) setData(s);
      })
      .catch((e) => {
        if (alive) setError(String(e.message));
      });
    return () => {
      alive = false;
    };
  }, []);

  function navigateTo(nextView: View) {
    setView(nextView);
    if (nextView === "banks") {
      setBankScreen("list");
    }
    if (nextView === "practice") {
      setExamId("");
    }
    setError("");
    setNotice("");
    setSelected([]);
    setRevealed(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openBankDetail(id: string, preserveNotice = false) {
    setBankId(id);
    setBankScreen("detail");
    setFilter("");
    setSelectedTag("");
    setMasteryFilter("all");
    setExpandedExplanations({});
    if (!preserveNotice) setNotice("");
    setError("");
    setView("banks");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function startPracticeForBank(id: string) {
    setPracticeBankId(id);
    setExamId("");
    setNotice("");
    setError("");
    setView("practice");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  async function perform(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失敗");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setData(await api<Snapshot>());
  }

  async function mutate<T = unknown>(
    body: unknown,
    message = "已儲存",
  ): Promise<T> {
    const result = await api<T>(body);
    await refresh();
    if (message) setNotice(message);
    return result;
  }

  const bank = useMemo(
    () => data?.banks.find((b) => b.id === bankId) ?? null,
    [data, bankId],
  );

  const effectivePracticeBankId = useMemo(() => {
    if (!data?.banks.length) return "";
    if (practiceBankId && data.banks.some((b) => b.id === practiceBankId)) {
      return practiceBankId;
    }
    return data.banks[0].id;
  }, [data, practiceBankId]);

  const selectedPracticeBank = useMemo(
    () => data?.banks.find((b) => b.id === effectivePracticeBankId) ?? null,
    [data, effectivePracticeBankId],
  );

  const bankNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of data?.banks ?? []) {
      map.set(b.id, b.name);
    }
    return map;
  }, [data]);

  const questionInfoMap = useMemo(() => {
    const map = new Map<string, { content: string; bankName: string }>();
    for (const b of data?.banks ?? []) {
      for (const q of b.questions) {
        map.set(q.id, { content: q.content, bankName: b.name });
      }
    }
    return map;
  }, [data]);

  const bankTags = useMemo(() => {
    if (!bank) return [];
    const set = new Set<string>();
    for (const q of bank.questions) {
      for (const t of q.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return [...set];
  }, [bank]);

  const currentBankMastery = useMemo(
    () => (bank ? (data?.mastery?.[bank.id] ?? null) : null),
    [data, bank],
  );

  const filteredQuestions = useMemo(() => {
    if (!bank) return [];
    const keyword = filter.trim().toLowerCase();
    return bank.questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => {
        if (selectedTag && !q.tags.includes(selectedTag)) return false;
        if (masteryFilter !== "all") {
          const status = currentBankMastery?.questions[q.id]?.status ?? "normal";
          if (status !== masteryFilter) return false;
        }
        if (!keyword) return true;
        const haystack = [
          q.content,
          ...q.options.map((o) => o.text),
          q.tags.join(" "),
          q.source,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(keyword);
      });
  }, [bank, filter, selectedTag, masteryFilter, currentBankMastery]);

  const exam = data?.sessions.find((s) => s.id === examId);
  const reviewQuestion =
    data?.queue.questions.find((q) => q.id === reviewId) ??
    data?.queue.questions[0];

  useEffect(() => {
    if (view !== "review" || !reviewQuestion || revealed || busy) return;
    if (bankModal || batchImportOpen || questionModal || confirmState) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (isTextInputElement(e.target)) return;

      if (e.key === "Enter") {
        if (selected.length > 0) {
          e.preventDefault();
          setRevealed(true);
        }
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (reviewQuestion.answers.length === 1 && selected.length === 1) {
          const currentIdx = reviewQuestion.options.findIndex(
            (o) => o.id === selected[0],
          );
          if (currentIdx !== -1) {
            e.preventDefault();
            const delta = e.key === "ArrowDown" ? 1 : -1;
            const nextIdx =
              (currentIdx + delta + reviewQuestion.options.length) %
              reviewQuestion.options.length;
            setSelected([reviewQuestion.options[nextIdx].id]);
          }
        }
        return;
      }

      if (/^[1-9]$/.test(e.key)) {
        const optionIdx = Number(e.key) - 1;
        if (optionIdx < reviewQuestion.options.length) {
          e.preventDefault();
          const optionId = reviewQuestion.options[optionIdx].id;
          setSelected((prev) =>
            reviewQuestion.answers.length === 1
              ? [optionId]
              : prev.includes(optionId)
                ? prev.filter((id) => id !== optionId)
                : [...prev, optionId],
          );
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    view,
    reviewQuestion,
    revealed,
    busy,
    selected,
    bankModal,
    batchImportOpen,
    questionModal,
    confirmState,
  ]);

  const totalQuestions = useMemo(
    () => data?.banks.reduce((n, b) => n + b.questions.length, 0) ?? 0,
    [data],
  );

  const incompleteSessions = useMemo(
    () => (data?.sessions ?? []).filter((s) => !s.completedAt).reverse(),
    [data],
  );

  const completedSessionsCount = useMemo(
    () => (data?.sessions ?? []).filter((s) => Boolean(s.completedAt)).length,
    [data],
  );

  const navItems: {
    key: View;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { key: "home", label: "總覽", icon: LayoutDashboard },
    { key: "banks", label: "我的題庫", icon: FolderKanban },
    { key: "practice", label: "小考練習", icon: ClipboardCheck },
    {
      key: "review",
      label: "每日複習",
      icon: RotateCcw,
      badge: data?.queue.due.length || undefined,
    },
    { key: "history", label: "歷史紀錄", icon: HistoryIcon },
    { key: "settings", label: "設定與備份", icon: SettingsIcon },
  ];

  return (
    <div className="workspace">
      <header className="app-header">
        <div className="app-header-inner">
          <Link
            href="/"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("home");
            }}
          >
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={18} />
            </span>
            <span>QuizMaker</span>
          </Link>
          <nav className="app-nav" aria-label="主要導覽">
            {navItems.map(({ key, label, icon: Icon, badge }) => (
              <button
                key={key}
                type="button"
                aria-current={view === key ? "page" : undefined}
                className={`nav-item ${view === key ? "active" : ""}`}
                onClick={() => navigateTo(key)}
              >
                <Icon size={16} />
                <span>{label}</span>
                {badge !== undefined && badge > 0 && (
                  <span className="nav-badge">{badge}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="app-main">
        {error && (
          <div role="alert" className="banner error">
            <span className="banner-content">
              <AlertCircle size={17} />
              <span>{error}</span>
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="關閉錯誤訊息"
              onClick={() => setError("")}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {notice && (
          <div role="status" className="banner">
            <span className="banner-content">
              <CheckCircle2 size={17} />
              <span>{notice}</span>
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="關閉提示訊息"
              onClick={() => setNotice("")}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {!data ? (
          <div className="empty-state" role="status">
            <p className="empty-title">
              {error ? "無法載入資料" : "正在載入題庫與學習狀態…"}
            </p>
            {error && (
              <p className="empty-desc">請檢查本機服務狀態後重新整理頁面。</p>
            )}
          </div>
        ) : (
          <>
            {/* ==================== HOME ==================== */}
            {view === "home" && (
              <>
                <div className="page-header">
                  <div className="page-title-group">
                    <h1 className="page-title">今天，練習一點。</h1>
                    <p className="page-subtitle">
                      先複習到期題目，再學習新題。小考成績與間隔複習排程分開記錄。
                    </p>
                  </div>
                </div>

                <div className="metrics-grid">
                  <article className="metric-card">
                    <div className="metric-top">
                      <span className="metric-label">題庫</span>
                      <FolderKanban size={16} />
                    </div>
                    <strong className="metric-value">
                      {data.banks.length}
                    </strong>
                  </article>
                  <article className="metric-card">
                    <div className="metric-top">
                      <span className="metric-label">總題目數</span>
                      <FileQuestion size={16} />
                    </div>
                    <strong className="metric-value">{totalQuestions}</strong>
                  </article>
                  <article className="metric-card">
                    <div className="metric-top">
                      <span className="metric-label">到期複習</span>
                      <Clock size={16} />
                    </div>
                    <strong className="metric-value">
                      {data.queue.due.length}
                    </strong>
                  </article>
                  <article className="metric-card">
                    <div className="metric-top">
                      <span className="metric-label">今日可學新題</span>
                      <Sparkles size={16} />
                    </div>
                    <strong className="metric-value">
                      {Math.min(data.queue.newCount, data.queue.remainingNew)}
                    </strong>
                  </article>
                </div>

                <div className="row-center" style={{ marginBottom: 8 }}>
                  {totalQuestions === 0 ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => navigateTo("banks")}
                      >
                        <Plus size={16} />
                        建立或匯入題庫
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled
                        title="新增題目後即可開始複習"
                      >
                        <RotateCcw size={16} />
                        開始每日複習
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => navigateTo("review")}
                      >
                        <RotateCcw size={16} />
                        開始每日複習
                        {data.queue.questions.length > 0 &&
                          `（${data.queue.questions.length} 題）`}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => navigateTo("practice")}
                      >
                        <ClipboardCheck size={16} />
                        進行小考練習
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => navigateTo("banks")}
                      >
                        <FolderKanban size={16} />
                        管理題庫
                      </button>
                    </>
                  )}
                </div>

                <div className="section-header">
                  <h2 className="section-title">繼續上次的小考</h2>
                </div>

                {incompleteSessions.length === 0 ? (
                  <div className="empty-state empty-state-compact">
                    <p className="empty-desc">目前沒有未完成的測驗。</p>
                  </div>
                ) : (
                  <div className="stack">
                    {incompleteSessions.map((s) => (
                      <article
                        key={s.id}
                        className="card card-compact row-between"
                      >
                        <div className="stack-sm" style={{ gap: 4 }}>
                          <div className="row" style={{ gap: 8 }}>
                            <strong>
                              {bankNameMap.get(s.bankId) ?? "已刪除的題庫"}
                            </strong>
                            <span className="badge badge-neutral">
                              {MODE_LABELS[s.mode]}
                            </span>
                            <span className="badge badge-accent">
                              進度 {Object.keys(s.answers).length} /{" "}
                              {s.questions.length} 題
                            </span>
                          </div>
                          <span className="muted" style={{ fontSize: 13 }}>
                            開始於 {new Date(s.startedAt).toLocaleString()}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => {
                            setExamId(s.id);
                            setIndex(0);
                            setView("practice");
                            window.scrollTo({ top: 0, behavior: "instant" });
                          }}
                        >
                          <Play size={14} />
                          繼續作答
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ==================== BANKS (LIST & DETAIL) ==================== */}
            {view === "banks" && bankScreen === "list" && (
              <>
                <div className="page-header">
                  <div className="page-title-group">
                    <h1 className="page-title">我的題庫</h1>
                    <p className="page-subtitle">
                      建立題庫、編輯與匯入題目，或直接開始小考練習。
                    </p>
                  </div>
                  <div className="page-actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        setBankModal({ mode: "create", initialTab: "json" })
                      }
                    >
                      <Upload size={16} />
                      匯入題庫
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        setBankModal({ mode: "create", initialTab: "empty" })
                      }
                    >
                      <Plus size={16} />
                      建立題庫
                    </button>
                  </div>
                </div>

                {data.banks.length === 0 ? (
                  <div className="empty-state">
                    <span className="empty-icon">
                      <FolderKanban size={22} />
                    </span>
                    <h2 className="empty-title">還沒有任何題庫</h2>
                    <p className="empty-desc">
                      建立第一個空白題庫開始新增題目，或直接貼上文字、匯入 JSON 題庫檔。
                    </p>
                    <div className="row" style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          setBankModal({ mode: "create", initialTab: "empty" })
                        }
                      >
                        <Plus size={16} />
                        建立第一個題庫
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          setBankModal({ mode: "create", initialTab: "text" })
                        }
                      >
                        <Upload size={16} />
                        從文字 / JSON 匯入
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bank-grid">
                    {data.banks.map((b) => {
                      const bMastery = data.mastery?.[b.id];
                      const masteredCount = bMastery?.mastered ?? 0;
                      const masteredPct =
                        b.questions.length > 0
                          ? Math.round((masteredCount / b.questions.length) * 100)
                          : 0;
                      return (
                      <article className="bank-card" key={b.id}>
                        <div className="bank-card-header">
                          <button
                            type="button"
                            className="bank-card-title"
                            onClick={() => openBankDetail(b.id)}
                          >
                            {b.name}
                          </button>
                          <span
                            className={`badge ${b.questions.length > 0 ? "badge-accent" : "badge-neutral"}`}
                          >
                            {b.questions.length} 題
                          </span>
                        </div>

                        <p className="bank-card-desc">
                          {b.description || "尚無題庫說明"}
                        </p>

                        {b.questions.length > 0 && (
                          <div className="bank-mastery-mini">
                            <div className="bank-mastery-mini-row">
                              <span>熟悉度</span>
                              <span>
                                熟練 {masteredCount} / {b.questions.length}（{masteredPct}%）
                              </span>
                            </div>
                            <div className="bank-mastery-bar" aria-hidden="true">
                              <div
                                className="bank-mastery-bar-fill"
                                style={{ width: `${masteredPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="bank-card-footer">
                          <div className="row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => openBankDetail(b.id)}
                            >
                              管理題目
                            </button>
                            {b.questions.length > 0 && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => startPracticeForBank(b.id)}
                              >
                                <Play size={13} />
                                開始小考
                              </button>
                            )}
                          </div>
                          <div className="row" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="編輯題庫資訊"
                              aria-label={`編輯 ${b.name} 資訊`}
                              onClick={() =>
                                setBankModal({ mode: "edit", bank: b })
                              }
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="匯出 JSON"
                              aria-label={`匯出 ${b.name}`}
                              onClick={() =>
                                downloadJson(`${b.name}.json`, {
                                  format: "quizmaker-bank",
                                  version: 1,
                                  bank: b,
                                })
                              }
                            >
                              <Download size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="刪除題庫"
                              aria-label={`刪除 ${b.name}`}
                              style={{ color: "var(--danger)" }}
                              disabled={busy}
                              onClick={() =>
                                setConfirmState({
                                  title: `刪除題庫「${b.name}」？`,
                                  message:
                                    "將永久刪除此題庫與其中的題目學習進度，歷史試卷與複習紀錄仍會保留。",
                                  confirmLabel: "確認刪除",
                                  danger: true,
                                  onConfirm: async () => {
                                    await mutate(
                                      { action: "bank.delete", id: b.id },
                                      `已刪除題庫「${b.name}」`,
                                    );
                                    if (bankId === b.id) setBankId("");
                                  },
                                })
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {view === "banks" && bankScreen === "detail" && (
              <>
                <div className="back-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setBankScreen("list");
                      setFilter("");
                      setSelectedTag("");
                    }}
                  >
                    <ArrowLeft size={15} />
                    返回我的題庫
                  </button>
                </div>

                {!bank ? (
                  <div className="empty-state">
                    <p className="empty-title">找不到此題庫</p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setBankScreen("list")}
                    >
                      回到題庫列表
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="page-header">
                      <div className="page-title-group">
                        <div className="page-title-row">
                          <h1 className="page-title">{bank.name}</h1>
                          <span className="badge badge-accent">
                            {bank.questions.length} 題
                          </span>
                        </div>
                        <p className="page-subtitle">
                          {bank.description || "尚無題庫說明"}
                        </p>
                      </div>
                      <div className="page-actions">
                        {bank.questions.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            onClick={() => startPracticeForBank(bank.id)}
                          >
                            <Play size={14} />
                            開始小考
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setBankModal({ mode: "edit", bank })
                          }
                        >
                          <Pencil size={14} />
                          編輯資訊
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            downloadJson(`${bank.name}.json`, {
                              format: "quizmaker-bank",
                              version: 1,
                              bank,
                            })
                          }
                        >
                          <Download size={14} />
                          匯出
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              title: `刪除題庫「${bank.name}」？`,
                              message:
                                "將永久刪除此題庫與其中的題目學習進度，歷史試卷與複習紀錄仍會保留。",
                              confirmLabel: "確認刪除",
                              danger: true,
                              onConfirm: async () => {
                                await mutate(
                                  { action: "bank.delete", id: bank.id },
                                  `已刪除題庫「${bank.name}」`,
                                );
                                setBankId("");
                                setBankScreen("list");
                              },
                            })
                          }
                        >
                          <Trash2 size={14} />
                          刪除
                        </button>
                      </div>
                    </div>

                    {bank.questions.length > 0 && currentBankMastery && (
                      <section
                        className="card mastery-card"
                        aria-label="題庫熟悉度"
                      >
                        <div className="mastery-card-main">
                          <MasteryPieChart
                            mastered={currentBankMastery.mastered}
                            normal={currentBankMastery.normal}
                          />
                          <div className="mastery-card-info">
                            <h2 className="mastery-card-title">題庫熟悉度</h2>
                            <p className="mastery-card-desc">
                              淨答對次數（答對 − 答錯）達 3 次以上判定為「熟練」。練習時會自動提高未練題與答錯題的出現機率，並降低熟練題的出現機率。
                            </p>
                            {currentBankMastery.resetAt && (
                              <p className="mastery-card-meta">
                                上次重置熟練度：
                                {new Date(
                                  currentBankMastery.resetAt,
                                ).toLocaleString()}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="mastery-card-actions">
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={() =>
                              setConfirmState({
                                title: `重置「${bank.name}」的熟練度？`,
                                message:
                                  "這不會刪除任何歷史作答紀錄或每日複習紀錄，僅從現在起重新計算此題庫各題的熟練度與出題機率。",
                                confirmLabel: "確認重置",
                                onConfirm: async () => {
                                  await mutate(
                                    {
                                      action: "bank.resetMastery",
                                      id: bank.id,
                                    },
                                    `已重置「${bank.name}」的熟練度`,
                                  );
                                },
                              })
                            }
                          >
                            <RotateCcw size={14} />
                            重置熟練度
                          </button>
                        </div>
                      </section>
                    )}

                    <div className="bank-toolbar">
                      <div className="search-box">
                        <Search size={16} className="search-icon" />
                        <input
                          className="input search-input"
                          aria-label="搜尋題目"
                          placeholder="搜尋題目內容、選項、來源或標籤…"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        />
                        {filter && (
                          <button
                            type="button"
                            className="search-clear"
                            aria-label="清除搜尋"
                            onClick={() => setFilter("")}
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setBatchImportOpen(true)}
                      >
                        <Upload size={16} />
                        批次匯入
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          setQuestionModal({
                            question: createFreshQuestion(),
                            isNew: true,
                          })
                        }
                      >
                        <Plus size={16} />
                        新增題目
                      </button>
                    </div>

                    {bank.questions.length > 0 && (
                      <div className="tag-bar" aria-label="熟練度篩選">
                        {(
                          [
                            ["all", `全部（${bank.questions.length}）`],
                            [
                              "normal",
                              `普通（${currentBankMastery?.normal ?? bank.questions.length}）`,
                            ],
                            [
                              "mastered",
                              `熟練（${currentBankMastery?.mastered ?? 0}）`,
                            ],
                          ] as ["all" | "normal" | "mastered", string][]
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={`tag-chip ${masteryFilter === key ? "active" : ""}`}
                            onClick={() => setMasteryFilter(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}

                    {bankTags.length > 0 && (
                      <div className="tag-bar" aria-label="標籤篩選">
                        <button
                          type="button"
                          className={`tag-chip ${selectedTag === "" ? "active" : ""}`}
                          onClick={() => setSelectedTag("")}
                        >
                          全部標籤
                        </button>
                        {bankTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            className={`tag-chip ${selectedTag === tag ? "active" : ""}`}
                            onClick={() =>
                              setSelectedTag((prev) =>
                                prev === tag ? "" : tag,
                              )
                            }
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    )}

                    {(filter.trim() ||
                      selectedTag ||
                      masteryFilter !== "all") &&
                      bank.questions.length > 0 && (
                        <p
                          className="muted"
                          style={{ fontSize: 13.5, margin: "0 0 12px" }}
                        >
                          顯示 {filteredQuestions.length} /{" "}
                          {bank.questions.length} 題
                        </p>
                      )}

                    {bank.questions.length === 0 ? (
                      <div className="empty-state">
                        <span className="empty-icon">
                          <FileQuestion size={22} />
                        </span>
                        <h2 className="empty-title">這個題庫還沒有題目</h2>
                        <p className="empty-desc">
                          可以逐題手動新增，或透過文字貼上／JSON 檔案一次匯入多題。
                        </p>
                        <div className="row" style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() =>
                              setQuestionModal({
                                question: createFreshQuestion(),
                                isNew: true,
                              })
                            }
                          >
                            <Plus size={16} />
                            新增第一題
                          </button>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => setBatchImportOpen(true)}
                          >
                            <Upload size={16} />
                            批次匯入題目
                          </button>
                        </div>
                      </div>
                    ) : filteredQuestions.length === 0 ? (
                      <div className="empty-state empty-state-compact">
                        <p className="empty-title">找不到符合條件的題目</p>
                        <p className="empty-desc">
                          試試其他關鍵字，或清除目前的篩選條件。
                        </p>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setFilter("");
                            setSelectedTag("");
                            setMasteryFilter("all");
                          }}
                        >
                          清除篩選條件
                        </button>
                      </div>
                    ) : (
                      <div className="stack">
                        {filteredQuestions.map(({ q, idx }) => {
                          const showExp = Boolean(expandedExplanations[q.id]);
                          const qMastery = currentBankMastery?.questions[q.id];
                          const isMastered = qMastery?.status === "mastered";
                          const practicedTotal =
                            (qMastery?.correctCount ?? 0) +
                            (qMastery?.wrongCount ?? 0);
                          const hasMeta =
                            q.tags.length > 0 ||
                            Boolean(q.source) ||
                            Boolean(q.explanation);
                          return (
                            <article className="question-card" key={q.id}>
                              <div className="question-card-head">
                                <div className="grow">
                                  <div className="question-card-meta">
                                    <span className="badge badge-neutral">
                                      #{idx + 1}
                                    </span>
                                    <span className="badge badge-accent">
                                      {q.answers.length > 1 ? "多選" : "單選"} ·
                                      正解 {q.answers.join("、")}
                                    </span>
                                    <span
                                      className={`badge ${isMastered ? "badge-success" : "badge-neutral"}`}
                                      title={
                                        practicedTotal > 0
                                          ? `答對 ${qMastery?.correctCount ?? 0} 次、答錯 ${qMastery?.wrongCount ?? 0} 次（淨答對 ${qMastery?.netScore ?? 0}）`
                                          : "尚未練習"
                                      }
                                    >
                                      {isMastered ? "熟練" : "普通"}
                                      {practicedTotal > 0
                                        ? ` · 對 ${qMastery?.correctCount ?? 0} / 錯 ${qMastery?.wrongCount ?? 0}`
                                        : ""}
                                    </span>
                                  </div>
                                  <p className="question-card-content">
                                    {q.content}
                                  </p>
                                </div>
                                <div
                                  className="row"
                                  style={{ gap: 6, flexShrink: 0 }}
                                >
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() =>
                                      setQuestionModal({
                                        question: q,
                                        isNew: false,
                                      })
                                    }
                                  >
                                    <Pencil size={13} />
                                    編輯
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    disabled={busy}
                                    onClick={() =>
                                      setConfirmState({
                                        title: "刪除此題目？",
                                        message:
                                          "題目將從此題庫移除；歷史試卷與複習紀錄會保留當時的題目快照。",
                                        confirmLabel: "確認刪除",
                                        danger: true,
                                        onConfirm: async () => {
                                          await mutate(
                                            {
                                              action: "question.delete",
                                              bankId: bank.id,
                                              id: q.id,
                                            },
                                            "題目已刪除",
                                          );
                                        },
                                      })
                                    }
                                  >
                                    <Trash2 size={13} />
                                    刪除
                                  </button>
                                </div>
                              </div>

                              <div className="q-options-preview">
                                {q.options.map((o) => {
                                  const isCorrect = q.answers.includes(o.id);
                                  return (
                                    <div
                                      key={o.id}
                                      className={`q-option-pill ${isCorrect ? "correct" : ""}`}
                                    >
                                      <span className="q-option-letter">
                                        {isCorrect ? `✓ ${o.id}.` : `${o.id}.`}
                                      </span>
                                      <span className="pre">{o.text}</span>
                                    </div>
                                  );
                                })}
                              </div>

                              {hasMeta && (
                                <div className="question-card-foot">
                                  <div className="row" style={{ gap: 6 }}>
                                    {q.tags.map((t) => (
                                      <span
                                        key={t}
                                        className="badge badge-neutral"
                                      >
                                        #{t}
                                      </span>
                                    ))}
                                    {q.source && (
                                      <span>來源：{q.source}</span>
                                    )}
                                  </div>
                                  {q.explanation && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={() =>
                                        setExpandedExplanations((prev) => ({
                                          ...prev,
                                          [q.id]: !prev[q.id],
                                        }))
                                      }
                                    >
                                      {showExp ? (
                                        <>
                                          收合解析
                                          <ChevronUp size={14} />
                                        </>
                                      ) : (
                                        <>
                                          查看解析
                                          <ChevronDown size={14} />
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              )}

                              {showExp && q.explanation && (
                                <div className="explanation-box">
                                  {q.explanation}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ==================== PRACTICE ==================== */}
            {view === "practice" && (
              <>
                {exam ? (
                  <Exam
                    exam={exam}
                    bankName={bankNameMap.get(exam.bankId) ?? "小考測驗"}
                    index={index}
                    setIndex={setIndex}
                    busy={busy}
                    modalOpen={Boolean(confirmState)}
                    save={(questionId, sel) => {
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              sessions: prev.sessions.map((s) =>
                                s.id === exam.id
                                  ? {
                                      ...s,
                                      answers: {
                                        ...s.answers,
                                        [questionId]: sel,
                                      },
                                    }
                                  : s,
                              ),
                            }
                          : prev,
                      );
                      saveQueueRef.current = saveQueueRef.current
                        .then(async () => {
                          await api({
                            action: "session.answer",
                            sessionId: exam.id,
                            questionId,
                            selected: sel,
                          });
                        })
                        .catch((e) => {
                          setError(
                            e instanceof Error ? e.message : "作答儲存失敗",
                          );
                        });
                    }}
                    onRequestSubmit={() => {
                      const answeredCount = Object.values(exam.answers).filter(
                        (a) => a.length > 0,
                      ).length;
                      const unanswered = exam.questions.length - answeredCount;
                      setConfirmState({
                        title: "確認交卷？",
                        message:
                          unanswered > 0
                            ? `還有 ${unanswered} 題尚未作答，交卷後未作答的題目將計為答錯。`
                            : "所有題目均已作答，交卷後將立即計算成績並顯示解析。",
                        confirmLabel: "確認交卷",
                        onConfirm: async () => {
                          await saveQueueRef.current;
                          await mutate(
                            { action: "session.submit", sessionId: exam.id },
                            "已交卷；小考不會改變每日間隔複習排程",
                          );
                        },
                      });
                    }}
                    exit={() => {
                      void saveQueueRef.current.then(() => setExamId(""));
                    }}
                  />
                ) : (
                  <>
                    <div className="page-header">
                      <div className="page-title-group">
                        <h1 className="page-title">小考練習</h1>
                        <p className="page-subtitle">
                          作答會自動儲存。試卷使用開始時的題目快照，日後修改題庫不會影響此份試卷。
                        </p>
                      </div>
                    </div>

                    <form
                      className="card"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!effectivePracticeBankId) return;
                        void perform(async () => {
                          const result = await api<Session>({
                            action: "session.start",
                            bankId: effectivePracticeBankId,
                            count: Number(practiceCount),
                            mode: practiceMode,
                            shuffleOptions: practiceOptionOrder === "random",
                            strategy: practiceStrategy,
                          });
                          await refresh();
                          setExamId(result.id);
                          setIndex(0);
                          window.scrollTo({ top: 0, behavior: "instant" });
                        });
                      }}
                    >
                      <div className="form-grid-practice">
                        <div className="field">
                          <label
                            className="field-label"
                            htmlFor="practice-bank"
                          >
                            <span>選擇題庫</span>
                          </label>
                          <div className="select-wrap">
                            <select
                              id="practice-bank"
                              className="select"
                              value={effectivePracticeBankId}
                              onChange={(e) => setPracticeBankId(e.target.value)}
                              disabled={!data.banks.length}
                              required
                            >
                              {data.banks.length === 0 ? (
                                <option value="">尚無可用題庫</option>
                              ) : (
                                data.banks.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}（{b.questions.length} 題）
                                  </option>
                                ))
                              )}
                            </select>
                            <ChevronDown size={16} className="select-chevron" />
                          </div>
                        </div>

                        <div className="field">
                          <label
                            className="field-label"
                            htmlFor="practice-count"
                          >
                            <span>出題數</span>
                          </label>
                          <input
                            id="practice-count"
                            className="input"
                            type="number"
                            min={1}
                            max={1000}
                            value={practiceCount}
                            onChange={(e) => setPracticeCount(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      <div className="field" style={{ marginTop: 6 }}>
                        <span className="field-label">練習模式</span>
                        <div className="mode-grid">
                          {(
                            [
                              [
                                "quiz",
                                "一般小考",
                                "從所選題庫隨機抽取指定題數進行測驗。",
                              ],
                              [
                                "wrong",
                                "錯題重練",
                                "僅抽出最近一次作答錯誤的題目加強複習。",
                              ],
                              [
                                "endless",
                                "無盡練習",
                                "連續隨機出題，適合大量刷題熟悉題感。",
                              ],
                            ] as [Session["mode"], string, string][]
                          ).map(([modeKey, title, desc]) => (
                            <label
                              key={modeKey}
                              className={`mode-card ${practiceMode === modeKey ? "selected" : ""}`}
                            >
                              <span className="mode-card-title">
                                <input
                                  type="radio"
                                  name="mode"
                                  value={modeKey}
                                  checked={practiceMode === modeKey}
                                  onChange={() => setPracticeMode(modeKey)}
                                  style={{ accentColor: "var(--accent)" }}
                                />
                                <span>{title}</span>
                              </span>
                              <span className="mode-card-desc">{desc}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {practiceMode !== "wrong" && (
                        <div className="field" style={{ marginTop: 14 }}>
                          <span className="field-label">出題策略</span>
                          <div className="mode-grid-2">
                            {(
                              [
                                [
                                  "weighted",
                                  "智慧加權（推薦）",
                                  "優先提高未練過與答錯題的出現機率，並降低熟練題比例。",
                                ],
                                [
                                  "random",
                                  "純隨機出題",
                                  "題庫內所有題目以相同機率隨機抽取。",
                                ],
                              ] as ["weighted" | "random", string, string][]
                            ).map(([strategyKey, title, desc]) => (
                              <label
                                key={strategyKey}
                                className={`mode-card ${practiceStrategy === strategyKey ? "selected" : ""}`}
                              >
                                <span className="mode-card-title">
                                  <input
                                    type="radio"
                                    name="strategy"
                                    value={strategyKey}
                                    checked={practiceStrategy === strategyKey}
                                    onChange={() =>
                                      setPracticeStrategy(strategyKey)
                                    }
                                    style={{ accentColor: "var(--accent)" }}
                                  />
                                  <span>{title}</span>
                                </span>
                                <span className="mode-card-desc">{desc}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="field" style={{ marginTop: 14 }}>
                        <span className="field-label">選項順序</span>
                        <div className="mode-grid-2">
                          {(
                            [
                              [
                                "default",
                                "預設順序",
                                "依照題庫原本的選項順序顯示。",
                              ],
                              [
                                "random",
                                "隨機順序",
                                "打亂每題選項順序並自動重新對應正確答案。",
                              ],
                            ] as ["default" | "random", string, string][]
                          ).map(([orderKey, title, desc]) => (
                            <label
                              key={orderKey}
                              className={`mode-card ${practiceOptionOrder === orderKey ? "selected" : ""}`}
                            >
                              <span className="mode-card-title">
                                <input
                                  type="radio"
                                  name="optionOrder"
                                  value={orderKey}
                                  checked={practiceOptionOrder === orderKey}
                                  onChange={() =>
                                    setPracticeOptionOrder(orderKey)
                                  }
                                  style={{ accentColor: "var(--accent)" }}
                                />
                                <span>{title}</span>
                              </span>
                              <span className="mode-card-desc">{desc}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {selectedPracticeBank &&
                        selectedPracticeBank.questions.length === 0 && (
                          <div
                            className="banner warning"
                            style={{ marginTop: 14, marginBottom: 14 }}
                          >
                            <span className="banner-content">
                              <AlertCircle size={16} />
                              <span>
                                「{selectedPracticeBank.name}」目前還沒有題目。
                              </span>
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                openBankDetail(selectedPracticeBank.id)
                              }
                            >
                              前往新增題目
                            </button>
                          </div>
                        )}

                      <div className="row-center" style={{ marginTop: 18 }}>
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={
                            busy ||
                            !selectedPracticeBank ||
                            selectedPracticeBank.questions.length === 0
                          }
                        >
                          <Play size={15} />
                          開始測驗
                        </button>
                        {!data.banks.length && (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => navigateTo("banks")}
                          >
                            先去建立題庫
                          </button>
                        )}
                      </div>
                    </form>

                    <div className="section-header">
                      <h2 className="section-title">未完成測驗</h2>
                    </div>

                    {incompleteSessions.length === 0 ? (
                      <div className="empty-state empty-state-compact">
                        <p className="empty-desc">目前沒有未完成的測驗。</p>
                      </div>
                    ) : (
                      <div className="stack">
                        {incompleteSessions.map((s) => (
                          <article
                            key={s.id}
                            className="card card-compact row-between"
                          >
                            <div className="stack-sm" style={{ gap: 4 }}>
                              <div className="row" style={{ gap: 8 }}>
                                <strong>
                                  {bankNameMap.get(s.bankId) ?? "已刪除的題庫"}
                                </strong>
                                <span className="badge badge-neutral">
                                  {MODE_LABELS[s.mode]}
                                </span>
                                <span className="badge badge-accent">
                                  已作答 {Object.keys(s.answers).length} /{" "}
                                  {s.questions.length} 題
                                </span>
                              </div>
                              <span className="muted" style={{ fontSize: 13 }}>
                                {new Date(s.startedAt).toLocaleString()}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => {
                                setExamId(s.id);
                                setIndex(0);
                                window.scrollTo({
                                  top: 0,
                                  behavior: "instant",
                                });
                              }}
                            >
                              <Play size={14} />
                              繼續作答
                            </button>
                          </article>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ==================== DAILY REVIEW ==================== */}
            {view === "review" && (
              <>
                <div className="page-header">
                  <div className="page-title-group">
                    <div className="page-title-row">
                      <h1 className="page-title">每日複習</h1>
                      <span className="badge badge-accent">
                        到期 {data.queue.due.length} 題
                      </span>
                      <span className="badge badge-neutral">
                        今日剩餘新題額度 {data.queue.remainingNew}
                      </span>
                    </div>
                    <p className="page-subtitle">
                      依間隔複習排程安排每日題目。答錯的題目會在 10 分鐘後再次出現。
                    </p>
                  </div>
                </div>

                {reviewQuestion ? (
                  <section className="card" key={reviewQuestion.id}>
                    <div className="row" style={{ marginBottom: 12, gap: 8 }}>
                      {questionInfoMap.get(reviewQuestion.id)?.bankName && (
                        <span className="badge badge-neutral">
                          {questionInfoMap.get(reviewQuestion.id)?.bankName}
                        </span>
                      )}
                      <span className="badge badge-accent">
                        {reviewQuestion.answers.length > 1
                          ? "多選題"
                          : "單選題"}
                      </span>
                    </div>

                    <h2
                      style={{
                        margin: "0 0 8px",
                        fontSize: 20,
                        lineHeight: 1.45,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {reviewQuestion.content}
                    </h2>

                    <Options
                      question={reviewQuestion}
                      selected={selected}
                      disabled={busy || revealed}
                      revealed={revealed}
                      showShortcuts={!revealed}
                      change={setSelected}
                    />

                    {!revealed ? (
                      <div className="row-center">
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busy || !selected.length}
                          onClick={() => setRevealed(true)}
                        >
                          看答案與解析
                        </button>
                      </div>
                    ) : (
                      <div className="stack">
                        <div
                          className={`banner ${
                            equalAnswers(reviewQuestion.answers, selected)
                              ? ""
                              : "error"
                          }`}
                          style={{ marginBottom: 0 }}
                        >
                          <span className="banner-content">
                            {equalAnswers(reviewQuestion.answers, selected) ? (
                              <CheckCircle2 size={17} />
                            ) : (
                              <AlertCircle size={17} />
                            )}
                            <span>
                              {equalAnswers(reviewQuestion.answers, selected)
                                ? "答對了"
                                : "答錯了"}{" "}
                              · 正解：{reviewQuestion.answers.join("、")}
                            </span>
                          </span>
                        </div>

                        <div className="explanation-box">
                          {reviewQuestion.explanation || "這題尚未提供解析。"}
                        </div>

                        <div>
                          <p
                            style={{
                              margin: "4px 0 0",
                              fontSize: 14,
                              fontWeight: 600,
                            }}
                          >
                            剛才的記憶程度如何？（答錯僅能選擇重新學習，猜對也可重學）
                          </p>
                          <div className="rating-grid">
                            {(
                              [
                                ["again", "重新學習", "10 分鐘後"],
                                ["hard", "困難", "較短間隔"],
                                ["good", "普通", "標準間隔"],
                                ["easy", "容易", "較長間隔"],
                              ] as [Rating, string, string][]
                            ).map(([rating, label, sub]) => {
                              const isWrong = !equalAnswers(
                                reviewQuestion.answers,
                                selected,
                              );
                              return (
                                <button
                                  key={rating}
                                  type="button"
                                  className={`rating-btn ${rating === "again" ? "again" : ""}`}
                                  disabled={
                                    busy || (rating !== "again" && isWrong)
                                  }
                                  onClick={() =>
                                    void perform(async () => {
                                      await mutate(
                                        {
                                          action: "review",
                                          questionId: reviewQuestion.id,
                                          revision: reviewQuestion.revision,
                                          lastReview:
                                            data.progress.find(
                                              (p) =>
                                                p.questionId ===
                                                reviewQuestion.id,
                                            )?.lastReview ?? null,
                                          selected,
                                          rating,
                                        },
                                        "已安排下次複習",
                                      );
                                      setSelected([]);
                                      setRevealed(false);
                                      setReviewId("");
                                    })
                                  }
                                >
                                  <strong>{label}</strong>
                                  <span>{sub}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </section>
                ) : (
                  <section className="empty-state">
                    <span className="empty-icon">
                      <Check size={22} />
                    </span>
                    <h2 className="empty-title">目前沒有待複習題目</h2>
                    <p className="empty-desc">
                      可以建立或匯入更多題目、調整每日新題上限，或稍後再回來檢查到期題。
                    </p>
                    <div className="row" style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => void perform(refresh)}
                      >
                        <RefreshCw size={15} />
                        重新檢查到期題
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft"
                        onClick={() => navigateTo("banks")}
                      >
                        前往管理題庫
                      </button>
                    </div>
                  </section>
                )}

                <div className="section-header">
                  <h2 className="section-title">下次複習排程</h2>
                </div>

                {data.progress.length === 0 ? (
                  <div className="empty-state empty-state-compact">
                    <p className="empty-desc">
                      完成每日複習後，題目的下次複習時間會顯示在這裡。
                    </p>
                  </div>
                ) : (
                  <div className="stack">
                    {data.progress
                      .slice()
                      .sort((a, b) => a.due.localeCompare(b.due))
                      .slice(0, 20)
                      .map((p) => {
                        const info = questionInfoMap.get(p.questionId);
                        return (
                          <article
                            key={p.questionId}
                            className="card card-compact row-between"
                          >
                            <div className="grow stack-sm" style={{ gap: 4 }}>
                              <strong>
                                {info?.content ?? "（題目已移除）"}
                              </strong>
                              <span className="muted" style={{ fontSize: 13 }}>
                                {info?.bankName ? `${info.bankName} · ` : ""}
                                已複習 {p.reviews} 次
                              </span>
                            </div>
                            <span className="badge badge-neutral">
                              <Clock size={12} />
                              {new Date(p.due).toLocaleString()}
                            </span>
                          </article>
                        );
                      })}
                  </div>
                )}
              </>
            )}

            {/* ==================== HISTORY ==================== */}
            {view === "history" && (
              <>
                <div className="page-header">
                  <div className="page-title-group">
                    <h1 className="page-title">歷史紀錄</h1>
                    <p className="page-subtitle">
                      檢視歷次小考作答快照與每日複習評級紀錄。
                    </p>
                  </div>
                  <div className="page-actions">
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy || completedSessionsCount === 0}
                      onClick={() =>
                        setConfirmState({
                          title: "清除已完成的小考紀錄？",
                          message:
                            "將移除所有已完成的小考紀錄；每日複習紀錄與間隔排程不受影響。",
                          confirmLabel: "確認清除",
                          danger: true,
                          onConfirm: async () => {
                            await mutate(
                              { action: "history.clear" },
                              "已清除已完成的小考紀錄",
                            );
                          },
                        })
                      }
                    >
                      <Trash2 size={14} />
                      清除已完成小考
                    </button>
                  </div>
                </div>

                <div className="section-header" style={{ marginTop: 4 }}>
                  <h2 className="section-title">小考紀錄</h2>
                </div>

                {data.sessions.length === 0 ? (
                  <div className="empty-state empty-state-compact">
                    <p className="empty-desc">尚無小考紀錄。</p>
                  </div>
                ) : (
                  <div className="stack">
                    {data.sessions
                      .slice()
                      .reverse()
                      .map((s) => {
                        const scoreBadgeClass =
                          s.score === null
                            ? "badge-warning"
                            : s.score >= 80
                              ? "badge-success"
                              : s.score >= 60
                                ? "badge-accent"
                                : "badge-danger";
                        return (
                          <article
                            key={s.id}
                            className="card card-compact row-between"
                          >
                            <div className="grow stack-sm" style={{ gap: 4 }}>
                              <div className="row" style={{ gap: 8 }}>
                                <strong>
                                  {bankNameMap.get(s.bankId) ?? "已刪除的題庫"}
                                </strong>
                                <span className="badge badge-neutral">
                                  {MODE_LABELS[s.mode]}
                                </span>
                                <span className={`badge ${scoreBadgeClass}`}>
                                  {s.score === null
                                    ? "未完成"
                                    : `${s.score.toFixed(1)} 分`}
                                </span>
                              </div>
                              <span className="muted" style={{ fontSize: 13 }}>
                                {new Date(s.startedAt).toLocaleString()} · 共{" "}
                                {s.questions.length} 題
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setExamId(s.id);
                                setIndex(0);
                                setView("practice");
                                window.scrollTo({
                                  top: 0,
                                  behavior: "instant",
                                });
                              }}
                            >
                              {s.completedAt ? "檢視試卷" : "繼續作答"}
                            </button>
                          </article>
                        );
                      })}
                  </div>
                )}

                <div className="section-header">
                  <h2 className="section-title">最近複習</h2>
                </div>

                {data.reviews.length === 0 ? (
                  <div className="empty-state empty-state-compact">
                    <p className="empty-desc">尚無每日複習紀錄。</p>
                  </div>
                ) : (
                  <div className="stack">
                    {data.reviews
                      .slice(-50)
                      .reverse()
                      .map((r) => (
                        <article key={r.id} className="card card-compact">
                          <div className="row-between" style={{ gap: 10 }}>
                            <strong className="grow">
                              {r.question.content}
                            </strong>
                            <div className="row" style={{ gap: 6 }}>
                              <span
                                className={`badge ${r.correct ? "badge-success" : "badge-danger"}`}
                              >
                                {r.correct ? "答對" : "答錯"}
                              </span>
                              <span className="badge badge-neutral">
                                {RATING_LABELS[r.rating]}
                              </span>
                            </div>
                          </div>
                          <p
                            className="muted"
                            style={{ fontSize: 13, margin: "6px 0 0" }}
                          >
                            複習時間：{new Date(r.at).toLocaleString()} ·
                            下次排程：{new Date(r.after.due).toLocaleString()}
                          </p>
                        </article>
                      ))}
                  </div>
                )}
              </>
            )}

            {/* ==================== SETTINGS & BACKUP ==================== */}
            {view === "settings" && (
              <>
                <div className="page-header">
                  <div className="page-title-group">
                    <h1 className="page-title">設定與備份</h1>
                    <p className="page-subtitle">
                      調整每日學習節奏，或匯出與還原完整的本機資料庫備份。
                    </p>
                  </div>
                </div>

                <form
                  className="card"
                  key={`${data.settings.dailyNew}-${data.settings.timeZone}`}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void perform(() =>
                      mutate(
                        {
                          action: "settings",
                          settings: {
                            dailyNew: Number(f.get("dailyNew")),
                            timeZone: f.get("timeZone"),
                          },
                        },
                        "設定已儲存",
                      ).then(() => undefined),
                    );
                  }}
                >
                  <h2
                    className="section-title"
                    style={{ marginBottom: 16 }}
                  >
                    學習排程設定
                  </h2>
                  <div className="form-grid-2">
                    <div className="field">
                      <label className="field-label" htmlFor="set-daily-new">
                        <span>每日新題上限（所有題庫合計）</span>
                      </label>
                      <input
                        id="set-daily-new"
                        className="input"
                        type="number"
                        name="dailyNew"
                        min={0}
                        max={100}
                        defaultValue={data.settings.dailyNew}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="set-timezone">
                        <span>學習日的時區</span>
                      </label>
                      <input
                        id="set-timezone"
                        className="input"
                        name="timeZone"
                        defaultValue={data.settings.timeZone}
                        required
                        placeholder="Asia/Taipei"
                      />
                    </div>
                  </div>
                  <div className="row-center" style={{ marginTop: 16 }}>
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn btn-primary"
                    >
                      儲存設定
                    </button>
                  </div>
                </form>

                <section className="card">
                  <h2 className="section-title" style={{ marginBottom: 8 }}>
                    完整備份與還原
                  </h2>
                  <p className="muted" style={{ margin: "0 0 18px" }}>
                    完整備份包含所有題庫、小考作答與複習進度。若只想分享單一題庫，請在「我的題庫」使用匯出功能。
                  </p>

                  <div className="stack">
                    <div className="row-center">
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() =>
                          void perform(async () => {
                            const response = await fetch(
                              "/api/workspace?backup=1",
                              { cache: "no-store" },
                            );
                            if (!response.ok) throw new Error("備份失敗");
                            downloadJson(
                              "quizmaker-backup.json",
                              await response.json(),
                            );
                            setNotice("已下載完整備份檔");
                          })
                        }
                      >
                        <Download size={16} />
                        下載完整備份（JSON）
                      </button>
                    </div>

                    <label
                      className={`file-dropzone ${busy ? "disabled" : ""}`}
                    >
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="sr-only"
                        disabled={busy}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (!f) return;
                          void perform(async () => {
                            if (f.size > 20 * 1024 * 1024)
                              throw new Error("檔案超過 20 MB");
                            const file = JSON.parse(await f.text());
                            const summary = await api<{
                              banks: number;
                              questions: number;
                              reviews: number;
                              sessions: number;
                            }>({ action: "restore.preview", file });
                            setRestore(file);
                            setRestoreFileName(f.name);
                            setRestoreSummary(
                              `${summary.banks} 個題庫、${summary.questions} 題、${summary.reviews} 筆複習、${summary.sessions} 份試卷`,
                            );
                          });
                        }}
                      />
                      <Upload size={20} color="var(--accent)" />
                      <strong style={{ fontSize: 14, color: "var(--ink)" }}>
                        {restoreFileName
                          ? `已選擇備份檔：${restoreFileName}`
                          : "點擊選擇完整備份檔進行還原"}
                      </strong>
                      <span className="field-hint">
                        支援 .json 備份檔（上限 20 MB），還原前會先顯示摘要供確認
                      </span>
                    </label>

                    {restore !== null && (
                      <div className="banner warning" style={{ marginBottom: 0 }}>
                        <div className="grow">
                          <strong>準備還原備份：</strong>
                          將以「{restoreSummary}」取代目前所有資料（系統會自動先將現有資料另存至 backups 資料夾）。
                        </div>
                        <div className="row" style={{ flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setRestore(null);
                              setRestoreFileName("");
                            }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-solid btn-sm"
                            disabled={busy}
                            onClick={() =>
                              setConfirmState({
                                title: "確定取代目前所有資料？",
                                message: `將還原 ${restoreSummary}。原本的資料會先自動備份到資料目錄的 backups 資料夾。`,
                                confirmLabel: "確認還原",
                                danger: true,
                                onConfirm: async () => {
                                  await mutate(
                                    {
                                      action: "restore.commit",
                                      file: restore,
                                      confirm: true,
                                    },
                                    "還原完成",
                                  );
                                  setRestore(null);
                                  setRestoreFileName("");
                                  setExamId("");
                                  setIndex(0);
                                  setSelected([]);
                                  setRevealed(false);
                                  setBankScreen("list");
                                },
                              })
                            }
                          >
                            確認還原
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                <section className="card">
                  <h2 className="section-title" style={{ marginBottom: 8 }}>
                    關於學習排程
                  </h2>
                  <p style={{ margin: "0 0 8px", color: "var(--ink-secondary)" }}>
                    目前使用 QuizMaker SM-2 inspired v1。重新學習為 10
                    分鐘；普通從 1 天、3 天開始，再依記憶難度延長。小考不影響每日複習排程。
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    資料儲存在執行此應用的電腦本機資料庫中，不需帳號即可離線使用。
                  </p>
                </section>
              </>
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        QuizMaker · 本機學習工具 · 題庫由你掌握
      </footer>

      {/* ==================== MODALS ==================== */}
      {bankModal && (
        <BankFormModal
          bank={bankModal.mode === "edit" ? bankModal.bank : undefined}
          initialTab={
            bankModal.mode === "create" ? bankModal.initialTab : "empty"
          }
          busy={busy}
          onClose={() => setBankModal(null)}
          onSaveMeta={async ({ id, name, description }) => {
            setBusy(true);
            setError("");
            setNotice("");
            try {
              const saved = await mutate<Bank>(
                { action: "bank.save", id, name, description },
                id ? "題庫資訊已更新" : `已建立題庫「${name}」`,
              );
              setBankModal(null);
              if (!id) {
                openBankDetail(saved.id, true);
              }
            } finally {
              setBusy(false);
            }
          }}
          onCreateWithQuestions={async (file: BankFile) => {
            setBusy(true);
            setError("");
            setNotice("");
            try {
              const created = await mutate<Bank>(
                { action: "import.commit", file },
                `已建立題庫「${file.bank.name}」並匯入 ${file.bank.questions.length} 題`,
              );
              setBankModal(null);
              openBankDetail(created.id, true);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {batchImportOpen && bank && (
        <BatchImportModal
          bank={bank}
          busy={busy}
          onClose={() => setBatchImportOpen(false)}
          onCommit={async (file, addedCount) => {
            setBusy(true);
            setError("");
            setNotice("");
            try {
              await mutate(
                { action: "import.commit", file },
                `已成功匯入 ${addedCount} 題至「${bank.name}」`,
              );
              setBatchImportOpen(false);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {questionModal && bank && (
        <QuestionModal
          key={`${questionModal.question.id}-${questionModal.question.revision}`}
          question={questionModal.question}
          isNew={questionModal.isNew}
          busy={busy}
          onClose={() => setQuestionModal(null)}
          onSave={async (q, keepOpen) => {
            setBusy(true);
            setError("");
            try {
              await mutate(
                { action: "question.save", bankId: bank.id, question: q },
                questionModal.isNew ? "已新增題目" : "題目已更新",
              );
              if (!keepOpen) setQuestionModal(null);
              return true;
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          busy={busy}
          onClose={() => setConfirmState(null)}
          onConfirm={() => {
            const action = confirmState.onConfirm;
            void perform(async () => {
              await action();
              setConfirmState(null);
            });
          }}
        />
      )}
    </div>
  );
}

function isTextInputElement(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return type !== "radio" && type !== "checkbox" && type !== "button";
  }
  return false;
}

function Options({
  question,
  selected,
  disabled,
  revealed = false,
  showShortcuts = false,
  change,
}: {
  question: Question;
  selected: string[];
  disabled: boolean;
  revealed?: boolean;
  showShortcuts?: boolean;
  change: (v: string[]) => void;
}) {
  return (
    <fieldset className="option-list" disabled={disabled}>
      <legend>
        {question.answers.length > 1 ? "多選題，請勾選所有正確答案" : "單選題"}
      </legend>
      {question.options.map((o, idx) => {
        const isChosen = selected.includes(o.id);
        const isCorrect = question.answers.includes(o.id);
        let stateClass = "";
        if (revealed) {
          if (isCorrect) stateClass = "correct-reveal";
          else if (isChosen) stateClass = "wrong-reveal";
        } else if (isChosen) {
          stateClass = "chosen";
        }

        return (
          <label
            className={`option-choice ${stateClass} ${disabled ? "disabled" : ""}`}
            key={o.id}
          >
            <input
              type={question.answers.length > 1 ? "checkbox" : "radio"}
              name={`answer-${question.id}`}
              checked={isChosen}
              onChange={() =>
                change(
                  question.answers.length === 1
                    ? [o.id]
                    : isChosen
                      ? selected.filter((id) => id !== o.id)
                      : [...selected, o.id],
                )
              }
            />
            <span className="option-key">{o.id}.</span>
            <span className="grow pre">{o.text}</span>
            {showShortcuts && !revealed && idx < 9 && (
              <span className="option-kbd" aria-hidden="true">
                {idx + 1}
              </span>
            )}
          </label>
        );
      })}
    </fieldset>
  );
}

function Exam({
  exam,
  bankName,
  index,
  setIndex,
  busy,
  modalOpen,
  save,
  onRequestSubmit,
  exit,
}: {
  exam: Session;
  bankName: string;
  index: number;
  setIndex: (n: number) => void;
  busy: boolean;
  modalOpen: boolean;
  save: (id: string, v: string[]) => void;
  onRequestSubmit: () => void;
  exit: () => void;
}) {
  const q = exam.questions[index];
  const selected = useMemo(
    () => exam.answers[q.id] ?? [],
    [exam.answers, q.id],
  );
  const answeredCount = Object.values(exam.answers).filter(
    (a) => a.length > 0,
  ).length;
  const progressPct = Math.round(
    (answeredCount / exam.questions.length) * 100,
  );
  const completed = Boolean(exam.completedAt);
  const isLast = index === exam.questions.length - 1;

  useEffect(() => {
    if (modalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (isTextInputElement(e.target)) return;

      if (e.key === "ArrowLeft") {
        if (index > 0) {
          e.preventDefault();
          setIndex(index - 1);
        }
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (!isLast) {
          setIndex(index + 1);
        } else if (!completed && !busy) {
          onRequestSubmit();
        }
        return;
      }

      if (e.key === "Enter") {
        e.preventDefault();
        if (!isLast) {
          setIndex(index + 1);
        } else if (!completed && !busy) {
          onRequestSubmit();
        }
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (!completed && !busy && q.answers.length === 1 && selected.length === 1) {
          const currentIdx = q.options.findIndex((o) => o.id === selected[0]);
          if (currentIdx !== -1) {
            e.preventDefault();
            const delta = e.key === "ArrowDown" ? 1 : -1;
            const nextIdx =
              (currentIdx + delta + q.options.length) % q.options.length;
            save(q.id, [q.options[nextIdx].id]);
          }
        }
        return;
      }

      if (!completed && !busy && /^[1-9]$/.test(e.key)) {
        const optionIdx = Number(e.key) - 1;
        if (optionIdx < q.options.length) {
          e.preventDefault();
          const optionId = q.options[optionIdx].id;
          const nextSelected =
            q.answers.length === 1
              ? [optionId]
              : selected.includes(optionId)
                ? selected.filter((id) => id !== optionId)
                : [...selected, optionId];
          save(q.id, nextSelected);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    modalOpen,
    index,
    isLast,
    completed,
    busy,
    q,
    selected,
    setIndex,
    save,
    onRequestSubmit,
  ]);

  return (
    <>
      <div className="back-row">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={exit}
        >
          <ArrowLeft size={15} />
          {completed ? "返回小考練習" : "返回（保留作答進度）"}
        </button>
      </div>

      <section className="card">
        <div className="row-between">
          <div className="row" style={{ gap: 8 }}>
            <strong style={{ fontSize: 16 }}>{bankName}</strong>
            <span className="badge badge-neutral">
              {MODE_LABELS[exam.mode]}
            </span>
          </div>
          <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>
            第 {index + 1} / {exam.questions.length} 題 · 已作答{" "}
            {answeredCount} 題
          </span>
        </div>

        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="question-dots" aria-label="題目快速跳轉">
          {exam.questions.map((item, i) => {
            const ans = exam.answers[item.id] ?? [];
            let dotClass = "";
            if (completed) {
              dotClass = equalAnswers(item.answers, ans) ? "correct" : "wrong";
            } else if (ans.length > 0) {
              dotClass = "answered";
            }
            return (
              <button
                key={item.id}
                type="button"
                className={`q-dot ${dotClass} ${i === index ? "current" : ""}`}
                onClick={() => setIndex(i)}
                aria-label={`跳至第 ${i + 1} 題`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>

        {completed && (
          <div className="banner" style={{ marginBottom: 18 }}>
            <span className="banner-content">
              <CheckCircle2 size={17} />
              <span>
                已交卷 · 得分{" "}
                <strong>{exam.score?.toFixed(1)} 分</strong>
              </span>
            </span>
          </div>
        )}

        <h2
          style={{
            margin: "0 0 8px",
            fontSize: 20,
            lineHeight: 1.45,
            whiteSpace: "pre-wrap",
          }}
        >
          {q.content}
        </h2>

        <Options
          question={q}
          selected={selected}
          disabled={busy || completed}
          revealed={completed}
          showShortcuts={!completed}
          change={(v) => save(q.id, v)}
        />

        {completed && (
          <div className="stack" style={{ marginBottom: 20 }}>
            <div
              className={`banner ${equalAnswers(q.answers, selected) ? "" : "error"}`}
              style={{ marginBottom: 0 }}
            >
              <span className="banner-content">
                {equalAnswers(q.answers, selected) ? (
                  <CheckCircle2 size={17} />
                ) : (
                  <AlertCircle size={17} />
                )}
                <span>
                  {equalAnswers(q.answers, selected)
                    ? "答對"
                    : "答錯或未作答"}{" "}
                  · 正解：{q.answers.join("、")}
                </span>
              </span>
            </div>
            {q.explanation && (
              <div className="explanation-box">{q.explanation}</div>
            )}
          </div>
        )}

        <div className="row-between">
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy || index === 0}
              onClick={() => setIndex(index - 1)}
            >
              上一題
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || index === exam.questions.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              下一題
            </button>
          </div>
          {!completed && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={onRequestSubmit}
            >
              交卷計分
            </button>
          )}
        </div>

        <div className="kbd-hint" aria-label="鍵盤快捷鍵說明">
          {!completed && (
            <span>
              <kbd className="kbd">1</kbd>–
              <kbd className="kbd">{Math.min(q.options.length, 9)}</kbd>{" "}
              選擇選項
            </span>
          )}
          {!completed && q.answers.length === 1 && (
            <span>
              <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> 切換選項
            </span>
          )}
          <span>
            <kbd className="kbd">←</kbd> <kbd className="kbd">→</kbd> 切換前後題
          </span>
          <span>
            <kbd className="kbd">Enter</kbd>{" "}
            {completed ? "下一題" : isLast ? "交卷確認" : "下一題"}
          </span>
        </div>
      </section>
    </>
  );
}
