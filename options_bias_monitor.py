#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
法人選擇權多空偏向監控
-------------------------------------------------
資料來源：臺灣期貨交易所「選擇權買賣權分計 — 三大法人」(臺指選擇權 TXO)
https://www.taifex.com.tw/cht/3/callsAndPutsDate

計算方式（每日、每個身份別）：
    買權淨未平倉金額 = 買權「未平倉契約金額買賣淨額」(千元)
    賣權淨未平倉金額 = 賣權「未平倉契約金額買賣淨額」(千元)
    看漲差額 = 買權淨未平倉金額 − 賣權淨未平倉金額
      > 0 ：偏多（看漲）   < 0 ：偏空（看不漲）
    買進買權、賣出賣權都是看漲部位，所以兩者相減代表整體多空傾向。
    已用期交所 2026/12/17 數字驗證：外資 1,470,327 − (−86,422) = 1,556,749；
    自營商 876,508 − 274,635 = 601,873，與原圖完全相同。

用法：
    pip install requests
    python options_bias_monitor.py                       # 今年 1/1 到今天
    python options_bias_monitor.py --start 2026-01-01 --end 2026-12-17
    python options_bias_monitor.py --box 2026-11-20      # 從 11/20 起畫藍框
    python options_bias_monitor.py --mode wave           # 改用「波段累計」(相對起始日的變化)
