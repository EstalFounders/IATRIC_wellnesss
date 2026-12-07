// store/slices/appointmentSlice.js
import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  activeConsultation: "",
  // Every consultation type from the admin panel (active + inactive, in panel
  // order) with its fee. `activeConsultation` above is the bookable subset the
  // header menu renders; this list exists so surfaces like the homepage price
  // table can show a live amount, or "Coming soon" for a type the panel has
  // switched off, without a second request.
  consultationFees: [],
};

const otherConfigSlice = createSlice({
  name: "other_config",
  initialState,
  reducers: {
    setActiveConsultation: (state, action) => {
      state.activeConsultation = action.payload;
    },
    setConsultationFees: (state, action) => {
      state.consultationFees = action.payload;
    },
  },
});

// Export actions
export const { setActiveConsultation, setConsultationFees } =
  otherConfigSlice.actions;

// Export reducer
export default otherConfigSlice.reducer;
