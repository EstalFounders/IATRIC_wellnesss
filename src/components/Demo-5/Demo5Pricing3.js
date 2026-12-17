import Image from "next/image";
import Link from "next/link";
import { imageBlurDataUrl } from "../../constant";
import React, { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  CONSULTATION_TYPE_KEY,
  formatFee,
  toFee,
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

const Demo5Pricing3 = ({ initialPricing }) => {
  const { t } = useLanguage();
  // Filled by Header1's `fetchConsultations` (every page mounts the header), so
  // a panel edit to a type's default fee / on-off switch is followed live.
  const consultationFees = useSelector(
    (state) => state.otherConfigSlice?.consultationFees
  );

  // Everything the table needs, and where it comes from:
  //   initialPricing - computed server-side in pages/demo-5.js getStaticProps
  //     (60s ISR): `types` (panel rows) + `lowestByMode` (cheapest price any
  //     active doctor charges for that mode). This is what ships with the page,
  //     so there is no "Loading..." price on a cold visit.
  //   redux - the header's fetch of the panel rows, fresher than the static page
  //     for the type default fee and the on/off switch.
  // key -> panel row, and key -> cheapest live doctor price for that mode.
  const { typeByKey, lowestByMode } = useMemo(() => {
    const types =
      Array.isArray(consultationFees) && consultationFees.length > 0
        ? consultationFees
        : Array.isArray(initialPricing?.types)
        ? initialPricing.types
        : [];

    // `typeKeyFor` normalises legacy keys/names ("Call", "Home Visit") onto the
    // same stable key, so the panel can rename a type freely.
    const map = {};
    types.forEach((entry) => {
      const key = typeKeyFor(entry?.key || entry?.name);
      if (!key || map[key]) return;
      map[key] = entry;
    });

    return {
      typeByKey: map,
      lowestByMode: initialPricing?.lowestByMode || {},
    };
  }, [consultationFees, initialPricing]);

  /**
   * What one row costs, cheapest first:
   *   1. the panel has switched the type off          -> null (row is dropped)
   *   2. cheapest price a live doctor charges         -> "from ₹299"
   *   3. the panel's type default (no doctor priced)  -> "from ₹<default>"
   *   4. nothing anywhere                             -> null (row is dropped)
   * "from" is literal: the price is a starting point, and a specific doctor in
   * the list can be more expensive than the cheapest one.
   *
   * `null` never reaches the screen. A "Coming Soon" cell sitting next to a live
   * "Book Now" link advertises a mode nobody can buy, so an unpriced mode leaves
   * the table entirely (see `pricedRows`).
   */
  const priceFor = (key) => {
    const type = typeByKey[key];
    if (type && type.isActive === false) return null;

    const doctorLowest = toFee(lowestByMode?.[key]);
    if (doctorLowest !== null && doctorLowest > 0) return doctorLowest;

    const typeDefault = toFee(type?.fee);
    if (typeDefault !== null) return typeDefault;

    return null;
  };

  // The rows that actually have a price right now. Everything the table prints -
  // the body, the "from" anchor and its own visibility - is derived from this
  // list, so a mode the panel has switched off (or that has no priced doctor and
  // no panel default) is absent instead of being advertised as "Coming Soon".
  const pricedRows = PRICING_ROWS.map((row) => ({
    ...row,
    amount: priceFor(row.key),
  })).filter((row) => row.amount !== null);

  // The service's cheapest price overall - shown once beside the "Price" header
  // so the per-row "from" amounts are anchored to a concrete starting point.
  const startingPrice = pricedRows.reduce((cheapest, row) => {
    if (row.amount <= 0) return cheapest;
    return cheapest === null ? row.amount : Math.min(cheapest, row.amount);
  }, null);

  const renderPrice = (amount) => {
    if (amount === 0) {
      return <span className="price-amount">{t("demo5.pricing.free")}</span>;
    }

    return (
      <span className="price-amount">
        {t("demo5.pricing.fromFee", "", { fee: formatFee(amount) })}
      </span>
    );
  };

  // Nothing is bookable at a known price: the table (and its copy) would only
  // mislead, so the whole block stays off the page until a fee exists.
  if (!pricedRows.length) return null;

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
                      <th scope="col">
                        {t("demo5.pricing.price")}
                        {/* The service's lowest switched-on fee, stated once
                            here so the "from" prices in the rows are anchored
                            to a concrete starting point. */}
                        {startingPrice ? (
                          <span className="text-muted">
                            {" "}
                            (
                            {t("demo5.pricing.fromFee", "", {
                              fee: formatFee(startingPrice),
                            })}
                            )
                          </span>
                        ) : null}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pricedRows.map((row, index) => (
                      <tr
                        key={row.key}
                        className={
                          index === pricedRows.length - 1 ? "last-tr" : ""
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
                        <td>{renderPrice(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* What the amounts mean, and what the consultation is (and is
                  not) - both stay right under the table so the price list can
                  never read as an offer of medicines. */}
              <p className="grey-color" style={{ fontSize: "1.4rem" }}>
                {t("demo5.pricing.feeNote")}
              </p>
              <p className="grey-color" style={{ fontSize: "1.4rem" }}>
                {t("demo5.pricing.legalNote")}
              </p>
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
