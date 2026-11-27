const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const net = require("node:net");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qm-http-"));
  const port = await new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
  const child = spawn(process.execPath, ["scripts/start.cjs"], {
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      QUIZ_DB_PATH: path.join(dir, "quiz.db"),
    },
    stdio: "pipe",
  });
  let output = "";
  child.stderr.on("data", (b) => (output += b));
  child.stdout.on("data", (b) => (output += b));
  const url = `http://127.0.0.1:${port}`;
  async function post(body, status = 200) {
    const response = await fetch(url + "/api/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(url + "/api/workspace")).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    assert(ready, output);
    assert.equal(
      (await (await fetch(url + "/api/workspace")).json()).banks.length,
      0,
    );
    const file = JSON.parse(
      fs.readFileSync("examples/example-bank.json", "utf8"),
    );
    await post({ action: "import.preview", file });
    assert.equal(
      (await (await fetch(url + "/api/workspace")).json()).banks.length,
      0,
    );
    await post({ action: "import.commit", file });
    let state = await (await fetch(url + "/api/workspace")).json();
    assert.equal(state.banks.length, 1);
    const exam = await post({
      action: "session.start",
      bankId: file.bank.id,
      count: 1,
      mode: "quiz",
    });
    await post({
      action: "session.answer",
      sessionId: exam.id,
      questionId: "example-q1",
      selected: ["B"],
    });
    const completed = await post({
      action: "session.submit",
      sessionId: exam.id,
    });
    assert.equal(completed.score, 100);
    await post({
      action: "review",
      questionId: "example-q1",
      revision: 1,
      lastReview: null,
      selected: ["B"],
      rating: "good",
    });
    await post(
      {
        action: "review",
        questionId: "example-q1",
        revision: 1,
        lastReview: null,
        selected: ["B"],
        rating: "good",
      },
      400,
    );
    const backup = await (await fetch(url + "/api/workspace?backup=1")).json();
    await post({ action: "restore.preview", file: backup });
    await post({ action: "restore.commit", file: backup, confirm: true });
    assert.equal(fs.readdirSync(path.join(dir, "backups")).length, 1);
    await post({ action: "history.clear" });
    state = await (await fetch(url + "/api/workspace")).json();
    assert.equal(state.progress.length, 1);
    assert.equal(state.reviews.length, 1);
    assert.equal(state.sessions.length, 0);
    await post(
      {
        action: "question.save",
        bankId: file.bank.id,
        question: { ...file.bank.questions[0], answers: ["missing"] },
      },
      400,
    );
    const cross = await fetch(url + "/api/workspace", {
      method: "POST",
      headers: {
        Origin: "https://example.invalid",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "history.clear" }),
    });
    assert.equal(cross.status, 400);
    assert.equal((await fetch(url + "/api/questions")).status, 410);
    assert.equal((await fetch(url)).status, 200);
    console.log(
      "PASS HTTP: empty boot, preview isolation, import, autosave, grading, review replay, restore safety backup, history isolation, invalid input, cross-origin rejection.",
    );
  } finally {
    child.kill();
    await new Promise((r) => child.once("exit", r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
