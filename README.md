# tw-closing-prices

台股上市與上櫃股票的每日官方收盤價，供 [hellomuhua.com](https://hellomuhua.com) 讀取。

- 檔案：`data/twse.json`（上市）、`data/tpex.json`（上櫃），只有最新一個交易日；每筆資料包含日期（民國年）、代號、名稱、收盤價。
- 更新：GitHub Actions 每個平日台北時間 13:07 啟動（GitHub 常會晚一些才開始），14:00 起每 10 分鐘檢查一次，上市、上櫃哪一邊有當天資料就先存檔，都有了就結束，最晚到 18:00；21:37 再補抓一次。下載失敗或資料不完整時保留前一份；交易所拒絕存取（HTTP 4xx）時當次不再詢問。
- 每月最後一個交易日：`data/months/西元年-月/twse.json`、`tpex.json`，格式相同。當月每天覆蓋，月底留下的就是最後一個交易日。自 2026 年 12 月開始。
- 過去每天的資料可在提交紀錄中查到。

## 資料來源與授權

上市：臺灣證券交易所「盤後資訊 > 個股日成交資訊」（<https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?response=json>，與政府資料開放平臺資料集 11549 相同內容；該資料集的 openapi 版本隔天早上才更新，網站版當天下午即公布）。

上櫃：證券櫃檯買賣中心「上櫃股票收盤行情」（政府資料開放平臺資料集 11371，
<https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes>）。

此開放資料依[政府資料開放授權條款－第1版](https://data.gov.tw/license)進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。

本儲存庫只轉存原始資料的部分欄位，未加工、未修改數值；以臺灣證券交易所、證券櫃檯買賣中心公布的資料為準，並非官方服務。
