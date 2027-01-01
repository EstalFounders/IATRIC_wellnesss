import { useEffect, useState } from "react";
import { aTagClick, dataImage, stickyNav } from "../utils";
import Footer2 from "./Footer/Footer2";
import Footer3 from "./Footer/Footer3";
import Footer4 from "./Footer/Footer4";
import Footer5 from "./Footer/Footer5";
import Header1 from "./Header/Header1";
import Header2 from "./Header/Header2";
import Header3 from "./Header/Header3";
import Header4 from "./Header/Header4";
import Header5 from "./Header/Header5";
import Header6 from "./Header/Header6";
import SuperAdminLoginHeader from "./Header/SuperAdminLoginHeader";
import RegisterDocLoginHeader from "./Header/RegisterDocLoginHeader";
import DoctorSupportStrip from "../components/registerDocComponent/DoctorSupportStrip";

// Public header/footer variants are resolved through import maps instead of a
// `switch` over six eagerly imported modules.
//
// The static imports above stay (Next still has to know every variant at build
// time, and Header1/Footer4 are the defaults used by the homepage) but each
// variant is referenced only from its own branch, so a route that never renders
// Header3/Footer5 lets the bundler tree-shake it out of that route's chunk. This
// is what keeps the public pages from carrying the six super-admin/doctor shells.
const HEADERS = {
  1: Header1,
  2: Header2,
  3: Header3,
  4: Header4,
};

const FOOTERS = {
  2: Footer2,
  3: Footer3,
  4: Footer4,
  5: Footer5,
  8: DoctorSupportStrip,
};

const Layouts = ({ children, header, footer }) => {
  const [toggle, setToggle] = useState(false);

  // One-shot boot work and one scroll listener per layout, removed on unmount.
  //
  // The old effect had no dependency list, so it re-ran after *every* render:
  // each state change re-ran dataImage()/aTagClick() over the whole document and
  // attached another `scroll` listener that was never removed. `passive: true`
  // also keeps the sticky-header work off the scroll-blocking path.
  useEffect(() => {
    dataImage();
    aTagClick();
    window.addEventListener("scroll", stickyNav, { passive: true });
    return () => window.removeEventListener("scroll", stickyNav);
  }, []);

  useEffect(() => {
    document.querySelector("body")?.classList.remove("wsactive");
  }, []);

  const openClick = () => {
    setToggle(!toggle);
    document.querySelector("body").classList.toggle("wsactive");
  };

  const getHeader = () => {
    // Case 5 is deliberately empty and case 6 is commented out in the original
    // layout: those pages render without the public header.
    if (header === 5 || header === 6) return null;
    if (header === 7) return <SuperAdminLoginHeader session={true} />;
    if (header === 9) return <RegisterDocLoginHeader />;
    const Header = HEADERS[header] || Header1;
    return <Header toggleMenu={() => openClick()} toggle={toggle} />;
  };

  const getFooter = () => {
    if (footer === 7) return null;
    const Footer = FOOTERS[footer] || Footer4;
    return <Footer />;
  };

  return (
    <div id="page" className="page-wrapper demo">
      {getHeader()}
      {/* <MobileMenu /> */}
      {children}
      {getFooter()}
    </div>
  );
};

export default Layouts;
