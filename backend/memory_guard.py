#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""後端記憶體保險：佔用超過上限就結束自己，由 watchdog.bat 在 1～2 分鐘內重開。

看的是「已認可的私有記憶體」（工作管理員的「認可大小」），不是實體記憶體：
2027-01-02 後端實體只有 3.4GB，私有已 78GB，把整台電腦的虛擬記憶體用光。

- 超過 limit：等沒開盤的空檔才重開，不打斷盤中報價。
- 超過 limit 的 2 倍：盤中也重開。
- 連續 3 次（每分鐘一次）都超過才算；剛啟動 30 分鐘內不動作，避免一直重開。
- 沒有 watchdog 的電腦，結束後要自己重開後端。config "memory_limit_mb" 可改上限，0＝關閉。
"""
import ctypes
import datetime as dt
import os
import sys
import threading
import time

LIMIT_MB = 3072
MIN_UPTIME = 1800
HITS = 3


def private_mb():
    """本程序的私有記憶體（MB）；不是 Windows 或讀不到回 None。"""
    if sys.platform != "win32":
        return None
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
            (n, ctypes.c_size_t) for n in (
                "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage", "QuotaPagedPoolUsage",
                "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage",
                "PrivateUsage")]
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.GetCurrentProcess.restype = wintypes.HANDLE
    k.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    c = Counters()
    c.cb = ctypes.sizeof(c)
    if not k.K32GetProcessMemoryInfo(k.GetCurrentProcess(), ctypes.byref(c), c.cb):
        return None
    return round(c.PrivateUsage / 1048576)


class MemoryGuard:
    def __init__(self, limit_mb=LIMIT_MB):
        self.limit, self.hits = limit_mb, 0

    def step(self, mb, uptime, market_open):
        """回傳 True＝該重開了。"""
        if not self.limit or mb is None or mb <= self.limit or uptime < MIN_UPTIME:
            self.hits = 0
            return False
        self.hits += 1
        return self.hits >= HITS and (not market_open or mb > self.limit * 2)


def start(cfg, market_open, log_path, status):
    """每分鐘檢查一次；status(mb) 給狀態頁顯示。"""
    try:
        limit = max(0, int(cfg.get("memory_limit_mb", LIMIT_MB)))
    except (TypeError, ValueError):
        limit = LIMIT_MB
    guard, t0 = MemoryGuard(limit), time.time()

    def loop():
        while True:
            try:
                mb = private_mb()
                status(mb)
                if guard.step(mb, time.time() - t0, market_open()):
                    line = (f"[{dt.datetime.now():%Y-%m-%d %H:%M:%S}] memory {mb}MB over limit {limit}MB, "
                            "backend exits for watchdog restart")
                    print(line, flush=True)
                    try:
                        with open(log_path, "a", encoding="utf-8") as f:
                            f.write(line + "\n")
                    finally:
                        os._exit(3)  # 群益元件有卡住的執行緒，正常結束會等不到
            except Exception as e:  # noqa: BLE001
                print(f"[記憶體保險] {type(e).__name__}", flush=True)
            time.sleep(60)
    threading.Thread(target=loop, daemon=True, name="memory-guard").start()
