// AgreementSheet.js
// The printable Service Provider Onboarding Agreement - one renderer for the
// provider's contract page (pages/registerDoc/contract.js) and the super admin's
// view (pages/superAdmin/providerAgreement.js), so both always print the same
// document.
//
// Text comes from ./serviceProviderAgreement (verbatim transcription of the
// issued PDF); this file only lays it out. The provider's name, effective date,
// role, Schedule 1 rows and signature block are filled by
// `buildAgreementFields()`, and a blank signature line means "not signed yet".
//
// (`ServiceProviderAgreement.js` would collide with the data module of that
// name on a case-insensitive filesystem - macOS - hence AgreementSheet.js.)
//
// The sheet is A4-proportioned on screen and prints/saves as a document - see
// AgreementSheet.module.css for the `@media print` rules.
import React, { forwardRef, useMemo } from "react";
import {
  AGREEMENT_ISSUER,
  AGREEMENT_SCHEDULE,
  AGREEMENT_SIGNATURE,
  buildAgreementFields,
  buildAgreementSections,
} from "./serviceProviderAgreement";
import styles from "./AgreementSheet.module.css";

const blank = "\u00a0";

/** Schedule 1 always prints five service lines, filled or blank. */
const padServiceRows = (rows) => {
  const filled = Array.isArray(rows) ? rows : [];
  return Array.from(
    { length: Math.max(AGREEMENT_SCHEDULE.maxServiceRows, filled.length) },
    (_, index) => filled[index] || null
  );
};

