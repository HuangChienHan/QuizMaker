import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Bank, Store } from "./model";
export function openDatabase(file: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version > 1) {
    db.close();
    throw new Error("資料庫版本較新，請更新 QuizMaker");
  }
  if (version < 1) {
    db.pragma("wal_checkpoint(TRUNCATE)");
    if (fs.statSync(file).size > 4096)
      fs.copyFileSync(file, `${file}.before-v1-${Date.now()}.bak`);
    db.transaction(() => {
      db.exec(
        `CREATE TABLE IF NOT EXISTS qm_state (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);`,
      );
      const state: Store = {
        banks: [],
        sessions: [],
      };
      const legacy = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='questions'",
        )
        .get();
      if (legacy) {
        const rows = db.prepare("SELECT * FROM questions").all() as {
          id: number;
          content: string;
          options: string;
          correct_answers: string;
        }[];
        if (rows.length) {
          const b: Bank = {
            id: randomUUID(),
            name: "原有題庫",
            description: "從舊版資料庫升級",
            questions: rows.map((q) => ({
              id: `legacy-${q.id}`,
              content: q.content,
              options: (JSON.parse(q.options) as string[]).map((text, i) => ({
                id: String.fromCharCode(65 + i),
                text,
              })),
              answers: JSON.parse(q.correct_answers),
              explanation: "",
              source: "",
              tags: [],
              revision: 1,
            })),
          };
          state.banks.push(b);
          const hasQuizzes = db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type='table' AND name='quizzes'",
            )
            .get();
          const hasDetails = db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type='table' AND name='quiz_details'",
            )
            .get();
          if (hasQuizzes && hasDetails) {
            const quizzes = db
              .prepare("SELECT * FROM quizzes ORDER BY id")
              .all() as { id: number; completed_at: string; mode?: string }[];
            for (const exam of quizzes) {
              const details = db
                .prepare(
                  "SELECT question_id,user_answers FROM quiz_details WHERE quiz_id=? ORDER BY id",
                )
                .all(exam.id) as {
                question_id: number;
                user_answers: string;
              }[];
              const questions = details.flatMap((row) => {
                const q = b.questions.find(
                  (q) => q.id === `legacy-${row.question_id}`,
                );
                return q ? [structuredClone(q)] : [];
              });
              if (!questions.length) continue;
              const answers = Object.fromEntries(
                details
                  .filter((row) =>
                    questions.some((q) => q.id === `legacy-${row.question_id}`),
                  )
                  .map((row) => [
                    `legacy-${row.question_id}`,
                    JSON.parse(row.user_answers) as string[],
                  ]),
              );
              const at = new Date(
                exam.completed_at.replace(" ", "T") + "Z",
              ).toISOString();
              state.sessions.push({
                id: `legacy-exam-${exam.id}`,
                bankId: b.id,
                mode: exam.mode === "endless" ? "endless" : "quiz",
                questions,
                answers,
                startedAt: at,
                completedAt: at,
                score:
                  (questions.filter(
                    (q) =>
                      q.answers.length === answers[q.id].length &&
                      q.answers.every((a) => answers[q.id].includes(a)),
                  ).length /
                    questions.length) *
                  100,
              });
            }
          }
        }
      }
      db.prepare("INSERT OR IGNORE INTO qm_state(id,data) VALUES(1,?)").run(
        JSON.stringify(state),
      );
      db.pragma("user_version = 1");
    })();
  }
  return db;
}
let singleton: Database.Database | undefined;
export function database() {
  if (!singleton) {
    const legacy = path.join(process.cwd(), "quiz.db");
    singleton = openDatabase(
      process.env.QUIZ_DB_PATH ||
        (fs.existsSync(legacy)
          ? legacy
          : path.join(process.cwd(), "data", "quiz.db")),
    );
  }
  return singleton;
}
export function readStore(db = database()): Store {
  const raw = JSON.parse(
    (
      db.prepare("SELECT data FROM qm_state WHERE id=1").get() as {
        data: string;
      }
    ).data,
  ) as Partial<Store>;
  return {
    banks: raw.banks ?? [],
    sessions: raw.sessions ?? [],
    ...(raw.masteryResetAt ? { masteryResetAt: raw.masteryResetAt } : {}),
  };
}
export function changeStore<T>(work: (s: Store) => T, db = database()): T {
  return db.transaction(() => {
    const s = readStore(db);
    const result = work(s);
    db.prepare("UPDATE qm_state SET data=? WHERE id=1").run(JSON.stringify(s));
    return result;
  })();
}
