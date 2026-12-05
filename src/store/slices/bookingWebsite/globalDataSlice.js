// src/store/slices/bookingWebsite/globalDataSlice.js
// Single source of truth for website-wide "services" (categoryType MAJOR) and
// "speciality" (categoryType SUB) lists, fed from the serviceOffered API.
import { createSlice } from "@reduxjs/toolkit";
import { serviceCategoryType } from "../../../constant";
import { isComingSoonService } from "../../../customUtils/serviceKeys";

const initialState = {
  services: [],
  speciality: [],
  hasFetched: false,
};

// HealthPath sells doctor consultations, nursing, home care, physiotherapy and
// corporate care - it does NOT run lab/diagnostic or pharmacy operations. The
// serviceOffered collection still carries those MAJOR rows ("Labtest", "Lab
// Investigation", "Medicine Delivery"), which made them render as bookable tiles
// in the desktop mega-menu, the homepage marquee and the mobile drawer.
//
// Dropping them here - the single source of truth every one of those surfaces
// reads - retires them everywhere at once instead of patching four components.
// `isComingSoonService` is exactly that set of aliases (lab tests/diagnostics +
// medicine delivery/pharmacy, see customUtils/serviceKeys). The lab-test and
// medicine modules keep their own data and helpers, so nothing else breaks.
const dropRetiredServices = (items) =>
  items.filter(
    (item) => !isComingSoonService(item.name || item.title || item.service)
  );

// Split the raw serviceOffered payload into the two website lists.
// Missing categoryType falls back to the model default (MAJOR).
const splitByCategory = (payload) => {
  const active = dropRetiredServices(
    (Array.isArray(payload) ? payload : []).filter(
      (item) => item && item.isActive !== false
    )
  );

  return {
    services: active.filter(
      (item) =>
        (item.categoryType || serviceCategoryType.MAJOR) ===
        serviceCategoryType.MAJOR
    ),
    speciality: active.filter(
      (item) => item.categoryType === serviceCategoryType.SUB
    ),
  };
};

const globalDataSlice = createSlice({
  name: "globalData",
  initialState,
  reducers: {
    setServiceOfferedData: (state, action) => {
      const { services, speciality } = splitByCategory(action.payload);
      state.services = services;
      state.speciality = speciality;
      state.hasFetched = true;
    },
    setServices: (state, action) => {
      state.services = action.payload;
    },
    setSpeciality: (state, action) => {
      state.speciality = action.payload;
    },
    resetGlobalData: (state) => {
      state.services = [];
      state.speciality = [];
      state.hasFetched = false;
    },
  },
});

// Export actions
export const {
  setServiceOfferedData,
  setServices,
  setSpeciality,
  resetGlobalData,
} = globalDataSlice.actions;

// Export reducer
export default globalDataSlice.reducer;
