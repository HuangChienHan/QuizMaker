export interface Option {
  id: string;
  text: string;
}
export interface Question {
  id: string;
  content: string;
  options: Option[];
  answers: string[];
  explanation: string;
  source: string;
  tags: string[];
  revision: number;
}
export interface Bank {
  id: string;
  name: string;
  description: string;
  questions: Question[];
}
export interface BankFile {
  format: "quizmaker-bank";
  version: 1;
  bank: Bank;
}
export type Rating = "again" | "hard" | "good" | "easy";
export interface Progress {
  questionId: string;
  due: string;
  interval: number;
  ease: number;
  reviews: number;
  lapses: number;
  lastReview: string | null;
}
export interface Review {
  id: string;
  questionId: string;
  at: string;
  rating: Rating;
  correct: boolean;
  before: Progress;
  after: Progress;
  algorithm: string;
  question: Question;
  selected: string[];
}
export interface Session {
  id: string;
  bankId: string;
  mode: "quiz" | "wrong" | "endless";
  questions: Question[];
  answers: Record<string, string[]>;
  startedAt: string;
  completedAt: string | null;
  score: number | null;
}
export interface Settings {
  dailyNew: number;
  timeZone: string;
}
export type MasteryStatus = "normal" | "mastered";
export interface QuestionMastery {
  questionId: string;
  correctCount: number;
  wrongCount: number;
  netScore: number;
  status: MasteryStatus;
  weight: number;
}
export interface BankMastery {
  bankId: string;
  total: number;
  mastered: number;
  normal: number;
  resetAt: string | null;
  questions: Record<string, QuestionMastery>;
}
export interface Store {
  banks: Bank[];
  progress: Progress[];
  reviews: Review[];
  sessions: Session[];
  settings: Settings;
  masteryResetAt?: Record<string, string>;
}
export class InputError extends Error {}
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InputError(message);
}
export function object(value: unknown): Record<string, unknown> {
  check(
    value !== null && typeof value === "object" && !Array.isArray(value),
    "資料必須是物件",
  );
  return value as Record<string, unknown>;
}
export function text(
  value: unknown,
  label: string,
  max = 20000,
  empty = false,
): string {
  check(
    typeof value === "string" &&
      value.length <= max &&
      (empty || value.trim().length > 0),
    `${label}格式不正確`,
  );
  return value;
}
export function id(value: unknown): string {
  const v = text(value, "ID", 100);
  check(/^[a-zA-Z0-9_-]+$/.test(v), "ID 只能使用英數字、底線及連字號");
  return v;
}
export function integer(value: unknown, min: number, max: number): number {
  check(
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max,
    `數值必須介於 ${min} 至 ${max}`,
  );
  return Number(value);
}
export function strings(value: unknown, max = 100): string[] {
  check(Array.isArray(value) && value.length <= max, "陣列格式不正確");
  return value.map((v) => text(v, "文字", 1000));
}
export function unique(values: string[], label: string) {
  check(new Set(values).size === values.length, `${label}不可重複`);
}
export function question(value: unknown): Question {
  const q = object(value);
  check(
    Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 26,
    "每題需要 2 至 26 個選項",
  );
  const options = q.options.map((v) => {
    const o = object(v);
    return { id: id(o.id), text: text(o.text, "選項") };
  });
  unique(
    options.map((o) => o.id),
    "選項 ID",
  );
  const answers = strings(q.answers, 26);
  check(
    answers.length > 0 && answers.every((a) => options.some((o) => o.id === a)),
    "正解必須對應存在的選項",
  );
  unique(answers, "正解");
  return {
    id: id(q.id),
    content: text(q.content, "題幹"),
    options,
    answers,
    explanation: text(q.explanation ?? "", "解析", 20000, true),
    source: text(q.source ?? "", "來源", 2000, true),
    tags: strings(q.tags ?? [], 30),
    revision: integer(q.revision ?? 1, 1, 1000000),
  };
}
export function bank(value: unknown): Bank {
  const b = object(value);
  check(
    Array.isArray(b.questions) && b.questions.length <= 10000,
    "題目最多 10000 題",
  );
  const questions = b.questions.map(question);
  unique(
    questions.map((q) => q.id),
    "題目 ID",
  );
  unique(
    questions.map((q) =>
      JSON.stringify([q.content.trim(), q.options.map((o) => o.text.trim())]),
    ),
    "題目內容",
  );
  return {
    id: id(b.id),
    name: text(b.name, "題庫名稱", 200),
    description: text(b.description ?? "", "說明", 2000, true),
    questions,
  };
}
export function bankFile(value: unknown): BankFile {
  const f = object(value);
  check(
    f.format === "quizmaker-bank" && f.version === 1,
    "不支援的題庫格式或版本",
  );
  return { format: "quizmaker-bank", version: 1, bank: bank(f.bank) };
}
export function equalAnswers(expected: string[], actual: string[]) {
  return (
    expected.length === actual.length &&
    new Set(actual).size === actual.length &&
    expected.every((a) => actual.includes(a))
  );
}
export function selection(q: Question, value: unknown): string[] {
  const v = strings(value, 26);
  unique(v, "答案");
  check(
    v.every((a) => q.options.some((o) => o.id === a)),
    "答案代號不存在",
  );
  return v;
}
export function settings(value: unknown): Settings {
  const s = object(value);
  const timeZone = text(s.timeZone, "時區", 100);
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format();
  } catch {
    throw new InputError("時區不正確");
  }
  return { dailyNew: integer(s.dailyNew, 0, 100), timeZone };
}
