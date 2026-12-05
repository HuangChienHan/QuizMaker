import { randomUUID } from "node:crypto";
import * as m from "./model";
export function findBank(s: m.Store, id: unknown) {
  const b = s.banks.find((b) => b.id === id);
  m.check(b, "找不到題庫");
  return b;
}
export function findQuestion(s: m.Store, id: unknown) {
  const q = s.banks.flatMap((b) => b.questions).find((q) => q.id === id);
  m.check(q, "找不到題目");
  return q;
}
export function previewImport(s: m.Store, input: unknown) {
  const f = m.bankFile(input);
  const existing = s.banks.find((b) => b.id === f.bank.id);
  return {
    file: f,
    action: existing ? "merge" : "create",
    newCount: f.bank.questions.filter(
      (q) => !existing?.questions.some((e) => e.id === q.id),
    ).length,
    updatedCount: f.bank.questions.filter((q) =>
      existing?.questions.some((e) => e.id === q.id),
    ).length,
  };
}
export function importBank(s: m.Store, input: unknown) {
  const { file } = previewImport(s, input);
  const incoming = file.bank;
  const existing = s.banks.find((b) => b.id === incoming.id);
  const otherIds = new Set(
    s.banks
      .filter((b) => b.id !== incoming.id)
      .flatMap((b) => b.questions.map((q) => q.id)),
  );
  m.check(
    incoming.questions.every((q) => !otherIds.has(q.id)),
    "題目 ID 已存在於其他題庫",
  );
  if (!existing) {
    s.banks.push(incoming);
    return incoming;
  }
  const combined = existing.questions.map((old) => {
    const q = incoming.questions.find((q) => q.id === old.id);
    return q ? { ...q, revision: old.revision + 1 } : old;
  });
  combined.push(
    ...incoming.questions.filter(
      (q) => !existing.questions.some((e) => e.id === q.id),
    ),
  );
  const merged = m.bank({ ...incoming, questions: combined });
  Object.assign(existing, merged);
  return existing;
}
export const MASTERY_THRESHOLD = 3;

export function questionWeight(
  correctCount: number,
  wrongCount: number,
): number {
  const total = correctCount + wrongCount;
  const netScore = correctCount - wrongCount;
  if (netScore < 0) {
    return 4.5 + Math.min(Math.abs(netScore), 5) * 1.5;
  }
  if (total === 0) {
    return 4.5;
  }
  if (netScore < MASTERY_THRESHOLD) {
    return wrongCount > 0 ? 2.5 : 2.0;
  }
  return Math.max(0.15, 0.6 * Math.pow(0.6, netScore - MASTERY_THRESHOLD));
}

export function bankMastery(s: m.Store, bankId: string): m.BankMastery {
  const bank = findBank(s, bankId);
  const resetAt = s.masteryResetAt?.[bank.id] ?? null;
  const resetMs = resetAt ? Date.parse(resetAt) : -Infinity;
  const counts = new Map<string, { correctCount: number; wrongCount: number }>();
  for (const q of bank.questions) {
    counts.set(q.id, { correctCount: 0, wrongCount: 0 });
  }
  for (const exam of s.sessions) {
    if (!exam.completedAt || Date.parse(exam.completedAt) <= resetMs) continue;
    for (const q of exam.questions) {
      const entry = counts.get(q.sourceId ?? q.id);
      if (!entry) continue;
      const selected = exam.answers[q.id] ?? [];
      if (selected.length === 0) continue;
      if (m.equalAnswers(q.answers, selected)) entry.correctCount += 1;
      else entry.wrongCount += 1;
    }
  }
  const questions: Record<string, m.QuestionMastery> = {};
  let mastered = 0;
  let normal = 0;
  for (const q of bank.questions) {
    const { correctCount, wrongCount } = counts.get(q.id)!;
    const netScore = correctCount - wrongCount;
    const status: m.MasteryStatus =
      netScore >= MASTERY_THRESHOLD ? "mastered" : "normal";
    if (status === "mastered") mastered += 1;
    else normal += 1;
    questions[q.id] = {
      questionId: q.id,
      correctCount,
      wrongCount,
      netScore,
      status,
      weight: questionWeight(correctCount, wrongCount),
    };
  }
  return {
    bankId: bank.id,
    total: bank.questions.length,
    mastered,
    normal,
    resetAt,
    questions,
  };
}

