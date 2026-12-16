// DoctorTdsRow.js - one doctor row of the /superAdmin/doctorTds table.
//
// The nine report columns of the plan:
//   Doctor (+ PAN status) | Consultations | Total Fees | Cumulative Fees |
//   Threshold Status | Total TDS Liability | TDS Already Deducted |
//   Balance TDS Payable | Status
//
// An incomplete doctor (no PAN, no usable share, payment without a date) still
// shows the consultation count and the fee, but every TDS cell is "—" and the
// status pill carries the reason - TDS is never estimated for them.
import React from "react";
import styles from "../css/DoctorTds.module.css";
import { money } from "./format";

const thresholdPill = (row) => {
  if (row.status !== "OK") return null;
  if (row.thresholdStatus === "CROSSED") {
    return <span className={`${styles.pill} ${styles.pillCrossed}`}>Crossed</span>;
  }
  return <span className={`${styles.pill} ${styles.pillBelow}`}>Below ₹50,000</span>;
};

const DoctorTdsRow = ({ row, onOpen }) => {
  const incomplete = row.status !== "OK";
  const rowClass = [
    styles.row,
    onOpen ? styles.rowClickable : "",
    incomplete ? styles.rowMuted : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <tr className={rowClass}>
      <th scope="row" className={styles.stickyCol}>
        {onOpen ? (
          <button
            type="button"
            className={styles.doctorBtn}
            onClick={() => onOpen(row)}
            title={`Open the consultation drill-down for ${row.name || "this doctor"}`}
          >
            <span className={styles.doctorName}>{row.name || "Unnamed doctor"}</span>
            <span className={styles.doctorMeta}>
              {row.doctorShare === null
                ? "Share not set"
                : `${row.doctorShare}% share`}
              {row.isActive === false ? " · Inactive" : ""}
            </span>
          </button>
        ) : (
          <>
            <span className={styles.doctorName}>{row.name || "Unnamed doctor"}</span>
            <span className={styles.doctorMeta}>
              {row.doctorShare === null
                ? "Share not set"
                : `${row.doctorShare}% share`}
            </span>
          </>
        )}
        <span
          className={`${styles.panChip} ${row.panOnFile ? "" : styles.panMissing}`}
          title={
            row.panOnFile
              ? "A PAN is on file in the doctor's banking details"
              : "No PAN on file - TDS cannot be computed for this doctor"
          }
        >
          {row.panOnFile ? "PAN on file" : "PAN missing"}
        </span>
        {incomplete && row.incompleteReason ? (
          <span className={styles.reason}>{row.incompleteReason}</span>
        ) : null}
      </th>

      <td className={styles.num}>{row.consultations}</td>
      <td
        className={styles.num}
        title={
          row.totalFee === null
            ? `${money(row.collectedFee)} collected; set a doctor share to derive the fee`
            : undefined
        }
      >
        {row.totalFee === null && row.collectedFee ? (
          <>
            {money(row.collectedFee)}
            <span className={styles.cellTag}>Collected</span>
          </>
        ) : (
          money(row.totalFee)
        )}
      </td>
      <td className={styles.num}>{money(row.cumulativeFee)}</td>
      <td>{incomplete ? <span className={styles.muted}>—</span> : thresholdPill(row)}</td>
      <td className={styles.num}>{money(row.totalLiability)}</td>
      <td className={styles.num}>{money(row.alreadyDeducted)}</td>
      <td className={styles.num}>{money(row.balancePayable)}</td>
      <td>
        {incomplete ? (
          <span
            className={`${styles.pill} ${styles.pillWarn}`}
            title={row.incompleteReason || "TDS cannot be computed yet"}
          >
            Incomplete
          </span>
        ) : (
          <span className={`${styles.pill} ${styles.pillOk}`}>OK</span>
        )}
      </td>
    </tr>
  );
};

export default DoctorTdsRow;
