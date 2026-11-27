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

type ImportTab = "text" | "json";

export default function BatchImportModal({
  bank,
  busy,
  onClose,
  onCommit,
}: {
  bank: Bank;
  busy: boolean;
  onClose: () => void;
  onCommit: (file: BankFile, addedCount: number) => Promise<void>;
}) {
  const [tab, setTab] = useState<ImportTab>("text");
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsedQuestions, setParsedQuestions] = useState<Question[] | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  function handleParsePreview() {
    try {
      let questions: Question[];
      if (tab === "text") {
        const parsed = parseText(rawText, bank.name, bank.id, () =>
          crypto.randomUUID(),
        );
        questions = parsed.bank.questions;
      } else {
        const parsed = bankFile(JSON.parse(rawText));
        questions = parsed.bank.questions.map((q) => ({
          ...q,
          id: crypto.randomUUID(),
          revision: 1,
        }));
      }
      if (!questions.length) {
        throw new Error("未解析出任何題目，請檢查內容。");
      }
      setParsedQuestions(questions);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "無法解析內容，請檢查格式");
    }
  }

  async function handleJsonFile(file: File) {
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("檔案超過 20 MB");
      const content = await file.text();
      const parsed = bankFile(JSON.parse(content));
      setFileName(file.name);
      setRawText(content);
      setParsedQuestions(
        parsed.bank.questions.map((q) => ({
          ...q,
          id: crypto.randomUUID(),
          revision: 1,
        })),
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "無法讀取 JSON 檔案");
    }
  }

  async function handleConfirm() {
    if (!parsedQuestions || !parsedQuestions.length) {
      setError("目前沒有可加入的題目。");
      return;
    }
    try {
      const merged: BankFile = bankFile({
        format: "quizmaker-bank",
        version: 1,
        bank: {
          id: bank.id,
          name: bank.name,
          description: bank.description,
          questions: parsedQuestions,
        },
      });
      setError("");
      await onCommit(merged, parsedQuestions.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "匯入失敗，請檢查是否有重複題目");
    }
  }

  function updateQuestion(id: string, patch: Partial<Question>) {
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
      // Clipboard API may be unavailable
    }
  }

  const inPreview = parsedQuestions !== null;

  return (
    <Modal
      title={`批次匯入題目至「${bank.name}」`}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <div>
            {inPreview && (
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
            {!inPreview ? (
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
                disabled={busy || !parsedQuestions.length}
                onClick={() => void handleConfirm()}
              >
                {busy ? "匯入中…" : `確認加入 ${parsedQuestions.length} 題`}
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

      {!inPreview && (
        <>
          <div style={{ marginBottom: 16 }}>
            <div className="tabs" role="tablist" aria-label="匯入方式">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "text"}
                className={`tab ${tab === "text" ? "active" : ""}`}
                onClick={() => {
                  setTab("text");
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
                  setError("");
                }}
              >
                <FileJson size={15} />
                載入 JSON 檔案
              </button>
            </div>
          </div>

          {tab === "text" ? (
            <div className="stack">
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
                <label className="field-label" htmlFor="batch-text-input">
                  <span>貼入題目文字</span>
                </label>
                <textarea
                  id="batch-text-input"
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
          ) : (
            <div className="stack">
              <label className="file-dropzone">
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void handleJsonFile(f);
                  }}
                />
                <Upload size={22} color="var(--accent)" />
                <strong style={{ fontSize: 14, color: "var(--ink)" }}>
                  {fileName ? `已選擇：${fileName}` : "點擊選擇 JSON 題庫檔"}
                </strong>
                <span className="field-hint">
                  將把檔案內的題目追加到「{bank.name}」，不影響現有題目
                </span>
              </label>

              <div className="row-between">
                <a href="/example-bank.json" download className="btn btn-sm">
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
                <label className="field-label" htmlFor="batch-json-input">
                  <span>或貼上 JSON 內容</span>
                </label>
                <textarea
                  id="batch-json-input"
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
        </>
      )}

      {inPreview && parsedQuestions && (
        <div>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <strong style={{ fontSize: 15 }}>
              即將加入 {parsedQuestions.length} 題（現有 {bank.questions.length} 題）
            </strong>
            <span className="field-hint">確認前可直接編輯或移除單題</span>
          </div>
          <div className="preview-list">
            {parsedQuestions.map((q, idx) => (
              <div className="preview-item" key={q.id}>
                <div className="row-between">
                  <span className="badge badge-accent">新題 #{idx + 1}</span>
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
                  aria-label={`新題 ${idx + 1} 題幹`}
                  value={q.content}
                  onChange={(e) =>
                    updateQuestion(q.id, { content: e.target.value })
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
                            updateQuestion(q.id, {
                              answers: isCorrect
                                ? q.answers.filter((a) => a !== o.id)
                                : [...q.answers, o.id],
                            })
                          }
                        >
                          {isCorrect && <Check size={14} />}
                          <span>{o.id}</span>
                        </button>
                        <input
                          className="input grow"
                          aria-label={`新題 ${idx + 1} 選項 ${o.id}`}
                          value={o.text}
                          onChange={(e) =>
                            updateQuestion(q.id, {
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
