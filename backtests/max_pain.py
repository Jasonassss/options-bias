#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""最大痛點回測（2026-12-23 使用者要求）。

最大痛點：在每個可能結算價 S 算「賣方總損益」＝權利金（OI×當日結算價，市值估算、非實際成交價）
− 賣方要付的履約價值 Σ CallOI×max(S−K,0)+PutOI×max(K−S,0)；賣方最大獲利點＝最大痛點，
損益為 0 的上下兩點＝損益平衡點。
驗證：結算前第 h 個交易日收盤後的 OI（不偷看）→ 看最後結算價有沒有被「吸」往最大痛點：
  ①往痛點方向走的比例（離痛點≥50點才算）②結算價比當時更靠近痛點 vs 鏡像點（同距離反方向）對照
  ③吸引斜率：(結算−現價) 對 (痛點−現價) 迴歸，置換檢定 p 值 ④拿痛點當結算預測的誤差 vs 直接用現價
  ⑤結算落在平衡區間 vs 同寬、置中現價的區間。
資料：期交所 optDataDown 逐履約價 OI/結算價；最後結算價＝證交所當日 09:00–09:15 加權指數 5 秒值平均
（期交所最後結算價定義）；現價用加權指數收盤（和結算同一標的，避免期貨基差）。
用法：python backtests/max_pain.py fetch [--dir /tmp/mp]（期交所約 10 分＋證交所約 40 分，不進 repo）
      python backtests/max_pain.py [--dir /tmp/mp]
