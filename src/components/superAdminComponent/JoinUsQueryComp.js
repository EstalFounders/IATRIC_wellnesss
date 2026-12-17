// JoinUsQueryComp.js - the super-admin "Join us applications" page
// (pages/superAdmin/joinUs.js).
//
// Every submission of the public /join-us form lands in the `joinus` collection
// via POST /api/joinUsQuery (src/models/joinus.js -> name, mobile_number,
// applying_for, message + timestamps). This page reads that same endpoint with
// its existing GET handler and shows every detail, built on the panel's own
// design system (the same hero, filter tiles, card, table and pagination
// vocabulary as CustomerQueryComp / ConsultationBooked / ServiceOffered).
//
// Read-only on purpose: every button here either changes what is on screen or
// opens a real call / WhatsApp link. The tile/date filters live here because
// they feed the hero numbers; the actual search, paging and row rendering live
// in ./JoinUsQuery/JoinUsQueryTable.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Modal } from "react-bootstrap";
import {
  MdChat,
  MdClose,
  MdContentCopy,
  MdPhone,
  MdRefresh,
  MdWorkOutline,
} from "react-icons/md";
import { api } from "../../constant";
import JoinUsQueryTable from "./JoinUsQuery/JoinUsQueryTable";
import {
  PROVIDER_TYPES,
  dayKey,
  formatDateTime,
  formatDayKey,
  isRecent,
  phoneOf,
  providerOf,
  toText,
} from "./JoinUsQuery/joinUsQueryUtils";
import styles from "./css/JoinUsQueryComp.module.css";

// The filter tiles double as the hero's summary numbers, so both read from this
// one list: Total, Last 7 days, then one tile per provider type.
const RECENT_KEY = "recent";
const PROVIDER_FILTER_PREFIX = "type:";
const providerFilterKey = (label) => `${PROVIDER_FILTER_PREFIX}${label}`;

const FILTERS = [
  {
    key: "total",
    label: "Total",
    hint: "Every application",
  },
  {
    key: RECENT_KEY,
    label: "Last 7 days",
    hint: "Received this week",
    empty: "No application came in over the last 7 days.",
  },
  ...PROVIDER_TYPES.map((label) => ({
    key: providerFilterKey(label),
    label,
    hint: `Applying as ${label}`,
    empty: `No ${label} applications yet.`,
  })),
];

// One predicate drives both the tile counts and the visible rows, so a tile
// number always matches the list it opens.
const matchesFilter = (item, filterKey) => {
  if (filterKey === "total") return true;
  if (filterKey === RECENT_KEY) return isRecent(item.createdAt);
  if (filterKey.startsWith(PROVIDER_FILTER_PREFIX)) {
    return providerOf(item) === filterKey.slice(PROVIDER_FILTER_PREFIX.length);
  }
  return true;
};

