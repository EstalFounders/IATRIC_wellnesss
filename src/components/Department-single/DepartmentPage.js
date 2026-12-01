import Link from "next/link";
import React, { useMemo } from "react";
import { servicesData } from "../../../data/services";
import {
  mergeServiceLists,
  slugifyService,
  useGlobalData,
} from "../../customUtils/useGlobalData";
import { getServiceSeo } from "../../seo/servicesSeo";
import { normalizeDepartmentName } from "../Common/departmentIcons";
import { specialityNamesMatch } from "../filterbar/filterDoctors";

// Shared tolerant name matching (word based, folds "gynaecology"/"gynecology" and
// "obs" -> "obstetrics"), so a card named "General Medicine" / "Gynaecology" or a
// legacy link spelled "gynecology & obs" still resolves to the stored speciality
// "General Physician" / "Gynaecology & Obstetrics" exactly like the doctor grid.
const SPECIALITY_ALIASES = {
  "general medicine": "general physician",
  paediatrics: "pediatrics",
  dermatology: "dermatologist",
};

const DepartmentPage = ({ serviceName, id }) => {
  // Single source of truth: globalData slice speciality list (falls back to the
  // static servicesData list), matched by name/slug first, static id second.
  const { speciality } = useGlobalData();
  const serviceInfo = useMemo(
    () => mergeServiceLists(speciality, servicesData, "name"),
    [speciality]
  );

  const departmentDetails = serviceInfo.find((service) => {
    // The URL may still carry an old alias ("Gynecologist", "Internal Medicine",
    // "Skin Specialist"): the SEO registry already maps every alias to the canonical
    // department name, so that name is tried as well.
    const canonicalName = getServiceSeo(serviceName)?.param || serviceName;
    const alias = SPECIALITY_ALIASES[normalizeDepartmentName(serviceName)];
    const sameName =
      specialityNamesMatch([service.name], serviceName) ||
      specialityNamesMatch([service.name], canonicalName);
    const sameAlias = alias
      ? specialityNamesMatch([service.name], alias)
      : false;
    const sameSlug =
      slugifyService(service.name) === slugifyService(serviceName);
    const sameId =
      id !== undefined &&
      service.id !== undefined &&
      String(service.id) === String(id);
    return sameName || sameAlias || sameSlug || sameId;
  });

  if (!departmentDetails) {
    return (
      <div className="department-page">
        <section
          id="department-page"
          className="wide-60 department-section division"
        >
          <div className="container">
            <div className="row">
              <div className="col-md-12">
                <h3 className="h3-md text-center mb-3">Department Not Found</h3>
                <p className="h5 box-list grey-color text-center">
                  The requested department is no longer available. Please browse
                  our full list of departments.
                </p>
                <div className="d-flex justify-content-center align-items-center p-4">
                  <Link href="/all-departments" className="btn btn-primary">
                    View All Departments
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="department-page">
      <section
        id="department-page"
        className="wide-60 department-section division"
      >
        <div className="container">
          <div className="row">
            <div className="col-md-12">
              {/* The page's one and only H1 - PageBanner renders no heading, and
                  keyword form ("Dermatology & Skin Care Specialists") beats the
                  bare DB name for search, so it comes from the SEO registry. */}
              <h1 className="h3-md text-center mb-3">
                {getServiceSeo(serviceName)?.h1 || departmentDetails.name}
              </h1>
              <p className="h5 box-list grey-color">
                {departmentDetails.description}
              </p>
              <p className="info">{departmentDetails.info}</p>
              <div className="d-flex justify-content-center align-items-center p-4">
                <Link href="/all-departments" className="btn btn-primary">
                  View All Departments
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default DepartmentPage;
