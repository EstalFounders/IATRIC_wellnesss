import { useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { speciality as SPECIALITY_FALLBACK } from "../constant";
import { servicesData } from "../../data/services";
import { fetchGlobalData } from "../components/ApiService/UtilService";

// Presentation assets (icons/images/descriptions) stay keyed by name because the DB
// only stores name/description/fee.
export const getServiceAsset = (name) =>
  servicesData.find(
    (item) => item.name?.toLowerCase() === String(name || "").toLowerCase()
  ) || null;

export const slugifyService = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/\s+/g, "-");

// Merges the DB list (which items exist) with the static presentation list
// (icon/image/description/slug). DB order + DB membership win; unknown names still
// render with sensible defaults instead of disappearing.
export const mergeServiceLists = (dbList, staticList, staticNameKey = "title") => {
  if (dbList == null) return staticList || [];
  if (!dbList.length) return [];

  return dbList.map((item) => {
    const asset =
      (staticList || []).find(
        (entry) =>
          String(entry[staticNameKey] || entry.name || "").toLowerCase() ===
          String(item.name || "").toLowerCase()
      ) || {};

    return {
      ...asset,
      name: item.name,
      title: asset[staticNameKey] || asset.name || item.name,
      description: item.description || asset.description,
      subheading: item.subheading || asset.subheading,
      image: item.image || asset.image,
    };
  });
};

// The slice is persisted, so a cached copy makes the first paint instant - but it
// can also be months old (a service deleted in the panel would linger). Revalidate
// once per page load: one shared request no matter how many components mount.
let revalidation = null;

export const revalidateGlobalData = (dispatch) => {
  if (!revalidation) {
    revalidation = Promise.resolve(fetchGlobalData(dispatch)).catch(
      () => undefined
    );
  }
  return revalidation;
};

// Categories the panel list must always carry. The homepage "Our Speciality" strip,
// the header mega-menu, the mobile drawer and the /appointment speciality <select>
// all read `specialityNames`, so pinning a name here keeps every one of those
// surfaces identical instead of patching four components separately. A name already
// returned by the panel is left untouched (the DB row wins, position included);
// `before` names the row a pinned name is inserted above, so it does not always land
// at the tail (Internal Medicine sits right after General Physician, above Pulmonology).
const PINNED_SPECIALITIES = [
  { name: "General Physician" },
  { name: "Internal Medicine", before: "Pulmonology" },
];

const withPinnedSpecialities = (list) => {
  const source = Array.isArray(list) ? [...list] : [];
  const seen = new Set(
    source.map((item) => String(item?.name || "").trim().toLowerCase())
  );
  const missing = PINNED_SPECIALITIES.filter(
    (entry) => !seen.has(entry.name.trim().toLowerCase())
  );

  if (!missing.length) return source;

  return missing.reduce((acc, entry) => {
    const anchor = String(entry.before || "").trim().toLowerCase();
    const index = anchor
      ? acc.findIndex(
          (item) => String(item?.name || "").trim().toLowerCase() === anchor
        )
      : -1;

    // Anchor row removed in the panel -> fall back to the tail, never hide the card.
    if (index === -1) acc.push({ name: entry.name });
    else acc.splice(index, 0, { name: entry.name });

    return acc;
  }, source);
};

// Blended source of truth: the globalData slice wins when populated, otherwise the
// static lists act as fallback/first paint so the initial HTML keeps service names.
export const useGlobalData = () => {
  const dispatch = useDispatch();
  const services = useSelector((state) => state.globalData?.services);
  const speciality = useSelector((state) => state.globalData?.speciality);
  const hasFetched = useSelector((state) => state.globalData?.hasFetched === true);

  useEffect(() => {
    revalidateGlobalData(dispatch);
  }, [dispatch]);

  return useMemo(() => {
    const serviceList = hasFetched ? services || [] : servicesData;
    const specialityList = withPinnedSpecialities(
      hasFetched ? speciality || [] : SPECIALITY_FALLBACK.map((name) => ({ name }))
    );

    return {
      services: serviceList,
      speciality: specialityList,
      serviceNames: serviceList.map((item) => item.name),
      specialityNames: specialityList.map((item) => item.name),
    };
  }, [hasFetched, services, speciality]);
};

export default useGlobalData;