export function allBankMastery(s: m.Store): Record<string, m.BankMastery> {
  const result: Record<string, m.BankMastery> = {};
  for (const b of s.banks) {
    result[b.id] = bankMastery(s, b.id);
  }
  return result;
}

export function resetBankMastery(
  s: m.Store,
  bankId: unknown,
  now = new Date(),
): m.BankMastery {
  const bank = findBank(s, bankId);
  if (!s.masteryResetAt) s.masteryResetAt = {};
  s.masteryResetAt[bank.id] = now.toISOString();
  return bankMastery(s, bank.id);
}

export function weightedSample<T>(
  items: T[],
  weights: number[],
  count: number,
  rng: () => number = Math.random,
): T[] {
  const scored = items.map((item, idx) => {
    const w = Math.max(1e-9, weights[idx] ?? 1);
    const u = Math.max(1e-12, Math.min(1 - 1e-12, rng()));
    return { item, key: Math.log(u) / w };
  });
  scored.sort((a, b) => b.key - a.key);
  const picked = scored.slice(0, count).map((entry) => entry.item);
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}

function snapshotQuestion(
  q: m.Question,
  shuffleOptions: boolean,
  instanceId?: string,
): m.Question {
  const copy = structuredClone(q);
  if (instanceId && instanceId !== q.id) {
    copy.sourceId = q.id;
    copy.id = instanceId;
  }
  if (shuffleOptions) {
    const originalOrder = copy.options.map((o) => o.id);
    const shuffled = [...copy.options];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const answerSet = new Set(copy.answers);
    const remappedAnswers: string[] = [];
    const optionMap: Record<string, string> = {};
    copy.options = shuffled.map((opt, idx) => {
      const newId = originalOrder[idx] ?? String.fromCharCode(65 + idx);
      optionMap[newId] = opt.id;
      if (answerSet.has(opt.id)) remappedAnswers.push(newId);
      return { id: newId, text: opt.text };
    });
    copy.answers = remappedAnswers;
    copy.optionMap = optionMap;
  }
  return copy;
}

function pickEndlessQuestion(
  s: m.Store,
  bank: m.Bank,
  examQuestions: m.Question[],
  strategy: "weighted" | "random",
): { question: m.Question; instanceId: string } {
  const seenCounts = new Map<string, number>();
  for (const q of bank.questions) seenCounts.set(q.id, 0);
  for (const q of examQuestions) {
    const origId = q.sourceId ?? q.id;
    if (seenCounts.has(origId)) {
      seenCounts.set(origId, seenCounts.get(origId)! + 1);
    }
  }
  const minSeen = Math.min(...seenCounts.values());
  let candidates = bank.questions.filter(
    (q) => (seenCounts.get(q.id) ?? 0) === minSeen,
  );
  const lastOrigId =
    examQuestions.length > 0
      ? (examQuestions[examQuestions.length - 1].sourceId ??
        examQuestions[examQuestions.length - 1].id)
      : null;
  if (lastOrigId && candidates.length > 1) {
    candidates = candidates.filter((q) => q.id !== lastOrigId);
  }
  let chosen: m.Question;
  if (strategy === "weighted") {
    const mastery = bankMastery(s, bank.id);
    const weights = candidates.map((q) => mastery.questions[q.id]?.weight ?? 1);
    chosen = weightedSample(candidates, weights, 1)[0];
  } else {
    chosen = candidates[Math.floor(Math.random() * candidates.length)];
  }
  const usedIds = new Set(examQuestions.map((q) => q.id));
  const instanceId = usedIds.has(chosen.id) ? randomUUID() : chosen.id;
  return { question: chosen, instanceId };
}

