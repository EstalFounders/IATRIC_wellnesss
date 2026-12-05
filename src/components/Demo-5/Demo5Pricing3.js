import Image from "next/image";
import Link from "next/link";
import { imageBlurDataUrl } from "../../constant";
import React, { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  CONSULTATION_TYPE_KEY,
  formatFee,
  resolveFee,
  typeKeyFor,
} from "../../utils/consultationFee";

// The four modes Healthpath actually sells. The order is fixed here (not taken
// from the panel's `sortOrder`) so the public table always reads Audio -> Video
// -> Clinic -> Home visit, exactly like the header's "Book Doctor Consultation"
// menu, whatever order the admin rows happen to be in.
//
// `type` is the value AppointmentPage accepts as ?type= (it is matched through
// `typeKeyFor`, so "Home_Visit" resolves to the "Home visit" tile).
const PRICING_ROWS = [
  { key: CONSULTATION_TYPE_KEY.AUDIO, labelKey: "demo5.pricing.audio", type: "Audio" },
  { key: CONSULTATION_TYPE_KEY.VIDEO, labelKey: "demo5.pricing.video", type: "Video" },
  { key: CONSULTATION_TYPE_KEY.CLINIC, labelKey: "demo5.pricing.clinic", type: "Clinic" },
  {
    key: CONSULTATION_TYPE_KEY.HOME_VISIT,
    labelKey: "demo5.pricing.homeVisit",
    type: "Home_Visit",
  },
];

const Demo5Pricing3 = () => {
  const { t } = useLanguage();
  // Filled by Header1's `fetchConsultations` (every page mounts the header), so
  // the table shows the admin panel's live fees without a second request.
  const consultationFees = useSelector(
    (state) => state.otherConfigSlice?.consultationFees
  );

  // key -> admin row. `typeKeyFor` normalises legacy keys/names ("Call", "Home
  // Visit") onto the same stable key, so the panel can rename a type freely.
  const feeByKey = useMemo(() => {
    const map = {};
    (Array.isArray(consultationFees) ? consultationFees : []).forEach((entry) => {
      const key = typeKeyFor(entry?.key || entry?.name);
      if (!key || map[key]) return;
      map[key] = entry;
    });
    return map;
  }, [consultationFees]);

  // One price cell. Three honest states:
  //   - panel has the type switched off  -> "Coming soon"
  //   - fee configured (or none = free)  -> ₹<amount> / Free, via the shared
  //     pricing contract, so the table can never drift from what the booking
  //     form charges
  //   - data not arrived yet             -> "Loading..."
  const renderPrice = (key) => {
    const entry = feeByKey[key];
    if (!entry) {
      // Still waiting for the panel data, or the panel has no such type at all -
      // both must never print a fake ₹0.
      const loaded = Array.isArray(consultationFees) && consultationFees.length > 0;
      return (
        <span className="text-muted">
          {t(loaded ? "common.comingSoon" : "common.loading")}
        </span>
      );
    }
    if (!entry.isActive) {
      return <span className="text-muted">{t("common.comingSoon")}</span>;
    }

    const amount = resolveFee({ type: entry });
    return (
      <span className="price-amount">
        {amount === 0 ? t("demo5.pricing.free") : formatFee(amount)}
      </span>
    );
  };

  return (
    <section id="pricing-3" className="wide-60 pricing-section division">
      <div className="container">
        <div className="row d-flex align-items-center">
          {/* PRICING TABLE */}
          <div className="col-lg-6">
            <div className="txt-block pc-30 mb-40">
              {/* Section ID */}
              <span
                className="blue-color"
                style={{ fontSize: "1.8rem", fontWeight: "600" }}
              >
                {t("demo5.pricing.tag")}
              </span>
              {/* Title */}
              <h3 className="h3-md steelblue-color">
                {t("demo5.pricing.title")}
              </h3>
              {/* Text */}
              <p className="h5 box-list grey-color">
                {t("demo5.pricing.desc")}
              </p>
              <p className="h5 box-list grey-color">
                {t("demo5.pricing.explore")}
              </p>
              <div className="pricing-table mb-40 h5 box-list grey-color">
                <table className="table table-hover">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">{t("demo5.pricing.service")}</th>
                      <th scope="col">{t("demo5.pricing.price")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PRICING_ROWS.map((row, index) => (
                      <tr
                        key={row.key}
                        className={
                          index === PRICING_ROWS.length - 1 ? "last-tr" : ""
                        }
                      >
                        <th scope="row">{index + 1}</th>
                        <td>
                          {/* Deep-links the matching consultation tile on the
                              booking form (?type= is matched by typeKeyFor), so a
                              visitor who came for "Video call" lands with video
                              already preselected. */}
                          <Link
                            legacyBehavior
                            href={`/appointment?service=Book_Consultation&type=${row.type}`}
                          >
                            <a className="pricing-service-link">
                              {t(row.labelKey)}
                            </a>
                          </Link>
                        </td>
                        <td>{renderPrice(row.key)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          {/* END PRICING TABLE */}
          {/* PRICING IMAGE */}
          <div className="col-lg-6">
            <div className="pricing-img">
              <Image
                placeholder="blur"
                blurDataURL={imageBlurDataUrl}
                width={600}
                height={550}
                className="img-fluid"
                src="/images/image-04.jpeg"
                alt="pricing-image"
                style={{ borderRadius: "20%", objectFit: "cover" }}
              />
            </div>
          </div>
        </div>
        {/* End row */}
      </div>
      {/* End container */}
    </section>
  );
};

export default Demo5Pricing3;
