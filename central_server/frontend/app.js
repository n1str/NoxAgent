(function () {
  const { useState, useEffect } = React;

  const API_BASE = ""; // тот же origin, где крутится FastAPI

  function useAutoRefresh(fetchFn, intervalMs) {
    const [lastUpdated, setLastUpdated] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const run = React.useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        await fetchFn();
        setLastUpdated(Date.now());
      } catch (e) {
        console.error(e);
        setError(e.message || "Ошибка загрузки");
      } finally {
        setLoading(false);
      }
    }, [fetchFn]);

    useEffect(() => {
      run();
      const id = setInterval(run, intervalMs);
      return () => clearInterval(id);
    }, [run, intervalMs]);

    return { lastUpdated, loading, error, manualRefresh: run };
  }

  function formatTs(ts) {
    if (!ts) return "-";
    try {
      return dayjs.unix(ts).format("YYYY-MM-DD HH:mm:ss");
    } catch {
      return String(ts);
    }
  }

  function TrafficPill({ network }) {
    const hasTraffic = network?.has_traffic;
    return React.createElement(
      "span",
      {
        className:
          "pill " + (hasTraffic ? "traffic-yes" : "traffic-no"),
        title: "Факт прохождения пакетов между последними двумя замерами",
      },
      React.createElement("span", {
        className:
          "status-dot " + (hasTraffic ? "status-ok" : "status-bad"),
      }),
      hasTraffic ? "Есть трафик" : "Трафика нет"
    );
  }

  function SummaryGrid({ latest }) {
    if (!latest) {
      return React.createElement(
        "div",
        { className: "card" },
        "Нет данных. Ожидаем метрики от агентов…"
      );
    }

    const { metrics } = latest;
    const cpu = metrics.cpu || {};
    const ram = metrics.ram || {};
    const disk = metrics.disk || {};
    const net = metrics.network || {};

    return React.createElement(
      "div",
      { className: "grid" },
      React.createElement(
        "div",
        { className: "card" },
        React.createElement("h2", null, "CPU"),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Загрузка, %"),
          React.createElement(
            "span",
            { className: "metric-value" },
            cpu.cpu_percent ?? "-"
          )
        ),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Load avg 1/5/15"),
          React.createElement(
            "span",
            { className: "metric-value" },
            [cpu.cpu_load_avg_1m, cpu.cpu_load_avg_5m, cpu.cpu_load_avg_15m]
              .filter((v) => v !== undefined)
              .join(" / ")
          )
        )
      ),
      React.createElement(
        "div",
        { className: "card" },
        React.createElement("h2", null, "RAM"),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Использовано, MB"),
          React.createElement(
            "span",
            { className: "metric-value" },
            ram.ram_used_mb ?? "-"
          )
        ),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Всего, MB"),
          React.createElement(
            "span",
            { className: "metric-value" },
            ram.ram_total_mb ?? "-"
          )
        ),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Занято, %"),
          React.createElement(
            "span",
            { className: "metric-value" },
            ram.ram_used_percent ?? "-"
          )
        )
      ),
      React.createElement(
        "div",
        { className: "card" },
        React.createElement("h2", null, "Диск"),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Раздел"),
          React.createElement(
            "span",
            { className: "metric-value" },
            disk.disk_path ?? "-"
          )
        ),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Использовано, GB"),
          React.createElement(
            "span",
            { className: "metric-value" },
            disk.disk_used_gb ?? "-"
          )
        ),
        React.createElement(
          "div",
          { className: "metric-row" },
          React.createElement("span", { className: "metric-label" }, "Занято, %"),
          React.createElement(
            "span",
            { className: "metric-value" },
            disk.disk_used_percent ?? "-"
          )
        )
      ),
      React.createElement(
        "div",
        { className: "card" },
        React.createElement("h2", null, "Сеть"),
        React.createElement(
          "div",
          { style: { marginBottom: 8 } },
          React.createElement(TrafficPill, { network: net })
        ),
        React.createElement(
          "div",
          { style: { maxHeight: 120, overflow: "auto", marginTop: 4 } },
          Object.entries(net.per_interface || {}).map(
            ([name, v]) =>
              React.createElement(
                "div",
                { key: name, className: "metric-row" },
                React.createElement(
                  "span",
                  { className: "metric-label" },
                  name
                ),
                React.createElement(
                  "span",
                  { className: "metric-value" },
                  (v.delta_bytes_sent || 0) +
                    " ⇧ / " +
                    (v.delta_bytes_recv || 0) +
                    " ⇩"
                )
              )
          )
        )
      )
    );
  }

  function MetricsTable({ items }) {
    if (!items || !items.length) {
      return React.createElement(
        "div",
        { className: "card" },
        "Пока нет записей по метрикам."
      );
    }

    return React.createElement(
      "div",
      { className: "card" },
      React.createElement("h2", null, "Сырые записи метрик (последние)"),
      React.createElement(
        "div",
        { style: { maxHeight: 260, overflow: "auto", marginTop: 8 } },
        React.createElement(
          "table",
          null,
          React.createElement(
            "thead",
            null,
            React.createElement(
              "tr",
              null,
              React.createElement("th", null, "Время (агент)"),
              React.createElement("th", null, "Хост"),
              React.createElement("th", null, "CPU %"),
              React.createElement("th", null, "RAM %"),
              React.createElement("th", null, "Диск %"),
              React.createElement("th", null, "Трафик"),
              React.createElement("th", null, "Источник")
            )
          ),
          React.createElement(
            "tbody",
            null,
            items
              .slice()
              .reverse()
              .map((rec, idx) => {
                const m = rec.metrics || {};
                const cpu = m.cpu || {};
                const ram = m.ram || {};
                const disk = m.disk || {};
                const net = m.network || {};
                const hasTraffic = net.has_traffic;
                return React.createElement(
                  "tr",
                  { key: idx },
                  React.createElement(
                    "td",
                    null,
                    formatTs(m.timestamp)
                  ),
                  React.createElement(
                    "td",
                    null,
                    m.hostname || "-"
                  ),
                  React.createElement(
                    "td",
                    null,
                    cpu.cpu_percent ?? "-"
                  ),
                  React.createElement(
                    "td",
                    null,
                    ram.ram_used_percent ?? "-"
                  ),
                  React.createElement(
                    "td",
                    null,
                    disk.disk_used_percent ?? "-"
                  ),
                  React.createElement(
                    "td",
                    null,
                    hasTraffic ? "Да" : "Нет"
                  ),
                  React.createElement(
                    "td",
                    null,
                    rec.remote_addr || "-"
                  )
                );
              })
          )
        )
      )
    );
  }

  function ServerDiagram({ records, editMode = false }) {
    const canvasRef = React.useRef(null);
    const containerRef = React.useRef(null);
    const [nodes, setNodes] = useState(() => {
      const saved = localStorage.getItem("server_diagram_nodes");
      return saved ? JSON.parse(saved) : [];
    });
    const [connections, setConnections] = useState(() => {
      const saved = localStorage.getItem("server_diagram_connections");
      return saved ? JSON.parse(saved) : [];
    });
    const [dragging, setDragging] = useState(null);
    const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
    const [connecting, setConnecting] = useState(null); // { nodeId, mouseX, mouseY }
    const [selectedNode, setSelectedNode] = useState(null);
    const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

    // Автоматически добавляем серверы из метрик
    useEffect(() => {
      const hostnames = new Set();
      records.forEach((rec) => {
        const hostname = rec.metrics?.hostname;
        if (hostname && !nodes.find((n) => n.hostname === hostname)) {
          hostnames.add(hostname);
        }
      });
      if (hostnames.size > 0) {
        const newNodes = Array.from(hostnames).map((hostname, idx) => ({
          id: hostname,
          hostname,
          x: 100 + (idx % 4) * 200,
          y: 100 + Math.floor(idx / 4) * 150,
        }));
        setNodes((prev) => {
          const merged = [...prev];
          newNodes.forEach((newNode) => {
            if (!merged.find((n) => n.id === newNode.id)) {
              merged.push(newNode);
            }
          });
          return merged;
        });
      }
    }, [records, nodes]);

    // Сохраняем состояние
    useEffect(() => {
      localStorage.setItem("server_diagram_nodes", JSON.stringify(nodes));
    }, [nodes]);
    useEffect(() => {
      localStorage.setItem("server_diagram_connections", JSON.stringify(connections));
    }, [connections]);

    // Рисуем диаграмму
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Рисуем связи
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 2;
      connections.forEach((conn) => {
        const from = nodes.find((n) => n.id === conn.from);
        const to = nodes.find((n) => n.id === conn.to);
        if (!from || !to) return;

        const x1 = from.x + 60;
        const y1 = from.y + 40;
        const x2 = to.x + 60;
        const y2 = to.y + 40;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Стрелка
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const arrowLength = 10;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - arrowLength * Math.cos(angle - Math.PI / 6),
          y2 - arrowLength * Math.sin(angle - Math.PI / 6)
        );
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - arrowLength * Math.cos(angle + Math.PI / 6),
          y2 - arrowLength * Math.sin(angle + Math.PI / 6)
        );
        ctx.stroke();
      });

      // Рисуем временную линию при соединении
      if (connecting) {
        const node = nodes.find((n) => n.id === connecting.nodeId);
        if (node) {
          ctx.strokeStyle = "#f59e0b";
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(node.x + 60, node.y + 40);
          ctx.lineTo(mousePos.x, mousePos.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }, [nodes, connections, connecting, mousePos]);

    const handleMouseDown = (e, nodeId) => {
      if (!editMode) return; // В режиме просмотра ничего не делаем
      
      if (e.ctrlKey || e.metaKey) {
        // Ctrl/Cmd+клик для начала соединения
        e.preventDefault();
        setConnecting({ nodeId });
        setSelectedNode(nodeId);
        return;
      }
      if (connecting) {
        // Завершаем соединение
        if (connecting.nodeId !== nodeId && !connections.find((c) => c.from === connecting.nodeId && c.to === nodeId)) {
          setConnections((prev) => [...prev, { from: connecting.nodeId, to: nodeId }]);
        }
        setConnecting(null);
        return;
      }
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;
      const rect = containerRef.current.getBoundingClientRect();
      setDragging(nodeId);
      setDragOffset({
        x: e.clientX - rect.left - node.x,
        y: e.clientY - rect.top - node.y,
      });
      setSelectedNode(nodeId);
    };

    const handleMouseMove = (e) => {
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      setMousePos({ x, y });

      if (editMode && dragging) {
        setNodes((prev) =>
          prev.map((n) =>
            n.id === dragging
              ? {
                  ...n,
                  x: Math.max(0, Math.min(x - dragOffset.x, rect.width - 120)),
                  y: Math.max(0, Math.min(y - dragOffset.y, rect.height - 80)),
                }
              : n
          )
        );
      }
    };

    const handleMouseUp = () => {
      setDragging(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape" && connecting) {
        setConnecting(null);
      }
    };

    useEffect(() => {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [connecting]);

    const deleteNode = (nodeId) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setConnections((prev) => prev.filter((c) => c.from !== nodeId && c.to !== nodeId));
    };

    const deleteConnection = (from, to) => {
      setConnections((prev) => prev.filter((c) => !(c.from === from && c.to === to)));
    };

    return React.createElement(
      "div",
      { className: "card" },
      React.createElement(
        "h2",
        null,
        "Диаграмма серверов",
        editMode && React.createElement(
          "span",
          { style: { fontSize: 11, color: "#9ca3af", marginLeft: 8, fontWeight: "normal" } },
          "(режим редактирования)"
        )
      ),
      editMode &&
        React.createElement(
          "div",
          { className: "diagram-controls" },
          React.createElement(
            "button",
            { onClick: () => setConnecting(null), disabled: !connecting },
            "Отменить соединение"
          ),
          React.createElement(
            "button",
            {
              onClick: () => {
                if (confirm("Очистить всю диаграмму?")) {
                  setNodes([]);
                  setConnections([]);
                }
              },
            },
            "Очистить"
          )
        ),
      React.createElement(
        "div",
        {
          ref: containerRef,
          className: "diagram-container" + (editMode && dragging ? " dragging" : "") + (editMode && connecting ? " connecting" : ""),
          onMouseMove: handleMouseMove,
          onMouseUp: handleMouseUp,
          onMouseLeave: handleMouseUp,
        },
        React.createElement("canvas", { ref: canvasRef, className: "diagram-canvas" }),
        nodes.map((node) => {
          const latest = records
            .slice()
            .reverse()
            .find((r) => r.metrics?.hostname === node.hostname);
          const hasTraffic = latest?.metrics?.network?.has_traffic;
          return React.createElement(
            "div",
            {
              key: node.id,
              className:
                "server-node" +
                (selectedNode === node.id ? " selected" : "") +
                (connecting?.nodeId === node.id ? " connecting" : ""),
              onMouseDown: (e) => handleMouseDown(e, node.id),
              onContextMenu: editMode ? (e) => {
                e.preventDefault();
                if (confirm("Удалить сервер и все его соединения?")) {
                  deleteNode(node.id);
                }
              } : (e) => e.preventDefault(),
              title: editMode ? "Перетаскивание: мышью. Соединение: Ctrl+Клик на первый сервер, затем клик на второй. ПКМ: удалить" : node.hostname,
              style: { 
                left: node.x, 
                top: node.y,
                cursor: editMode ? "move" : "default",
              },
            },
            React.createElement("div", { className: "server-node-title" }, node.hostname),
            React.createElement(
              "div",
              { className: "server-node-status" },
              hasTraffic !== undefined ? (hasTraffic ? "🟢 Трафик" : "🔴 Нет трафика") : "—"
            )
          );
        })
      ),
      editMode &&
        React.createElement(
          "div",
          { className: "diagram-info" },
          "💡 Перетаскивайте серверы мышью. Ctrl+Клик на сервер для начала соединения, затем клик на другой сервер. ПКМ для удаления. Esc для отмены соединения."
        )
    );
  }

  function App() {
    const [records, setRecords] = useState([]);
    const [editMode, setEditMode] = useState(() => {
      const saved = localStorage.getItem("diagram_edit_mode");
      return saved === "true";
    });

    const fetchData = React.useCallback(async () => {
      const res = await fetch(API_BASE + "/metrics/recent?limit=50");
      if (!res.ok) {
        throw new Error("HTTP " + res.status);
      }
      const data = await res.json();
      setRecords(data.items || []);
    }, []);

    const { lastUpdated, loading, error, manualRefresh } = useAutoRefresh(
      fetchData,
      5000
    );

    const latest = records.length ? records[records.length - 1] : null;

    const toggleEditMode = () => {
      const newMode = !editMode;
      setEditMode(newMode);
      localStorage.setItem("diagram_edit_mode", String(newMode));
    };

    return React.createElement(
      "div",
      { className: "layout" },
      React.createElement(
        "header",
        null,
        React.createElement("h1", null, "Server Metrics Dashboard"),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 12 } },
          React.createElement(
            "span",
            { style: { fontSize: 12, color: "#9ca3af" } },
            "Центральный сервер мониторинга"
          ),
          React.createElement(
            "button",
            {
              onClick: toggleEditMode,
              style: {
                fontSize: 11,
                padding: "4px 10px",
                background: editMode ? "#3b82f6" : "#1f2937",
                borderColor: editMode ? "#3b82f6" : "#1f2937",
              },
            },
            editMode ? "✏️ Режим редактирования" : "👁️ Режим просмотра"
          )
        )
      ),
      React.createElement(
        "main",
        null,
        React.createElement(
          "div",
          { className: "toolbar" },
          React.createElement(
            "div",
            null,
            React.createElement(
              "button",
              { onClick: manualRefresh, disabled: loading },
              loading ? "Обновление…" : "Обновить"
            ),
            error &&
              React.createElement(
                "div",
                { className: "error" },
                "Ошибка: ",
                error
              )
          ),
          React.createElement(
            "div",
            { style: { textAlign: "right" } },
            React.createElement(
              "span",
              { style: { fontSize: 11, color: "#9ca3af" } },
              "Последнее обновление: ",
              lastUpdated
                ? dayjs(lastUpdated).format("HH:mm:ss")
                : "—"
            )
          )
        ),
        React.createElement(ServerDiagram, { records, editMode }),
        React.createElement("div", { style: { height: 16 } }),
        React.createElement(SummaryGrid, { latest }),
        React.createElement("div", { style: { height: 16 } }),
        React.createElement(MetricsTable, { items: records })
      )
    );
  }

  ReactDOM.createRoot(document.getElementById("root")).render(
    React.createElement(App)
  );
})();


