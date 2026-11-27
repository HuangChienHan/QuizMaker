# 下載、打包與更新

## 使用者安裝

維護者發布 GitHub Release 後，在 Releases 選擇與電腦相符的檔案：

- macOS：DMG，將 QuizMaker 拖入 Applications。
- Windows：EXE 安裝程式，依精靈完成。
- Linux：AppImage，賦予執行權限後開啟。

需要自訂桌面資料位置時，可在啟動前設定 `QUIZMAKER_DATA_DIR` 為絕對路徑。

程式附帶 Node 執行檔及 Next.js 伺服器，只監聽隨機的 127.0.0.1 連接埠；關閉視窗會停止伺服器。題庫存在使用者資料目錄，與程式目錄分開。更新版本前可先在設定下載備份，再安裝新版。第一版不會自動下載更新。

本地未簽章產物僅供測試。對外提供一般使用者下載前，維護者需配置 macOS Developer ID／notarization、Windows code signing，並各平台實機測試。不應要求使用者停用系統安全保護。

## 維護者建置

Web／SQLite 預設使用 Node 26；Electron-builder 建置工具使用 Node 24。這兩者分離，桌面伺服器執行內附的 Node 26，不使用 Electron ABI，因此無須將 SQLite 重編譯為 Electron 模組。

```sh
# 專案根目錄
nvm use
npm ci
npm run lint
npm test
npm run build
npm run test:integration
npm run desktop:prepare

# 切換到桌面建置工具的 Node
nvm install 24
nvm use 24
cd desktop
npm ci
npm run dist
```

產物位於 `desktop/dist/`。每個作業系統、CPU 架構都必須獨立建置；不要將 macOS arm64 的 Node／SQLite 複製到 Windows 或 x64。

`desktop:prepare` 複製 standalone、public、static、本機 Node 執行檔及 Node LICENSE。開發環境也可在準備完成後於 desktop 執行 `npm start`。應用程式與 Node 自己的授權均隨產物保存。

GitHub Actions 的 **Desktop artifacts** 是手動工作流程，分別在 Linux／Windows／macOS 建置並上傳 artifacts，不會自動公開發布。維護者檢查、簽章及驗證後，才將適合平台的產物附到 Release，記錄平台／架構與 SHA-256。

Web、SQLite 與桌面伺服器統一使用 `.nvmrc` 指定的 Node 26；升級主要版本後必須重新安裝原生模組並重跑全套測試。桌面打包工具依賴的 npm audit 尚有告警，發布前也需審核升級。

## Docker

根目錄 `Dockerfile` 是多階段 standalone 建置，以非 root 帳號執行。Compose 只暴露 localhost，使用 named volume 保存 SQLite。應用無登入功能，不應把服務直接暴露到公共網路。

更新：`docker compose up --build -d`。備份：在應用設定下載完整 JSON，或停機後備份 named volume。還原建議使用應用內的預覽與確認流程。
