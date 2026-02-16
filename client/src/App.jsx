import { useMemo, useState } from "react";
import * as XLSX from "xlsx";

const columns = [
  { key: "suitePath", label: "Suite" },
  { key: "passed", label: "Passed" },
  { key: "failed", label: "Failed" },
  { key: "blocked", label: "Blocked" },
  { key: "na", label: "N/A" },
  { key: "active", label: "Active" },
  { key: "total", label: "Total" },
  { key: "passRatio", label: "Pass Ratio" },
  { key: "progress", label: "Progress" },
];

const defaultSort = { key: "suitePath", direction: "asc" };

function formatPercent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function progressClass(value) {
  const percent = value * 100;
  if (percent > 85) {
    return "progress good";
  }
  if (percent >= 40) {
    return "progress mid";
  }
  return "progress low";
}

function passRatioClass(value) {
  if (isNaN(value) || !isFinite(value)) {
    return "ratio neutral";
  }
  const percent = value * 100;
  if (percent > 85) {
    return "ratio good";
  }
  if (percent >= 60) {
    return "ratio mid";
  }
  return "ratio low";
}

function formatTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export default function App() {
  const [executeUrl, setExecuteUrl] = useState("");
  const [pat, setPat] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sort, setSort] = useState(defaultSort);
  const [search, setSearch] = useState("");

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return rows;
    }

    return rows.filter((row) => row.suitePath.toLowerCase().includes(query));
  }, [rows, search]);

  const sortedRows = useMemo(() => {
    const data = [...filteredRows];
    data.sort((a, b) => {
      const { key, direction } = sort;
      const directionFactor = direction === "asc" ? 1 : -1;
      const left = a[key];
      const right = b[key];

      if (typeof left === "number" && typeof right === "number") {
        return (left - right) * directionFactor;
      }

      return String(left).localeCompare(String(right)) * directionFactor;
    });

    return data;
  }, [filteredRows, sort]);

  const handleSort = (key) => {
    setSort((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: "asc" };
    });
  };

  const handleScan = async () => {
    if (!executeUrl.trim()) {
      setError("Please paste the execute URL.");
      return;
    }

    if (!pat.trim()) {
      setError("Please enter your Azure DevOps Personal Access Token.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ executeUrl: executeUrl.trim(), pat: pat.trim() }),
      });

      const raw = await response.text();
      const data = raw ? JSON.parse(raw) : null;
      if (!response.ok) {
        const message = data && data.error ? data.error : response.statusText || "Scan failed";
        throw new Error(message);
      }

      setRows(Array.isArray(data) ? data.map(row => ({
        ...row,
        passRatio: row.passed + row.failed > 0 ? row.passed / (row.passed + row.failed) : 0
      })) : []);
      setSearch("");
    } catch (err) {
      setError(err.message || "Scan failed");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (sortedRows.length === 0) {
      return;
    }

    const data = sortedRows
      .filter((row) => !row.error)
      .map((row) => ({
        Suite: row.suitePath,
        Passed: row.passed,
        Failed: row.failed,
        Blocked: row.blocked,
        "N/A": row.na,
        Active: row.active,
        Total: row.total,
        "Pass Ratio": row.passRatio > 0 ? Number((row.passRatio * 100).toFixed(1)) : 0,
        "Progress %": Number((row.progress * 100).toFixed(1)),
      }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Suites");
    XLSX.writeFile(workbook, `suite-results-${formatTimestamp()}.xlsx`);
  };

  return (
    <div className="page">
      <div className="hero">
        <div>
          <p className="eyebrow">Azure DevOps Test Plan</p>
          <h1>Test Suite Outcome Overview</h1>
          <p className="subtitle">
            Paste the parent URL to display all test suite outcomes in one place.
          </p>
        </div>
        <div className="card">
          <label className="field-label">Parent Test Suite Execute URL</label>
          <input
            className="field-input"
            value={executeUrl}
            onChange={(event) => setExecuteUrl(event.target.value)}
            placeholder="https://devops.example.com/Collection/Project/_testPlans/execute?planId=...&suiteId=..."
          />
          <label className="field-label" style={{ marginTop: "16px" }}>Personal Access Token (PAT)</label>
          <input
            className="field-input"
            type="password"
            value={pat}
            onChange={(event) => setPat(event.target.value)}
            placeholder="Enter your Azure DevOps PAT"
          />
          <p className="hint" style={{ marginTop: "6px", fontSize: "12px" }}>
            Required scope: <strong>Test Management (Read)</strong>. PAT is sent to the backend only and not stored.
          </p>
          <button className="action" onClick={handleScan} disabled={loading}>
            {loading ? "Scanning..." : "Scan"}
          </button>
          {error ? <p className="error">{error}</p> : null}
        </div>
      </div>

      <div className="table-wrap">
        <div className="table-header">
          <div>
            <h2>Test Suite Outcomes</h2>
            <div className="hint">Click any column to sort.</div>
          </div>
          <div className="table-actions">
            <div className="search">
              <label className="search-label" htmlFor="suite-search">Search suites</label>
              <input
                id="suite-search"
                className="search-input"
                placeholder="Filter by suite name"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <button
              className="export"
              onClick={handleExport}
              disabled={sortedRows.length === 0}
            >
              Export to Excel
            </button>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    onClick={() => handleSort(column.key)}
                    className={sort.key === column.key ? "active" : ""}
                  >
                    {column.key === "suitePath" 
                      ? `${column.label} (${sortedRows.length})`
                      : column.label}
                    {sort.key === column.key ? (
                      <span className="sort-indicator">
                        {sort.direction === "asc" ? "▲" : "▼"}
                      </span>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRows.length === 0 && !loading ? (
                <tr>
                  <td colSpan={columns.length} className="empty">
                    {rows.length === 0
                      ? "No results yet. Paste a URL and scan."
                      : "No suites match the current search."}
                  </td>
                </tr>
              ) : null}
              {sortedRows.map((row) => (
                <tr key={row.suiteId} className={row.error ? "error-row" : ""}>
                  <td className="suite">
                    {row.suitePath}
                    {row.error ? <span className="error-badge">{row.error}</span> : null}
                  </td>
                  <td>{row.error ? "—" : row.passed}</td>
                  <td>{row.error ? "—" : row.failed}</td>
                  <td>{row.error ? "—" : row.blocked}</td>
                  <td>{row.error ? "—" : row.na}</td>
                  <td>{row.error ? "—" : row.active}</td>
                  <td>{row.error ? "—" : row.total}</td>
                  <td>
                    {row.error ? (
                      "—"
                    ) : (
                      <span className={passRatioClass(row.passRatio)}>
                        {row.passed + row.failed > 0 ? formatPercent(row.passRatio) : "N/A"}
                      </span>
                    )}
                  </td>
                  <td>
                    {row.error ? (
                      "—"
                    ) : (
                      <span className={progressClass(row.progress)}>
                        {formatPercent(row.progress)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {loading ? (
        <div className="loading">
          <div className="spinner" />
          <span>Scanning suites and points...</span>
        </div>
      ) : null}
    </div>
  );
}
