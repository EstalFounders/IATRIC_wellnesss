import DoctorTdsPanel from "../../src/components/superAdminComponent/doctorTds/DoctorTdsPanel";
import Layouts from "../../src/layout/Layouts";
import AuthenticatedComponent from "../api/auth/authenticatedcomponent";

const DoctorTds = () => {
  return (
    <AuthenticatedComponent>
      <Layouts header={7} footer={7}>
        <DoctorTdsPanel />
      </Layouts>
    </AuthenticatedComponent>
  );
};

export default DoctorTds;
