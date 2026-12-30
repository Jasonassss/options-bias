---
name: combo-backtest
description: options-bias 指標回測。新增、複測或優化任何指標時使用：一次做單獨＋兩兩＋三項組合、參數網格、逐季樣本外並排比較、穩健性測試與 VectorBT 損益對照。
---

# 指標組合回測（options-bias）

方法改自 [marketcalls/vectorbt-backtesting-skills](https://github.com/marketcalls/vectorbt-backtesting-skills)（MIT）。原版用印度股市資料源（OpenAlgo）、印度費用，並用總報酬挑參數，這裡都不適用，改成下面的做法。

## 步驟
1. 在 `backtests/combo_grid.py` 的 `families()` 加一筆：每天狀態 +1 偏多／−1 偏空／0 中性／nan 沒資料，加 2～4 個參數值與預設值。只能用當天收盤後拿得到的資料。
2. `python backtests/combo_grid.py selftest`（必過：無偷看未來、正負控制、與 combo_chip 一致）。
3. `python backtests/combo_grid.py weekly`（單獨、兩兩、三項；中繼與反轉預警；多空兩邊，自動全做）。
4. `pip install vectorbt` 後 `python backtests/combo_grid.py crosscheck`（損益算法獨立對照）。
5. `python backtests/combo_chip.py regrade`：正在推播的凍結組合重驗升降級；`combo_grid.json` 的 `challengers` 看有沒有更準的替代組合。
6. 看 `docs/data/combo_grid.json`，把結論寫進 HANDOFF.md，開分支和 PR。

## 不可違反
- 不可只測單獨指標。
- 不可看過驗證段結果再調網格、門檻或規則；要改規則先寫明理由，重跑全部。
- 不可用網格最高點，一律用平台（相鄰參數平均）。
- 樣本短時位移檢定要每種位移各用一次（`exact()`），隨機重複抽會把 p 算得太小。
- 樣本外比較的對照要用同一時期沒亮的日子，不能只用過去的日子，否則會把行情波動變大當成指標有效。
- good 也只是「歷史過關」；凍結後新樣本滿 20 段且贏對照才可提案。燈號、推播、config 要使用者另外同意才動。
- 推播中的組合降級時不可靜音：保留 `keep_push`，改推「⚠️ 風險升高，僅供參考」（使用者 2026-12-30）。
