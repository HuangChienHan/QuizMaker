# 部署入口

請參閱 [下載、打包與更新](docs/distribution.md)。目前支援個人本機與 Docker 使用；沒有帳號與多人隔離，請勿直接作為公開可寫的線上服務。

正式 Web 啟動：`npm run build` → `npm start`。資料預設位於專案 `data/quiz.db`，可透過 `QUIZ_DB_PATH` 指定持久化路徑。Docker 已設定 `/data/quiz.db`。
