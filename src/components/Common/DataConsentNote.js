import Link from "next/link";
import { useLanguage } from "../../i18n/LanguageContext";
import { color_schema } from "../../constant";

/**
 * DPDP / Google data-collection disclosure.
 *
 * Every place on the public site that captures a phone number, email or health
 * detail renders this note next to its submit control, so the Privacy Policy is
 * always one click away from the point where the data is collected.
 *
 * `messageKey` lets a form say what it actually collects (booking, doctor
 * onboarding, ...). The sentence always ends just before the policy link, which
 * keeps the copy translatable without embedded markup (richText only handles
 * **bold**).
 */
const DataConsentNote = ({
  messageKey = "consent.dataUse",
  align = "left",
  size = "0.82rem",
  className = "",
  style,
}) => {
  const { t } = useLanguage();

  return (
    <p
      className={className}
      style={{
        fontSize: size,
        lineHeight: 1.5,
        color: "#5b6b7b",
        margin: "0.6rem 0 0",
        textAlign: align,
        ...style,
      }}
    >
      {t(messageKey)}{" "}
      <Link
        href="/privacy-policy"
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: color_schema.green, fontWeight: 600 }}
      >
        {t("footer.privacy")} ↗
      </Link>
    </p>
  );
};

export default DataConsentNote;