產生 options_bias.html，用瀏覽器打開即可。下載過的月份會存在 cache/ 資料夾，下次不重抓。
"""
import argparse
import csv
import glob
import re
import datetime as dt
import hashlib
import io
import json
import os
import sys
import time

URL = "https://www.taifex.com.tw/cht/3/callsAndPutsDateDown"
IDS = {"自營商": "dealer", "外資": "foreign", "投信": "trust"}


# ---------------- 下載 ----------------
def month_ranges(start, end):
    cur = start.replace(day=1)
    while cur <= end:
        nxt = (cur.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        yield max(cur, start), min(nxt - dt.timedelta(days=1), end)
        cur = nxt


def cached_month(cache_dir, s):
    """回傳這個月份最新的快取檔內容（沒有就回空字串）"""
    files = sorted(glob.glob(os.path.join(cache_dir, f"TXO_{s:%Y%m}01_*.csv")))
    if not files:
        return ""
    with open(files[-1], encoding="utf-8") as f:
        return f.read()


def download(s, e):
    """下載一段期間；網路失敗回傳 None，期交所沒資料回傳空字串"""
    import requests
    for attempt in range(4):  # 期交所偶爾逾時，重試幾次
        try:
            r = requests.post(
                URL,
                data={"queryStartDate": f"{s:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}", "commodityId": "TXO"},
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=90,
            )
            r.raise_for_status()
            text = r.content.decode("big5", errors="ignore")
            time.sleep(1.5)  # 對期交所客氣一點
            return text if "日期" in text[:200] else ""
        except Exception as ex:
            print(f"  {s}~{e} 第 {attempt+1} 次失敗：{ex}")
            time.sleep(10 * (attempt + 1))
    return None


def fetch_month(s, e, cache_dir, today):
    os.makedirs(cache_dir, exist_ok=True)
    cached = cached_month(cache_dir, s)
    # 過去月份有快取就直接用
    if cached and e < today.replace(day=1):
        return cached
    # 期交所遇到「結束日還沒有資料」（假日、半夜、尚未公布）會整段回空，
    # 所以結束日往前退，直到抓到資料為止
    end = e
    for _ in range(10):
        if end < s:
            break
        text = download(s, end)
        if text is None:
            print(f"  {s}~{end} 下載失敗，沿用上次的資料")
            return cached
        if text:
            for old in glob.glob(os.path.join(cache_dir, f"TXO_{s:%Y%m}01_*.csv")):
                os.remove(old)
            with open(os.path.join(cache_dir, f"TXO_{s:%Y%m%d}_{end:%Y%m%d}.csv"), "w", encoding="utf-8") as f:
                f.write(text)
            return text
        end -= dt.timedelta(days=1)
    print(f"  {s}~{e} 沒有抓到資料，沿用上次的資料")
    return cached


# ---------------- 解析 ----------------
def num(x):
    x = (x or "").replace(",", "").strip()
    try:
        return float(x)
    except ValueError:
        return 0.0


def parse(text, rows):
    reader = csv.reader(io.StringIO(text))
    header = None
    for line in reader:
        if not line:
            continue
        if header is None:
            header = [h.strip() for h in line]
            idx = lambda *keys: next(i for i, h in enumerate(header) if all(k in h for k in keys))
            c_date, c_cp, c_id, c_prod = idx("日期"), idx("買賣權"), idx("身份"), idx("商品")
            # 「未平倉 買賣差額(淨額) 契約金額」；期交所欄名可能是淨額或差額，找不到就用最後一欄（表格最後一欄即是）
            try:
                c_net = next(i for i, h in enumerate(header)
                             if "未平倉" in h and "金額" in h and ("淨額" in h or "差額" in h))
            except StopIteration:
                c_net = len(header) - 1
            continue
        try:
            d = dt.datetime.strptime(line[c_date].strip(), "%Y/%m/%d").date()
        except ValueError:
            continue
        if "臺指" not in line[c_prod] and "台指" not in line[c_prod]:
            continue
        raw = line[c_id].strip()
        who = next((k for k in IDS if raw.startswith(k)), None)  # 「外資及陸資」→ 外資
        if who is None:
            continue
        t = line[c_cp].strip().upper()
        cp = "call" if ("CALL" in t or "買" in t) else "put"
        rows.setdefault(d, {}).setdefault(who, {})[cp] = num(line[c_net])


def build_series(rows, mode):
    dates = sorted(rows)
    out = {who: [] for who in IDS}
    for d in dates:
        for who in IDS:
            v = rows[d].get(who, {})
            out[who].append(round(v.get("call", 0) - v.get("put", 0)))
    if mode == "wave":  # 相對區間第一天的變化量
        for who in out:
            base = out[who][0] if out[who] else 0
            out[who] = [x - base for x in out[who]]
    return [d.isoformat() for d in dates], out


# ---------------- 產生網頁 ----------------
HTML = r"""<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>法人選擇權多空偏向監控</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<script>if(!window.Chart)document.write('<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"><\/script>')</script>
<style>
 body{margin:0;background:#f3f4f6;font-family:"Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif;color:#1f2937}
 .wrap{max-width:1400px;margin:0 auto;padding:16px}
 .card{background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:16px 20px;margin-bottom:14px}
 h1{font-size:22px;margin:0 0 6px}
 .sub{font-size:13px;color:#6b7280}
 .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:14px}
 .tile{background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px}
 .tile .lb{font-size:12px;color:#6b7280}
 .tile .v{font-size:24px;font-weight:700;margin:6px 0 2px;font-variant-numeric:tabular-nums}
 .tile .ft{font-size:12px;color:#6b7280}
 .tilenote{font-size:13px;line-height:1.7;color:#4b5563;background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:10px 14px;margin:-4px 0 14px}
 .tile .ft{line-height:1.5}
 .pos{color:#167a5a}.neg{color:#c0392b}
 h2{font-size:15px;margin:0 0 8px}
 .chartbox{position:relative;height:460px}
 .ctrl{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;font-size:13px;color:#4b5563}
 .ctrl label{display:flex;align-items:center;gap:6px}
 .ctrl input[type=date]{font-size:13px;padding:3px 4px;border:1px solid #d1d5db;border-radius:6px}
 .btns{display:flex;flex-wrap:wrap;gap:6px}
 .btns button{font-size:13px;padding:4px 10px;border:1px solid #d1d5db;background:#fff;border-radius:999px;cursor:pointer;color:#374151}
 .btns button.on{background:#1f2937;color:#fff;border-color:#1f2937}
 .note{font-size:12px;color:#9ca3af;margin-top:8px}
 .read h2{margin-bottom:10px}
 .verdict{font-size:15px;line-height:1.7}
 .verdict p{margin:0 0 8px}
 .tag{display:inline-block;font-size:12px;font-weight:700;padding:1px 8px;border-radius:999px;margin-right:6px;vertical-align:1px}
 .tag.bull{background:#e7f5ef;color:#167a5a}.tag.bear{background:#fbeceb;color:#c0392b}.tag.mid{background:#f1f2f4;color:#4b5563}
 details{font-size:14px;line-height:1.75;color:#374151}
 details summary{cursor:pointer;font-weight:700;font-size:15px;color:#1f2937;padding:2px 0}
 details h3{font-size:14px;margin:14px 0 4px;color:#1f2937}
 details ul{margin:4px 0;padding-left:20px}
 .warn{font-size:12px;color:#9ca3af;margin-top:10px}
 .signal{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
 .light{font-size:22px;font-weight:800;padding:6px 16px;border-radius:10px}
 .light.sb{background:#167a5a;color:#fff}.light.b{background:#e7f5ef;color:#167a5a}
 .light.m{background:#f1f2f4;color:#4b5563}.light.s{background:#fbeceb;color:#c0392b}.light.ss{background:#c0392b;color:#fff}
 .why{font-size:14px;line-height:1.7;margin-top:8px}
 .why li{margin-bottom:2px}
 table.rule{width:100%;border-collapse:collapse;font-size:14px;line-height:1.6;margin:8px 0}
 table.rule th,table.rule td{border:1px solid #e5e7eb;padding:6px 8px;text-align:left;vertical-align:top}
 table.rule th{background:#f9fafb;font-weight:700;white-space:nowrap}
 .explain{font-size:14px;line-height:1.8;color:#374151}
 .explain p{margin:0 0 8px}
 @media(max-width:700px){.tiles{grid-template-columns:1fr}.chartbox{height:340px}}
 .back{float:right;font-size:13px;color:#2563eb;text-decoration:none}
 /* 嵌在「台指選擇權看盤」裡時改成深色 */
 html.embed body{background:transparent;color:#ece6e3}
 html.embed .wrap{padding:8px 0}
 html.embed .card,html.embed .tile,html.embed .tilenote{background:#1d1719;border-color:#3a2f31;color:#ece6e3}
 html.embed h1,html.embed h2,html.embed details summary,html.embed details h3{color:#ece6e3}
 html.embed .sub,html.embed .tile .lb,html.embed .tile .ft,html.embed .ctrl,html.embed .note,html.embed .warn,html.embed .tilenote,html.embed .explain,html.embed details{color:#c9c0bd}
 html.embed .ctrl input[type=date]{background:#211a1c;color:#ece6e3;border-color:#3a2f31;color-scheme:dark}
 html.embed .btns button{background:#211a1c;color:#c9c0bd;border-color:#3a2f31}
 html.embed .btns button.on{background:#ece6e3;color:#151012;border-color:#ece6e3}
 html.embed table.rule th,html.embed table.rule td{border-color:#3a2f31}html.embed table.rule th{background:#211a1c}
 html.embed .pos{color:#35d07f}html.embed .neg{color:#ff6b6b}
 html.embed .tag.bull{background:#143422;color:#6fe3a5}html.embed .tag.bear{background:#4a1b1c;color:#ff8a8b}html.embed .tag.mid{background:#2c2426;color:#c9c0bd}
 html.embed .light.b{background:#143422;color:#6fe3a5}html.embed .light.m{background:#2c2426;color:#c9c0bd}html.embed .light.s{background:#4a1b1c;color:#ff8a8b}
 html.embed .back{display:none}html.embed h1{font-size:17px}
</style>
<script>if (window.self !== window.top || /[?&]embed=1/.test(location.search)) document.documentElement.classList.add('embed')</script>
</head><body><div class="wrap">
<div class="card"><a class="back" href="./#overview">← 台指選擇權看盤</a><h1>法人選擇權多空偏向監控</h1>
<div class="sub" id="sub"></div></div>
<div class="card">
 <div class="ctrl">
  <div class="btns" id="quick">
   <button data-r="1m">1個月</button><button data-r="3m">3個月</button><button data-r="6m">6個月</button>
   <button data-r="ytd">今年</button><button data-r="1y">1年</button><button data-r="all">全部</button>
  </div>
  <label>起 <input type="date" id="from"></label>
  <label>迄 <input type="date" id="to"></label>
 </div>
 <div class="ctrl" style="margin-top:10px">
  <label>藍框起點 <input type="date" id="box"></label>
  <label><input type="checkbox" id="s_dealer" checked> 自營商</label>
  <label><input type="checkbox" id="s_foreign" checked> 外資</label>
  <label><input type="checkbox" id="s_trust"> 投信</label>
 </div>
</div>
<div class="tiles">
 <div class="tile"><div class="lb">自營商：押漲 − 押跌（<span class="dt"></span>）</div><div class="v" id="t1"></div><div class="ft" id="f1"></div><div class="ft" id="p1"></div></div>
 <div class="tile"><div class="lb">外資：押漲 − 押跌（<span class="dt"></span>）</div><div class="v" id="t2"></div><div class="ft" id="f2"></div><div class="ft" id="p2"></div></div>
 <div class="tile"><div class="lb">自營商的平常水準（區間平均）</div><div class="v" id="t3"></div><div class="ft" id="f3"></div></div>
</div>
<div class="tilenote">怎麼看：數字是法人在臺指選擇權上「押漲的錢」減「押跌的錢」，單位千元（1,000,000 = 10 億）。<b class="pos">綠色正數＝押漲多，偏多</b>；<b class="neg">紅色負數＝押跌多，偏空</b>。第三格是自營商在你選的期間裡的平均，用來判斷最新值比平常偏多還是保守。</div>
<div class="card"><h2>行情判斷</h2>
<div class="signal"><div class="light m" id="light">—</div><div class="sub" id="lightsub"></div></div>
<ul class="why" id="why"></ul>
<div class="warn">依選擇權籌碼自動判斷，只反映法人「部位偏向」，不是買賣建議。</div>
</div>
<div class="card"><h2>波段趨勢差額走勢</h2>
<div class="chartbox"><canvas id="c"></canvas></div>
<div class="note">單位：千元。看漲差額 = 買權未平倉淨金額 − 賣權未平倉淨金額（臺指選擇權，期交所三大法人買賣權分計）。資料更新：__UPDATED__</div>
</div>
<div class="card"><h2>波段差額是什麼？怎麼用來判斷行情？</h2>
<div class="explain">
<p><b>一句話：</b>波段差額＝法人在臺指選擇權上「押漲的錢」減「押跌的錢」。<b>正數＝押漲比較多（偏多），負數＝押跌比較多（偏空）。</b></p>
<p><b>怎麼算：</b>選擇權裡，「買買權」和「賣賣權」都是賺漲（或不跌）的錢，「買賣權」和「賣買權」都是賺跌（或不漲）的錢。期交所每天公布三大法人的買權、賣權未平倉淨金額，<b>買權淨金額 − 賣權淨金額</b>，四種動作就合成一個數字。單位千元，1,000,000＝10 億。</p>
<p><b>為什麼叫「波段」：</b>未平倉是法人<b>留過夜、還沒出場</b>的部位，比當天的進出更能代表他們對接下來一段行情（波段）的看法。</p>
</div>
<table class="rule">
<tr><th>看到什麼</th><th>代表什麼</th><th>對行情的判斷</th></tr>
<tr><td>外資、自營商<b>都在 0 以上</b></td><td>兩大法人都押漲</td><td>籌碼<b>偏多</b>，行情較容易往上或守住</td></tr>
<tr><td>外資、自營商<b>都在 0 以下</b></td><td>兩大法人都押跌</td><td>籌碼<b>偏空</b>，反彈容易遇到賣壓</td></tr>
<tr><td>一個正、一個負</td><td>法人看法分歧</td><td>容易<b>震盪</b>；方向以外資為主，自營商多是短線</td></tr>
<tr><td>由負<b>翻正</b>（穿過 0 軸往上）</td><td>從押跌轉成押漲</td><td><b>轉多訊號</b>，翻正後持續放大才算確認（例如 11 月中外資翻正後一路放大）</td></tr>
<tr><td>由正<b>翻負</b>（穿過 0 軸往下）</td><td>從押漲轉成押跌</td><td><b>轉空訊號</b>，翻負後持續擴大要提高警覺</td></tr>
<tr><td>數字<b>持續變大</b></td><td>法人加碼押漲</td><td>偏多<b>力道增強</b></td></tr>
<tr><td>正數但<b>一路縮小</b></td><td>押漲的部位在減少</td><td>偏多<b>力道減弱</b>，留意高檔反轉</td></tr>
<tr><td>創<b>區間新高或新低</b></td><td>押注來到極端</td><td>趨勢很強，但極端值後也常出現<b>獲利了結或反向</b></td></tr>
<tr><td>高於／低於<b>區間自營商平均</b></td><td>和平常水準比</td><td>高於平均＝比平常偏多；低於平均＝比平常保守</td></tr>
</table>
<div class="explain"><p><b>三個常見誤判：</b>① 大盤上漲時買權變貴，就算法人沒加碼，差額也會自己變大，所以要看<b>轉折和連續幾天的方向</b>，不要只看單日大小。② 每週三、每月結算前後換約，數字常突然跳一下，<b>別用結算日單日判斷</b>。③ 外資有大量現股，選擇權常是避險，最好搭配期貨未平倉和大盤走勢一起看。</p></div>
</div>
<div class="card read"><h2>白話解讀（依目前選的區間自動更新）</h2>
<div class="verdict" id="verdict"></div>
<div class="warn">這是依數字自動產生的描述，不是投資建議。法人部位也可能是避險，不一定代表他們真的看漲或看跌。</div>
</div>
<div class="card"><details><summary>更多說明：各法人特性與注意事項（點開）</summary>
<h3>看漲差額（圖上的每一點）</h3>
<ul>
<li>選擇權有四種動作：<b>買買權、賣賣權</b>＝賭會漲或不會跌（偏多）；<b>買賣權、賣買權</b>＝賭會跌或不會漲（偏空）。</li>
<li>這個數字＝「買權的淨部位金額」減「賣權的淨部位金額」，把四種動作合成一個數。<b>正的越大，代表這個法人整體押越多在漲那邊；負的越大，押越多在跌那邊。</b></li>
<li>單位是千元：1,000,000 就是 10 億元。</li>
</ul>
<h3>自營商（綠線）</h3>
<ul>
<li>主要是券商自己的部門，很多在做造市和短線，部位變化快、常常一天就翻。</li>
<li>適合看<b>短線氣氛</b>：連續幾天往上，代表短線偏多的力道在增加。單一天的大跳動參考價值較低。</li>
</ul>
<h3>外資（紅線）</h3>
<ul>
<li>金額通常最大，方向也比較有延續性，一般會當作<b>主力的方向</b>來看。</li>
<li>從長期在 0 以下轉成站上 0 並持續放大，代表外資在選擇權上明顯轉為偏多；反過來跌破 0 並持續擴大，就是轉為偏空。</li>
<li>要注意：外資手上有大量現股，選擇權常拿來避險，所以要和期貨、現貨一起看，不能只看這條線。</li>
</ul>
<h3>投信（黃線，預設隱藏）</h3>
<ul>
<li>投信在選擇權的部位多半是基金在避險（例如持股時賣出買權收權利金），常常是很大的負數，<b>通常不代表看空</b>，參考價值較低。</li>
</ul>
<h3>最新自營商／外資波段差額</h3>
<ul><li>你選的區間裡最後一天的數字。綠色＝偏多，紅色＝偏空。</li></ul>
<h3>區間自營商平均</h3>
<ul>
<li>自營商在這段期間的平均值，當作「平常水準」。</li>
<li>最新值<b>高於平均</b>＝比平常更偏多；<b>低於平均</b>＝比平常保守。平均本身在 0 以上，表示這段期間整體偏多，在 0 以下則整體偏空。</li>
</ul>
<h3>藍框</h3>
<ul><li>只是幫你標出想觀察的時段（例如趨勢開始轉折的那一天），方便和前面比較，不影響任何計算。</li></ul>
<h3>看的時候要注意</h3>
<ul>
<li><b>大盤漲，數字會自己變大</b>：金額是用每天的結算價算的，指數上漲時買權變貴、賣權變便宜，就算法人沒有加碼，看漲差額也會變大。所以要看<b>趨勢和轉折</b>，不要只看絕對數字。</li>
<li><b>結算日前後容易劇烈變動</b>：每週三、每月第三個週三有合約到期，部位會大量平倉換約，數字常常會突然跳一下。</li>
<li>這是三大法人的<b>合計</b>，裡面有很多家機構，看法互相抵消後的結果，不代表任何單一機構的操作。</li>
</ul>
</details></div>
</div>
<script>
const D = __DATA__;
const ALL = D.dates, S = D.series;
const fmt = n => Math.round(n).toLocaleString('en-US');
const $ = id => document.getElementById(id);
const first = ALL[0], last = ALL[ALL.length-1];
const KEY = 'obm_v1';
let st = {from: D.start || first, to: last, box: D.box || '', dealer: true, foreign: true, trust: false, quick: ''};
try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
function iso(d){ return d.toISOString().slice(0,10); }
function quickRange(r){
  const end = new Date(last+'T00:00:00'); let s = new Date(end);
  if (r==='1m') s.setMonth(s.getMonth()-1);
  else if (r==='3m') s.setMonth(s.getMonth()-3);
  else if (r==='6m') s.setMonth(s.getMonth()-6);
  else if (r==='1y') s.setFullYear(s.getFullYear()-1);
  else if (r==='ytd') s = new Date(end.getFullYear(),0,1);
  else return first;
  return iso(new Date(s.getTime()-s.getTimezoneOffset()*60000));
}
// 若上次用的是快捷鍵，迄日自動跟到最新
if (st.quick) { st.from = quickRange(st.quick); st.to = last; }
if (st.to < last && !st.toPinned) st.to = last;
for (const [id,min,max] of [['from',first,last],['to',first,last],['box',first,last]]) { $(id).min=min; $(id).max=max; }

const ds = (label,color,hidden)=>({label,data:[],borderColor:color,backgroundColor:color,borderWidth:2,pointRadius:2.5,pointHoverRadius:5,tension:0,pointBackgroundColor:color,hidden});
let idx0=0, idx1=ALL.length-1;
const boxPlugin = {id:'box', afterDatasetsDraw(ch){
  if(!st.box) return; const labels = ch.data.labels;
  let i = labels.findIndex(d=>d>=st.box); if(i<0) return;
  const x=ch.scales.x, y=ch.scales.y, ctx=ch.ctx;
  const vis=[]; ch.data.datasets.forEach((d,k)=>{ if(ch.isDatasetVisible(k)) vis.push(...d.data.slice(i)); });
  if(!vis.length) return;
  const x0 = x.getPixelForValue(Math.max(i-0.5,0)), x1 = ch.chartArea.right;
  const top = Math.max(y.getPixelForValue(Math.max(...vis))-8, ch.chartArea.top);
  const bot = Math.min(y.getPixelForValue(Math.min(0,...vis))+8, ch.chartArea.bottom);
  ctx.save(); ctx.strokeStyle='#1d2fd6'; ctx.lineWidth=3; ctx.strokeRect(x0, top, x1-x0, bot-top); ctx.restore();
}};
const zeroLine = {id:'zero', beforeDatasetsDraw(ch){
  const y=ch.scales.y.getPixelForValue(0), a=ch.chartArea, ctx=ch.ctx;
  if(y<a.top||y>a.bottom) return;
  ctx.save(); ctx.strokeStyle='#374151'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.moveTo(a.left,y); ctx.lineTo(a.right,y); ctx.stroke(); ctx.restore();
}};
const HAS_CHART = typeof Chart !== 'undefined';
if (!HAS_CHART) { const cb=document.querySelector('.chartbox'); if(cb) cb.innerHTML='<p style="padding:16px;line-height:1.7">圖表元件載入失敗（CDN 連不上），曲線暫時畫不出來；下方數字與行情判斷照常顯示，不受影響。</p>'; }
if (HAS_CHART && document.documentElement.classList.contains('embed')) { Chart.defaults.color = '#c9c0bd'; Chart.defaults.borderColor = '#3a2f31' }
const chart = HAS_CHART ? new Chart($('c'), {
  type:'line',
  data:{labels:[], datasets:[ds('自營商','#2e8b6e'), ds('外資','#b83a32'), ds('投信','#d4a017',true)]},
  options:{responsive:true, maintainAspectRatio:false, animation:false, interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'top',labels:{usePointStyle:true,pointStyle:'circle',boxWidth:8,boxHeight:8},
      onClick:(e,item,leg)=>{ const k=['dealer','foreign','trust'][item.datasetIndex]; st[k]=!st[k]; $('s_'+k).checked=st[k]; render(); }},
      tooltip:{callbacks:{label:c=>`${c.dataset.label}：${fmt(c.parsed.y)}`}}},
    scales:{x:{ticks:{maxRotation:0,autoSkip:true,maxTicksLimit:12,font:{size:11}},grid:{color:'#eef0f3'}},
            y:{ticks:{callback:v=>fmt(v),font:{size:11}},grid:{color:'#eef0f3'}}}},
  plugins:[zeroLine, boxPlugin]
}) : null;

function wan(v){ const a=Math.abs(v)*1000; return (v<0?'負 ':'')+(a>=1e8?(a/1e8).toFixed(1)+' 億':Math.round(a/1e4).toLocaleString()+' 萬')+'元'; }
function pct(arr,v){ const s=[...arr].sort((a,b)=>a-b); let k=0; while(k<s.length&&s[k]<=v)k++; return Math.round(k/s.length*100); }
// 百分位（小數一位）：區間內數值 <= 目前值的天數比例，看部位在歷史區間的位置
function pctile(vals,v){ return (vals.filter(x=>x<=v).length/vals.length*100).toFixed(1); }
function showPct(id,who,endIdx){
  const arr=S[who].slice(0,endIdx+1), v=arr[arr.length-1], yr=ALL[endIdx].slice(0,4);
  const ytd=arr.filter((_,i)=>ALL[i].slice(0,4)===yr);
  $(id).textContent='百分位：今年 '+pctile(ytd,v)+' · '+ALL[0].slice(0,4)+'年以來 '+pctile(arr,v);
}
function describe(name, arr, dates){
  if(!arr.length) return '';
  const v=arr[arr.length-1], n=arr.length;
  const avg=arr.reduce((a,b)=>a+b,0)/n;
  const back=Math.min(5,n-1), prev=arr[n-1-back], chg=v-prev;
  const p=pct(arr,v);
  const tag = v>0 ? '<span class="tag bull">偏多</span>' : v<0 ? '<span class="tag bear">偏空</span>' : '<span class="tag mid">中性</span>';
  let lvl = p>=90?'處在這段期間的<b>高檔</b>（比 '+p+'% 的日子都偏多）'
          : p>=70?'在這段期間<b>偏高</b>（比 '+p+'% 的日子偏多）'
          : p<=10?'處在這段期間的<b>低檔</b>（比 '+(100-p)+'% 的日子都偏空）'
          : p<=30?'在這段期間<b>偏低</b>（比 '+(100-p)+'% 的日子偏空）'
          : '在這段期間的<b>中間水準</b>';
  let vsAvg = v>avg ? '高於區間平均（'+wan(avg)+'），比平常<b>更偏多</b>' : '低於區間平均（'+wan(avg)+'），比平常<b>保守</b>';
  let trend = back>0 ? (chg>0?'近 '+back+' 個交易日<b>往偏多方向增加</b> '+wan(chg):'近 '+back+' 個交易日<b>往偏空方向減少</b> '+wan(-chg)) : '';
  // 0 軸翻轉
  let flip='';
  for(let i=n-1;i>0;i--){ if((arr[i]>=0)!==(arr[i-1]>=0)){ flip='最近一次'+(arr[i]>=0?'由空翻多':'由多翻空')+'是 '+dates[i]+'（'+(n-1-i)+' 個交易日前）'; break; } }
  return `<p>${tag}<b>${name}</b>：最新 ${wan(v)}，${lvl}；${vsAvg}${trend?'；'+trend:''}。${flip?flip+'。':''}</p>`;
}

function judge(dl,fl,dates){
  const n=fl.length; if(!n) return;
  const fv=fl[n-1], dv=dl[n-1];
  const k=Math.min(5,n-1);
  const fch=fv-fl[n-1-k], dch=dv-dl[n-1-k];
  let score=0, why=[];
  if(fv>0){score+=2;why.push('外資波段差額為正（'+wan(fv)+'）：外資押漲比較多');}
  else if(fv<0){score-=2;why.push('外資波段差額為負（'+wan(fv)+'）：外資押跌比較多');}
  if(dv>0){score+=1;why.push('自營商為正（'+wan(dv)+'）：短線也偏多');}
  else if(dv<0){score-=1;why.push('自營商為負（'+wan(dv)+'）：短線偏空');}
  if(k>0){
    if(fch>0){score+=1;why.push('外資近 '+k+' 日往多方加碼 '+wan(fch)+'：偏多力道增強');}
    else if(fch<0){score-=1;why.push('外資近 '+k+' 日往空方移動 '+wan(-fch)+'：偏多力道減弱'+(fv<0?'、偏空加深':''));}
  }
  // 最近 5 日內有沒有翻轉
  for(let i=n-1;i>n-1-k && i>0;i--){ if((fl[i]>=0)!==(fl[i-1]>=0)){ why.push('外資在 '+dates[i]+' '+(fl[i]>=0?'由負翻正，出現轉多訊號':'由正翻負，出現轉空訊號')); break; } }
  const p=pct(fl,fv);
  if(p>=95) why.push('外資差額處在區間最高的 5%：押漲到極端，趨勢強但也要留意獲利了結');
  else if(p<=5) why.push('外資差額處在區間最低的 5%：押跌到極端，趨勢弱但也要留意空方回補');
  let cls,label,sub;
  if(score>=4){cls='sb';label='強烈偏多';sub='外資、自營商都押漲，而且還在加碼';}
  else if(score>=2){cls='b';label='偏多';sub='主力押漲為主';}
  else if(score<=-4){cls='ss';label='強烈偏空';sub='外資、自營商都押跌，而且還在加碼';}
  else if(score<=-2){cls='s';label='偏空';sub='主力押跌為主';}
  else {cls='m';label='分歧／震盪';sub='法人方向不一致，行情容易來回';}
  $('light').className='light '+cls; $('light').textContent=label;
  $('lightsub').textContent=sub+'（以 '+dates[n-1]+' 為準）';
  $('why').innerHTML=why.map(x=>'<li>'+x+'</li>').join('');
}
function verdict(dl,fl,dates){
  let h = describe('外資',fl,dates) + describe('自營商',dl,dates);
  const fv=fl[fl.length-1], dv=dl[dl.length-1];
  let sum;
  if(fv>0&&dv>0) sum='兩大法人<b>同時偏多</b>，選擇權籌碼面整體偏多。';
  else if(fv<0&&dv<0) sum='兩大法人<b>同時偏空</b>，選擇權籌碼面整體偏空。';
  else if(fv>0) sum='外資偏多、自營商偏空，<b>方向分歧</b>。一般較重視外資方向，但分歧時行情容易來回震盪。';
  else sum='外資偏空、自營商偏多，<b>方向分歧</b>。自營商多半是短線，外資偏空時要比較小心。';
  return '<p><b>總結：</b>'+sum+'</p>'+h;
}
function setV(id,v){ const e=$(id); if(v==null||isNaN(v)){e.textContent='—';e.className='v';return;} e.textContent=fmt(v); e.className='v '+(v>=0?'pos':'neg'); }
function render(){
  if (st.from > st.to) [st.from, st.to] = [st.to, st.from];
  $('from').value=st.from; $('to').value=st.to; $('box').value=st.box;
  ['dealer','foreign','trust'].forEach(k=>$('s_'+k).checked=st[k]);
  document.querySelectorAll('#quick button').forEach(b=>b.classList.toggle('on', b.dataset.r===st.quick));
  idx0 = ALL.findIndex(d=>d>=st.from); if(idx0<0) idx0=ALL.length-1;
  idx1 = ALL.length-1; while(idx1>0 && ALL[idx1]>st.to) idx1--;
  if (idx1 < idx0) idx1 = idx0;
  const sl = a => a.slice(idx0, idx1+1);
  const dl = sl(S['自營商']), fl = sl(S['外資']), tl = sl(S['投信'] || []);
  if (chart) {
    chart.data.labels = sl(ALL);
    chart.data.datasets[0].data = dl; chart.data.datasets[0].hidden = !st.dealer;
    chart.data.datasets[1].data = fl; chart.data.datasets[1].hidden = !st.foreign;
    chart.data.datasets[2].data = tl; chart.data.datasets[2].hidden = !st.trust;
    chart.update();
  }
  $('sub').textContent = `${ALL[idx0]} 到 ${ALL[idx1]}，共 ${idx1-idx0+1} 個交易日`;
  const dv=dl[dl.length-1], fv=fl[fl.length-1], davg=dl.reduce((a,b)=>a+b,0)/dl.length;
  setV('t1', dv); setV('t2', fv); setV('t3', davg);
  document.querySelectorAll('.dt').forEach(e=>e.textContent=ALL[idx1].slice(5).replace('-','/'));
  const side=v=> v>0?'押漲比押跌多 '+wan(v)+' → <b class="pos">偏多</b>':v<0?'押跌比押漲多 '+wan(-v)+' → <b class="neg">偏空</b>':'多空相當';
  $('f1').innerHTML=side(dv);
  $('f2').innerHTML=side(fv);
  const diff=dv-davg;
  $('f3').innerHTML=(davg>=0?'這段期間自營商整體偏多':'這段期間自營商整體偏空')+'；最新值'+(diff>=0?'比平常<b class="pos">高 '+wan(diff)+'，更偏多</b>':'比平常<b class="neg">低 '+wan(-diff)+'，較保守</b>');
  showPct('p1','自營商',idx1); showPct('p2','外資',idx1);
  $('verdict').innerHTML = verdict(dl, fl, sl(ALL));
  judge(dl, fl, sl(ALL));
  save();
}
document.querySelectorAll('#quick button').forEach(b=>b.onclick=()=>{ st.quick=b.dataset.r; st.from=quickRange(st.quick); st.to=last; st.toPinned=false; render(); });
$('from').onchange=e=>{ if(e.target.value){ st.from=e.target.value; st.quick=''; render(); } };
$('to').onchange=e=>{ if(e.target.value){ st.to=e.target.value; st.quick=''; st.toPinned = st.to < last; render(); } };
$('box').onchange=e=>{ st.box=e.target.value; render(); };
['dealer','foreign','trust'].forEach(k=>$('s_'+k).onchange=e=>{ st[k]=e.target.checked; render(); });
render();

// 自動更新：網頁開著或切回來時，每 10 分鐘檢查一次有沒有新資料，有就重新載入
const BUILT = "__BUILT__";
async function checkNew(){
  try{
    const r = await fetch(location.pathname + '?t=' + Date.now(), {cache:'no-store'});
    const h = await r.text(); const m = h.match(/const BUILT = "([^"]+)"/);
    if (m && m[1] !== BUILT) location.reload();
  }catch(e){}
}
setInterval(()=>{ if(!document.hidden) checkNew(); }, 10*60*1000);
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) checkNew(); });
</script></body></html>
"""


def main():
    today = dt.date.today()
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default=f"{today.year}-01-01")
    ap.add_argument("--end", default=today.isoformat())
    ap.add_argument("--box", default="", help="藍框起始日，例如 2026-11-20")
    ap.add_argument("--view-start", default="", help="網頁預設顯示的起始日")
    ap.add_argument("--force", action="store_true", help="資料與邏輯沒變也重新產生網頁")
    ap.add_argument("--mode", choices=["daily", "wave"], default="daily")
    ap.add_argument("--out", default="options_bias.html")
    ap.add_argument("--cache", default="cache")
    a = ap.parse_args()
    s, e = dt.date.fromisoformat(a.start), dt.date.fromisoformat(a.end)

    rows = {}
    for ms, me in month_ranges(s, e):
        print(f"下載 {ms} ~ {me}")
        parse(fetch_month(ms, me, a.cache, today), rows)
    if not rows:
        sys.exit("沒有抓到資料，請確認日期區間或期交所網站狀態。")

    dates, series = build_series(rows, a.mode)
    data = {"dates": dates, "series": series, "box": a.box, "start": a.view_start}
    payload = json.dumps(data, ensure_ascii=False)
    if os.path.exists(a.out) and not a.force:
        m = re.search(r'"dates": \[(.*?)\]', open(a.out, encoding="utf-8").read())
        old_n = m.group(1).count('"') // 2 if m else 0
        if len(dates) < old_n:
            print(f"警告：這次只有 {len(dates)} 天，比網頁上的 {old_n} 天少，可能是下載不完整，網頁不更新")
            return
    rendered = HTML.replace("__DATA__", payload)
    # BUILT 是「資料＋網頁模板/判斷邏輯」的內容雜湊（不含更新時間）：
    # 資料修正或只改邏輯，雜湊都會變；兩者都沒變，雜湊穩定，
    # 已開著的頁面靠它偵測新版，排程也不會每小時產生無意義的 commit。
    build_id = hashlib.sha256(
        rendered.replace("__UPDATED__", "").replace("__BUILT__", "").encode("utf-8")
    ).hexdigest()[:16]
    existing = ""
    if os.path.exists(a.out):
        with open(a.out, encoding="utf-8") as f:
            existing = f.read()
    # 沿用既有檔案的更新時間組出候選內容再比對全文：
    # 只有資料或模板真的不同才重寫，避免只因時間不同就一直更新。
    m = re.search(r"資料更新：([^<]+)", existing)
    candidate = rendered.replace(
        "__UPDATED__", m.group(1).strip() if m else ""
    ).replace("__BUILT__", build_id)
    if existing and candidate == existing and not a.force:
        print("資料與網頁邏輯都沒有變化，網頁不更新")
        return
    with open(a.out, "w", encoding="utf-8") as f:
        now = dt.datetime.utcnow() + dt.timedelta(hours=8)
        f.write(rendered.replace("__UPDATED__", now.strftime("%Y-%m-%d %H:%M")).replace("__BUILT__", build_id))
    print(f"完成：{a.out}（{len(dates)} 個交易日）")


if __name__ == "__main__":
    main()
