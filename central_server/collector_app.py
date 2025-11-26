"""
Центральный сервер для приёма метрик от агентов.

Реализован на FastAPI:
  - POST /metrics — приём JSON с метриками
  - метрики логируются в stdout и в файл logs/metrics.log

Запуск (из корня проекта):
  uvicorn central_server.collector_app:app --host 0.0.0.0 --port 8000
"""

import json
import os
import time
from pathlib import Path
from typing import Any, Dict, List

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles


LOG_DIR = Path(__file__).resolve().parent.parent / "logs"
LOG_FILE = LOG_DIR / "metrics.log"


def ensure_log_dir() -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)


ensure_log_dir()

app = FastAPI(title="Server Metrics Collector", version="1.0.0")

# Статика с React‑интерфейсом
FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount(
        "/ui",
        StaticFiles(directory=str(FRONTEND_DIR), html=True),
        name="ui",
    )


@app.get("/")
async def root_redirect() -> RedirectResponse:
    """Редирект с корня на веб‑интерфейс."""
    return RedirectResponse(url="/ui/")


@app.post("/metrics")
async def receive_metrics(request: Request) -> JSONResponse:
    """
    Точка приёма метрик.

    Ожидает JSON, совместимый с форматом, который печатает server_agent.py.
    Никакой строгой схемы сейчас нет — просто сохраняем как есть.
    """
    try:
        payload: Dict[str, Any] = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "message": "invalid JSON body"},
        )

    record = {
        "received_at": int(time.time()),
        "remote_addr": request.client.host if request.client else None,
        "metrics": payload,
    }

    line = json.dumps(record, ensure_ascii=False)

    # Логируем в stdout (можно убрать, если будет слишком шумно)
    print(line, flush=True)

    # Пишем в файл
    with LOG_FILE.open("a", encoding="utf-8") as f:
        f.write(line + os.linesep)

    return JSONResponse(
        status_code=200,
        content={"status": "ok"},
    )


@app.get("/health")
async def healthcheck() -> JSONResponse:
    """Простой healthcheck для проверки, что сервис жив."""
    return JSONResponse(
        status_code=200,
        content={"status": "ok", "time": int(time.time())},
    )


def _read_last_lines(path: Path, limit: int) -> List[str]:
    """
    Очень простой «tail» для чтения последних N строк из файла логов.
    Для небольших файлов этого достаточно.
    """
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as f:
        lines = f.readlines()
    return lines[-limit:]


@app.get("/metrics/recent")
async def recent_metrics(limit: int = 50) -> JSONResponse:
    """
    Возвращает последние `limit` записей метрик из файла logs/metrics.log.
    Каждая строка в логе — валидный JSON.
    """
    limit = max(1, min(limit, 500))
    raw_lines = _read_last_lines(LOG_FILE, limit)
    items: List[Dict[str, Any]] = []
    for line in raw_lines:
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
            items.append(obj)
        except Exception:
            # пропускаем битые строки
            continue

    return JSONResponse(
        status_code=200,
        content={"items": items},
    )


