#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""富邦 Neo API 連線測試（只讀，不下單）。

用途：
  1. 富邦規定「簽署後完成一次 API 連線測試，隔天才開通」：SDK 登入顯示【無簽署完成API...】就算完成測試，
     這支就是 SDK 登入，跑一次即可。
  2. 開通後確認：登入成功、抓得到台指期近月報價、websocket 收得到即時成交。

用法（在 backend 資料夾）：  py -3 fubon_check.py          （帳密從 config.json 或環境變數讀）
                            py -3 fubon_check.py --login-only
畫面上不會出現帳號、密碼、憑證路徑或憑證密碼。
"""
import argparse
import datetime as dt
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from fubon_adapter import (TW, credentials, fut_symbol, missing_fields, near_month,  # noqa: E402
                           parse_message, pick_near_from_tickers, redact, session_of)


def read_cfg(path):
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (ValueError, OSError) as e:
        print(f"config.json 讀取失敗：{type(e).__name__}（不顯示內容）")
        return {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=os.path.join(HERE, "config.json"))
    ap.add_argument("--login-only", action="store_true")
    ap.add_argument("--seconds", type=int, default=15)
    a = ap.parse_args()
    cfg = read_cfg(a.config)
    secrets = [v for v in credentials(cfg) if v]
    say = lambda s: print(redact(s, secrets), flush=True)  # noqa: E731

    miss = missing_fields(cfg)
    if miss:
        say("還沒填：" + "、".join(miss) + "（config.json 或環境變數 FUBON_ID／FUBON_PASSWORD／FUBON_CERT_PATH）")
        return 2
    uid, pwd, cert, cpw = credentials(cfg)
    say(f"憑證檔：{'找到' if os.path.isfile(cert) else '找不到（檢查 fubon_cert_path）'}")
    if not os.path.isfile(cert):
        return 2
    try:
        from fubon_neo.sdk import FubonSDK
        import fubon_neo
        say(f"富邦 Neo SDK 已安裝：{getattr(fubon_neo, '__version__', '版本未知')}")
    except Exception as e:  # noqa: BLE001
        say(f"還沒安裝富邦 Neo SDK（{type(e).__name__}）：到富邦新一代 API 網站下載 fubon_neo 的 .whl，"
            "在 backend 資料夾執行 py -3 -m pip install 檔名.whl")
        return 3

    sdk = FubonSDK()
    t0 = time.time()
    try:
        res = sdk.login(uid, pwd, cert, cpw) if cpw else sdk.login(uid, pwd, cert)
    except Exception as e:  # noqa: BLE001
        say(f"登入呼叫失敗：{type(e).__name__} {e}")
        return 4
    ok = bool(getattr(res, "is_success", False))
    msg = getattr(res, "message", "") or ""
    acc = getattr(res, "data", None) or []
    say(f"登入結果：{'成功' if ok else '未成功'}（{time.time() - t0:.1f} 秒）訊息：{msg or '（無）'}")
    if not ok:
        if "簽署" in msg:
            say("→ 這就是富邦要的「連線測試」：已完成，權限會在測試隔天自動開通，明天再跑一次本程式確認。")
        return 5
    say(f"帳戶數：{len(acc) if isinstance(acc, list) else '未知'}（不顯示帳號）")
    if a.login_only:
        sdk.logout()
        return 0

    try:
        from fubon_neo.sdk import Mode
        sdk.init_realtime(Mode.Normal)
    except Exception:  # noqa: BLE001
        sdk.init_realtime()
    now = dt.datetime.now(TW)
    sym = None
    try:
        r = sdk.marketdata.rest_client.futopt.intraday.tickers(type="FUTURE", exchange="TAIFEX",
                                                               session="REGULAR", product="TXF")
        sym = pick_near_from_tickers(r.get("data") if isinstance(r, dict) else r, "TXF", now)
    except Exception as e:  # noqa: BLE001
        say(f"近月清單抓取失敗：{type(e).__name__}，改用推算")
    sym = sym or fut_symbol("TXF", *near_month(now))
    try:
        q = sdk.marketdata.rest_client.futopt.intraday.quote(symbol=sym)
        say(f"REST 報價 {sym}：最新 {q.get('lastPrice')}、參考 {q.get('referencePrice')}、量 {(q.get('total') or {}).get('tradeVolume')}")
    except Exception as e:  # noqa: BLE001
        say(f"REST 報價失敗：{type(e).__name__} {e}")

    got = {"n": 0, "last": None, "err": None}

    def on_msg(raw):
        ev, ch, d = parse_message(raw)
        if ev in ("data", "snapshot") and isinstance(d, dict):
            got["n"] += 1
            tr = d.get("trades") or [{}]
            got["last"] = (tr[0] or {}).get("price", got["last"])
        elif ev == "error":
            got["err"] = str(d)[:150]

    ws = sdk.marketdata.websocket_client.futopt
    ws.on("message", on_msg)
    ws.connect()
    body = {"channel": "trades", "symbol": sym}
    if session_of(now) == "night":
        body["afterHours"] = True
    ws.subscribe(body)
    sess = session_of(now)
    say(f"websocket 訂閱 {sym}（{'夜盤' if sess == 'night' else '日盤' if sess else '休市中，收不到成交是正常的'}），等 {a.seconds} 秒…")
    time.sleep(a.seconds)
    say(f"收到 {got['n']} 筆即時資料，最後成交 {got['last']}" + (f"；伺服器錯誤：{got['err']}" if got["err"] else ""))
    try:
        ws.disconnect()
        sdk.logout()
    except Exception:  # noqa: BLE001
        pass
    if got["n"] or not sess:
        say("→ 可以把 config.json 的 mode 改成 \"fubon\"，重開後端。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
