require("../scripts/register-ts.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const m = require("../lib/core/model.ts");
const s = require("../lib/core/service.ts");
const d = require("../lib/core/database.ts");
const sample = () => ({
  id: "b1",
  name: "測試",
  description: "",
  questions: [
    {
      id: "q1",
      content: "測試題目",
      options: [
        { id: "A", text: "甲" },
        { id: "B", text: "乙" },
      ],
      answers: ["A"],
      explanation: "自製測試",
      source: "",
      tags: [],
      revision: 1,
    },
  ],
});
const store = () => ({
  banks: [sample()],
  sessions: [],
});
test("驗證選項、答案、重複題目與格式版本", () => {
  assert.throws(() => m.question({ ...sample().questions[0], answers: ["Z"] }));
  assert.throws(() =>
    m.bank({
      ...sample(),
      questions: [...sample().questions, ...sample().questions],
    }),
  );
  assert.throws(() => m.bankFile({ version: 2 }));
  assert.equal(m.equalAnswers(["A", "B"], ["B", "A"]), true);
  assert.equal(m.equalAnswers(["A", "B"], ["A", "A"]), false);
});
test("匯入預覽不寫入、合併保留未包含的題目、跨題庫 ID 不可衝突", () => {
  const state = store();
  const file = {
    format: "quizmaker-bank",
    version: 1,
    bank: {
      ...sample(),
      questions: [{ ...sample().questions[0], content: "新內容" }],
    },
  };
  const before = JSON.stringify(state);
  assert.equal(s.previewImport(state, file).updatedCount, 1);
  assert.equal(JSON.stringify(state), before);
  s.importBank(state, file);
  assert.equal(state.banks[0].questions[0].revision, 2);
  assert.throws(() =>
    s.importBank(state, { ...file, bank: { ...file.bank, id: "b2" } }),
  );
});
test("測驗保存答案、快照與交卷冪等", () => {
  const state = store();
  const exam = s.startSession(state, { bankId: "b1", count: 10, mode: "quiz" });
  s.saveAnswer(state, {
    sessionId: exam.id,
    questionId: "q1",
    selected: ["A"],
  });
  state.banks[0].questions[0].answers = ["B"];
  s.submit(state, exam.id);
  assert.equal(exam.score, 100);
  assert.equal(s.submit(state, exam.id).score, 100);
  assert.throws(() =>
    s.saveAnswer(state, {
      sessionId: exam.id,
      questionId: "q1",
      selected: ["B"],
    }),
  );
});
test("備份往返驗證、拒絕非法格式；刪除題目不影響歷史快照", () => {
  const state = store();
  const exam = s.startSession(state, { bankId: "b1", count: 1, mode: "quiz" });
  s.saveAnswer(state, {
    sessionId: exam.id,
    questionId: "q1",
    selected: ["A"],
  });
  s.submit(state, exam.id);
  state.banks = [];
  const restored = s.backup(s.exportBackup(state));
  assert.equal(restored.sessions[0].score, 100);
  assert.throws(() => s.backup({ format: "quizmaker-backup", version: 2, data: {} }));
});
test("資料庫初始化可重複，transaction 回滾，重新開啟保持作答", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qm-test-"));
  try {
    const file = path.join(dir, "quiz.db");
    let db = d.openDatabase(file);
    assert.deepEqual(d.readStore(db).banks, []);
    d.changeStore((st) => Object.assign(st, store()), db);
    assert.throws(() =>
      d.changeStore((st) => {
        st.banks = [];
        throw Error("rollback");
      }, db),
    );
    assert.equal(d.readStore(db).banks.length, 1);
    d.changeStore(
      (st) => s.startSession(st, { bankId: "b1", count: 1, mode: "quiz" }),
      db,
    );
    db.close();
    db = d.openDatabase(file);
    assert.equal(d.readStore(db).sessions.length, 1);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("文字匯入保留括號與空白，格式錯誤逐段拒絕", () => {
  const { parseText } = require("../lib/core/importers.ts");
  let n = 0;
  const result = parseText(
    "A 1. 英文題 (A) hello world (example) (B) no\nA,B 2. 多選 (A) 甲 (B) 乙",
    "文字",
    "text",
    () => `q${++n}`,
  );
  assert.equal(result.bank.questions.length, 2);
  assert.equal(
    result.bank.questions[0].options[0].text,
    "hello world (example)",
  );
  assert.throws(() => parseText("無效格式", "文字", "text", () => "q"));
});
test("舊 SQLite 升級保留題目與歷史，先建立遷移備份", () => {
  const Database = require("better-sqlite3");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qm-legacy-"));
  try {
    const file = path.join(dir, "quiz.db");
    let db = new Database(file);
    db.exec(
      `CREATE TABLE questions(id INTEGER,content TEXT,options TEXT,correct_answers TEXT);CREATE TABLE quizzes(id INTEGER,completed_at TEXT);CREATE TABLE quiz_details(quiz_id INTEGER,question_id INTEGER,user_answers TEXT,id INTEGER);INSERT INTO questions VALUES(1,'舊題','["甲","乙"]','["A"]');INSERT INTO quizzes VALUES(1,'2025-12-01 00:00:00');INSERT INTO quiz_details VALUES(1,1,'["A"]',1);`,
    );
    db.close();
    db = d.openDatabase(file);
    const state = d.readStore(db);
    assert.equal(state.banks[0].questions[0].id, "legacy-1");
    assert.equal(state.sessions[0].score, 100);
    assert(fs.readdirSync(dir).some((f) => f.includes("before-v1")));
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('錯題模式包含小考錯題，最近答對後退出',()=>{const state=store();const exam=s.startSession(state,{bankId:'b1',count:1,mode:'quiz'},new Date('2026-01-01'));s.submit(state,exam.id,new Date('2026-01-01'));const wrong=s.startSession(state,{bankId:'b1',count:1,mode:'wrong'});assert.equal(wrong.questions.length,1);s.saveAnswer(state,{sessionId:wrong.id,questionId:'q1',selected:['A']});s.submit(state,wrong.id,new Date('2026-02-01'));assert.throws(()=>s.startSession(state,{bankId:'b1',count:1,mode:'wrong'}));});
test("§§ 分隔文字匯入支援多行、括號、解析、標籤與來源，缺欄拒絕", () => {
  const { parseText } = require("../lib/core/importers.ts");
  let n = 0;
  const input = [
    "§§Q 第一行題幹",
    "第二行 (A) 不會被誤判為選項",
    "§§A 台北 (Taipei)",
    "位於台灣北部",
    "§§B 台南",
    "§§ANS A",
    "§§EXP 解析第一行",
    "解析第二行",
    "§§TAG 地理, 台灣",
    "§§SRC 講義",
    "§§§",
    "§§Q 多選題",
    "§§A 蘋果",
    "§§B 香蕉",
    "§§C 桌球",
    "§§ANS A,B",
  ].join("\n");
  const result = parseText(input, "文字", "text", () => `q${++n}`);
  assert.equal(result.bank.questions.length, 2);
  assert.equal(
    result.bank.questions[0].content,
    "第一行題幹\n第二行 (A) 不會被誤判為選項",
  );
  assert.equal(
    result.bank.questions[0].options[0].text,
    "台北 (Taipei)\n位於台灣北部",
  );
  assert.equal(result.bank.questions[0].explanation, "解析第一行\n解析第二行");
  assert.deepEqual(result.bank.questions[0].tags, ["地理", "台灣"]);
  assert.equal(result.bank.questions[0].source, "講義");
  assert.deepEqual(result.bank.questions[1].answers, ["A", "B"]);
  assert.throws(() => parseText("§§Q 缺答案\n§§A 甲\n§§B 乙", "文字", "text", () => "q"));
});
test("小考隨機選項順序會重新對應正解代號並正確計分，且不改動原題庫", () => {
  const state = store();
  state.banks[0].questions[0].options = [
    { id: "A", text: "正確甲" },
    { id: "B", text: "錯誤乙" },
    { id: "C", text: "錯誤丙" },
    { id: "D", text: "正確丁" },
  ];
  state.banks[0].questions[0].answers = ["A", "D"];
  for (let i = 0; i < 20; i++) {
    const exam = s.startSession(state, {
      bankId: "b1",
      count: 1,
      mode: "quiz",
      shuffleOptions: true,
    });
    const q = exam.questions[0];
    assert.deepEqual(
      q.options.map((o) => o.id),
      ["A", "B", "C", "D"],
    );
    const expectedIds = q.options
      .filter((o) => o.text === "正確甲" || o.text === "正確丁")
      .map((o) => o.id);
    assert.deepEqual(q.answers, expectedIds);
    s.saveAnswer(state, {
      sessionId: exam.id,
      questionId: q.id,
      selected: expectedIds,
    });
    const completed = s.submit(state, exam.id);
    assert.equal(completed.score, 100);
    // 交卷後選項與使用者作答皆還原為原題目預設順序，方便對照詳解
    assert.deepEqual(
      completed.questions[0].options.map((o) => o.text),
      ["正確甲", "錯誤乙", "錯誤丙", "正確丁"],
    );
    assert.deepEqual(completed.questions[0].answers, ["A", "D"]);
    assert.deepEqual(completed.answers[q.id], ["A", "D"]);
  }
  // 選錯選項時也能正確對應回原題目的錯誤選項代號
  const wrongExam = s.startSession(state, {
    bankId: "b1",
    count: 1,
    mode: "quiz",
    shuffleOptions: true,
  });
  const wq = wrongExam.questions[0];
  const shuffledWrongB = wq.options.find((o) => o.text === "錯誤乙").id;
  s.saveAnswer(state, {
    sessionId: wrongExam.id,
    questionId: wq.id,
    selected: [shuffledWrongB],
  });
  const wrongDone = s.submit(state, wrongExam.id);
  assert.equal(wrongDone.score, 0);
  assert.deepEqual(wrongDone.answers[wq.id], ["B"]);
  // Original bank question remains untouched
  assert.deepEqual(state.banks[0].questions[0].answers, ["A", "D"]);
  assert.equal(state.banks[0].questions[0].options[0].text, "正確甲");
});

test("熟練度計算：淨答對 >= 3 為熟練、答錯扣抵次數、未作答不計入，且熟練題降低權重但保留出現機率", () => {
  const state = store();
  state.banks[0].questions.push({
    ...sample().questions[0],
    id: "q2",
    content: "第二題",
  });
  // Unpracticed
  let bm = s.bankMastery(state, "b1");
  assert.equal(bm.mastered, 0);
  assert.equal(bm.normal, 2);
  assert.equal(bm.questions.q1.status, "normal");
  assert.equal(bm.questions.q1.weight, 4.5);

  // Helper to record an exam answer at a given time
  const recordQuiz = (qid, selected, iso) => {
    const t = new Date(iso);
    const exam = s.startSession(state, { bankId: "b1", count: 2, mode: "quiz" }, t);
    if (selected) {
      s.saveAnswer(state, { sessionId: exam.id, questionId: qid, selected });
    }
    s.submit(state, exam.id, t);
  };

  // q1: 3 correct -> mastered (net = 3)
  recordQuiz("q1", ["A"], "2026-01-01T00:00:00Z");
  recordQuiz("q1", ["A"], "2026-01-02T00:00:00Z");
  recordQuiz("q1", ["A"], "2026-01-03T00:00:00Z");

  // q2: 1 wrong + 3 correct -> still normal (net = 2); unanswered q2 above didn't penalize it!
  recordQuiz("q2", ["B"], "2026-01-04T00:00:00Z");
  bm = s.bankMastery(state, "b1");
  assert.equal(bm.questions.q2.wrongCount, 1);
  assert.equal(bm.questions.q2.correctCount, 0);
  assert.ok(bm.questions.q2.weight > 4.5); // wrong question boosted

  recordQuiz("q2", ["A"], "2026-01-05T00:00:00Z");
  recordQuiz("q2", ["A"], "2026-01-06T00:00:00Z");
  recordQuiz("q2", ["A"], "2026-01-07T00:00:00Z");
  bm = s.bankMastery(state, "b1");
  assert.equal(bm.questions.q1.status, "mastered");
  assert.equal(bm.questions.q2.status, "normal");
  assert.equal(bm.questions.q2.netScore, 2);
  assert.ok(bm.questions.q1.weight < bm.questions.q2.weight);
  assert.ok(bm.questions.q1.weight > 0);

  // q2: 4th correct -> now net = 3 -> mastered!
  recordQuiz("q2", ["A"], "2026-01-08T00:00:00Z");
  bm = s.bankMastery(state, "b1");
  assert.equal(bm.mastered, 2);
  assert.equal(bm.normal, 0);
  assert.equal(bm.questions.q2.status, "mastered");
});

test("加權抽題大幅提高錯題/未練題比例，但熟練題仍有抽中機會", () => {
  const items = ["mastered", "wrong"];
  const weights = [s.questionWeight(5, 0), s.questionWeight(0, 2)];
  let masteredPicks = 0;
  let wrongPicks = 0;
  for (let i = 0; i < 2000; i++) {
    const [picked] = s.weightedSample(items, weights, 1);
    if (picked === "mastered") masteredPicks++;
    else wrongPicks++;
  }
  assert.ok(wrongPicks > masteredPicks * 10);
  assert.ok(masteredPicks > 0);
});

test("重置熟練度不刪除歷史紀錄，僅重算熟練度並隨備份保存", () => {
  const state = store();
  for (let i = 1; i <= 3; i++) {
    const t = new Date(`2026-01-0${i}T00:00:00Z`);
    const exam = s.startSession(state, { bankId: "b1", count: 1, mode: "quiz" }, t);
    s.saveAnswer(state, { sessionId: exam.id, questionId: "q1", selected: ["A"] });
    s.submit(state, exam.id, t);
  }
  assert.equal(s.bankMastery(state, "b1").mastered, 1);
  assert.equal(state.sessions.length, 3);

  const resetTime = new Date("2026-01-10T00:00:00Z");
  const afterReset = s.resetBankMastery(state, "b1", resetTime);
  assert.equal(afterReset.mastered, 0);
  assert.equal(afterReset.normal, 1);
  assert.equal(afterReset.questions.q1.correctCount, 0);
  assert.equal(state.sessions.length, 3); // history preserved!

  // Backup round-trip preserves masteryResetAt
  const restored = s.backup(s.exportBackup(state));
  assert.equal(restored.masteryResetAt.b1, resetTime.toISOString());
  assert.equal(s.bankMastery(restored, "b1").mastered, 0);

  // Answers after reset count again
  const tAfter = new Date("2026-01-11T00:00:00Z");
  const examAfter = s.startSession(restored, { bankId: "b1", count: 1, mode: "quiz" }, tAfter);
  s.saveAnswer(restored, { sessionId: examAfter.id, questionId: "q1", selected: ["A"] });
  s.submit(restored, examAfter.id, tAfter);
  assert.equal(s.bankMastery(restored, "b1").questions.q1.correctCount, 1);
});

test("刪除未完成小考進度，並拒絕透過此操作刪除已交卷紀錄", () => {
  const state = store();
  const pending = s.startSession(state, { bankId: "b1", count: 1, mode: "quiz" });
  const done = s.startSession(state, { bankId: "b1", count: 1, mode: "quiz" });
  s.submit(state, done.id);

  s.deleteSession(state, pending.id);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].id, done.id);
  assert.throws(() => s.deleteSession(state, done.id));
});

test("無盡模式不限題數可連續追加題目，且正確計分、更新熟練度並通過備份驗證", () => {
  const state = store();
  const exam = s.startSession(state, { bankId: "b1", mode: "endless", shuffleOptions: true });
  assert.equal(exam.questions.length, 1);
  assert.equal(exam.mode, "endless");

  s.nextEndlessQuestion(state, exam.id);
  s.nextEndlessQuestion(state, exam.id);
  assert.equal(exam.questions.length, 3);
  assert.equal(new Set(exam.questions.map((q) => q.id)).size, 3);

  for (const q of exam.questions) {
    s.saveAnswer(state, { sessionId: exam.id, questionId: q.id, selected: q.answers });
  }
  const finished = s.submit(state, exam.id);
  assert.equal(finished.score, 100);
  assert.equal(s.bankMastery(state, "b1").questions.q1.correctCount, 3);
  assert.equal(s.bankMastery(state, "b1").mastered, 1);

  const restored = s.backup(s.exportBackup(state));
  assert.equal(restored.sessions[0].questions.length, 3);
  assert.throws(() => s.nextEndlessQuestion(state, exam.id));
});
