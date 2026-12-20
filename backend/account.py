#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""群益期選帳戶只讀查詢解析（權益數/保證金/未平倉）。

只解析查詢事件回傳字串，絕不下單。部位資料只存在本機後端記憶體，
由 /api/account 給使用者自己的瀏覽器顯示，不寫檔、不上傳。
欄位依群益官方元件說明 V2.13.59：
- OnFutureRights 41 欄（0 起算）：0 帳戶餘額、1 浮動損益、6 權益數、
  7 超額保證金、13 原始保證金、14 維持保證金、24 維持率、25 幣別、
  28 足額可用、34 風險指標；最後一筆以 ## 開頭表示結束。
- OnOpenInterest（GW 含價差）：官方欄位表 1 起算 3 商品、4 買賣別、
  5 未平倉部位、6 當沖未平倉部位、7 平均成本；查無庫存回 001,查無資料。
  2.13.59 新增「商品－下單代碼」欄位置未公開，故只取前段穩定欄位，
  其餘原樣保留 raw（帳號/身分證欄位遮罩）。
- OnAccount：市場,分公司代碼,分公司,帳號,身分證,姓名；TF/TO 為期選帳號。
"""
import re


def _num(v):
    try:
        return float(str(v).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


def mask_account(acct):
    """帳號只留末 3 碼，避免完整帳號出現在畫面/截圖。"""
    a = str(acct or "")
    return ("***" + a[-3:]) if len(a) > 3 else "***"


def parse_account_data(data):
    """OnAccount 一筆 → dict 或 None。姓名/身分證不保留。"""
    v = str(data or "").split(",")
    if len(v) < 4:
        return None
    market, broker, _branch, acct = v[0].strip(), v[1].strip(), v[2], v[3].strip()
    if market not in ("TF", "TO"):
        return None
    return {"market": market, "full_account": broker + acct,
            "account_masked": mask_account(broker + acct)}


RIGHTS_FIELDS = {0: "balance", 1: "floating_pnl", 2: "realized_fee", 3: "tax",
                 4: "premium_reserved", 5: "premium_settle", 6: "equity",
                 7: "excess_margin", 11: "futures_realized_pnl",
                 13: "initial_margin", 14: "maintenance_margin",
                 15: "position_initial_margin", 16: "position_maintenance_margin",
                 17: "order_margin", 19: "rights_total", 24: "maintenance_rate",
                 28: "available", 34: "risk_indicator"}


def parse_future_rights(data):
    """OnFutureRights 一筆 → dict；## 結束列或查無資料回 None。"""
    s = str(data or "").strip()
    if not s or s.startswith("##") or s.startswith("001"):
        return None
    v = s.split(",")
    if len(v) < 15:
        return None
    out = {name: _num(v[i]) for i, name in RIGHTS_FIELDS.items() if i < len(v)}
    out["currency"] = v[25].strip() if len(v) > 25 else "TWD"
    # 今日損益近似：浮動損益＋已實現費用/稅/權利金收付（官方無單一欄位，明示組成）
    parts = [out.get(k) for k in ("floating_pnl", "premium_settle")]
    out["pnl_today_approx"] = sum(p for p in parts if p is not None) if any(
        p is not None for p in parts) else None
    return out


def parse_open_interest(data):
    """OnOpenInterest 一筆 → dict；##/001 查無資料回 None。"""
    s = str(data or "").strip()
    if not s or s.startswith("##") or s.startswith("001") or s.startswith("970"):
        return None
    v = [x.strip() for x in s.split(",")]
    if len(v) < 7:
        return None
    # GW 欄位（1 起算）：1 市場 2 帳號 3 商品 4 買賣別 5 未平倉 6 當沖未平倉 7 平均成本
    side_raw = v[3]
    side = {"B": "買進", "S": "賣出", "0": "買進", "1": "賣出"}.get(side_raw.upper(), side_raw)
    raw = [mask_account(x) if re.fullmatch(r"[A-Z]\d{9}", x) or
           re.fullmatch(r"F\d{6,}", x) else x for x in v]
    return {"market": v[0], "name": v[2], "side": side, "side_raw": side_raw,
            "qty": _num(v[4]), "daytrade_qty": _num(v[5]), "avg": _num(v[6]),
            "raw": raw}


CERT_HINT = ("讀不到帳戶資料：需要先在這台電腦安裝/匯入群益 WebCA 憑證"
             "（群益官網 API 專區下載憑證並完成驗證），且已簽署期貨 API 同意書。"
             "裝好後重開後端即可；行情即時報價不受影響。")
CERT_CODES = {1011: "未讀憑證", 1038: "憑證尚未驗章", 1045: "憑證不存在（未匯入）",
              157: "未簽 API 同意書或帳號清單為空"}
