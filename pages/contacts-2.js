import Contacts02 from "../src/components/Contacts-2/Contacts02";
import ContactsBanner8 from "../src/components/Contacts-2/ContactsBanner8";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";

const Contacts2 = () => {
  return (
    <Layouts>
      <PageBanner pageTitle="Contact Us" />
      {/* PageBanner renders a breadcrumb only, so the page had no h1 at all. */}
      <h1 className="sr-only">
        Contact HealthPath — online doctor consultation and home healthcare in India
      </h1>
      <Contacts02 />
      <ContactsBanner8 />
    </Layouts>
  );
};

// Server-rendered: the entity name, registered address, phone and grievance
// officer have to be in the HTML a policy reviewer and a crawler see.
Contacts2.allowSsr = true;

export default Contacts2;
