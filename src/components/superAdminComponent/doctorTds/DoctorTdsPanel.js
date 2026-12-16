// DoctorTdsPanel.js - the super-admin /superAdmin/doctorTds page.
//
// Section 393(1) TDS on panel doctors' consultation fees: one row per doctor
// with what they earned, the TDS liability for the financial year, what was
// already deducted and what is payable for the selected period.
//
// Data: GET /api/superAdmin/doctorTds?fy=<fy>[&month=<1-12>] loads the whole
// report in one round trip (the page never computes money itself). The
// drill-down is a second request for one doctor only.
//
// Period: FY + month, defaulting to the current calendar month - the Service
// Provider Agreement settles the previous cycle on or before the 15th, so a
// single month is what "balance payable" means. "Whole FY" is still available
// and then reports the whole year's liability with nothing outstanding.
//
// CSV is generated from the loaded payload (src/lib/tds/doctorTds.js#toCsv), so
// the file can never disagree with the table.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import styles from "../css/DoctorTds.module.css";
import DoctorTdsRow from "./DoctorTdsRow";
import DoctorTdsDrilldown from "./DoctorTdsDrilldown";
import { money } from "./format";
import {
  TDS_WHOLE_FY,
  TDS_MONTH_LABELS,
  TDS_SECTION,
  financialYearMonths,
} from "../../../constants/tds";
import {
  financialYearOf,
  financialYearOptions,
  toCsv,
} from "../../../lib/tds/doctorTds";

const TDS_API = "/api/superAdmin/doctorTds";

const currentMonth = () => {
  const now = new Date();
  // The picker only offers months inside an FY; a January report belongs to the
  // FY that started the previous April, which financialYearOf() already answers.
  return now.getMonth() + 1;
};