const JoinUsQueryComp = () => {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeFilter, setActiveFilter] = useState("total");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selected, setSelected] = useState(null);
  const [copied, setCopied] = useState(false);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(api.joinUsQuery);
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }
      const payload = await response.json();
      // The route returns a bare array today, but tolerate a { data } envelope
      // so a future change cannot silently blank the table.
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload && payload.data)
        ? payload.data
        : [];
      // The API returns insertion order, so sort newest-first here: the newest
      // application then tops the table and the hero can name it as "latest".
      const sorted = [...list].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      setApplications(sorted);
    } catch (error) {
      console.error("Error fetching join us applications:", error);
      setApplications([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  // --- Date range filter (on createdAt). An empty From/To means "no bound". ---
  const rangedApplications = useMemo(() => {
    if (!fromDate && !toDate) return applications;
    return applications.filter((item) => {
      const key = dayKey(item.createdAt);
      if (!key) return false;
      if (fromDate && key < fromDate) return false;
      if (toDate && key > toDate) return false;
      return true;
    });
  }, [applications, fromDate, toDate]);

  // Tile numbers, computed off the date-ranged set so they read as "of what is
  // in the date range".
  const counts = useMemo(() => {
    const next = {};
    FILTERS.forEach((filter) => {
      next[filter.key] = rangedApplications.filter((item) =>
        matchesFilter(item, filter.key)
      ).length;
    });
    return next;
  }, [rangedApplications]);

  const visibleApplications = useMemo(
    () =>
      rangedApplications.filter((item) => matchesFilter(item, activeFilter)),
    [rangedApplications, activeFilter]
  );

  const activeMeta =
    FILTERS.find((filter) => filter.key === activeFilter) || FILTERS[0];

  const dateSummary = useMemo(() => {
    if (!fromDate && !toDate) return "";
    if (fromDate && toDate) {
      return `${formatDayKey(fromDate)} – ${formatDayKey(toDate)}`;
    }
    if (fromDate) return `from ${formatDayKey(fromDate)}`;
    return `up to ${formatDayKey(toDate)}`;
  }, [fromDate, toDate]);

  const setTodayRange = () => {
    const today = dayKey(new Date());
    setFromDate(today);
    setToDate(today);
  };

  const clearRange = () => {
    setFromDate("");
    setToDate("");
  };

  const openDetails = (item) => {
    setCopied(false);
    setSelected(item);
  };

  const closeDetails = () => setSelected(null);

  const copyMessage = async () => {
    const text = toText(selected && selected.message);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch (error) {
      console.error("Could not copy to clipboard:", error);
    }
  };

  const selectedPhone = selected ? phoneOf(selected) : null;

  const heroSubtitle =
    applications.length === 0
      ? "Applications submitted through the website Join Us form."
      : `${applications.length} ${
          applications.length === 1 ? "application" : "applications"
        } received · latest ${formatDateTime(applications[0].createdAt)}`;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.heroIcon} aria-hidden="true">
          <MdWorkOutline />
        </span>
        <div className={styles.heroInfo}>
          <p className={styles.heroEyebrow}>
            Super admin · Join us applications
          </p>
          <h1 className={styles.heroTitle}>Join Us Applications</h1>
          <p className={styles.heroSubtitle}>{heroSubtitle}</p>
        </div>
        <div className={styles.heroActions}>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={loadApplications}
            disabled={loading}
          >
            <MdRefresh aria-hidden="true" />
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {failed ? (
        <div className={styles.errorBox} role="alert">
          <span>Could not load join us applications. Please try again.</span>
          <button
            type="button"
            className={styles.retry}
            onClick={loadApplications}
            disabled={loading}
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className={styles.tileGrid}>
        {FILTERS.map((filter) => {
          const isActive = filter.key === activeFilter;
          return (
            <button
              key={filter.key}
              type="button"
              className={`${styles.tile}${isActive ? ` ${styles.tileActive}` : ""}`}
              aria-pressed={isActive}
              onClick={() => setActiveFilter(filter.key)}
            >
              <span className={styles.tileLabel}>{filter.label}</span>
              <span className={styles.tileValue}>{counts[filter.key] ?? 0}</span>
              <span className={styles.tileHint}>{filter.hint}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.dateBar}>
        <span className={styles.dateBarLabel}>Received between</span>
        <label className={styles.dateField}>
          <span className={styles.dateFieldLabel}>From</span>
          <input
            type="date"
            className={styles.dateInput}
            value={fromDate}
            max={toDate || undefined}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </label>
        <label className={styles.dateField}>
          <span className={styles.dateFieldLabel}>To</span>
          <input
            type="date"
            className={styles.dateInput}
            value={toDate}
            min={fromDate || undefined}
            onChange={(event) => setToDate(event.target.value)}
          />
        </label>
        <button type="button" className={styles.ghostBtn} onClick={setTodayRange}>
          Today
        </button>
        <button
          type="button"
          className={styles.ghostBtn}
          onClick={clearRange}
          disabled={!fromDate && !toDate}
        >
          All dates
        </button>
        {dateSummary ? (
          <span className={styles.dateNote}>Showing {dateSummary}</span>
        ) : null}
      </div>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>{activeMeta.label}</h2>
          <span className={styles.cardCount}>
            {visibleApplications.length} shown
          </span>
        </div>

        <JoinUsQueryTable
          applications={visibleApplications}
          loading={loading}
          emptyMessage={
            activeFilter === "total"
              ? "No join us applications yet."
              : activeMeta.empty || "No applications in this view."
          }
          onView={openDetails}
        />
      </section>

      <Modal
        show={Boolean(selected)}
        onHide={closeDetails}
        centered
        className={styles.modal}
        aria-labelledby="joinUsDetailsTitle"
      >
        {selected ? (
          <>
            <Modal.Header className={styles.modalHeader}>
              <Modal.Title
                id="joinUsDetailsTitle"
                className={styles.modalTitle}
              >
                {toText(selected.name) || "Join us application"}
              </Modal.Title>
              <button
                type="button"
                className={styles.modalClose}
                onClick={closeDetails}
                aria-label="Close"
              >
                <MdClose aria-hidden="true" />
              </button>
            </Modal.Header>
            <Modal.Body className={styles.modalBody}>
              <dl className={styles.modalFields}>
                <div className={styles.modalField}>
                  <dt>Received</dt>
                  <dd>{formatDateTime(selected.createdAt)}</dd>
                </div>
                <div className={styles.modalField}>
                  <dt>Phone</dt>
                  <dd>
                    {selectedPhone && selectedPhone.value ? (
                      <a
                        className={styles.contactLink}
                        href={selectedPhone.href}
                      >
                        {selectedPhone.value}
                      </a>
                    ) : (
                      <span className={styles.muted}>Not provided</span>
                    )}
                  </dd>
                </div>
                <div className={styles.modalField}>
                  <dt>Applying for</dt>
                  <dd>
                    {providerOf(selected) || (
                      <span className={styles.muted}>Not provided</span>
                    )}
                  </dd>
                </div>
                <div className={styles.modalField}>
                  <dt>Application ID</dt>
                  <dd className={styles.modalId}>#{String(selected._id)}</dd>
                </div>
              </dl>

              <div className={styles.messageBlock}>
                <div className={styles.messageBlockHead}>
                  <span>Message</span>
                  <button
                    type="button"
                    className={styles.ghostBtn}
                    onClick={copyMessage}
                    disabled={!toText(selected.message)}
                  >
                    <MdContentCopy aria-hidden="true" />
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className={styles.messageFull}>
                  {toText(selected.message) || "No message was provided."}
                </p>
              </div>
            </Modal.Body>
            <Modal.Footer className={styles.modalFooter}>
              {selectedPhone && selectedPhone.href ? (
                <a className={styles.primaryBtn} href={selectedPhone.href}>
                  <MdPhone aria-hidden="true" />
                  Call
                </a>
              ) : null}
              {selectedPhone && selectedPhone.waHref ? (
                <a
                  className={styles.primaryBtn}
                  href={selectedPhone.waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MdChat aria-hidden="true" />
                  WhatsApp
                </a>
              ) : null}
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={closeDetails}
              >
                Close
              </button>
            </Modal.Footer>
          </>
        ) : null}
      </Modal>
    </div>
  );
};

export default JoinUsQueryComp;

