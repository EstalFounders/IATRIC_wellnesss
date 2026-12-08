import React from "react";
import { Container, Row, Col, Card } from "react-bootstrap";
import { FaHospital, FaUserCheck, FaClock } from "react-icons/fa";
import { MdAccessAlarms } from "react-icons/md";
import { useRouter } from "next/router";
import { useLanguage } from "../../../i18n/LanguageContext";
import { color_schema, contact_no, whatsapp_no } from "../../../constant";

const benefits = [
  {
    icon: <FaHospital size={48} color={color_schema.green} />,
    titleKey: "demo5.benefits.anywhere",
    descKey: "demo5.benefits.anywhereDesc",
  },
  {
    icon: <FaUserCheck size={48} color={color_schema.green} />,
    titleKey: "demo5.benefits.verified",
    descKey: "demo5.benefits.verifiedDesc",
  },
  {
    icon: <FaClock size={48} color={color_schema.green} />,
    titleKey: "demo5.benefits.availability",
    descKey: "demo5.benefits.availabilityDesc",
  },
  {
    icon: <MdAccessAlarms size={48} color={color_schema.green} />,
    titleKey: "demo5.benefits.accessible",
    descKey: "demo5.benefits.accessibleDesc",
  },
];

// The "Easy Accessible" copy carries the helpline pair through the `{phones}`
// placeholder. Splitting the template on a sentinel lets the two numbers render
// on separate rows (`.benefit-phones` in public/css/customStyle.css); copy
// without the placeholder is returned untouched, so the other cards are
// unaffected.
const PHONE_SLOT = "\u0000";

const BenefitSection = () => {
  const router = useRouter();
  const { t } = useLanguage();

  const handleBenefitClick = () => {
    router.push("/appointment");
  };

  const renderDesc = (descKey) => {
    const raw = String(t(descKey, "", { phones: PHONE_SLOT }));
    const [before, after] = raw.split(PHONE_SLOT);
    if (after === undefined) return raw;
    return (
      <>
        {before}
        {/* Both numbers get a row of their own: the leading <br /> breaks out of
            the sentence, and each number is nowrap so it can never split
            ("+91 84485" / "59925"). The closing punctuation stays inline after
            the last number instead of landing alone on an extra line. */}
        <br />
        <span className="benefit-phones">
          <span>{contact_no}</span>
          <br />
          <span>{whatsapp_no}</span>
        </span>
        {after}
      </>
    );
  };

  return (
    <div className="">
      <Container className="py-5">
        <h2 className="text-center mb-4">{t("demo5.benefits.heading")}</h2>
        <Row className="justify-content-center">
          {benefits.map((benefit, index) => (
            <Col key={index} xs={12} sm={6} xl={3} className="mb-4">
              <Card
                className="h-100 shadow-sm rounded clickable-div"
                style={{ borderRadius: "1rem", cursor: "pointer" }}
                onClick={handleBenefitClick}
              >
                <Card.Body className="text-center">
                  <div className="mb-3">{benefit.icon}</div>
                  <Card.Title>{t(benefit.titleKey)}</Card.Title>
                  <Card.Text className="text-secondary">
                    {renderDesc(benefit.descKey)}
                  </Card.Text>
                </Card.Body>
              </Card>
            </Col>
          ))}
        </Row>
      </Container>
    </div>
  );
};

export default BenefitSection;