"""
import argparse, calendar, collections, csv, datetime as dt, glob, io, json, os, sys, time
import urllib.parse, urllib.request
import numpy as np

UA = {"User-Agent": "Mozilla/5.0"}


def _get(url, data=None, enc="utf-8"):
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode() if data else None, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read()
            time.sleep(1.2)
            return b.decode(enc, errors="ignore")
        except Exception as ex:  # noqa: BLE001
            print("  重試", attempt + 1, ex, flush=True)
            time.sleep(8 * (attempt + 1))
    return None


def fetch_txo(out):
    """{date: {contract: {"C": {k: [oi, settle]}, "P": {...}}}}，逐月存 out/txo/YYYYMM.json（一般盤）。"""
    os.makedirs(out, exist_ok=True)
    today = dt.date.today()
    for y in range(2019, today.year + 1):
        for m in range(1, 13):
            if (y, m) > (today.year, today.month):
                break
            fn, cur = f"{out}/{y}{m:02d}.json", (y, m) == (today.year, today.month)
            if os.path.exists(fn) and not cur:
                continue
            last = today.day if cur else calendar.monthrange(y, m)[1]
            t = None
            for back in range(6):  # 結束日沒資料時期交所回錯誤頁，往前退
                t = _get("https://www.taifex.com.tw/cht/3/optDataDown",
                         {"down_type": "1", "commodity_id": "TXO", "commodity_id2": "",
                          "queryStartDate": f"{y}/{m:02d}/01", "queryEndDate": f"{y}/{m:02d}/{max(1, last - back):02d}"},
                         enc="big5")
                if t and "契約" in t.split("\n", 1)[0]:
                    break
                t = None
            if not t:
                print("缺", y, m)
                continue
            R = list(csv.reader(io.StringIO(t)))
            H = {h.strip(): i for i, h in enumerate(R[0])}
            d = collections.defaultdict(lambda: collections.defaultdict(lambda: {"C": {}, "P": {}}))
            num = lambda v: float(v.replace(",", "")) if v.strip() not in ("", "-") else 0.0  # noqa: E731
            for r in R[1:]:
                if len(r) < len(H) - 2 or r[1].strip() != "TXO" or r[H["交易時段"]].strip() != "一般":
                    continue
                try:
                    k, oi, st = int(float(r[3])), int(num(r[H["未沖銷契約數"]])), num(r[H["結算價"]])
                except ValueError:
                    continue
                d[r[0].replace("/", "-")][r[2].strip()]["C" if "買" in r[4] else "P"][str(k)] = [oi, st]
            json.dump(d, open(fn, "w"))
            print(y, m, len(d), flush=True)


def load_txo(folder):
    days = {}
    for f in sorted(glob.glob(f"{folder}/*.json")):
        days.update(json.load(open(f)))
    exp = {}
    for d in sorted(days):
        for c in days[d]:
            exp[c] = d  # 合約最後出現日＝到期日（事先公告，不算偷看）
    return days, exp


def fetch_twse(out):
    """out/settle.csv：每個到期日 09:00–09:15 加權指數平均；out/taiex.csv：加權指數日K。"""
    days, exp = load_txo(f"{out}/txo")
    last = max(days)
    fn = f"{out}/settle.csv"
    have = {l.split(",")[0] for l in open(fn)} if os.path.exists(fn) else set()
    for e in sorted({v for v in exp.values() if v < last} - have):
        t = _get(f"https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_INDEX?date={e.replace('-', '')}&response=json")
        if t is None:
            continue
        v = [float(r[1].replace(",", "")) for r in json.loads(t).get("data", []) if "09:00:00" < r[0] <= "09:15:00"]
        open(fn, "a").write(f"{e},{sum(v) / len(v) if v else ''}\n")
        time.sleep(1)
    rows = {}
    for y in range(2019, dt.date.today().year + 1):
        for m in range(1, 13):
            t = _get(f"https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST?date={y}{m:02d}01&response=json")
            for r in (json.loads(t).get("data", []) if t else []):
                a, b, c = r[0].split("/")
                rows[f"{int(a) + 1911}-{b}-{c}"] = [x.replace(",", "") for x in r[1:5]]
            time.sleep(1)
    with open(f"{out}/taiex.csv", "w") as f:
        for d in sorted(rows):
            f.write(",".join([d] + rows[d]) + "\n")


def pain(book):
    """回傳 (最大痛點, (下平衡點, 上平衡點), 總 OI)。"""
    ks = sorted({int(k) for s in "CP" for k in book[s]})
    oc = np.array([book["C"].get(str(k), [0, 0])[0] for k in ks], float)
    op = np.array([book["P"].get(str(k), [0, 0])[0] for k in ks], float)
    prem = sum(x[0] * x[1] for s in "CP" for x in book[s].values())
    ks = np.array(ks, float)
    grid = np.arange(ks.min(), ks.max() + 1, 5.0)
    pay = np.array([(oc * np.maximum(S - ks, 0)).sum() + (op * np.maximum(ks - S, 0)).sum() for S in grid])
    pnl = prem - pay
    pos = np.where(pnl >= 0)[0]
    return grid[np.argmin(pay)], ((grid[pos[0]], grid[pos[-1]]) if len(pos) else (None, None)), oc.sum() + op.sum()


def run(out):
    rows = sorted({l.split(",")[0]: [float(x) for x in l.strip().split(",")[1:]]
                   for l in open(f"{out}/taiex.csv") if l.count(",") == 4}.items())
    D, C = [r[0] for r in rows], [r[1][3] for r in rows]
    idx = {d: i for i, d in enumerate(D)}
    SET = {l.split(",")[0]: float(l.split(",")[1]) for l in open(f"{out}/settle.csv") if l.strip().split(",")[1:2] not in ([], [""])}
    days, exp = load_txo(f"{out}/txo")
    ev = []
    for c, e in exp.items():
        if e not in idx or e not in SET:
            continue
        for h in (1, 2, 3, 5, 10):
            i = idx[e] - h
            if i < 21 or D[i] not in days or c not in days[D[i]]:
                continue
            mp, (lo, hi), tot = pain(days[D[i]][c])
            if tot < 5000 or lo is None:
                continue
            ev.append(dict(c=c, h=h, P=C[i], S=SET[e], mp=mp, lo=lo, hi=hi, w=("W" in c or "F" in c), yr=e[:4]))
    print("合約數", len({x["c"] for x in ev}), "期間", min(exp[x["c"]] for x in ev), "~", max(exp[x["c"]] for x in ev))
    R = np.random.default_rng(7)

    def rep(sel, name):
        a = [x for x in ev if sel(x)]
        if len(a) < 20:
            print(name, "樣本不足", len(a))
            return
        P, S, M = (np.array([x[k] for x in a]) for k in ("P", "S", "mp"))
        gap, mv, mir = M - P, S - P, 2 * P - M
        far = np.abs(gap) >= 50
        toward = (np.sign(mv) == np.sign(gap))[far & (mv != 0)].mean()
        closer = (np.abs(S - M) < np.abs(P - M))[far].mean()
        closer_m = (np.abs(S - mir) < np.abs(P - mir))[far].mean()
        b = np.polyfit(gap[far], mv[far], 1)[0]
        perm = np.array([np.polyfit(R.permutation(gap[far]), mv[far], 1)[0] for _ in range(2000)])
        p_b = (1 + (perm >= b).sum()) / 2001
        dd = np.abs(S - P) - np.abs(S - M)
        bs = [R.choice(dd, len(dd)).mean() for _ in range(2000)]
        lo, hi = np.array([x["lo"] for x in a]), np.array([x["hi"] for x in a])
        wdt = hi - lo
        print(f"{name}: n={len(a)}（離痛點≥50點 {far.sum()}）| 往痛點方向 {toward*100:.1f}%"
              f" | 結算更靠近痛點 {closer*100:.1f}% vs 鏡像 {closer_m*100:.1f}%"
              f" | 吸引斜率 {b:+.3f}（置換 p={p_b:.3f}）"
              f" | 痛點預測誤差 {np.abs(S-M).mean():.0f} vs 現價 {np.abs(S-P).mean():.0f} 點（差 {dd.mean():+.0f}，95% {np.percentile(bs,2.5):+.0f}~{np.percentile(bs,97.5):+.0f}）"
              f" | 平衡區間命中 {((S>=lo)&(S<=hi)).mean()*100:.0f}% vs 同寬置中現價 {((S>=P-wdt/2)&(S<=P+wdt/2)).mean()*100:.0f}%")

    for h in (1, 2, 3, 5, 10):
        rep(lambda x, h=h: x["h"] == h, f"結算前{h}日 全部")
    for h in (1, 3, 5):
        rep(lambda x, h=h: x["h"] == h and not x["w"], f"結算前{h}日 月選")
        rep(lambda x, h=h: x["h"] == h and x["w"], f"結算前{h}日 週選")
        rep(lambda x, h=h: x["h"] == h and x["w"] and x["yr"] < "2024", f"結算前{h}日 週選2024前")
        rep(lambda x, h=h: x["h"] == h and x["w"] and x["yr"] >= "2024", f"結算前{h}日 週選2024起")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", nargs="?", default="run")
    ap.add_argument("--dir", default="/tmp/mp")
    a = ap.parse_args()
    if a.cmd == "fetch":
        fetch_txo(f"{a.dir}/txo")
        fetch_twse(a.dir)
    else:
        run(a.dir)