const ServiceProviderAgreement = forwardRef(function ServiceProviderAgreement(
  { provider, acceptance, className = "" },
  ref
) {
  const fields = useMemo(
    () => buildAgreementFields(provider, { acceptance }),
    [provider, acceptance]
  );
  const sections = useMemo(() => buildAgreementSections(fields), [fields]);
  const serviceRows = useMemo(() => padServiceRows(fields.serviceRows), [fields]);

  return (
    <article
      ref={ref}
      className={`${styles.sheet} ${className}`.trim()}
      aria-label="Service Provider Onboarding Agreement"
    >
      <header className={styles.letterhead}>
        <p className={styles.companyName}>{AGREEMENT_ISSUER.name}</p>
        <p className={styles.letterheadMeta}>
          <span>Website: {AGREEMENT_ISSUER.website}</span>
          <span className={styles.separator}>|</span>
          <span>Email: {AGREEMENT_ISSUER.email}</span>
          <span className={styles.separator}>|</span>
          <span>Contact: {AGREEMENT_ISSUER.phone}</span>
        </p>
      </header>

      <h1 className={styles.title}>SERVICE PROVIDER ONBOARDING AGREEMENT</h1>

      <div className={styles.identity}>
        <p>
          <strong>Effective Date:</strong> {fields.effectiveDate}
        </p>
        <p>
          <strong>Between:</strong> {AGREEMENT_ISSUER.name} (hereinafter referred
          to as &quot;Company&quot; or &quot;HealthPath&quot;)
        </p>
        <p>
          <strong>And:</strong>{" "}
          <span className={styles.fill}>{fields.providerName || blank}</span>{" "}
          (hereinafter referred to as &quot;Service Provider&quot;)
        </p>
      </div>

      {sections.map((section) => (
        <section key={section.number} className={styles.section}>
          <h2 className={styles.sectionTitle}>
            {section.number}. {section.title}
          </h2>
          <ul className={styles.clauseList}>
            {section.clauses.map((clause) => (
              <li key={clause.lead} className={styles.clause}>
                <strong>{clause.lead}:</strong> {clause.text}
                {clause.items ? (
                  <ol className={styles.itemList} type="a">
                    {clause.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ol>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className={styles.schedule}>
        <h2 className={styles.sectionTitle}>{AGREEMENT_SCHEDULE.title}</h2>
        <ul className={styles.scheduleList}>
          <li>
            <strong>{AGREEMENT_SCHEDULE.locationLabel}:</strong>{" "}
            <span className={styles.fill}>{fields.baseCity || blank}</span>
          </li>
          <li>
            <strong>{AGREEMENT_SCHEDULE.roleLabel}:</strong>{" "}
            {AGREEMENT_SCHEDULE.roleOptions.map((option) => (
              <span key={option.key} className={styles.roleOption}>
                <span aria-hidden="true">
                  {fields.roleCategories[option.key] ? "\u2611" : "\u2610"}
                </span>{" "}
                {option.label}
              </span>
            ))}
          </li>
          <li>
            <strong>{AGREEMENT_SCHEDULE.servicesLabel}:</strong>{" "}
            {AGREEMENT_SCHEDULE.servicesCovered}
          </li>
        </ul>

        <table className={styles.serviceTable}>
          <thead>
            <tr>
              {AGREEMENT_SCHEDULE.tableColumns.map((column, index) => (
                <th key={column} scope="col">
                  {column}
                  {index === 1 ? (
                    <span className={styles.tableNote}>
                      ({AGREEMENT_SCHEDULE.tableNote})
                    </span>
                  ) : null}
                  {index === 2 ? (
                    <span className={styles.tableNote}>({fields.providerShare}%)</span>
                  ) : null}
                  {index === 3 ? (
                    <span className={styles.tableNote}>({fields.healthPathShare}%)</span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {serviceRows.map((row, index) => (
              <tr key={row ? row.name : `blank-${index}`}>
                <td>{row ? row.name : `Service ${index + 1}: ____________________`}</td>
                <td>
                  {row
                    ? row.onRequest
                      ? "On request"
                      : `Rs. ${row.price}`
                    : "Rs. ____________"}
                </td>
                <td>{fields.providerShare}%</td>
                <td>{fields.healthPathShare}%</td>
              </tr>
            ))}
          </tbody>
        </table>

        <ul className={styles.scheduleList}>
          <li>
            <strong>{AGREEMENT_SCHEDULE.followUpLabel}:</strong>{" "}
            {AGREEMENT_SCHEDULE.followUp}
          </li>
          <li>
            <strong>{AGREEMENT_SCHEDULE.settlementLabel}:</strong>{" "}
            {AGREEMENT_SCHEDULE.settlement}
          </li>
          <li>
            <strong>{AGREEMENT_SCHEDULE.taxLabel}:</strong>{" "}
            {AGREEMENT_SCHEDULE.taxDeductions}
          </li>
        </ul>
      </section>

      <section className={styles.signatures}>
        <h2 className={styles.sectionTitle}>{AGREEMENT_SIGNATURE.title}</h2>
        <div className={styles.signatureGrid}>
          <div className={styles.signatureCell}>
            <p className={styles.signatureHeading}>
              {AGREEMENT_SIGNATURE.companyHeading} {AGREEMENT_ISSUER.name}
            </p>
            <p className={styles.signatureSpace} aria-hidden="true" />
            <p className={styles.signatureMeta}>{AGREEMENT_SIGNATURE.companyLabel}</p>
            <p>
              <strong>{AGREEMENT_SIGNATURE.nameLabel}:</strong>{" "}
              {AGREEMENT_ISSUER.signatory}
            </p>
            <p>
              <strong>{AGREEMENT_SIGNATURE.dateLabel}:</strong>{" "}
              {fields.acceptedOn || blank}
            </p>
          </div>

          <div className={styles.signatureCell}>
            <p className={styles.signatureHeading}>SERVICE PROVIDER</p>
            {provider?.doctorSignatureUrl ? (
              <img
                src={provider.doctorSignatureUrl}
                alt="Service provider signature on file"
                className={styles.signatureImage}
                crossOrigin="anonymous"
              />
            ) : (
              <p className={styles.signatureSpace} aria-hidden="true" />
            )}
            <p>
              <strong>{AGREEMENT_SIGNATURE.nameLabel}:</strong>{" "}
              {fields.providerName || blank}
            </p>
            <p>
              <strong>{AGREEMENT_SIGNATURE.roleLabel}:</strong> {fields.role}{" "}
              {AGREEMENT_SIGNATURE.roleOptions}
            </p>
            <p>
              <strong>{AGREEMENT_SIGNATURE.registrationLabel}:</strong>{" "}
              {fields.registrationNo || blank}
            </p>
            <p>
              <strong>{AGREEMENT_SIGNATURE.councilLabel}:</strong>{" "}
              {fields.council || blank}
            </p>
            <p>
              <strong>{AGREEMENT_SIGNATURE.signatureLabel}:</strong>{" "}
              {fields.acceptedName || "______________________"}
            </p>
            {fields.acceptedName ? (
              <p className={styles.acceptanceNote}>
                {AGREEMENT_SIGNATURE.acceptanceNote} on {fields.acceptedOnFull} by{" "}
                {fields.acceptedName} (agreement v{fields.version}).
              </p>
            ) : null}
            <p>
              <strong>{AGREEMENT_SIGNATURE.dateLabel}:</strong>{" "}
              {fields.acceptedOn || blank}
            </p>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        Agreement version {fields.version} · {fields.providerName || "Service provider"} ·
        effective {fields.effectiveDate}
      </footer>
    </article>
  );
});

export default ServiceProviderAgreement;
