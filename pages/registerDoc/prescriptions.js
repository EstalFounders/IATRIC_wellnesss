// pages/registerDoc/prescriptions.js
//
// Prescription history for the signed-in doctor: everything written, draft or
// sent, plus the consultations still waiting for one.

import PrescriptionHistoryComp from "../../src/components/registerDocComponent/PrescriptionHistoryComp";
import Layouts from "../../src/layout/Layouts";
import DoctorAuthenticatedComponent from "../api/auth/doctorauthenticatedcomponent";

export default function prescriptions() {
  return (
    <DoctorAuthenticatedComponent>
      <Layouts header={9} footer={8}>
        <PrescriptionHistoryComp />
      </Layouts>
    </DoctorAuthenticatedComponent>
  );
}
