#!/usr/bin/env python3
"""
Простой агент мониторинга сервера.

Собирает:
  - загрузку CPU
  - использование RAM
  - использование диска
  - факт прохождения сетевых пакетов через интерфейсы

Может:
  - выводить метрики в stdout
  - отправлять их POST‑запросом на центральный сервер мониторинга

Адрес центрального сервера:
  - либо задаётся константой CENTRAL_SERVER_URL ниже
  - либо через переменную окружения CENTRAL_SERVER_URL
"""

import json
import os
import socket
import time
from dataclasses import dataclass
from typing import Dict, Optional

import psutil
import requests


# ==== НАСТРОЙКИ АГЕНТА ====
# URL центрального сервера для приёма метрик.
# Пример: "http://93.120.228.50:8000/metrics"
# Можно переопределить через переменную окружения CENTRAL_SERVER_URL.
CENTRAL_SERVER_URL = "hhtp://http://208.123.185.229:8000/metrics"

# Нужно ли продолжать печатать данные в stdout
PRINT_TO_STDOUT = True


@dataclass
class NetSnapshot:
    bytes_sent: int
    bytes_recv: int


def get_cpu_metrics() -> Dict[str, float]:
    """Метрики по CPU."""
    return {
        "cpu_percent": psutil.cpu_percent(interval=0.1),  # среднее за 0.1 сек
        "cpu_load_avg_1m": psutil.getloadavg()[0] if hasattr(psutil, "getloadavg") else 0.0,
        "cpu_load_avg_5m": psutil.getloadavg()[1] if hasattr(psutil, "getloadavg") else 0.0,
        "cpu_load_avg_15m": psutil.getloadavg()[2] if hasattr(psutil, "getloadavg") else 0.0,
    }


def get_ram_metrics() -> Dict[str, float]:
    """Метрики по оперативной памяти."""
    vm = psutil.virtual_memory()
    return {
        "ram_total_mb": round(vm.total / (1024 ** 2), 2),
        "ram_used_mb": round(vm.used / (1024 ** 2), 2),
        "ram_free_mb": round(vm.available / (1024 ** 2), 2),
        "ram_used_percent": vm.percent,
    }


def get_disk_metrics(path: str = "/") -> Dict[str, float]:
    """Метрики по диску (по умолчанию корневой раздел)."""
    du = psutil.disk_usage(path)
    return {
        "disk_path": path,
        "disk_total_gb": round(du.total / (1024 ** 3), 2),
        "disk_used_gb": round(du.used / (1024 ** 3), 2),
        "disk_free_gb": round(du.free / (1024 ** 3), 2),
        "disk_used_percent": du.percent,
    }


def read_net_snapshot() -> Dict[str, NetSnapshot]:
    """Снимок сетевой статистики по интерфейсам."""
    counters = psutil.net_io_counters(pernic=True)
    snapshot: Dict[str, NetSnapshot] = {}
    for name, c in counters.items():
        snapshot[name] = NetSnapshot(bytes_sent=c.bytes_sent, bytes_recv=c.bytes_recv)
    return snapshot


def detect_traffic(prev: Optional[Dict[str, NetSnapshot]],
                   curr: Dict[str, NetSnapshot]) -> Dict[str, object]:
    """
    Определяет, шёл ли трафик между двумя замерами.

    Возвращает:
      - has_traffic (bool) — есть ли пакеты хотя бы по одному интерфейсу
      - per_interface (dict) — по каждому интерфейсу, на сколько байт изменились счётчики
    """
    per_interface = {}
    has_traffic = False

    if prev is None:
        # Первый замер — пока нет базы для сравнения
        for name in curr:
            per_interface[name] = {
                "delta_bytes_sent": 0,
                "delta_bytes_recv": 0,
            }
        return {"has_traffic": False, "per_interface": per_interface}

    for name, curr_stats in curr.items():
        prev_stats = prev.get(name)
        if not prev_stats:
            delta_sent = 0
            delta_recv = 0
        else:
            delta_sent = max(0, curr_stats.bytes_sent - prev_stats.bytes_sent)
            delta_recv = max(0, curr_stats.bytes_recv - prev_stats.bytes_recv)

        if delta_sent > 0 or delta_recv > 0:
            has_traffic = True

        per_interface[name] = {
            "delta_bytes_sent": delta_sent,
            "delta_bytes_recv": delta_recv,
        }

    return {"has_traffic": has_traffic, "per_interface": per_interface}


def collect_metrics(net_prev: Optional[Dict[str, NetSnapshot]]) -> Dict[str, object]:
    """Собирает все метрики за один проход."""
    net_curr = read_net_snapshot()
    net_info = detect_traffic(net_prev, net_curr)

    metrics = {
        "timestamp": int(time.time()),
        "hostname": socket.gethostname(),
        "cpu": get_cpu_metrics(),
        "ram": get_ram_metrics(),
        "disk": get_disk_metrics("/"),
        "network": net_info,
    }
    return metrics, net_curr


def send_to_central_server(metrics: Dict[str, object]) -> None:
    """Отправка метрик на центральный сервер, если URL задан."""
    if not CENTRAL_SERVER_URL:
        return

    try:
        requests.post(
            CENTRAL_SERVER_URL,
            json=metrics,
            timeout=3,
        )
    except Exception:
        # Не роняем агента, если сервер недоступен
        return


def run_agent(interval_sec: int = 5) -> None:
    """
    Основной цикл агента.

    Каждые `interval_sec` секунд:
      - собираем метрики
      - (опционально) печатаем в stdout одну JSON‑строку
      - (опционально) отправляем на центральный сервер
    """
    net_prev: Optional[Dict[str, NetSnapshot]] = None

    while True:
        try:
            metrics, net_prev = collect_metrics(net_prev)
            if PRINT_TO_STDOUT:
                print(json.dumps(metrics, ensure_ascii=False), flush=True)
            send_to_central_server(metrics)
            time.sleep(interval_sec)
        except KeyboardInterrupt:
            # Корректный выход при Ctrl+C
            break
        except Exception as exc:
            # На проде лучше логировать в файл / систему логирования
            err = {
                "timestamp": int(time.time()),
                "error": str(exc),
            }
            print(json.dumps({"agent_error": err}, ensure_ascii=False), flush=True)
            time.sleep(interval_sec)


if __name__ == "__main__":
    # Можно поменять интервал опроса при необходимости
    run_agent(interval_sec=5)


