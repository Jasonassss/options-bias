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
import datetime as dt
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


def fetch_month(s, e, cache_dir, today):
    os.makedirs(cache_dir, exist_ok=True)
    path = os.path.join(cache_dir, f"TXO_{s:%Y%m%d}_{e:%Y%m%d}.csv")
    # 當月資料每次重抓，過去月份用快取
    if os.path.exists(path) and e < today.replace(day=1):
        with open(path, encoding="utf-8") as f:
            return f.read()
    import requests
    r = requests.post(
        URL,
        data={"queryStartDate": f"{s:%Y/%m/%d}", "queryEndDate": f"{e:%Y/%m/%d}", "commodityId": "TXO"},
        headers={"User-Agent": "Mozilla/5.0"},
        timeout=30,
    )
    r.raise_for_status()
    text = r.content.decode("big5", errors="ignore")
    if "日期" not in text[:200]:
        print(f"  {s}~{e} 沒有資料或格式不同，略過")
        return ""
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    time.sleep(1.5)  # 對期交所客氣一點
    return text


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
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>法人選擇權多空偏向監控</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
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
 .pos{color:#167a5a}.neg{color:#c0392b}
 h2{font-size:15px;margin:0 0 8px}
 .chartbox{position:relative;height:460px}
 .ctrl{font-size:13px;color:#6b7280;margin-top:8px}
 .ctrl input{font-size:13px}
 @media(max-width:700px){.tiles{grid-template-columns:1fr}.chartbox{height:340px}}
</style></head><body><div class="wrap">
<div class="card"><h1>法人選擇權多空偏向監控</h1>
<div class="sub" id="sub"></div></div>
<div class="tiles">
 <div class="tile"><div class="lb">最新自營商波段差額</div><div class="v" id="t1"></div><div class="ft">看漲 / 看不漲</div></div>
 <div class="tile"><div class="lb">最新外資波段差額</div><div class="v" id="t2"></div><div class="ft">看漲 / 看不漲</div></div>
 <div class="tile"><div class="lb">區間自營商平均</div><div class="v" id="t3"></div><div class="ft">0 軸以上偏多，以下偏空</div></div>
</div>
<div class="card"><h2>波段趨勢差額走勢</h2>
<div class="chartbox"><canvas id="c"></canvas></div>
<div class="ctrl">標示區間起點：<input type="date" id="box"> <span>（清空即不畫框）</span>　單位：千元</div>
</div></div>
<script>
const D = __DATA__;
const fmt = n => Math.round(n).toLocaleString('en-US');
const last = a => a[a.length-1];
const dl = D.series['自營商'], fl = D.series['外資'];
document.getElementById('sub').textContent = `${D.dates[0]} 到 ${last(D.dates)}，共 ${D.dates.length} 個交易日`;
const setV = (id,v)=>{const e=document.getElementById(id);e.textContent=fmt(v);e.className='v '+(v>=0?'pos':'neg');};
setV('t1', last(dl)); setV('t2', last(fl));
setV('t3', dl.reduce((a,b)=>a+b,0)/dl.length);
const boxIn = document.getElementById('box');
boxIn.value = D.box || '';
const boxPlugin = {id:'box', afterDatasetsDraw(ch){
  const s = boxIn.value; if(!s) return;
  let i = D.dates.findIndex(d=>d>=s); if(i<0) return;
  const x=ch.scales.x, y=ch.scales.y, ctx=ch.ctx;
  const x0 = x.getPixelForValue(Math.max(i-0.5,0)), x1 = ch.chartArea.right;
  const vis = [...dl.slice(i), ...fl.slice(i)];
  const top = y.getPixelForValue(Math.max(...vis)) - 8, bot = y.getPixelForValue(Math.min(0,...vis)) + 8;
  ctx.save(); ctx.strokeStyle='#1d2fd6'; ctx.lineWidth=3; ctx.strokeRect(x0, top, x1-x0, bot-top); ctx.restore();
}};
const zeroLine = {id:'zero', beforeDatasetsDraw(ch){
  const y=ch.scales.y.getPixelForValue(0), a=ch.chartArea, ctx=ch.ctx;
  ctx.save(); ctx.strokeStyle='#374151'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.moveTo(a.left,y); ctx.lineTo(a.right,y); ctx.stroke(); ctx.restore();
}};
const ds = (label,data,color)=>({label,data,borderColor:color,backgroundColor:color,borderWidth:2,pointRadius:2.5,pointHoverRadius:5,tension:0,pointBackgroundColor:color});
const chart = new Chart(document.getElementById('c'), {
  type:'line',
  data:{labels:D.dates, datasets:[ds('自營商',dl,'#2e8b6e'), ds('外資',fl,'#b83a32')]},
  options:{responsive:true, maintainAspectRatio:false, interaction:{mode:'index',intersect:false},
    plugins:{legend:{position:'top',labels:{usePointStyle:true,pointStyle:'circle',boxWidth:8,boxHeight:8}},
      tooltip:{callbacks:{label:c=>`${c.dataset.label}：${fmt(c.parsed.y)}`}}},
    scales:{x:{ticks:{maxRotation:0,autoSkip:true,maxTicksLimit:22,font:{size:11}},grid:{color:'#eef0f3'}},
            y:{ticks:{callback:v=>fmt(v),font:{size:11}},grid:{color:'#eef0f3'}}}},
  plugins:[zeroLine, boxPlugin]
});
boxIn.addEventListener('change', ()=>chart.update());
</script></body></html>
"""


def main():
    today = dt.date.today()
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default=f"{today.year}-01-01")
    ap.add_argument("--end", default=today.isoformat())
    ap.add_argument("--box", default="", help="藍框起始日，例如 2026-11-20")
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
    data = {"dates": dates, "series": series, "box": a.box}
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(HTML.replace("__DATA__", json.dumps(data, ensure_ascii=False)))
    print(f"完成：{a.out}（{len(dates)} 個交易日）")


if __name__ == "__main__":
    main()
