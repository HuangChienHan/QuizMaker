const { app, BrowserWindow, dialog } = require("electron");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const fs = require("node:fs");
if (process.env.QUIZMAKER_DATA_DIR) app.setPath('userData', path.resolve(process.env.QUIZMAKER_DATA_DIR));
let child, window;
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    window?.show();
    window?.focus();
  });
  app.whenReady().then(async () => {
    try {
      const root = app.isPackaged
        ? path.join(process.resourcesPath, "server")
        : path.join(__dirname, "server");
      const port = await new Promise((resolve, reject) => {
        const socket = net.createServer();
        socket.on("error", reject);
        socket.listen(0, "127.0.0.1", () => {
          const address = socket.address();
          socket.close(() => resolve(address.port));
        });
      });
      const data = app.getPath("userData");
      fs.mkdirSync(data, { recursive: true });
      const log = fs.openSync(path.join(data, "server.log"), "a");
      child = spawn(
        path.join(root, process.platform === "win32" ? "node.exe" : "node"),
        [path.join(root, "server.js")],
        {
          cwd: root,
          env: {
            ...process.env,
            NODE_ENV: "production",
            HOSTNAME: "127.0.0.1",
            PORT: String(port),
            QUIZ_DB_PATH: path.join(data, "quiz.db"),
            NEXT_TELEMETRY_DISABLED: "1",
          },
          stdio: ["ignore", log, log],
          windowsHide: true,
        },
      );
      let failed;
      child.once("error", (e) => {
        failed = e;
      });
      child.once("exit", (code) => {
        failed = new Error(`伺服器結束 (${code})`);
      });
      const origin = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let i = 0; i < 150; i++) {
        if (failed) throw failed;
        try {
          const r = await fetch(`${origin}/api/workspace`, {
            signal: AbortSignal.timeout(1000),
          });
          if (r.ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 200));
      }
      if (!ready) throw Error("伺服器啟動逾時，請檢查 server.log");
      window = new BrowserWindow({
        width: 1200,
        height: 850,
        minWidth: 360,
        minHeight: 600,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (event, url) => {
        if (new URL(url).origin !== origin) event.preventDefault();
      });
      window.webContents.session.on("will-download", (_event, item) => {
        item.setSaveDialogOptions({ title: "儲存 QuizMaker 檔案" });
      });
      await window.loadURL(origin);
    } catch (error) {
      dialog.showErrorBox("QuizMaker 無法啟動", String(error));
      app.quit();
    }
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => child?.kill());
}