const downloadCsv = (text, filename) => {
  // The BOM makes Excel read the ₹ sign as UTF-8 instead of mojibake.
  const blob = new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const DoctorTdsPanel = () => {
  const [fy, setFy] = useState(() => financialYearOf(new Date()));
  const [month, setMonth] = useState(currentMonth);
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null); // { tone: "ok" | "error", text }
  const [search, setSearch] = useState("");
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const [openDoctorId, setOpenDoctorId] = useState("");

  const load = useCallback(
    async (options = {}) => {
      const { nextFy = fy, nextMonth = month, keepOnError = false } = options;
      setLoading(true);
      if (!keepOnError) setError("");

      const query = new URLSearchParams({ fy: nextFy });
      if (nextMonth) query.set("month", String(nextMonth));

      try {
        const response = await fetch(`${TDS_API}?${query.toString()}`, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.error || `Could not load the TDS report (${response.status})`);
        }
        setPayload(data);
        setError("");
      } catch (err) {
        console.error("Error loading the TDS report:", err);
        if (!keepOnError) {
          setPayload(null);
          setError(err.message || "Could not load the TDS report");
        }
      } finally {
        setLoading(false);
      }
    },
    [fy, month]
  );

  useEffect(() => {
    load();
  }, [load]);

  const doctors = useMemo(
    () => (Array.isArray(payload?.doctors) ? payload.doctors : []),
    [payload]
  );

  const fyOptions = useMemo(() => {
    const server = Array.isArray(payload?.fyOptions) ? payload.fyOptions : [];
    const local = financialYearOptions({ count: 4 });
    return [...new Set([fy, ...server, ...local])].sort().reverse();
  }, [payload, fy]);

  const monthOptions = useMemo(() => financialYearMonths(), []);
  const totals = payload?.totals || null;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return doctors.filter((row) => {
      if (onlyIncomplete && row.status !== "INCOMPLETE") return false;
      if (!needle) return true;
      return (
        String(row.name || "").toLowerCase().includes(needle) ||
        String(row.doctorId || "").toLowerCase().includes(needle)
      );
    });
  }, [doctors, search, onlyIncomplete]);

  const periodLabel = payload?.period?.label || "";

  const handleFy = (value) => {
    setFy(value);
    setOpenDoctorId("");
  };

  const handleMonth = (value) => {
    setMonth(value === TDS_WHOLE_FY ? null : Number(value));
    setOpenDoctorId("");
  };

  const handleExport = () => {
    if (!filtered.length) {
      setNotice({ tone: "error", text: "There is nothing to export for the current filters." });
      return;
    }

    // Export exactly what is on screen (filters included), with a filename that
    // states the period, so two downloads never overwrite each other.
    const suffix = month ? `-${TDS_MONTH_LABELS[month - 1].toLowerCase()}` : "-whole-fy";
    downloadCsv(toCsv(filtered), `doctor-tds-${fy}${suffix}.csv`);
    setNotice({
      tone: "ok",
      text: `Exported ${filtered.length} doctor${filtered.length === 1 ? "" : "s"} as CSV.`,
    });
  };

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <h1 className={styles.title}>Doctor earnings &amp; TDS</h1>
          <p className={styles.subtitle}>
            Consultation fees credited to each doctor, and the tax deducted at
            source on them. TDS is derived from the year&apos;s paid
            consultations - nothing is stored - so a corrected or refunded
            appointment is reflected the next time the report loads.
          </p>
          <span className={styles.ruleChip}>
            Section {payload?.section || TDS_SECTION} ·{" "}
            {payload?.rate ?? 10}% of cumulative fees above ₹
            {Number(payload?.threshold ?? 50000).toLocaleString("en-IN")} per FY
          </span>
        </div>
        <div className={styles.headActions}>
          <button
            type="button"
            className={styles.ghost}
            onClick={() => load()}
            disabled={loading}
          >
            {loading ? "Loading…" : "↻ Refresh"}
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={handleExport}
            disabled={loading || !filtered.length}
          >
            Export CSV
          </button>
        </div>
      </header>

      {notice ? (
        <div
          className={`${styles.notice} ${
            notice.tone === "error" ? styles.noticeError : styles.noticeOk
          }`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className={styles.noticeClose}
            aria-label="Dismiss"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      ) : null}

      {error ? (
        <div className={`${styles.stateBox} ${styles.stateError}`} role="alert">
          <p>{error}</p>
          <button type="button" className={styles.primary} onClick={() => load()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <section className={styles.totals} aria-label="Report totals">
            <div className={styles.totalCard}>
              <span className={styles.totalLabel}>Total doctor fees</span>
              <span className={styles.totalValue}>{money(totals?.totalFee ?? 0)}</span>
              <span className={styles.totalHint}>
                {periodLabel ? `${periodLabel} · ` : ""}
                {totals?.doctors ?? 0} doctor{totals?.doctors === 1 ? "" : "s"}
                {totals?.collectedFee
                  ? ` · ${money(totals.collectedFee)} collected`
                  : ""}
              </span>
            </div>
            <div className={styles.totalCard}>
              <span className={styles.totalLabel}>Total TDS liability</span>
              <span className={styles.totalValue}>{money(totals?.totalLiability ?? 0)}</span>
              <span className={styles.totalHint}>10% of the year&apos;s cumulative fees</span>
            </div>
            <div className={styles.totalCard}>
              <span className={styles.totalLabel}>TDS already deducted</span>
              <span className={styles.totalValue}>{money(totals?.alreadyDeducted ?? 0)}</span>
              <span className={styles.totalHint}>Consultations before this period</span>
            </div>
            <div className={`${styles.totalCard} ${styles.totalCardAccent}`}>
              <span className={styles.totalLabel}>Balance payable</span>
              <span className={`${styles.totalValue} ${styles.totalAccent}`}>
                {money(totals?.balancePayable ?? 0)}
              </span>
              <span className={styles.totalHint}>
                {totals?.incompleteDoctors
                  ? `${totals.incompleteDoctors} doctor${
                      totals.incompleteDoctors === 1 ? "" : "s"
                    } incomplete`
                  : "All doctors computable"}
              </span>
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.toolbar}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Financial year</span>
                <select
                  className={styles.select}
                  value={fy}
                  onChange={(event) => handleFy(event.target.value)}
                >
                  {fyOptions.map((option) => (
                    <option key={option} value={option}>
                      FY {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Period</span>
                <select
                  className={styles.select}
                  value={month === null ? TDS_WHOLE_FY : String(month)}
                  onChange={(event) => handleMonth(event.target.value)}
                >
                  <option value={TDS_WHOLE_FY}>Whole FY</option>
                  {monthOptions.map((value) => (
                    <option key={value} value={String(value)}>
                      {TDS_MONTH_LABELS[value - 1]}
                    </option>
                  ))}
                </select>
              </label>

              <label className={`${styles.field} ${styles.searchField}`}>
                <span className={styles.fieldLabel}>Search</span>
                <input
                  className={styles.search}
                  type="search"
                  placeholder="Doctor name"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>

              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={onlyIncomplete}
                  onChange={(event) => setOnlyIncomplete(event.target.checked)}
                />
                <span>Only incomplete</span>
              </label>

              <span className={styles.spacer} />
              <span className={styles.count} aria-live="polite">
                {filtered.length} of {doctors.length} doctors
              </span>
            </div>

            {loading && !doctors.length ? (
              <div className={styles.stateBox} role="status">
                Loading the TDS report…
              </div>
            ) : filtered.length === 0 ? (
              <div className={styles.stateBox} role="status">
                {doctors.length === 0
                  ? "No doctors found."
                  : "No doctor matches the current filters."}
              </div>
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <caption className={styles.caption}>
                      Doctor earnings and derived TDS for the selected period
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className={styles.stickyCol}>
                          Doctor
                        </th>
                        <th scope="col" className={styles.num}>
                          Consultations
                        </th>
                        <th scope="col" className={styles.num}>
                          Total Fees
                        </th>
                        <th scope="col" className={styles.num}>
                          Cumulative Fees
                        </th>
                        <th scope="col">Threshold Status</th>
                        <th scope="col" className={styles.num}>
                          Total TDS Liability
                        </th>
                        <th scope="col" className={styles.num}>
                          TDS Already Deducted
                        </th>
                        <th scope="col" className={styles.num}>
                          Balance TDS Payable
                        </th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((row) => (
                        <DoctorTdsRow
                          key={row.doctorId}
                          row={row}
                          onOpen={
                            row.consultations > 0
                              ? (selected) => setOpenDoctorId(selected.doctorId)
                              : null
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={styles.count} style={{ marginTop: 10 }}>
                  Derived as of {periodLabel || "the selected period"}. Click a
                  doctor with consultations to see the per-consultation workings.
                </p>
              </>
            )}
          </section>
        </>
      )}

      {openDoctorId ? (
        <DoctorTdsDrilldown
          doctorId={openDoctorId}
          fy={fy}
          month={month}
          onClose={() => setOpenDoctorId("")}
        />
      ) : null}
    </div>
  );
};

export default DoctorTdsPanel;
