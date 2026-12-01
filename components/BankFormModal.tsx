"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  FolderPlus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  bankFile,
  type Bank,
  type BankFile,
  type Question,
} from "@/lib/core/model";
import { parseText } from "@/lib/core/importers";
import { IMPORT_PROMPT, TEXT_IMPORT_PROMPT } from "@/lib/core/import-prompt";
import { Modal } from "./Modal";

type CreateTab = "empty" | "text" | "json";

export default function BankFormModal({
  bank,
  initialTab = "empty",
  busy,
  onClose,
  onSaveMeta,
  onCreateWithQuestions,
}: {
  bank?: Bank;
  initialTab?: CreateTab;
  busy: boolean;
  onClose: () => void;
  onSaveMeta: (data: {
    id?: string;
    name: string;
    description: string;
  }) => Promise<void>;
  onCreateWithQuestions?: (file: BankFile) => Promise<void>;
}) {
  const isEdit = Boolean(bank);
  const [tab, setTab] = useState<CreateTab>(initialTab);
  const [name, setName] = useState(bank?.name ?? "");
  const [description, setDescription] = useState(bank?.description ?? "");
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsedQuestions, setParsedQuestions] = useState<Question[] | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  function handleParsePreview() {
    try {
      const trimmedName = name.trim() || "未命名題庫";
      const tempId = crypto.randomUUID();
      let questions: Question[];
      if (tab === "text") {
        const parsed = parseText(rawText, trimmedName, tempId, () =>
          crypto.randomUUID(),
        );
        questions = parsed.bank.questions;
      } else {
        const parsed = bankFile(JSON.parse(rawText));
        if (!name.trim() && parsed.bank.name) setName(parsed.bank.name);
        if (!description.trim() && parsed.bank.description)
          setDescription(parsed.bank.description);
        questions = parsed.bank.questions.map((q) => ({
          ...q,
          id: crypto.randomUUID(),
          revision: 1,
        }));
      }
      if (!questions.length) {
        throw new Error("未解析出任何題目，請檢查輸入內容。");
      }
      setParsedQuestions(questions);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "無法解析內容，請檢查格式");
    }
  }

  async function handleJsonFiles(files: File[]) {
    if (!files.length) return;
    try {
      const totalSize = files.reduce((sum, f) => sum + f.size, 0);
      if (totalSize > 20 * 1024 * 1024) {
        throw new Error("所有檔案合計超過 20 MB");
      }

      const mergedQuestions: Question[] = [];
      let firstBankName = "";
      let firstBankDesc = "";
      let singleRawContent = "";

      for (const file of files) {
        try {
          const content = await file.text();
          if (files.length === 1) singleRawContent = content;
          const parsed = bankFile(JSON.parse(content));
          if (!firstBankName && parsed.bank.name) {
            firstBankName = parsed.bank.name;
          }
          if (!firstBankDesc && parsed.bank.description) {
            firstBankDesc = parsed.bank.description;
          }
          mergedQuestions.push(
            ...parsed.bank.questions.map((q) => ({
              ...q,
              id: crypto.randomUUID(),
              revision: 1,
            })),
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "格式不正確";
          throw new Error(`檔案「${file.name}」讀取失敗：${msg}`);
        }
      }

      if (!mergedQuestions.length) {
        throw new Error("所選檔案中沒有包含任何題目。");
      }

      const resolvedName = name.trim() || firstBankName || "未命名題庫";
      const resolvedDesc = description.trim() || firstBankDesc;
      if (!name.trim() && firstBankName) setName(firstBankName);
      if (!description.trim() && firstBankDesc) setDescription(firstBankDesc);

      setFileName(
        files.length === 1
          ? files[0].name
          : `${files.length} 個檔案（${files.map((f) => f.name).join("、")}）`,
      );
      setRawText(
        files.length === 1
          ? singleRawContent
          : JSON.stringify(
              {
                format: "quizmaker-bank",
                version: 1,
                bank: {
                  id: crypto.randomUUID(),
                  name: resolvedName,
                  description: resolvedDesc,
                  questions: mergedQuestions,
                },
              },
              null,
              2,
            ),
      );
      setParsedQuestions(mergedQuestions);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "無法讀取 JSON 檔案");
    }
  }

  async function handleSubmit() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("請輸入題庫名稱。");
      return;
    }

    try {
      setError("");
      if (isEdit || tab === "empty") {
        await onSaveMeta({
          id: bank?.id,
          name: trimmedName,
          description: description.trim(),
        });
        return;
      }

      if (!parsedQuestions || !parsedQuestions.length) {
        setError("請先解析預覽並確認至少 1 題，或切換為「空白題庫」。");
        return;
      }

      const file: BankFile = bankFile({
        format: "quizmaker-bank",
        version: 1,
        bank: {
          id: crypto.randomUUID(),
          name: trimmedName,
          description: description.trim(),
          questions: parsedQuestions,
        },
      });
      if (onCreateWithQuestions) {
        await onCreateWithQuestions(file);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失敗，請檢查內容");
    }
  }

  function updateParsedQuestion(id: string, patch: Partial<Question>) {
    setParsedQuestions((prev) =>
      prev ? prev.map((q) => (q.id === id ? { ...q, ...patch } : q)) : null,
    );
  }

  async function copyPrompt(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  const inPreviewStep = !isEdit && tab !== "empty" && parsedQuestions !== null;

  return (
    <Modal
      title={isEdit ? "編輯題庫資訊" : "建立題庫"}
      size={isEdit || tab === "empty" ? "sm" : "lg"}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <div>
            {inPreviewStep && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => {
                  setParsedQuestions(null);
                  setError("");
                }}
              >
                <ArrowLeft size={15} />
                返回修改來源
              </button>
            )}
          </div>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={onClose}
            >
              取消
            </button>
            {!isEdit && tab !== "empty" && !inPreviewStep ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !rawText.trim()}
                onClick={handleParsePreview}
              >
                解析並預覽
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void handleSubmit()}
              >
                {busy
                  ? "儲存中…"
                  : isEdit
                    ? "儲存變更"
                    : tab === "empty"
                      ? "建立題庫"
                      : `建立題庫（匯入 ${parsedQuestions?.length ?? 0} 題）`}
              </button>
            )}
          </div>
        </>
      }
    >
      {error && (
        <div role="alert" className="banner error">
          <span className="banner-content">
            <AlertCircle size={16} />
            <span>{error}</span>
          </span>
        </div>
      )}

      {!isEdit && (
        <div style={{ marginBottom: 18 }}>
          <div className="tabs" role="tablist" aria-label="建立方式">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "empty"}
              className={`tab ${tab === "empty" ? "active" : ""}`}
              onClick={() => {
                setTab("empty");
                setParsedQuestions(null);
                setError("");
              }}
            >
              <FolderPlus size={15} />
              空白題庫
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "text"}
              className={`tab ${tab === "text" ? "active" : ""}`}
              onClick={() => {
                setTab("text");
                setParsedQuestions(null);
                setError("");
              }}
            >
              <FileText size={15} />
              貼入文字
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "json"}
              className={`tab ${tab === "json" ? "active" : ""}`}
              onClick={() => {
                setTab("json");
                setParsedQuestions(null);
                setError("");
              }}
            >
              <FileJson size={15} />
              匯入 JSON
            </button>
          </div>
        </div>
      )}

      <div className={tab !== "empty" && !isEdit ? "form-grid-2" : ""}>
        <div className="field">
          <label className="field-label" htmlFor="bank-name-input">
            <span>題庫名稱</span>
          </label>
          <input
            id="bank-name-input"
            className="input"
            maxLength={200}
            placeholder="例如：多益高頻單字、資訊安全考古題"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="bank-desc-input">
            <span>題庫說明（選填）</span>
          </label>
          {tab !== "empty" && !isEdit ? (
            <input
              id="bank-desc-input"
              className="input"
              maxLength={2000}
              placeholder="簡短記錄來源或用途"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          ) : (
            <textarea
              id="bank-desc-input"
              className="textarea"
              rows={3}
              maxLength={2000}
              placeholder="簡短記錄這個題庫的用途或範圍…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </div>
      </div>

      {!isEdit && tab === "empty" && (
        <p className="field-hint" style={{ marginTop: 4 }}>
          建立後會直接進入題庫頁面，隨時可以逐題新增或批次匯入題目。
        </p>
      )}

      {!isEdit && tab === "text" && !inPreviewStep && (
        <div className="stack" style={{ marginTop: 12 }}>
          <div className="row-between">
            <span className="field-hint">
              使用「§§」欄位標記與「§§§」分隔題目，不易與題幹或選項內容衝突（亦相容舊格式）。
            </span>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => void copyPrompt(TEXT_IMPORT_PROMPT)}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "已複製 AI 轉換提示詞" : "複製 AI 轉換提示詞"}
            </button>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="create-text-input">
              <span>貼入題目文字</span>
            </label>
            <textarea
              id="create-text-input"
              className="textarea"
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                "§§Q 台灣的首都是哪裡？\n§§A 台北\n§§B 台南\n§§C 高雄\n§§ANS A\n§§EXP 台北為中華民國首都。\n§§§\n§§Q 下列哪些是水果？\n§§A 蘋果 (Apple)\n§§B 香蕉 (Banana)\n§§C 桌球\n§§ANS A,B"
              }
            />
          </div>
          <details className="details-box">
            <summary>檢視用 AI 轉換文字題庫的提示詞</summary>
            <textarea
              readOnly
              className="textarea"
              style={{ marginTop: 10 }}
              rows={8}
              value={TEXT_IMPORT_PROMPT}
            />
          </details>
        </div>
      )}

      {!isEdit && tab === "json" && !inPreviewStep && (
        <div className="stack" style={{ marginTop: 12 }}>
          <label className="file-dropzone">
            <input
              type="file"
              accept=".json,application/json"
              multiple
              className="sr-only"
              onChange={(e) => {
                const selected = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (selected.length) void handleJsonFiles(selected);
              }}
            />
            <Upload size={22} color="var(--accent)" />
            <strong style={{ fontSize: 14, color: "var(--ink)" }}>
              {fileName
                ? `已選擇：${fileName}`
                : "點擊選擇 JSON 題庫檔（可一次多選）"}
            </strong>
            <span className="field-hint">
              支援 QuizMaker 標準格式（合計上限 20 MB），多檔會自動合併並帶入預覽
            </span>
          </label>

          <div className="row-between">
            <a
              href="/example-bank.json"
              download
              className="btn btn-sm"
            >
              <Download size={14} />
              下載 JSON 範例
            </a>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => void copyPrompt(IMPORT_PROMPT)}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "已複製 AI 轉換提示詞" : "複製 AI 轉換提示詞"}
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="create-json-input">
              <span>或直接貼上 JSON 內容</span>
            </label>
            <textarea
              id="create-json-input"
              className="textarea"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder='{"format":"quizmaker-bank","version":1,"bank":{...}}'
            />
          </div>

          <details className="details-box">
            <summary>檢視用 AI 轉換題庫的提示詞</summary>
            <textarea
              readOnly
              className="textarea"
              style={{ marginTop: 10 }}
              rows={7}
              value={IMPORT_PROMPT}
            />
          </details>
        </div>
      )}

      {inPreviewStep && parsedQuestions && (
        <div style={{ marginTop: 12 }}>
          <div className="row-between" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: 15 }}>
              解析預覽（共 {parsedQuestions.length} 題）
            </strong>
            <span className="field-hint">
              可直接微調題目、正解或移除不需要的題目
            </span>
          </div>
          <div className="preview-list">
            {parsedQuestions.map((q, idx) => (
              <div className="preview-item" key={q.id}>
                <div className="row-between">
                  <span className="badge badge-accent">第 {idx + 1} 題</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setParsedQuestions((prev) =>
                        prev ? prev.filter((item) => item.id !== q.id) : null,
                      )
                    }
                  >
                    <Trash2 size={14} />
                    移除
                  </button>
                </div>
                <textarea
                  className="textarea"
                  rows={2}
                  aria-label={`第 ${idx + 1} 題題幹`}
                  value={q.content}
                  onChange={(e) =>
                    updateParsedQuestion(q.id, { content: e.target.value })
                  }
                />
                <div className="stack-sm">
                  {q.options.map((o) => {
                    const isCorrect = q.answers.includes(o.id);
                    return (
                      <div className="option-editor-row" key={o.id}>
                        <button
                          type="button"
                          className={`answer-toggle ${isCorrect ? "selected" : ""}`}
                          onClick={() =>
                            updateParsedQuestion(q.id, {
                              answers: isCorrect
                                ? q.answers.filter((a) => a !== o.id)
                                : [...q.answers, o.id],
                            })
                          }
                        >
                          {isCorrect && <Check size={14} />}
                          <span>{o.id}</span>
                        </button>
                        <textarea
                          className="textarea textarea-option grow"
                          rows={Math.min(
                            Math.max(o.text.split("\n").length, 1),
                            6,
                          )}
                          aria-label={`第 ${idx + 1} 題選項 ${o.id}`}
                          value={o.text}
                          onChange={(e) =>
                            updateParsedQuestion(q.id, {
                              options: q.options.map((old) =>
                                old.id === o.id
                                  ? { ...old, text: e.target.value }
                                  : old,
                              ),
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
