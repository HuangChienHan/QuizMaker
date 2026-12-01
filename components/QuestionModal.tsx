"use client";

import { useState } from "react";
import { AlertCircle, Check, Plus, Trash2 } from "lucide-react";
import type { Question } from "@/lib/core/model";
import { Modal } from "./Modal";

export function createFreshQuestion(): Question {
  return {
    id: crypto.randomUUID(),
    content: "",
    options: [
      { id: "A", text: "" },
      { id: "B", text: "" },
      { id: "C", text: "" },
      { id: "D", text: "" },
    ],
    answers: [],
    explanation: "",
    source: "",
    tags: [],
    revision: 1,
  };
}

export default function QuestionModal({
  question,
  isNew,
  busy,
  onClose,
  onSave,
}: {
  question: Question;
  isNew: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (q: Question, keepOpen: boolean) => Promise<boolean>;
}) {
  const [q, setQ] = useState<Question>(() => structuredClone(question));
  const [tagsInput, setTagsInput] = useState(() => question.tags.join(", "));
  const [localError, setLocalError] = useState("");

  function normalizeAndValidate(): Question | null {
    const content = q.content.trim();
    if (!content) {
      setLocalError("請輸入題目內容（題幹）。");
      return null;
    }
    const filledOptions = q.options.map((o) => ({
      id: o.id,
      text: o.text.trim(),
    }));
    if (filledOptions.some((o) => !o.text)) {
      setLocalError("每個選項都需要填寫內容，不需要的選項可以先移除。");
      return null;
    }
    const validAnswers = q.answers.filter((a) =>
      filledOptions.some((o) => o.id === a),
    );
    if (!validAnswers.length) {
      setLocalError("請至少點選一個正確答案。");
      return null;
    }
    const tags = tagsInput
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    setLocalError("");
    return {
      ...q,
      content,
      options: filledOptions,
      answers: validAnswers,
      explanation: q.explanation.trim(),
      source: q.source.trim(),
      tags,
    };
  }

  async function handleSubmit(keepOpen: boolean) {
    const normalized = normalizeAndValidate();
    if (!normalized) return;
    try {
      const ok = await onSave(normalized, keepOpen);
      if (ok && keepOpen) {
        setQ(createFreshQuestion());
        setTagsInput("");
        setLocalError("");
      }
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "儲存失敗，請檢查內容");
    }
  }

  function toggleAnswer(optionId: string) {
    setQ((prev) => ({
      ...prev,
      answers: prev.answers.includes(optionId)
        ? prev.answers.filter((a) => a !== optionId)
        : [...prev.answers, optionId],
    }));
    if (localError) setLocalError("");
  }

  function addOption() {
    const nextId = Array.from({ length: 26 }, (_, i) =>
      String.fromCharCode(65 + i),
    ).find((id) => !q.options.some((o) => o.id === id));
    if (!nextId) return;
    setQ((prev) => ({
      ...prev,
      options: [...prev.options, { id: nextId, text: "" }],
    }));
  }

  const answerStatus =
    q.answers.length === 0
      ? { label: "尚未設定正解", cls: "badge-warning" }
      : q.answers.length === 1
        ? { label: `單選題 · 正解 ${q.answers[0]}`, cls: "badge-accent" }
        : {
            label: `多選題 · 正解 ${q.answers.join("、")}`,
            cls: "badge-accent",
          };

  return (
    <Modal
      title={isNew ? "新增題目" : "編輯題目"}
      size="md"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <span className="field-hint">
            {q.answers.length === 0
              ? "提示：點擊選項左側按鈕設定正確答案"
              : "已設定正確答案"}
          </span>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={onClose}
            >
              取消
            </button>
            {isNew && (
              <button
                type="button"
                className="btn btn-soft"
                disabled={busy}
                onClick={() => void handleSubmit(true)}
              >
                儲存並新增下一題
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleSubmit(false)}
            >
              {busy ? "儲存中…" : "儲存題目"}
            </button>
          </div>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit(false);
        }}
      >
        {localError && (
          <div role="alert" className="banner error">
            <span className="banner-content">
              <AlertCircle size={16} />
              <span>{localError}</span>
            </span>
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="q-content">
            <span>題目內容</span>
          </label>
          <textarea
            id="q-content"
            className="textarea"
            rows={3}
            placeholder="輸入題目敘述…"
            value={q.content}
            onChange={(e) => setQ({ ...q, content: e.target.value })}
            autoFocus
            required
          />
        </div>

        <div className="field">
          <div className="field-label">
            <span>選項與正確答案</span>
            <span className={`badge ${answerStatus.cls}`}>
              {answerStatus.label}
            </span>
          </div>
          <p className="field-hint">
            點擊左側代號按鈕標記正確答案；勾選 2 個以上將自動作為多選題。選項支援按 Enter 換行。
          </p>

          <div className="stack-sm" style={{ marginTop: 6 }}>
            {q.options.map((o) => {
              const isCorrect = q.answers.includes(o.id);
              return (
                <div className="option-editor-row" key={o.id}>
                  <button
                    type="button"
                    className={`answer-toggle ${isCorrect ? "selected" : ""}`}
                    aria-pressed={isCorrect}
                    title={isCorrect ? "取消正解" : "設為正確答案"}
                    onClick={() => toggleAnswer(o.id)}
                  >
                    {isCorrect && <Check size={14} />}
                    <span>{o.id}</span>
                  </button>
                  <textarea
                    className="textarea textarea-option grow"
                    rows={Math.min(Math.max(o.text.split("\n").length, 1), 6)}
                    aria-label={`選項 ${o.id}`}
                    placeholder={`輸入選項 ${o.id} 內容…`}
                    value={o.text}
                    onChange={(e) =>
                      setQ({
                        ...q,
                        options: q.options.map((v) =>
                          v.id === o.id ? { ...v, text: e.target.value } : v,
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={`移除選項 ${o.id}`}
                    title="移除此選項"
                    disabled={q.options.length <= 2}
                    onClick={() =>
                      setQ({
                        ...q,
                        options: q.options.filter((v) => v.id !== o.id),
                        answers: q.answers.filter((a) => a !== o.id),
                      })
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="row-center" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={q.options.length >= 26}
              onClick={addOption}
            >
              <Plus size={14} />
              新增選項
            </button>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="q-explanation">
            <span>解析（選填）</span>
          </label>
          <textarea
            id="q-explanation"
            className="textarea"
            rows={2}
            placeholder="作答後顯示的解說或記憶重點…"
            value={q.explanation}
            onChange={(e) => setQ({ ...q, explanation: e.target.value })}
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label className="field-label" htmlFor="q-source">
              <span>來源（選填）</span>
            </label>
            <input
              id="q-source"
              className="input"
              placeholder="例如：113 年考古題、第 3 章"
              value={q.source}
              onChange={(e) => setQ({ ...q, source: e.target.value })}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="q-tags">
              <span>標籤（以逗號分隔）</span>
            </label>
            <input
              id="q-tags"
              className="input"
              placeholder="例如：文法, 易錯, 必考"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
