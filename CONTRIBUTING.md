# 參與 QuizMaker

1. 使用 `.nvmrc` 的 Node 版本並執行 `npm ci`。
2. 在功能分支修改；不要提交個人資料庫、備份、第三方考試題目或安裝包。
3. 對匯入、排程、判分、資料庫遷移變更加入有意義的測試。
4. 執行 `npm run lint`、`npm run typecheck`、`npm test`、`npm run build`、`npm run test:integration`。
5. PR 描述具體問題、最終行為與驗證結果；介面變更檢查手機寬度與鍵盤操作。

核心保持 TypeScript strict。輸入從 unknown 驗證，不使用 any。API、介面與錯誤訊息使用繁體中文。時間相關邏輯接受明確 now 參數，以便重現測試。

新增匯入器回傳 BankFile；新增排程器保留演算法版本與 before/after 狀態。資料格式改動必須有向前遷移與回復備份，不得要求使用者刪除資料庫重建。

第一次公開既有儲存庫之前，維護者應檢查 Git 歷史中的舊題庫授權；本次工作沒有改寫 Git 歷史。
