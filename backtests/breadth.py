#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""前100大市場寬度回測（2026-12-23 使用者要求）。
宇宙：每天用「前一日為止近60日平均成交金額」前100檔上市普通股（市值前100的代理，無倖存者偏差）。
寬度：宇宙中收盤站上自身 20／60 日均線的比例（未還原除權息）。
訊號：①寬度低檔 ②背離＝加權指數離60日高點2%內、寬度20<50% ③寬度20由上往下穿50%，並和指數自己跌破20MA比誰早。
前瞻：台指期日盤收盤 5/10/20 日報酬、下跌比例、10日內最大回檔；對照＝全部日子＋循環平移隨機 2000 次。
用法：python backtests/breadth.py RAW_DIR TAIEX_CSV KLINE_JSON
  RAW_DIR＝證交所 MI_INDEX（type=ALLBUT0999）逐日「每日收盤行情」存成 YYYY-MM-DD.csv（代號,成交金額,收盤價）；
  TAIEX_CSV＝MI_5MINS_HIST 日K（日期,開,高,低,收）。2023-01～2026-12 約 960 天，下載約 90 分鐘，不進 repo。"""
import collections, glob, json, os, sys
import numpy as np

RAW, TAI, KL = sys.argv[1:4]
files = sorted(glob.glob(RAW + "/*.csv"))
dates = [os.path.basename(f)[:-4] for f in files]
px, val = collections.defaultdict(dict), collections.defaultdict(dict)
for d, f in zip(dates, files):
    for line in open(f, encoding="utf-8-sig"):
        p = line.strip().split(",")
        if len(p) == 3:
            try:
                c = float(p[2])
            except ValueError:
                continue  # 停牌「--」
            px[p[0]][d] = c
            val[p[0]][d] = float(p[1] or 0)
codes = list(px)
n = len(dates)
P = np.full((len(codes), n), np.nan)
Vv = np.zeros((len(codes), n))
for i, c in enumerate(codes):
    for j, d in enumerate(dates):
        if d in px[c]:
            P[i, j] = px[c][d]
            Vv[i, j] = val[c].get(d, 0)


def ma(a, w):
    out = np.full_like(a, np.nan)
    cs = np.nancumsum(np.nan_to_num(a), axis=1)
    cnt = np.cumsum(~np.isnan(a), axis=1)
    out[:, w:] = (cs[:, w:] - cs[:, :-w]) / w
    ok = np.zeros_like(a, bool)
    ok[:, w:] = (cnt[:, w:] - cnt[:, :-w]) == w
    out[~ok] = np.nan
    return out


M20, M60 = ma(P, 20), ma(P, 60)
AV = ma(Vv, 60)
B20, B60 = np.full(n, np.nan), np.full(n, np.nan)
for j in range(61, n):
    v = AV[:, j - 1]
    ok = ~np.isnan(v) & ~np.isnan(P[:, j]) & ~np.isnan(M60[:, j])
    top = np.where(ok)[0][np.argsort(-v[ok])[:100]]
    B20[j] = np.mean(P[top, j] > M20[top, j]) * 100
    B60[j] = np.mean(P[top, j] > M60[top, j]) * 100

tai = {l.split(",")[0]: float(l.split(",")[4]) for l in open(TAI) if l.count(",") == 4}
K = json.load(open(KL, encoding="utf-8"))
kc, kl = dict(zip(K["d"], K["c"])), dict(zip(K["d"], K["l"]))
T = np.array([tai.get(d, np.nan) for d in dates])
X = np.array([kc.get(d, np.nan) for d in dates])
XL = np.array([kl.get(d, np.nan) for d in dates])
fwd = {h: np.array([X[j + h] / X[j] - 1 if j + h < n else np.nan for j in range(n)]) for h in (5, 10, 20)}
dd10 = np.array([np.nanmin(XL[j + 1:j + 11]) / X[j] - 1 if j + 10 < n else np.nan for j in range(n)])
hi60 = np.array([np.nanmax(T[max(0, j - 59):j + 1]) for j in range(n)])
TM20 = np.array([np.nanmean(T[j - 19:j + 1]) if j >= 19 else np.nan for j in range(n)])
valid = ~np.isnan(B20) & ~np.isnan(fwd[5])
print("寬度有值", int((~np.isnan(B20)).sum()), "天", dates[np.argmax(~np.isnan(B20))], "~", dates[-1],
      f"｜目前 寬度20={B20[-1]:.0f}% 寬度60={B60[-1]:.0f}%")
R = np.random.default_rng(11)


def rep(name, mask, base=valid):
    m = mask & base
    if m.sum() < 5:
        print(f"  {name}：樣本 {int(m.sum())} 天，不足"); return
    ep = int((m & ~np.r_[False, m[:-1]]).sum())
    idx = np.where(base)[0]
    mm = m[idx]
    obs = np.nanmean(fwd[10][idx][mm])
    sims = [np.nanmean(fwd[10][idx][np.roll(mm, k)]) for k in R.integers(30, len(idx) - 30, 2000)]
    p = (1 + sum(s <= obs for s in sims)) / 2001
    s = "｜".join(f"{h}日 {np.nanmean(fwd[h][m])*100:+.2f}%（跌{np.nanmean(fwd[h][m]<0)*100:.0f}%） vs {np.nanmean(fwd[h][base])*100:+.2f}%（跌{np.nanmean(fwd[h][base]<0)*100:.0f}%）" for h in (5, 10, 20))
    print(f"  {name}：{int(m.sum())}天/{ep}段｜{s}｜10日內最大回檔 {np.nanmean(dd10[m])*100:.2f}% vs {np.nanmean(dd10[base])*100:.2f}%｜10日報酬單尾 p={p:.3f}")


print("【寬度低檔】")
for th in (20, 30, 40):
    rep(f"寬度60<{th}%", B60 < th)
    rep(f"寬度20<{th}%", B20 < th)
print("【寬度高檔（過熱）】")
for th in (80, 90):
    rep(f"寬度20>{th}%", B20 > th)
print("【背離：指數離60日高點2%內，寬度偏低】")
near = T >= hi60 * .98
for th in (40, 50, 60):
    rep(f"近高點＋寬度20<{th}%", near & (B20 < th))
    rep(f"近高點＋寬度60<{th}%", near & (B60 < th))
rep("近高點（不看寬度，對照）", near)
print("【轉弱：寬度20由上往下穿50% vs 指數跌破20MA】")
xb = np.r_[False, (B20[1:] < 50) & (B20[:-1] >= 50)]
xi = np.r_[False, (T[1:] < TM20[1:]) & (T[:-1] >= TM20[:-1])]
rep("寬度20下穿50%（當天）", xb)
rep("指數跌破20MA（當天）", xi)
rep("寬度下穿但指數仍在20MA上（寬度先轉弱）", xb & (T >= TM20))
# 大轉折：60日內最高收盤、之後20日內跌≥7%
tops = [j for j in range(60, n - 20) if T[j] == np.nanmax(T[j - 30:j + 31]) and np.nanmin(T[j + 1:j + 21]) <= T[j] * .93]
print(f"【大高點（前後30日最高、之後20日跌≥7%）共 {len(tops)} 個】")
for j in tops:
    def last_before(sig):
        k = [i for i in range(j - 20, j + 21) if sig[i]]
        return min(k, key=lambda i: abs(i - j) if i <= j else 99 + i - j) if k else None
    a, b = last_before(xb | (near & (B20 < 50))), last_before(xi)
    f = lambda i: "無" if i is None else f"{dates[i]}（{i - j:+d}日）"  # noqa: E731
    print(f"  {dates[j]} 加權 {T[j]:.0f}｜高點日寬度20={B20[j]:.0f}% 寬度60={B60[j]:.0f}%｜寬度訊號 {f(a)}｜指數跌破20MA {f(b)}")
# 最近 30 天
print("【最近】" + "、".join(f"{d[5:]} {b:.0f}/{c:.0f}" for d, b, c in list(zip(dates, B20, B60))[-15:]))
