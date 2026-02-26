import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";

const columns = [
  { key: "suitePath", label: "Suite", group: "info" },
  { key: "assignedTo", label: "Assigned To", group: "info" },
  { key: "reviews", label: "Reviews", group: "bugs" },
  { key: "criticalHighBugs", label: "Critical/High Bugs", group: "bugs" },
  { key: "mediumLowBugs", label: "Medium/Low Bugs", group: "bugs" },
  { key: "passed", label: "Passed", group: "outcomes" },
  { key: "failed", label: "Failed", group: "outcomes" },
  { key: "blocked", label: "Blocked", group: "outcomes" },
  { key: "na", label: "N/A", group: "outcomes" },
  { key: "active", label: "Active", group: "outcomes" },
  { key: "total", label: "Total", group: "outcomes" },
  { key: "passRatio", label: "Pass Ratio", group: "metrics" },
  { key: "progress", label: "Progress", group: "metrics" },
];

const columnGroups = [
  { key: "info", label: "Suite Info", span: 2 },
  { key: "bugs", label: "Reviews & Bugs", span: 3 },
  { key: "outcomes", label: "Test Case Outcomes", span: 6 },
  { key: "metrics", label: "Metrics", span: 2 },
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
  const [searchInput, setSearchInput] = useState("");
  const [searchTokens, setSearchTokens] = useState([]);
  const [excludeInput, setExcludeInput] = useState("");
  const [excludeTokens, setExcludeTokens] = useState([]);
  const [assigneeFilter, setAssigneeFilter] = useState([]);
  const [assigneeDropdownOpen, setAssigneeDropdownOpen] = useState(false);
  const assigneeDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (assigneeDropdownRef.current && !assigneeDropdownRef.current.contains(event.target)) {
        setAssigneeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const uniqueAssignees = useMemo(() => {
    const assignees = new Set();
    rows.forEach((row) => {
      const assignee = row.assignedTo || "Unassigned";
      assignees.add(assignee);
    });
    return Array.from(assignees).sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (searchTokens.length === 0 && excludeTokens.length === 0 && assigneeFilter.length === 0) {
      return rows;
    }

    return rows.filter((row) => {
      const suiteName = row.suitePath.toLowerCase();
      const includeMatch = searchTokens.every((token) => suiteName.includes(token));
      const excludeMatch = excludeTokens.some((token) => suiteName.includes(token));
      const assigneeMatch = assigneeFilter.length === 0 || assigneeFilter.includes(row.assignedTo || "Unassigned");
      return includeMatch && !excludeMatch && assigneeMatch;
    });
  }, [rows, searchTokens, excludeTokens, assigneeFilter]);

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

  const totals = useMemo(() => {
    const validRows = sortedRows.filter(row => !row.error);
    const totalReviews = validRows.reduce((sum, row) => sum + (row.reviews || 0), 0);
    const totalCriticalHighBugs = validRows.reduce((sum, row) => sum + (row.criticalHighBugs || 0), 0);
    const totalMediumLowBugs = validRows.reduce((sum, row) => sum + (row.mediumLowBugs || 0), 0);
    const totalPassed = validRows.reduce((sum, row) => sum + row.passed, 0);
    const totalFailed = validRows.reduce((sum, row) => sum + row.failed, 0);
    const totalBlocked = validRows.reduce((sum, row) => sum + row.blocked, 0);
    const totalNA = validRows.reduce((sum, row) => sum + row.na, 0);
    const totalActive = validRows.reduce((sum, row) => sum + row.active, 0);
    const totalAll = totalPassed + totalFailed + totalBlocked + totalNA + totalActive;
    const passRatio = totalPassed + totalFailed > 0 ? totalPassed / (totalPassed + totalFailed) : 0;
    const progressDenom = totalAll - totalNA;
    const progress = progressDenom > 0 ? (totalPassed + totalFailed) / progressDenom : 0;

    return {
      reviews: totalReviews,
      criticalHighBugs: totalCriticalHighBugs,
      mediumLowBugs: totalMediumLowBugs,
      passed: totalPassed,
      failed: totalFailed,
      blocked: totalBlocked,
      na: totalNA,
      active: totalActive,
      total: totalAll,
      passRatio,
      progress,
    };
  }, [sortedRows]);

  const handleSort = (key) => {
    setSort((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: "asc" };
    });
  };

  const addToken = (value, setTokens) => {
    const token = value.trim().toLowerCase();
    if (!token) {
      return;
    }

    setTokens((prev) => (prev.includes(token) ? prev : [...prev, token]));
  };

  const removeToken = (token, setTokens) => {
    setTokens((prev) => prev.filter((item) => item !== token));
  };

  const clearFilters = () => {
    setSearchTokens([]);
    setSearchInput("");
    setExcludeTokens([]);
    setExcludeInput("");
    setAssigneeFilter([]);
  };

  const handleTokenInput = (event, setInput, setTokens) => {
    const value = event.target.value;
    if (value.includes(",")) {
      const parts = value.split(",");
      const lastPart = parts.pop();
      parts.forEach((part) => addToken(part, setTokens));
      setInput(lastPart || "");
      return;
    }

    setInput(value);
  };

  const handleTokenKeyDown = (event, input, setInput, setTokens) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addToken(input, setTokens);
      setInput("");
    }

    if (event.key === "Backspace" && !input) {
      setTokens((prev) => prev.slice(0, -1));
    }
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
      const response = await fetch(`${import.meta.env.BASE_URL}api/scan`, {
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
      clearFilters();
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
        "Assigned To": row.assignedTo || "Unassigned",
        Reviews: row.reviews || 0,
        "Critical/High Bugs": row.criticalHighBugs || 0,
        "Medium/Low Bugs": row.mediumLowBugs || 0,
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
              <label className="search-label" htmlFor="suite-search">Search suites (AND)</label>
              <div className="chip-input" onClick={() => document.getElementById("suite-search")?.focus()}>
                {searchTokens.map((token) => (
                  <span key={token} className="chip">
                    {token}
                    <button
                      type="button"
                      className="chip-remove"
                      onClick={() => removeToken(token, setSearchTokens)}
                      aria-label={`Remove ${token}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  id="suite-search"
                  className="search-input"
                  placeholder="Type keyword and press Enter"
                  value={searchInput}
                  onChange={(event) => handleTokenInput(event, setSearchInput, setSearchTokens)}
                  onKeyDown={(event) =>
                    handleTokenKeyDown(event, searchInput, setSearchInput, setSearchTokens)
                  }
                />
              </div>
              <label className="search-label" htmlFor="suite-exclude">Exclude keywords (AND)</label>
              <div className="chip-input" onClick={() => document.getElementById("suite-exclude")?.focus()}>
                {excludeTokens.map((token) => (
                  <span key={token} className="chip chip-exclude">
                    {token}
                    <button
                      type="button"
                      className="chip-remove"
                      onClick={() => removeToken(token, setExcludeTokens)}
                      aria-label={`Remove ${token}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  id="suite-exclude"
                  className="search-input"
                  placeholder="Type keyword to exclude and press Enter"
                  value={excludeInput}
                  onChange={(event) => handleTokenInput(event, setExcludeInput, setExcludeTokens)}
                  onKeyDown={(event) =>
                    handleTokenKeyDown(event, excludeInput, setExcludeInput, setExcludeTokens)
                  }
                />
              </div>
              <label className="search-label">Assigned To</label>
              <div className="assignee-multi" ref={assigneeDropdownRef}>
                <div
                  className="assignee-multi-control"
                  onClick={() => setAssigneeDropdownOpen((prev) => !prev)}
                >
                  {assigneeFilter.length === 0 ? (
                    <span className="assignee-placeholder">All Assignees</span>
                  ) : (
                    <span className="assignee-chips">
                      {assigneeFilter.map((name) => (
                        <span key={name} className="chip chip-assignee">
                          {name}
                          <button
                            type="button"
                            className="chip-remove"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAssigneeFilter((prev) => prev.filter((n) => n !== name));
                            }}
                            aria-label={`Remove ${name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </span>
                  )}
                  <span className="assignee-arrow">{assigneeDropdownOpen ? "▲" : "▼"}</span>
                </div>
                {assigneeDropdownOpen && (
                  <ul className="assignee-multi-list">
                    {uniqueAssignees.map((assignee) => {
                      const checked = assigneeFilter.includes(assignee);
                      return (
                        <li
                          key={assignee}
                          className={`assignee-multi-item${checked ? " selected" : ""}`}
                          onClick={() => {
                            setAssigneeFilter((prev) =>
                              checked ? prev.filter((n) => n !== assignee) : [...prev, assignee]
                            );
                          }}
                        >
                          <input type="checkbox" checked={checked} readOnly tabIndex={-1} />
                          <span>{assignee}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {searchTokens.length > 0 || excludeTokens.length > 0 || assigneeFilter.length > 0 ? (
                <button type="button" className="chip-clear" onClick={clearFilters}>
                  Clear all
                </button>
              ) : null}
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
              <tr className="group-header-row">
                {columnGroups.map((group) => (
                  <th
                    key={group.key}
                    colSpan={group.span}
                    className={`group-header group-${group.key}`}
                  >
                    {group.label}
                  </th>
                ))}
              </tr>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    onClick={() => handleSort(column.key)}
                    className={`col-${column.group}${sort.key === column.key ? " active" : ""}`}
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
              {sortedRows.length > 0 && !loading ? (
                <tr className="total-row">
                  <td className="suite col-info">TOTAL ({sortedRows.length} suites)</td>
                  <td className="col-info">—</td>
                  <td className="col-bugs"><strong>{totals.reviews}</strong></td>
                  <td className="col-bugs"><strong>{totals.criticalHighBugs}</strong></td>
                  <td className="col-bugs"><strong>{totals.mediumLowBugs}</strong></td>
                  <td className="col-outcomes"><strong>{totals.passed}</strong></td>
                  <td className="col-outcomes"><strong>{totals.failed}</strong></td>
                  <td className="col-outcomes"><strong>{totals.blocked}</strong></td>
                  <td className="col-outcomes"><strong>{totals.na}</strong></td>
                  <td className="col-outcomes"><strong>{totals.active}</strong></td>
                  <td className="col-outcomes"><strong>{totals.total}</strong></td>
                  <td className="col-metrics">
                    <span className={passRatioClass(totals.passRatio)}>
                      <strong>
                        {totals.passed + totals.failed > 0 ? formatPercent(totals.passRatio) : "N/A"}
                      </strong>
                    </span>
                  </td>
                  <td className="col-metrics">
                    <span className={progressClass(totals.progress)}>
                      <strong>{formatPercent(totals.progress)}</strong>
                    </span>
                  </td>
                </tr>
              ) : null}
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
                  <td className="suite col-info">
                    {row.suitePath}
                    {row.error ? <span className="error-badge">{row.error}</span> : null}
                  </td>
                  <td className="col-info">{row.assignedTo || "Unassigned"}</td>
                  <td className="col-bugs">{row.error ? "—" : row.reviews}</td>
                  <td className="col-bugs">{row.error ? "—" : row.criticalHighBugs}</td>
                  <td className="col-bugs">{row.error ? "—" : row.mediumLowBugs}</td>
                  <td className="col-outcomes">{row.error ? "—" : row.passed}</td>
                  <td className="col-outcomes">{row.error ? "—" : row.failed}</td>
                  <td className="col-outcomes">{row.error ? "—" : row.blocked}</td>
                  <td className="col-outcomes">{row.error ? "—" : row.na}</td>
                  <td className="col-outcomes">{row.error ? "—" : row.active}</td>
                  <td className="col-outcomes">{row.error ? "—" : row.total}</td>
                  <td className="col-metrics">
                    {row.error ? (
                      "—"
                    ) : (
                      <span className={passRatioClass(row.passRatio)}>
                        {row.passed + row.failed > 0 ? formatPercent(row.passRatio) : "N/A"}
                      </span>
                    )}
                  </td>
                  <td className="col-metrics">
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
