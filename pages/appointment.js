import { getSeoStaticProps } from "../src/api/marketing/helpers/seoServer";

// Marketing panel SEO: tags are part of the built HTML (60s refresh).
export const getStaticProps = () => getSeoStaticProps("/appointment");


import AppointmentPage from "../src/components/Appointment/AppointmentPage";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";

const Appointment = () => {
  return (
    <Layouts>
      <PageBanner pageTitle="Appointment" compact />
      <h1 className="sr-only">Book Medical Appointment Online</h1>
      <AppointmentPage />
    </Layouts>
  );
};

// Server-rendered: this is an ad destination and the main conversion page, so the
// form, fees and "not for emergencies" notice must be in the HTML (pages/_app.js).
Appointment.allowSsr = true;

export default Appointment;
