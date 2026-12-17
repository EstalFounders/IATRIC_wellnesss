import Layouts from "../../src/layout/Layouts";
import AuthenticatedComponent from "../api/auth/authenticatedcomponent";
import JoinUsQueryComp from "../../src/components/superAdminComponent/JoinUsQueryComp";

// Super-admin "Join us applications" page: every submission of the public
// /join-us form (GET /api/joinUsQuery -> src/models/joinus.js).
const JoinUsApplications = () => {
  return (
    <AuthenticatedComponent>
      <Layouts header={7} footer={7}>
        <JoinUsQueryComp />
      </Layouts>
    </AuthenticatedComponent>
  );
};

export default JoinUsApplications;
