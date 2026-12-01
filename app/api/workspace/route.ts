import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { changeStore, readStore, database } from "@/lib/core/database";
import * as m from "@/lib/core/model";
import * as service from "@/lib/core/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function failure(error: unknown) {
  console.error(error);
  return NextResponse.json(
    {
      error:
        error instanceof m.InputError
          ? error.message
          : "操作失敗，請檢查資料或伺服器紀錄",
    },
    { status: error instanceof m.InputError ? 400 : 500 },
  );
}
export async function GET(request: Request) {
  try {
    const s = readStore();
    const url = new URL(request.url);
    if (url.searchParams.has("backup"))
      return NextResponse.json(service.exportBackup(s), {
        headers: {
          "Content-Disposition": 'attachment; filename="quizmaker-backup.json"',
        },
      });
    return NextResponse.json({
      ...s,
      queue: service.queue(s),
      mastery: service.allBankMastery(s),
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin) {
      let parsedOrigin: URL;
      try { parsedOrigin = new URL(origin); } catch { throw new m.InputError("不允許跨來源寫入"); }
      m.check(
        ["http:", "https:"].includes(parsedOrigin.protocol) &&
        ["localhost", "127.0.0.1", "[::1]"].includes(parsedOrigin.hostname) &&
        parsedOrigin.host === request.headers.get("host"),
        "不允許跨來源寫入",
      );
    }
    m.check(
      request.headers.get("content-type")?.includes("application/json"),
      "請使用 JSON",
    );
    const raw = await request.text();
    m.check(Buffer.byteLength(raw) <= 20 * 1024 * 1024, "檔案超過 20 MB");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new m.InputError("JSON 格式錯誤");
    }
    const body = m.object(parsed);
    const result = changeStore((s) => {
      switch (body.action) {
        case "bank.save": {
          const existing = s.banks.find((b) => b.id === body.id);
          if (existing) {
            existing.name = m.text(body.name, "題庫名稱", 200);
            existing.description = m.text(
              body.description ?? "",
              "說明",
              2000,
              true,
            );
            return existing;
          }
          const b = m.bank({
            id: randomUUID(),
            name: body.name,
            description: body.description,
            questions: [],
          });
          s.banks.push(b);
          return b;
        }
        case "bank.replace": {
          const incoming = m.bankFile(body.file).bank;
          const existing = service.findBank(s, incoming.id);
          const otherIds = new Set(s.banks.filter(b => b.id !== incoming.id).flatMap(b => b.questions.map(q => q.id)));
          m.check(incoming.questions.every(q => !otherIds.has(q.id)), "題目 ID 已存在於其他題庫");
          const oldIds = new Set(existing.questions.map(q => q.id));
          const keepIds = new Set(incoming.questions.map(q => q.id));
          incoming.questions = incoming.questions.map(q => {
            const old = existing.questions.find(item => item.id === q.id);
            if (old) m.check(q.revision === old.revision, "題目已更新，請重新載入");
            return { ...q, revision: old ? old.revision + 1 : 1 };
          });
          Object.assign(existing, incoming);
          s.progress = s.progress.filter(p => !oldIds.has(p.questionId) || keepIds.has(p.questionId));
          return existing;
        }
        case "bank.delete": {
          const b = service.findBank(s, body.id);
          const ids = new Set(b.questions.map((q) => q.id));
          s.banks = s.banks.filter((v) => v.id !== b.id);
          s.progress = s.progress.filter((p) => !ids.has(p.questionId));
          if (s.masteryResetAt) delete s.masteryResetAt[b.id];
          return { success: true };
        }
        case "bank.resetMastery": {
          return service.resetBankMastery(s, body.id);
        }
        case "question.save": {
          const b = service.findBank(s, body.bankId);
          const q = m.question(body.question);
          const old = b.questions.find((v) => v.id === q.id);
          m.check(
            !s.banks
              .filter((v) => v.id !== b.id)
              .some((v) => v.questions.some((e) => e.id === q.id)),
            "題目 ID 已存在",
          );
          if (old)
            m.check(q.revision === old.revision, "題目已更新，請重新載入");
          const updated = { ...q, revision: old ? old.revision + 1 : 1 };
          const nextQuestions = old
            ? b.questions.map((v) => (v.id === q.id ? updated : v))
            : [...b.questions, updated];
          const candidate = m.bank({
            ...b,
            questions: nextQuestions,
          });
          b.questions = candidate.questions;
          return updated;
        }
        case "question.delete": {
          const b = service.findBank(s, body.bankId);
          m.check(
            b.questions.some((q) => q.id === body.id),
            "找不到題目",
          );
          b.questions = b.questions.filter((q) => q.id !== body.id);
          s.progress = s.progress.filter((p) => p.questionId !== body.id);
          return { success: true };
        }
        case "import.preview":
          return service.previewImport(s, body.file);
        case "import.commit":
          return service.importBank(s, body.file);
        case "review":
          return service.review(s, body);
        case "session.start":
          return service.startSession(s, body);
        case "session.answer":
          return service.saveAnswer(s, body);
        case "session.submit":
          return service.submit(s, body.sessionId);
        case "history.clear":
          s.sessions = s.sessions.filter((e) => !e.completedAt);
          return { success: true };
        case "settings":
          s.settings = m.settings(body.settings);
          return s.settings;
        case "restore.preview": {
          const data = service.backup(body.file);
          return {
            banks: data.banks.length,
            questions: data.banks.reduce((n, b) => n + b.questions.length, 0),
            reviews: data.reviews.length,
            sessions: data.sessions.length,
          };
        }
        case "restore.commit": {
          m.check(body.confirm === true, "請先確認還原");
          const data = service.backup(body.file);
          const dir = path.join(path.dirname(database().name), "backups");
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(
            path.join(dir, `before-restore-${Date.now()}-${randomUUID()}.json`),
            JSON.stringify(service.exportBackup(s)),
            { flag: "wx" },
          );
          Object.assign(s, data);
          return { success: true };
        }
        default:
          throw new m.InputError("不支援的操作");
      }
    });
    return NextResponse.json(result);
  } catch (e) {
    return failure(e);
  }
}
