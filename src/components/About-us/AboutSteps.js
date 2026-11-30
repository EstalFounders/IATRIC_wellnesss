import React from "react";
import HowItWorks from "../Appointment/common/HowItsWorks";
import styles from "./css/AboutUs.module.css";

/**
 * "How booking works" strip.
 *
 * Reuses the shared 3-step component (same one /all-doctors and the homepage
 * close with) instead of a second copy of the steps, wrapped in a white card so
 * it reads as part of this page's rhythm. `booking` = the copy that matches the
 * real appointment flow, and the CTA deep-links straight into it.
 */
const AboutSteps = () => (
  <section className={styles.steps}>
    <div className={styles.shell}>
      <div className={styles.stepsPanel}>
        <HowItWorks
          variant="booking"
          subtitle
          cta="/appointment?service=Book_Consultation"
        />
      </div>
    </div>
  </section>
);

export default AboutSteps;
