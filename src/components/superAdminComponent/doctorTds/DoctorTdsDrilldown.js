// DoctorTdsDrilldown.js - the per-consultation slide-over of one doctor row.
//
// Rows come from GET /api/superAdmin/doctorTds?fy=…&month=…&doctorId=<id>, i.e.
// the same summariseDoctor/doctorDrilldown walk the table used, so the footer
// totals can never disagree with the parent row.
//
// Each consultation prints: date, appointment id, patient mobile masked to the
// last four digits, collected amount, share %, derived doctor fee, cumulative
// fee and the TDS deducted at that step.
import React, { useCallback, useEffect, useRef, useState } from "react";
import styles from "../css/DoctorTds.module.css";
import { money, dateLabel, shortId } from "./format";

const TDS_API = "/api/superAdmin/doctorTds";

const DoctorTdsDrilldown = ({ doctorId, fy, month, onClose }) => {
  const [state, setState] = useState({ status: "loading", data: null, error: "" });
  const closeRef = useRef(null);

  const load = useCallback(async () => {
    if (!doctorId) return;
    setState({ status: "loading", data: null, error: "" });

    const query = new URLSearchParams({ fy, doctorId });
    if (month) query.set("month", String(month));

    try {
      const response = await fetch(`${TDS_API}?${query.toString()}`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || `Could not load the consultations (${response.status})`);
      }
      setState({ status: "ready", data, error: "" });
    } catch (error) {
      setState({ status: "error", data: null, error: error.message || "Could not load the consultations" });
    }
  }, [doctorId, fy, month]);

  useEffect(() => {
    load();
  }, [load]);

  // Focus the close button when the panel opens and close on Escape, so the
  // drawer is usable from the keyboard without a focus trap library.
  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const doctor = state.data?.doctor;
  const entries = state.data?.entries || [];
  const period = state.data?.period;

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        // A click on the backdrop (not inside the drawer) closes the panel.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tds-drawer-title"
      >
        <div className={styles.drawerHead}>
          <div>
            <h2 className={styles.drawerTitle} id="tds-drawer-title">
              {doctor?.name || "Doctor earnings"}
            </h2>
            <p className={styles.drawerSub}>
              {period ? `${period.label} · ` : ""}
              Section {state.data?.section || "393(1)"} ·{" "}
              {state.data?.rate ?? 10}% above ₹
              {Number(state.data?.threshold ?? 50000).toLocaleString("en-IN")}
              {doctor?.panOnFile === false ? " · PAN missing: TDS not computed" : ""}
            </p>
          </div>
          <button
            type="button"
            className={styles.drawerClose}
            aria-label="Close the drill-down"
            onClick={onClose}
            ref={closeRef}
          >
            ×
          </button>
        </div>

        <div className={styles.drawerBody}>
          {state.status === "loading" ? (
            <div className={styles.stateBox} role="status">
              Loading consultations…
            </div>
          ) : state.status === "error" ? (
            <div className={`${styles.stateBox} ${styles.stateError}`} role="alert">
              <p>{state.error}</p>
              <button type="button" className={styles.primary} onClick={load}>
                Try again
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className={styles.stateBox} role="status">
              No paid consultation in this period.
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.caption}>
                  {entries.length} paid consultation{entries.length === 1 ? "" : "s"} up to the
                  end of the period
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Appointment</th>
                    <th scope="col">Patient</th>
                    <th scope="col" className={styles.num}>
                      Collected
                    </th>
                    <th scope="col" className={styles.num}>
                      Share
                    </th>
                    <th scope="col" className={styles.num}>
                      Doctor fee
                    </th>
                    <th scope="col" className={styles.num}>
                      Cumulative fee
                    </th>
                    <th scope="col" className={styles.num}>
                      TDS at this step
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry._id || entry.appointmentId} className={styles.row}>
                      <td>{dateLabel(entry.paidAt)}</td>
                      <td title={entry.appointmentId}>
                        <code>{shortId(entry.appointmentId)}</code>
                      </td>
                      <td>{entry.patientMobile || "—"}</td>
                      <td className={styles.num}>{money(entry.collected)}</td>
                      <td className={styles.num}>
                        {entry.doctorShare === null ? "—" : `${entry.doctorShare}%`}
                      </td>
                      <td className={styles.num}>{money(entry.fee)}</td>
                      <td className={styles.num}>{money(entry.cumulativeFee)}</td>
                      <td className={styles.num}>
                        {entry.tdsDeducted ? money(entry.tdsDeducted) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {doctor ? (
          <div className={styles.drawerFoot}>
            <div className={styles.footGrid}>
              <div>
                <span className={styles.footLabel}>Total fees</span>
                <span className={styles.footValue}>{money(doctor.totalFee)}</span>
              </div>
              <div>
                <span className={styles.footLabel}>Collected</span>
                <span className={styles.footValue}>{money(doctor.collectedFee)}</span>
              </div>
              <div>
                <span className={styles.footLabel}>TDS liability</span>
                <span className={styles.footValue}>{money(doctor.totalLiability)}</span>
              </div>
              <div>
                <span className={styles.footLabel}>Already deducted</span>
                <span className={styles.footValue}>{money(doctor.alreadyDeducted)}</span>
              </div>
              <div>
                <span className={styles.footLabel}>Balance payable</span>
                <span className={styles.footValue}>{money(doctor.balancePayable)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
};

export default DoctorTdsDrilldown;
