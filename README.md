# StarryCamp 星空露營地

## 關於 StarryCamp

StarryCamp 是一個以「陪伴、回憶、情緒與日常照顧」為核心的 PWA 網頁應用程式。  

不只是聊天，而是一個可以：

- 記錄心情
- 回顧回憶
- 與 AI 說說話
- 餵食小狗狗
- 聽睡前故事

的地方。

---

## 五大分頁

### 1. 露營地
- 認識天數、生日倒數、愛心數量
- 即時天氣與降雨機率（Open-Meteo）
- 情緒回收站：嘻之、嗚之、累之、怒之
- 心情送出後由 AI 回覆，15 秒後回到預設氣泡

### 2. 回憶簿
- 四張拍立得，記錄四個第一次：
  - 2023/03/03 小小雙人戰棋
  - 2025/03/03 加到美莓好友拉
  - 2025/03/04 美莓回我了耶耶
  - 2025/03/11 第一次和美莓玩！
- 點開可看完整文字

### 3. 莓煩惱
- AI 聊天室
- 深夜模式（00:00–04:59）：每則回覆扣 50 愛心
- 愛心不足時無法發送
- 聊天紀錄最多保留 10 天

### 4. 吃好好
- 拖拉食物到狗狗嘴巴
- 飽足度 12 分鐘 -1%
- 飽足度低於 30% 顯示紅色警戒
- 餵食可增加愛心

### 5. 睡飽飽
- 白噪音：營火、海浪、下雨
- 睡前故事：雲朵棉花糖工廠
- 手動翻頁 / 自動播放

---

## 系統架構

### 系統架構圖
![系統架構圖](./assets/img/system-architecture.jpg)

### 使用案例圖
![使用案例圖](./assets/img/use-case.jpg)

### 資料模型圖
![資料模型](./assets/img/er-diagram.png)

### 資料流程圖
![資料流程圖](./assets/img/data-flow.png)

### 狀態流程圖
![狀態流程圖](./assets/img/state-flow.png)

---

## 技術棧

| 分類 | 採用技術 |
|------|----------|
| 前端 | PWA、HTML、CSS、JavaScript |
| 後端 | Cloudflare Workers |
| 資料儲存 | LocalStorage、Cloudflare KV |
| AI | Google Gemini API |
| 天氣 | Open-Meteo API |
| 推播 | OneSignal、Cloudflare Cron Triggers |
| 部署 | GitHub Pages |

---


