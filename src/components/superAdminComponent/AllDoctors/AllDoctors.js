// AllDoctors.js - the super-admin "All doctors" page
// (pages/superAdmin/allDoctors.js).
//
// The home page's RecentDoctors table only shows the eight most recently
// joined doctors; this page is the full roster behind its "View all doctors"
// link. It reuses everything the home table already uses - useDoctors()
// (GET /api/addDoctor, redux-cached), the DocItemCards row (Edit, Agreement,
// Delete) and the ConfirmModal - so the two screens can never drift apart.
// Every style lives in css/AllDoctors.module.css.
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useSelector } from "react-redux";
import { FaPlus, FaSync, FaUserMd } from "react-icons/fa";
import { api, roles } from "../../../constant";
import { useDoctors } from "../../../customUtils/useDoctors";
import { doctorDisplayName } from "../../../utils/doctorName";
import ConfirmModal from "../model/ConfirmModel";
import PanelPagination from "../ConsultationBooked/PanelPagination";
import ItemCard from "../RecentDoctors/DocItemCards";
import styles from "../css/AllDoctors.module.css";

// Ten rows per page - the roster grows with every doctor added, so the table
// pages instead of pushing the rest of the panel off the screen. Pagination is
// the shared panel bar (ConsultationBooked/PanelPagination), so it matches the
// other super-admin tables instead of the blue react-bootstrap helper.
const ITEMS_PER_PAGE = 10;

const toSearchText = (value) => (value || "").toString().trim().toLowerCase();

const AllDoctors = () => {
  const { doctors, isLoading, error, refetch } = useDoctors();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState(null);
  const userDetails = useSelector((state) => state.userDetails.userDetails);

  const canDelete =
    Array.isArray(userDetails?.role) &&
    userDetails.role.includes(roles.superAdmin);

  const filteredDoctors = useMemo(() => {
    const sorted = [...doctors].sort(
      (a, b) => new Date(b.joiningDate || 0) - new Date(a.joiningDate || 0)
    );
    const needle = toSearchText(query);
    if (!needle) return sorted;
    return sorted.filter((doctor) =>
      [
        doctorDisplayName(doctor.name),
        doctor.expertise,
        doctor.doctorRegistrationNo,
      ].some((field) => toSearchText(field).includes(needle))
    );
  }, [doctors, query]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredDoctors.length / ITEMS_PER_PAGE)
  );
  // A delete or a narrower search can leave the current page past the end of
  // the list; clamping keeps the slice and the pagination bar on the same page.
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * ITEMS_PER_PAGE;
  const visibleDoctors = filteredDoctors.slice(
    pageStart,
    pageStart + ITEMS_PER_PAGE
  );

  const handleQueryChange = (value) => {
    setQuery(value);
    setPage(1);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const response = await fetch(`${api.addDoctor}?id=${pendingDelete._id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      setResult({
        ok: true,
        message: `${doctorDisplayName(pendingDelete.name)} has been deleted.`,
      });
      setPendingDelete(null);
      await refetch();
    } catch (deleteError) {
      console.error("Error deleting doctor:", deleteError);
      setResult({
        ok: false,
        message: "Could not delete this doctor. Please try again.",
      });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <span className={styles.heroIcon} aria-hidden="true">
          <FaUserMd />
        </span>
        <div className={styles.heroInfo}>
          <p className={styles.heroEyebrow}>Super Admin · Doctors</p>
          <h1 className={styles.heroTitle}>All doctors</h1>
          <p className={styles.heroSubtitle}>
            The full roster of doctors on the website. Search by name, expertise
            or registration number, then edit a profile, open its agreement or
            remove the doctor.
          </p>
        </div>
        <div className={styles.heroActions}>
          <Link className={styles.primaryBtn} href="/superAdmin/addDoctor">
            <FaPlus /> Add doctor
          </Link>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => refetch()}
            disabled={isLoading}
          >
            <FaSync /> {isLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </section>

      {error ? (
        <div className={styles.errorBox} role="alert">
          <span>Could not load the doctors: {error}</span>
          <button
            type="button"
            className={styles.retry}
            onClick={() => refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className={styles.card}>
        <div className={styles.cardTitleRow}>
          <h2 className={styles.cardTitle}>
            <FaUserMd /> Doctors
          </h2>
          <span className={styles.countNote}>
            {filteredDoctors.length} of {doctors.length} doctors
          </span>
        </div>

        <div className={styles.searchRow}>
          <label className="sr-only" htmlFor="allDoctorsSearch">
            Search doctors
          </label>
          <input
            id="allDoctorsSearch"
            type="search"
            className={styles.searchInput}
            placeholder="Name, expertise or registration no."
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
          />
        </div>

        {result ? (
          <p
            className={`${styles.note} ${
              result.ok ? styles.noteOk : styles.noteErr
            }`}
            role="status"
          >
            {result.message}
          </p>
        ) : null}

        {isLoading ? (
          <p className={styles.loading}>Loading doctors...</p>
        ) : doctors.length === 0 ? (
          <p className={styles.empty}>No doctors have been added yet.</p>
        ) : filteredDoctors.length === 0 ? (
          <p className={styles.empty}>No doctor matches that search.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="sr-only">
                All doctors, most recently joined first
              </caption>
              <thead>
                <tr>
                  <th className={styles.th} scope="col">
                    Name
                  </th>
                  <th className={styles.th} scope="col">
                    Area of expertise
                  </th>
                  <th className={styles.th} scope="col">
                    Reg. no
                  </th>
                  <th className={styles.th} scope="col">
                    Work days
                  </th>
                  <th className={styles.th} scope="col">
                    Joined
                  </th>
                  <th className={styles.th} scope="col">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleDoctors.map((doctor) => (
                  <ItemCard
                    key={doctor._id}
                    doctor={doctor}
                    canDelete={canDelete}
                    busy={deleting}
                    onDeleteRequest={setPendingDelete}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PanelPagination
          currentPage={currentPage}
          totalItems={filteredDoctors.length}
          itemsPerPage={ITEMS_PER_PAGE}
          onPageChange={setPage}
        />
      </section>

      <ConfirmModal
        show={Boolean(pendingDelete)}
        title="Delete doctor"
        message={
          pendingDelete
            ? `Delete ${doctorDisplayName(pendingDelete.name)}? This cannot be undone.`
            : ""
        }
        confirmLabel={deleting ? "Deleting..." : "Delete"}
        busy={deleting}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};

export default AllDoctors;

