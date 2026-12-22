#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""群益 SKCOM 一鍵診斷（Windows）：印每一步結果，不印帳密。
用法：py -3 diag_skcom.py（讀同目錄 config.json）"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capital_adapter import create_skcom_objects, _get_events

from telegram_control import read_config_json  # 出錯只報檔名/行號，不帶 config 內容
cfg = read_config_json(os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json"))
import pythoncom, comtypes.client
pythoncom.CoInitialize(); print("[diag] CoInitialize STA ok")
center, quote, reply, sk, _order = create_skcom_objects(comtypes.client, cfg)
print("[diag] objects ok, sk module:", bool(sk))
if sk: print("[diag] event interfaces:", [n for n in dir(sk) if "Event" in n])
diag = {"on_reply_message_calls": 0}
class ReplySink:
    def OnReplyMessage(self, u, m):
        diag["on_reply_message_calls"] += 1; print("[diag] OnReplyMessage called"); return -1
class QuoteSink:
    def OnConnection(self, k, c): print("[diag] OnConnection", k, c)
    def OnNotifyQuoteLONG(self, m, i): print("[diag] quote", m, i)
rs, qs = ReplySink(), QuoteSink()
rc_conn = _get_events(comtypes.client, reply, rs, sk, "Reply", diag)
qc_conn = _get_events(comtypes.client, quote, qs, sk, "Quote", diag)
print("[diag] events:", diag)
rc = center.SKCenterLib_Login(cfg.get("capital_id", ""), cfg.get("capital_password", ""))
print("[diag] Login rc:", rc)
try: print("[diag] return code message:", center.SKCenterLib_GetReturnCodeMessage(rc if not isinstance(rc, (list, tuple)) else rc[-1]))
except Exception as e: print("[diag] GetReturnCodeMessage fail:", e)
try: print("[diag] last log:", center.SKCenterLib_GetLastLogInfo())
except Exception as e: print("[diag] GetLastLogInfo fail:", e)
print("[diag] OnReplyMessage calls:", diag["on_reply_message_calls"])
input("Press Enter to close...")
