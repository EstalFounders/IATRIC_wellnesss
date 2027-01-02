// store/store.js
import { configureStore } from "@reduxjs/toolkit";
import { createWrapper } from "next-redux-wrapper";
import { persistReducer } from "redux-persist";
import createWebStorage from "redux-persist/lib/storage/createWebStorage";
import appointmentReducer from "./slices/registerDoc/appointmentSlice";
import notificationDataSlice from "./slices/notificationSectionApiData";
import homepageSlice from "./slices/superAdmin/homepageSlice";
import otherDetailsSlice from "./slices/superAdmin/otherDetailsSlice";
import labTestCateogryDataSlice from "./slices/labTest/labTestCategoryApiData";
import allDoctorsPageSlice from "./slices/bookingWebsite/allDoctorsPageSlice";
import userDetailsPageSlice from "./slices/authentication/userDetailsSlice";
import medicineHomePageApiDataSlice from "./slices/medicine/MedicineHomePageApiData.js";
import otherConfigSlice from "./slices/bookingWebsite/otherConfig.js";
import UtilBlogDataSlice from "./slices/blog/utilBlogStore.js";
import globalDataSlice from "./slices/bookingWebsite/globalDataSlice";

const createNoopStorage = () => {
  return {
    getItem(_key) {
      return Promise.resolve(null);
    },
    setItem(_key, value) {
      return Promise.resolve(value);
    },
    removeItem(_key) {
      return Promise.resolve();
    },
  };
};

const storage = typeof window !== "undefined" ? createWebStorage("local") : createNoopStorage();

const persistConfig = {
  key: "root",
  storage,
};

const appointmentPersistedReducer = persistReducer(
  persistConfig,
  appointmentReducer
);
const notificationPersistedReducer = persistReducer(
  persistConfig,
  notificationDataSlice
);
const superAdminHomePageReducer = persistReducer(persistConfig, homepageSlice);
const superAdminOtherDetailsReducer = persistReducer(
  persistConfig,
  otherDetailsSlice
);
const LabTestHomepageReducer = persistReducer(
  persistConfig,
  labTestCateogryDataSlice
);
// The roster is persisted (a restored list paints instantly), but `doctorInfo`
// must never be: it is a per-doctor cache and persisting it made a stale doctor
// override the one in the profile URL.
const allDoctorsPersistConfig = {
  ...persistConfig,
  // Its own key. The old slice shared `key: "root"`, so `doctorInfo` sat inside
  // the single combined blob. A distinct key means that leftover value is simply
  // never rehydrated - a returning visitor rebuilds this slice once from the API
  // (the `useDoctors` thunk refetches when the roster is empty), so no data is
  // lost and the stale doctor cannot come back.
  key: "allDoctors",
  // Belt and braces in case the field is ever reintroduced.
  blacklist: ["doctorInfo"],
};
const allDoctors = persistReducer(allDoctorsPersistConfig, allDoctorsPageSlice);
const userDetailsSlice = persistReducer(persistConfig, userDetailsPageSlice);
const medicineDetailsSlice = persistReducer(
  persistConfig,
  medicineHomePageApiDataSlice
);

const otherConfig = persistReducer(persistConfig, otherConfigSlice);
const utilBlogStore = persistReducer(persistConfig, UtilBlogDataSlice);
const globalData = persistReducer(persistConfig, globalDataSlice);

export const makeStore = () =>
  configureStore({
    reducer: {
      appointment: appointmentPersistedReducer,
      notificationData: notificationPersistedReducer,
      superAdminHomePage: superAdminHomePageReducer,
      labtestHomepage: LabTestHomepageReducer,
      allDoctorS: allDoctors,
      userDetails: userDetailsSlice,
      medicineDetails: medicineDetailsSlice,
      otherDetailsSlice: superAdminOtherDetailsReducer,
      otherConfigSlice: otherConfig,
      utilBlogStoreSlice: utilBlogStore,
      globalData: globalData,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: {
          ignoredActions: ["persist/PERSIST", "persist/REHYDRATE"],
          ignoredPaths: ["some.nonSerializablePath"], // Ignore specific paths in state
        },
      }),
  });

export const wrapper = createWrapper(makeStore);
