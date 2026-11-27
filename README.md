# QuizMaker

以本機使用為主的開源小考與間隔複習工具。建立自己的題庫、匯入 JSON 或文字，透過小考與每日複習持續練習。程式碼採 MIT；自製範例題庫採 CC0。

## 已提供的功能

- 多題庫建立、改名、說明、刪除、搜尋與 JSON 匯出。
- 單選／多選題目編輯，保存選項 ID、正解、解析、標籤、來源與版本。
- 版本化 JSON、舊格式文字匯入，驗證 → 可修改預覽 → 確認寫入。
- 一般／錯題／批次練習，逐次作答自動保存，未完成測驗可繼續。
- 試卷題目快照、伺服器判分、歷史結果；刪改題目不改寫已建立試卷。
- 每日到期複習、新題額度、時區設定，以及獨立的複習紀錄與排程。
- 完整備份、還原預覽、還原前自動備份。
- 空資料庫自動初始化，舊版資料庫升級前備份。
- Docker 與 Electron 桌面打包、GitHub Actions 驗證及跨平台產物工作流程。

目前是單人本機應用，沒有帳號、公開多人服務或跨裝置同步。排程為 **QuizMaker SM-2 inspired v1，不是 FSRS**；小考不更新複習排程。

## 一般使用者

桌面安裝包的建置與發布流程見 [下載與發布](docs/distribution.md)。本儲存庫尚未代替維護者發布 GitHub Release，也沒有簽章憑證。取得正式安裝檔後，使用者不必安裝 Node 或 SQLite。

使用流程：開啟 → 我的題庫 → 建立題庫或匯入 → 檢查並修改預覽 → 確認匯入 → 小考練習／每日複習。使用「設定與備份」保存完整個人資料；分享題目請使用題庫匯出。

## 從原始碼啟動

請使用 `.nvmrc` 指定的 Node 26.13.1（亦支援 Node 24.21.0 以上的 24 系列）。切換 Node 主要版本後，請執行 `npm ci` 重新安裝 SQLite 原生模組，不要沿用舊的 `node_modules`。

```sh
nvm install
nvm use
npm ci
npm run dev
```

若已安裝 Node 24.21.0，可直接執行 `npm ci`、`npm run dev`，不必另外安裝 nvm。專案的 `allowScripts` 已指定允許 SQLite 與 resolver 的安裝腳本版本；更新這些套件時，先用 `npm install-scripts ls` 檢查，再核准需要的腳本。`npm fund` 是贊助資訊，不是錯誤。

開啟 http://127.0.0.1:3000 。第一次存取 API 會自動建立空資料庫，不需要手動 SQL。可選擇先執行 `npm run db:setup`。

正式模式：

```sh
npm run build
npm start
```

字型與靜態資源均不依賴外部 CDN，安裝完成後可離線使用。

## Docker

安裝並啟動 Docker 後：

```sh
docker compose up --build -d
```

開啟 http://127.0.0.1:3000 。Compose 只映射本機介面，資料保存在 `quizmaker-data` named volume；更新映像不會覆寫題庫。`docker compose down` 保留資料，**不要加 `-v`，除非確實要刪除資料**。

## 資料位置與升級

- 預設：專案下 `data/quiz.db`；可使用 `QUIZ_DB_PATH` 指定絕對路徑。
- 若舊版根目錄 `quiz.db` 尚存在且未指定路徑，開發模式會沿用並遷移它；正式啟動時請明確指定 `QUIZ_DB_PATH` 指向舊檔。
- 桌面：Electron 的使用者應用程式資料目錄，與程式安裝目錄分開。
- 還原前的完整 JSON 備份：資料庫同層 `backups/`。
- 舊版升級前的 SQLite 備份：`quiz.db.before-v1-時間戳.bak`。
- 舊資料表保留；可對應到現存題目的舊試卷會轉入新歷史。已刪除題目的題幹無法重建，原始舊表仍在備份及資料庫中。舊題庫沒有歷史版本，轉入的試卷使用遷移當下題目；新的試卷才有真正的作答時快照。
- 新間隔排程從第一次每日複習開始，不把舊小考成績假裝成記憶評級。

## 開發與擴充

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:integration
```

測試使用暫存資料庫，不會清除正式資料。

- [目前架構與限制](docs/framework.md)
- [題庫格式](docs/bank-format.md)
- [桌面與容器發布](docs/distribution.md)
- [貢獻指南](CONTRIBUTING.md)
- [版本紀錄](CHANGELOG.md)
- [前期原始架構分析](docs/architecture.md)

`2026LeaderQuiz` 僅作設計參考，沒有被修改或複製題庫。舊 `/api/questions`、`/api/quiz/*` 等端點回傳 410；新介面使用 `/api/workspace`。
