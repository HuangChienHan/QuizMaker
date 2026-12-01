import { randomUUID } from "node:crypto";
import * as m from "./model";
import { initialProgress, schedule, dayKey, ALGORITHM } from "./scheduler";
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
export function queue(s: m.Store, bankId?: string, now = new Date()) {
  const questions = s.banks
    .filter((b) => !bankId || b.id === bankId)
    .flatMap((b) => b.questions);
  const today = dayKey(now, s.settings.timeZone);
  const introduced = s.reviews.filter(
    (r) =>
      r.before.reviews === 0 &&
      dayKey(new Date(r.at), s.settings.timeZone) === today,
  ).length;
  const due = questions
    .filter((q) =>
      s.progress.some((p) => p.questionId === q.id && new Date(p.due) <= now),
    )
    .sort((a, b) =>
      s.progress
        .find((p) => p.questionId === a.id)!
        .due.localeCompare(s.progress.find((p) => p.questionId === b.id)!.due),
    );
  const unseen = questions.filter(
    (q) => !s.progress.some((p) => p.questionId === q.id),
  );
  return {
    due,
    newCount: unseen.length,
    remainingNew: Math.max(0, s.settings.dailyNew - introduced),
    questions: [
      ...due,
      ...unseen.slice(0, Math.max(0, s.settings.dailyNew - introduced)),
    ],
  };
}
export function review(s: m.Store, value: unknown, now = new Date()) {
  const body = m.object(value);
  const q = findQuestion(s, body.questionId);
  m.check(body.revision === q.revision, "題目已修改，請重新載入");
  const before =
    s.progress.find((p) => p.questionId === q.id) ?? initialProgress(q.id, now);
  m.check(
    body.lastReview === before.lastReview,
    "這題已在其他分頁複習，請重新載入",
  );
  m.check(
    queue(s, undefined, now).questions.some((item) => item.id === q.id),
    "此題尚未到期或已達每日新題上限",
  );
  const selected = m.selection(q, body.selected);
  m.check(selected.length, "請先作答");
  const correct = m.equalAnswers(q.answers, selected);
  m.check(
    ["again", "hard", "good", "easy"].includes(String(body.rating)),
    "評級不正確",
  );
  const rating = body.rating as m.Rating;
  m.check(correct || rating === "again", "答錯需選擇重新學習");
  const after = schedule(before, rating, now);
  s.progress = s.progress.filter((p) => p.questionId !== q.id);
  s.progress.push(after);
  const entry: m.Review = {
    id: randomUUID(),
    questionId: q.id,
    at: now.toISOString(),
    rating,
    correct,
    before,
    after,
    algorithm: ALGORITHM,
    question: structuredClone(q),
    selected,
  };
  s.reviews.push(entry);
  return entry;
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
  for (const r of s.reviews) {
    const entry = counts.get(r.questionId);
    if (!entry || Date.parse(r.at) <= resetMs) continue;
    if (r.correct) entry.correctCount += 1;
    else entry.wrongCount += 1;
  }
  for (const exam of s.sessions) {
    if (!exam.completedAt || Date.parse(exam.completedAt) <= resetMs) continue;
    for (const q of exam.questions) {
      const entry = counts.get(q.id);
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

export function startSession(s: m.Store, value: unknown, now = new Date()) {
  const b = m.object(value);
  const bank = findBank(s, b.bankId);
  const count = m.integer(b.count, 1, 1000);
  m.check(["quiz", "wrong", "endless"].includes(String(b.mode)), "模式不正確");
  const shuffleOptions = b.shuffleOptions === true;
  const strategy = b.strategy === "random" ? "random" : "weighted";
  let questions = [...bank.questions];
  if (b.mode === "wrong")
    questions = questions.filter((q) => {
      const outcomes = s.reviews.filter(r => r.questionId === q.id).map(r => ({at:r.at,correct:r.correct}));
      for (const exam of s.sessions) {
        const snapshot = exam.questions.find(item => item.id === q.id);
        if (exam.completedAt && snapshot) outcomes.push({at:exam.completedAt,correct:m.equalAnswers(snapshot.answers,exam.answers[q.id]??[])});
      }
      const last = outcomes.sort((a,b)=>a.at.localeCompare(b.at)).at(-1);
      return last && !last.correct;
    });
  if (b.mode !== "wrong" && strategy === "weighted") {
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
  const snapshotQuestions = structuredClone(questions);
  if (shuffleOptions) {
    for (const q of snapshotQuestions) {
      const shuffled = [...q.options];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      const answerSet = new Set(q.answers);
      const remappedAnswers: string[] = [];
      q.options = shuffled.map((opt, idx) => {
        const newId = String.fromCharCode(65 + idx);
        if (answerSet.has(opt.id)) remappedAnswers.push(newId);
        return { id: newId, text: opt.text };
      });
      q.answers = remappedAnswers;
    }
  }
  const session: m.Session = {
    id: randomUUID(),
    bankId: bank.id,
    mode: b.mode as m.Session["mode"],
    questions: snapshotQuestions,
    answers: {},
    startedAt: now.toISOString(),
    completedAt: null,
    score: null,
  };
  s.sessions.push(session);
  return session;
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
export function submit(s: m.Store, id: unknown, now = new Date()) {
  const exam = session(s, id);
  if (exam.completedAt) return exam;
  exam.score =
    (exam.questions.filter((q) =>
      m.equalAnswers(q.answers, exam.answers[q.id] ?? []),
    ).length /
      exam.questions.length) *
    100;
  exam.completedAt = now.toISOString();
  return exam;
}
function date(value: unknown) {
  const v = m.text(value, "日期", 100);
  m.check(Number.isFinite(Date.parse(v)), "日期不正確");
  return v;
}
function progress(value: unknown): m.Progress {
  const p = m.object(value);
  m.check(
    typeof p.ease === "number" && p.ease >= 1.3 && p.ease <= 3,
    "難度不正確",
  );
  return {
    questionId: m.id(p.questionId),
    due: date(p.due),
    interval: m.integer(p.interval, 0, 36500),
    ease: p.ease,
    reviews: m.integer(p.reviews, 0, 10000000),
    lapses: m.integer(p.lapses, 0, 10000000),
    lastReview: p.lastReview === null ? null : date(p.lastReview),
  };
}
export function backup(value: unknown): m.Store {
  const f = m.object(value);
  m.check(
    f.format === "quizmaker-backup" && f.version === 1,
    "不支援的備份格式或版本",
  );
  const v = m.object(f.data);
  for (const key of ["banks", "progress", "reviews", "sessions"])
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
  const states = (v.progress as unknown[]).map(progress);
  m.unique(
    states.map((p) => p.questionId),
    "學習狀態",
  );
  m.check(
    states.every((p) => questionIds.includes(p.questionId)),
    "進度引用不存在的題目",
  );
  const reviews = (v.reviews as unknown[]).map((value) => {
    const r = m.object(value);
    const q = m.question(r.question);
    const before = progress(r.before),
      after = progress(r.after);
    m.check(
      q.id === r.questionId &&
        before.questionId === q.id &&
        after.questionId === q.id,
      "複習題目不一致",
    );
    m.check(
      ["again", "hard", "good", "easy"].includes(String(r.rating)) &&
        typeof r.correct === "boolean",
      "複習評級格式錯誤",
    );
    const selected = m.selection(q, r.selected);
    m.check(
      m.equalAnswers(q.answers, selected) === r.correct,
      "複習正誤不一致",
    );
    return {
      id: m.id(r.id),
      questionId: q.id,
      at: date(r.at),
      rating: r.rating as m.Rating,
      correct: r.correct,
      before,
      after,
      algorithm: m.text(r.algorithm, "排程版本", 100),
      question: q,
      selected,
    };
  });
  m.unique(
    reviews.map((r) => r.id),
    "複習 ID",
  );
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
    progress: states,
    reviews,
    sessions,
    settings: m.settings(v.settings),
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
