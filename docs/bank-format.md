# 題庫 JSON v1

參考可直接匯入的 [自製範例](../examples/example-bank.json)。

```json
{
  "format": "quizmaker-bank",
  "version": 1,
  "bank": {
    "id": "my-bank",
    "name": "我的題庫",
    "description": "題庫說明",
    "questions": [{
      "id": "my-question-1",
      "revision": 1,
      "content": "題幹",
      "options": [{"id": "A", "text": "選項一"}, {"id": "B", "text": "選項二"}],
      "answers": ["A"],
      "explanation": "答案解析",
      "source": "自製",
      "tags": ["範例"]
    }]
  }
}
```

ID 僅使用英數字、底線、連字號，長度不超過 100。選項 2–26 個，答案代號不可重複且必須存在。單選與多選由正解數量決定。題目 ID 在所有題庫中唯一；移動或複製題目時要區分是否建立新 ID。

檔案不可超過 20 MB；題庫至多 10000 題。不支援的版本或錯誤欄位會整批拒絕，不能部分靜默匯入。相同題庫 ID 會合併，題目 ID 相同則更新；不刪除未出現在匯入檔中的題目。

題庫匯出不包含任何個人學習紀錄。完整個人備份另用 `quizmaker-backup` v1，由應用程式輸出及驗證。

文字匯入相容格式：

```text
A 1. 題目內容 (A) 選項一 (B) 選項二
A,B 2. 多選題目 (A) 選項一 (B) 選項二
```

文字匯入每次建立新題庫與新題目 ID。選項內的 `(A)` 這類標記會被視為選項分隔，複雜內容請使用 JSON 或手動編輯。