export function startSession(s: m.Store, value: unknown, now = new Date()) {
  const b = m.object(value);
  const bank = findBank(s, b.bankId);
  m.check(["quiz", "wrong", "endless"].includes(String(b.mode)), "模式不正確");
  const mode = b.mode as m.Session["mode"];
  const shuffleOptions = b.shuffleOptions === true;
  const strategy = b.strategy === "random" ? "random" : "weighted";
  if (mode === "endless") {
    m.check(bank.questions.length, "沒有符合條件的題目");
    const picked = pickEndlessQuestion(s, bank, [], strategy);
    const session: m.Session = {
      id: randomUUID(),
      bankId: bank.id,
      mode,
      questions: [
        snapshotQuestion(picked.question, shuffleOptions, picked.instanceId),
      ],
      answers: {},
      startedAt: now.toISOString(),
      completedAt: null,
      score: null,
      shuffleOptions,
      strategy,
    };
    s.sessions.push(session);
    return session;
  }
  const count = m.integer(b.count, 1, 1000);
  let questions = [...bank.questions];
  if (mode === "wrong")
    questions = questions.filter((q) => {
      const outcomes: { at: string; correct: boolean }[] = [];
      for (const exam of s.sessions) {
        const snapshot = exam.questions.find(item => item.id === q.id);
        if (exam.completedAt && snapshot) outcomes.push({at:exam.completedAt,correct:m.equalAnswers(snapshot.answers,exam.answers[q.id]??[])});
      }
      const last = outcomes.sort((a,b)=>a.at.localeCompare(b.at)).at(-1);
      return last && !last.correct;
    });
  if (mode !== "wrong" && strategy === "weighted") {
    const mastery = bankMastery(s, bank.id);
    const weights = questions.map((q) => mastery.questions[q.id]?.weight ?? 1);
    questions = weightedSample(questions, weights, count);
  } else {
    for (let i = questions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [questions[i], questions[j]] = [questions[j], questions[i]];
    }
    questions = questions.slice(0, count);
  }
  m.check(questions.length, "沒有符合條件的題目");
  const snapshotQuestions = questions.map((q) =>
    snapshotQuestion(q, shuffleOptions),
  );
  const session: m.Session = {
    id: randomUUID(),
    bankId: bank.id,
    mode,
    questions: snapshotQuestions,
    answers: {},
    startedAt: now.toISOString(),
    completedAt: null,
    score: null,
  };
  s.sessions.push(session);
  return session;
}
export function nextEndlessQuestion(s: m.Store, sessionId: unknown) {
  const exam = session(s, sessionId);
  m.check(!exam.completedAt, "測驗已交卷");
  m.check(exam.mode === "endless", "僅無盡模式支援追加題目");
  const bank = findBank(s, exam.bankId);
  m.check(bank.questions.length, "題庫目前沒有題目");
  const strategy = exam.strategy === "random" ? "random" : "weighted";
  const picked = pickEndlessQuestion(s, bank, exam.questions, strategy);
  exam.questions.push(
    snapshotQuestion(
      picked.question,
      Boolean(exam.shuffleOptions),
      picked.instanceId,
    ),
  );
  return exam;
}
export function session(s: m.Store, id: unknown) {
  const result = s.sessions.find((v) => v.id === id);
  m.check(result, "找不到測驗");
  return result;
}
export function saveAnswer(s: m.Store, value: unknown) {
  const b = m.object(value);
  const exam = session(s, b.sessionId);
  m.check(!exam.completedAt, "測驗已交卷");
  const q = exam.questions.find((q) => q.id === b.questionId);
  m.check(q, "題目不在測驗中");
  exam.answers[q.id] = m.selection(q, b.selected);
  return exam;
}
function restoreShuffledOptions(exam: m.Session) {
  for (const q of exam.questions) {
    if (!q.optionMap) continue;
    const map = q.optionMap;
    const restoredOptions = q.options.map((opt) => ({
      id: map[opt.id] ?? opt.id,
      text: opt.text,
    }));
    restoredOptions.sort((a, b) => a.id.localeCompare(b.id));
    q.options = restoredOptions;
    q.answers = q.answers
      .map((a) => map[a] ?? a)
      .sort((a, b) => a.localeCompare(b));
    if (exam.answers[q.id]) {
      exam.answers[q.id] = exam.answers[q.id]
        .map((a) => map[a] ?? a)
        .sort((a, b) => a.localeCompare(b));
    }
    delete q.optionMap;
  }
}

