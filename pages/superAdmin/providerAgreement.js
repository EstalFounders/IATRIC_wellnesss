// pages/superAdmin/providerAgreement.js
// Super admin: print/save any provider's Service Provider Onboarding Agreement.
//   /superAdmin/providerAgreement?doctorId=<id>   - a doctor
//   /superAdmin/providerAgreement?staffId=<id>    - a staff member
// The view itself (and the read-only rule) lives in
// src/components/superAdminComponent/ProviderAgreement/ProviderAgreementView.js.
import AuthenticatedComponent from "../api/auth/authenticatedcomponent";
import Layouts from "../../src/layout/Layouts";
import ProviderAgreementView from "../../src/components/superAdminComponent/ProviderAgreement/ProviderAgreementView";

export default function ProviderAgreementPage() {
  return (
    <AuthenticatedComponent>
      <Layouts header={7} footer={7}>
        <ProviderAgreementView />
      </Layouts>
    </AuthenticatedComponent>
  );
}
