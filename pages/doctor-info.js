import Doctor1Details from "../src/components/Doctor-1/Doctor1Details";
import Layouts from "../src/layout/Layouts";
import { dbConnect } from "../src/lib/db";
import Doctor from "../src/models/doctorModel";
import mongoose from "mongoose";
import { SITE_NAME, absoluteUrl } from "../src/seo/siteConfig";

const Doctor1 = ({ doctorData = null }) => {
  return (
    <Layouts>
      <Doctor1Details initialDoctor={doctorData} />
    </Layouts>
  );
};

export async function getServerSideProps({ query, res }) {
  const doctorId = Array.isArray(query.doctorId) ? query.doctorId[0] : query.doctorId;
  let doctorData = null;

  if (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) {
    try {
      await dbConnect();
      doctorData = await Doctor.findOne({ _id: doctorId, isActive: true })
        .select("name expertise serviceOffered doctorRegistrationNo language workDays weeklyAvailability overview workExperience totalyearofexperience consultationType location educationTraining profilePictureUrl diplomasCertificatesUrls isActive")
        .lean();
    } catch (error) {
      console.error("doctor-info SSR:", error.message);
    }
  }

  if (!doctorData) {
    res.statusCode = 404;
  }

  return {
    props: {
      doctorData: doctorData ? JSON.parse(JSON.stringify(doctorData)) : null,
      seoMetadata: doctorData
        ? null
        : {
            metaTitle: "Doctor profile not found | HealthPath",
            metaDescription: "The requested doctor profile is not available.",
            noindex: true,
            canonical: absoluteUrl("/doctor-info"),
          },
    },
  };
}

Doctor1.allowSsr = true;

export default Doctor1;