export function submit(s: m.Store, id: unknown, now = new Date()) {
  const exam = session(s, id);
  if (exam.completedAt) return exam;
  restoreShuffledOptions(exam);
  exam.score =
    (exam.questions.filter((q) =>
      m.equalAnswers(q.answers, exam.answers[q.id] ?? []),
    ).length /
      exam.questions.length) *
    100;
  exam.completedAt = now.toISOString();
  return exam;
}
export function deleteSession(s: m.Store, id: unknown) {
  const exam = session(s, id);
  m.check(!exam.completedAt, "已完成的小考請從歷史紀錄清除");
  s.sessions = s.sessions.filter((v) => v.id !== exam.id);
  return { success: true };
}
function date(value: unknown) {
  const v = m.text(value, "日期", 100);
  m.check(Number.isFinite(Date.parse(v)), "日期不正確");
  return v;
}
export function backup(value: unknown): m.Store {
  const f = m.object(value);
  m.check(
    f.format === "quizmaker-backup" && f.version === 1,
    "不支援的備份格式或版本",
  );
  const v = m.object(f.data);
  for (const key of ["banks", "sessions"])
    m.check(
      Array.isArray(v[key]) && (v[key] as unknown[]).length <= 100000,
      "備份資料過大或格式錯誤",
    );
  const banks = (v.banks as unknown[]).map(m.bank);
  m.unique(
    banks.map((b) => b.id),
    "題庫 ID",
  );
  const questionIds = banks.flatMap((b) => b.questions.map((q) => q.id));
  m.unique(questionIds, "題目 ID");
  const sessions = (v.sessions as unknown[]).map((value) => {
    const e = m.object(value);
    m.check(
      Array.isArray(e.questions) &&
        e.questions.length > 0 &&
        e.questions.length <= 10000,
      "測驗題目格式錯誤",
    );
    const questions = e.questions.map(m.question);
    m.unique(
      questions.map((q) => q.id),
      "試卷題目",
    );
    const raw = m.object(e.answers),
      answers: Record<string, string[]> = {};
    for (const [id, a] of Object.entries(raw)) {
      const q = questions.find((q) => q.id === id);
      m.check(q, "試卷答案沒有對應題目");
      answers[id] = m.selection(q, a);
    }
    m.check(
      ["quiz", "wrong", "endless"].includes(String(e.mode)),
      "測驗模式錯誤",
    );
    const completedAt = e.completedAt === null ? null : date(e.completedAt);
    const score = completedAt
      ? (questions.filter((q) => m.equalAnswers(q.answers, answers[q.id] ?? []))
          .length /
          questions.length) *
        100
      : null;
    return {
      id: m.id(e.id),
      bankId: m.id(e.bankId),
      mode: e.mode as m.Session["mode"],
      questions,
      answers,
      startedAt: date(e.startedAt),
      completedAt,
      score,
      ...(typeof e.shuffleOptions === "boolean"
        ? { shuffleOptions: e.shuffleOptions }
        : {}),
      ...(e.strategy === "random" || e.strategy === "weighted"
        ? { strategy: e.strategy as "random" | "weighted" }
        : {}),
    };
  });
  m.unique(
    sessions.map((e) => e.id),
    "測驗 ID",
  );
  const masteryResetAt: Record<string, string> = {};
  if (v.masteryResetAt !== undefined) {
    const rawReset = m.object(v.masteryResetAt);
    const bankIds = new Set(banks.map((b) => b.id));
    for (const [bankId, resetTime] of Object.entries(rawReset)) {
      const validId = m.id(bankId);
      const validDate = date(resetTime);
      if (bankIds.has(validId)) {
        masteryResetAt[validId] = validDate;
      }
    }
  }
  return {
    banks,
    sessions,
    ...(Object.keys(masteryResetAt).length > 0 ? { masteryResetAt } : {}),
  };
}
export function exportBackup(s: m.Store) {
  return {
    format: "quizmaker-backup",
    version: 1,
    createdAt: new Date().toISOString(),
    data: s,
  };
}
