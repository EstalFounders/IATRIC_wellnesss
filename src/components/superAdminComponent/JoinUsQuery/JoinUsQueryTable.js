// JoinUsQueryTable.js - the applications table of the super-admin "Join us
// applications" page.
//
// Same structure as CustomerQuery/CustomerQueryTable.js: a real <table> plus
// its own search box and a collapsing pagination bar. The page above owns the
// data and the tile/date filters; this component only searches, pages and
// paints the rows.
//
// A <colgroup> pins every column width and `overflow-wrap: anywhere` on the
// cells (set in the CSS module) keeps each column's minimum width at a single
// character, so no value can widen the table past its card.
import React, { useEffect, useMemo, useState } from "react";
import {
  formatDateTime,
  getInitials,
  phoneOf,
  providerKeyOf,
  providerOf,
  searchText,
  toText,
} from "./joinUsQueryUtils";
import styles from "../css/JoinUsQueryComp.module.css";

const ITEMS_PER_PAGE = 10;

// Column widths (px). Their sum is the table's min-width in the CSS module.
const COLUMNS = [
  { key: "applicant", label: "Applicant", width: 220 },
  { key: "phone", label: "Phone", width: 170 },
  { key: "applyingFor", label: "Applying for", width: 140 },
  { key: "received", label: "Received", width: 140 },
  { key: "message", label: "Message", width: 290 },
  { key: "actions", label: "Actions", width: 100 },
];

// Provider key (from providerKeyOf) -> chip colour class.
const PROVIDER_CHIPS = {
  doctor: styles.chipDoctor,
  lab: styles.chipLab,
  pharmacy: styles.chipPharmacy,
  helpdesk: styles.chipHelpdesk,
};

// Every page as a button stops being readable past a handful of pages, so the
// middle is collapsed to a window: 1 … 5 6 [7] 8 9 … 42. The "gap-" string is
// both the "…between these two numbers" marker and the React key for it.
const WINDOW = 1;
const MAX_PLAIN_PAGES = 7;
const GAP_PREFIX = "gap-";

const buildPages = (currentPage, totalPages) => {
  if (totalPages <= MAX_PLAIN_PAGES) {
    return [...Array(totalPages).keys()].map((index) => index + 1);
  }

  const wanted = new Set([1, totalPages]);
  for (let page = currentPage - WINDOW; page <= currentPage + WINDOW; page += 1) {
    if (page > 1 && page < totalPages) wanted.add(page);
  }

  const sorted = [...wanted].sort((a, b) => a - b);
  return sorted.flatMap((page, index) =>
    index > 0 && page - sorted[index - 1] > 1
      ? [`${GAP_PREFIX}${page}`, page]
      : [page]
  );
};

const JoinUsQueryTable = ({
  applications = [],
  loading = false,
  emptyMessage = "No applications in this view.",
  onView,
}) => {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return applications;
    return applications.filter((item) => searchText(item).includes(needle));
  }, [applications, search]);

  // A filter or a new search can leave the current page past the end of the
  // list, so every change starts again on page 1.
  useEffect(() => {
    setPage(1);
  }, [search, applications]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * ITEMS_PER_PAGE;
  const visible = filtered.slice(start, start + ITEMS_PER_PAGE);
  const pages = buildPages(safePage, totalPages);

  return (
    <div>
      <div className={styles.searchRow}>
        <label className={styles.searchLabel} htmlFor="joinUsSearch">
          Search
        </label>
        <input
          id="joinUsSearch"
          type="search"
          className={styles.searchInput}
          placeholder="Name, phone, applying for or message"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <span className={styles.countNote}>
          {filtered.length} result{filtered.length === 1 ? "" : "s"}
          {search.trim() ? ` for “${search.trim()}”` : ""}
        </span>
      </div>

      {loading ? (
        <p className={styles.state}>Loading applications…</p>
      ) : filtered.length === 0 ? (
        <p className={styles.state}>
          {search.trim() ? "No application matches that search." : emptyMessage}
        </p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <colgroup>
              {COLUMNS.map((column) => (
                <col key={column.key} style={{ width: column.width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column.key} className={styles.th} scope="col">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const phone = phoneOf(item);
                const provider = providerOf(item);
                const chipClass = PROVIDER_CHIPS[providerKeyOf(item)];
                const message = toText(item.message);
                return (
                  <tr key={item._id}>
                    <td className={`${styles.td} ${styles.customerCol}`}>
                      <div className={styles.customer}>
                        <span className={styles.avatar} aria-hidden="true">
                          {getInitials(item.name)}
                        </span>
                        <span className={styles.customerInfo}>
                          <span className={styles.customerName}>
                            {toText(item.name) || "Unknown"}
                          </span>
                          <span className={styles.idLine}>
                            #{String(item._id).slice(-8)}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className={styles.td}>
                      {phone.value ? (
                        <span className={styles.contact}>
                          <a className={styles.contactLink} href={phone.href}>
                            {phone.value}
                          </a>
                          <span
                            className={`${styles.chip} ${styles.chipPhone}`}
                          >
                            Phone
                          </span>
                        </span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td className={styles.td}>
                      {provider ? (
                        <span className={`${styles.chip} ${chipClass}`}>
                          {provider}
                        </span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td className={styles.td}>
                      <span className={styles.date}>
                        {formatDateTime(item.createdAt)}
                      </span>
                    </td>
                    <td className={`${styles.td} ${styles.messageCol}`}>
                      {message ? (
                        <span className={styles.messageText}>{message}</span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td className={`${styles.td} ${styles.actionsCell}`}>
                      <button
                        type="button"
                        className={styles.rowBtn}
                        onClick={() => onView(item)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 ? (
        <nav className={styles.pagination} aria-label="Pagination">
          <button
            type="button"
            className={styles.pageBtn}
            disabled={safePage === 1}
            onClick={() => setPage(Math.max(1, safePage - 1))}
          >
            ‹ Prev
          </button>

          {pages.map((entry) =>
            typeof entry === "string" ? (
              <span key={entry} className={styles.pageGap} aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                className={`${styles.pageBtn}${
                  entry === safePage ? ` ${styles.pageBtnActive}` : ""
                }`}
                aria-current={entry === safePage ? "page" : undefined}
                onClick={() => setPage(entry)}
              >
                {entry}
              </button>
            )
          )}

          <button
            type="button"
            className={styles.pageBtn}
            disabled={safePage === totalPages}
            onClick={() => setPage(Math.min(totalPages, safePage + 1))}
          >
            Next ›
          </button>

          <span className={styles.pageInfo}>
            Page {safePage} of {totalPages}
          </span>
        </nav>
      ) : null}
    </div>
  );
};

export default JoinUsQueryTable;

