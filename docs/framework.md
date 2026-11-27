# QuizMaker 0.2 架構

## 模組

- `lib/core/model.ts`：公開 TypeScript 資料契約與輸入驗證。不依賴資料庫。
- `lib/core/importers.ts`：舊文字格式轉成標準 BankFile；JSON 走 `bankFile()`。新匯入器應回傳相同契約，不能直接寫庫。
- `lib/core/scheduler.ts`：純函式 `schedule(previous, rating, now)`，回傳下一狀態；`ALGORITHM` 為紀錄版本。
- `lib/core/service.ts`：題庫合併、每日題目、複習、試卷、判分、備份格式驗證。不直接呼叫 HTTP。
- `lib/core/database.ts`：SQLite WAL、外鍵 pragma、交易、schema 版本及升級前備份。
- `app/api/workspace/route.ts`：JSON 輸入、來源限制與操作分派。所有 mutation 在同一 SQLite transaction 中。
- `components/Workspace.tsx`：六個主要工具頁面，以及題目／題庫編輯器、選項與試卷元件。

## 儲存策略與邊界

第一版為單人小型題庫，SQLite `qm_state` 保存一份經驗證的 JSON Store（banks、sessions、progress、reviews、settings）。每次操作讀取 Store，於同步 transaction 中執行後寫回。此設計先保持備份與領域模型一致，也避免跨平台新增 DB 工具依賴。

這不是大型／多人資料庫架構：讀取和寫入量隨全部資料成長，目前沒有分頁。若歷史或題庫規模增加，應把這個儲存介面換成分表與增量 repository；UI/API 不應自己拼 SQL。20 MB 是匯入／還原請求上限，單題庫 10000 題；長期使用應留意完整備份大小，超過上限時需調整經測試的容量政策。

## 複習規則

- `again`：10 分鐘後，間隔歸零、ease 降低、lapses 加一。
- `hard`：至少 1 天，現有間隔乘 1.2，ease 降低。
- `good`：初次 1 天、下一次 3 天，其後依 ease 延長。
- `easy`：初次 4 天，其後依 ease × 1.3 延長。
- 所有時間以 UTC ISO 保存；每日新題額度使用設定時區的日曆日，跨所有題庫計算。
- 同一複習以題目 revision 與 lastReview 做衝突檢查；答錯只能 again，猜對仍可 again。
- 新題達上限後，已到期的舊題仍可複習。已熟悉題目不永久消失。
- 小考只產生成績，不能暗中改變間隔排程；清除小考不會清除 progress/reviews。

這是透明的 SM-2 inspired 基線，不是標準 SM-2 或 FSRS。接入 FSRS 時需新增狀態契約、備份版本、遷移與排程測試，不可直接把目前 ease 當成 FSRS difficulty。

## 匯入與歷史

相同 bank ID 合併題目；同題 ID 更新版本，未包含的舊題保留。不同題庫不可共享題目 ID，防止學習進度混淆。題幹與選項內容完全相同的重複題目被拒絕。預覽可修改題幹、選項、正解等，再次驗證後確認寫入。

目前草稿在瀏覽器記憶體，刷新會失去未確認草稿；正式測驗答案保存到 SQLite，刷新後從未完成測驗繼續。題目快照與評級前後狀態保存於歷史，不依賴題目仍存在。

## 目前未包含

PDF／CSV 匯入器、原始檔持久化、雲端同步、多人權限、推播提醒、FSRS 參數最佳化、自動下載更新。擴充時不應把特定考試的預設題庫放進核心初始化。
