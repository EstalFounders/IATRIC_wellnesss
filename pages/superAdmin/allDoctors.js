import AllDoctorsComp from "../../src/components/superAdminComponent/AllDoctors/AllDoctors";
import Layouts from "../../src/layout/Layouts";
import AuthenticatedComponent from "../api/auth/authenticatedcomponent";

const AllDoctors = () => {
  return (
    <AuthenticatedComponent>
      <Layouts header={7} footer={7}>
        <AllDoctorsComp />
      </Layouts>
    </AuthenticatedComponent>
  );
};

export default AllDoctors;
