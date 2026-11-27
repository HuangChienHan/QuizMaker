# 0.2.0 驗證紀錄

環境：macOS arm64；Web 與 SQLite 使用 Node 20.20.2，Electron 打包工具使用 Node 24。

已通過：

- `npm run lint`：無錯誤或警告。
- `npm run typecheck`：TypeScript strict。
- `npm test`：10 個核心測試，涵蓋資料驗證、文字匯入、合併、重複提交、排程、時區日界線、新題額度、試卷快照、備份、交易回滾、舊資料遷移及錯題池。
- `npm run build`：正式 standalone 建置，靜態資源複製完成。
- `npm run test:integration`：使用獨立暫存庫啟動正式服務，驗證空白初始化、預覽不寫入、匯入、作答保存、判分、複習防重送、還原前備份、歷史／進度分離、錯誤資料與跨來源拒絕。請求包含實際同來源 Origin，覆蓋 Next.js 原始 request URL 與 Host 不一致的情況。
- 真實瀏覽器：文字匯入 → 預覽 → 確認 → 每日複習作答 → 評級 → 下次複習時間。
- 390px 行動裝置模擬：內容寬度 390px，無水平溢出；已檢視首頁截圖。
- Electron 開發模式與最終封裝 `.app` 均實際啟動：內附 Node 啟動 standalone，SQLite 在隔離的使用者資料目錄建立。
- macOS arm64 `.app`、DMG、ZIP 建置成功；沒有使用開發者簽章或 notarization。

尚未驗證／發布限制：

- Docker daemon 未啟動，未在本機實跑映像；CI 已提供 Docker build。
- Windows、Linux 與其他 CPU 架構尚未實機驗證；提供 GitHub Actions 建置矩陣。
- 未公開 GitHub Release，未自動更新，未簽章。
- 桌面開發工具安裝回報 npm audit 告警；尚未進行完整相依套件安全升級，發布前需處理。
- Node 20 與目前 Web 相依版本沿用既有環境；長期公開維護需另排受維護版本的升級驗證。

所有測試使用暫存資料庫，沒有把測試題庫寫入專案正式資料，也沒有更動 2026LeaderQuiz。

本機產物 SHA-256：

```text
8874868c273ee9fb0218c123ee5656d0064847e57a3b3dc7e1c2dc69a3441efa  QuizMaker-0.2.0-arm64.dmg
d1f8c640a5e5d85c880a1d9a1475c87f74b949203d1980126ada0a7b5f7cb5ea  QuizMaker-0.2.0-arm64-mac.zip
```
