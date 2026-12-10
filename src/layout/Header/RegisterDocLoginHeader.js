import React, { useEffect, useState } from "react";
import { Col, Row } from "react-bootstrap";
import Image from "next/image";
import Navbar from "../../components/registerDocComponent/NavBarComponent/Navbar";
import RightSideMenu from "../../components/registerDocComponent/NavBarComponent/RightSideMenu";
import { doctor_info_local_storage, api, imageBlurDataUrl } from "../../constant";
import { safeJsonParse } from "../../utils";
import { signOut } from "next-auth/react";
import Preloader from "../../components/Preloader";
import LeaveRequestModel from "../../components/registerDocComponent/model/LeaveRequestModel";
import {
  readDoctorIsActive,
  setSessionDoctorActive,
  subscribeDoctorStatus,
} from "../../components/Common/DoctorProfile/lib/doctorStatus";

const RegisterDocLoginHeader = () => {
  const [leaveRequestModelShow, setLeaveRequestModelShow] = useState(false);
  const [loader, setLoader] = useState(false);
  const [statusError, setStatusError] = useState("");
  const DoctorInfo = safeJsonParse(
    sessionStorage.getItem(doctor_info_local_storage),
  );

  // Seeded in the effect below from the doctor's stored `isActive`; the seed
  // only covers the first paint (model default is active).
  const [doctorStatus, setDoctorStatus] = useState(true);

  // The profile form and its save flow moved to the dedicated profile page
  // (pages/registerDoc/profile.js -> DoctorProfilePage -> doctorProfileSubmit).

  const handleShowLeaveReqestModel = () => {
    setLeaveRequestModelShow(true);
  };
  const handleCloseLeaveReqestModel = () => {
    setLeaveRequestModelShow(false);
  };

  // Function to update the doctor's active status on the backend. Throws on a
  // failed request so the caller can roll its optimistic update back.
  const updateDoctorStatus = async (status) => {
    const doctorId = DoctorInfo?.user?._id ?? DoctorInfo?._id;

    const response = await fetch(`${api.updateDoctorStatus}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        doctorId,
        // A real boolean: the endpoint passes the value straight to
        // findByIdAndUpdate, where the string "false" would cast to true.
        isActive: status === true,
      }),
    });

    if (!response.ok) {
      throw new Error("Failed to update status");
    }

    return response.json();
  };

  // Handle toggle click
  const handleToggle = async () => {
    const previousStatus = doctorStatus;
    const newStatus = !previousStatus;

    setStatusError("");
    setDoctorStatus(newStatus); // Optimistically update the UI
    setSessionDoctorActive(newStatus); // Keep every other readout in sync

    try {
      await updateDoctorStatus(newStatus); // Update the backend
    } catch (error) {
      console.error("Error updating status:", error.message);
      setDoctorStatus(previousStatus);
      setSessionDoctorActive(previousStatus);
      setStatusError("Could not update your status. Please try again.");
    }
  };

  // Handle logout
  const handleLogout = async () => {
    try {
      // `redirect: false` keeps the browser away from the absolute callbackUrl
      // next-auth builds server-side (a stale NEXTAUTH_URL used to make that
      // http://localhost:3000/...).
      await signOut({ redirect: false });
    } catch (error) {
      console.error("Error during sign-out:", error);
    }
    // Perform logout actions (e.g., clearing session, redirecting). The
    // doctor's active status is deliberately left untouched: only the switch
    // (or the super admin) changes it.
    sessionStorage.removeItem(doctor_info_local_storage);
    // Relative target: resolved by the browser against the real domain.
    window.location.replace("/registerDoc/login");
  };

  const handleLeaveRequestSubmit = async (formData) => {
    //need to create client api call for leave request
    console.log(
      JSON.stringify(formData),
      "formdata on 138 in register Doc login header"
    );
    setLoader(true);
    try {
      const response = await fetch(
        `${api.leaveRequest}/?id=${DoctorInfo?.user?._id ?? DoctorInfo?._id}&name=${DoctorInfo?.user?.name ?? DoctorInfo?.name}`, // Use '&' to separate query parameters
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ formData }),
        }
      );

      const data = await response.json();
      setLoader(false);
      window.alert(data.message);
    } catch (error) {
      console.error("Error submitting update request:", error);
    }
  };

  // Initialise the switch from the doctor's stored `isActive` and follow any
  // later change (e.g. another doctor-panel page flipping it). This used to be
  // an effect that force-activated the doctor on every mount and reverted every
  // OFF toggle - it is gone on purpose: the switch is the only writer.
  useEffect(() => {
    setDoctorStatus(readDoctorIsActive());
    return subscribeDoctorStatus(setDoctorStatus);
  }, []);

  return (
    <Row className="bg-white border-bottom align-items-center">
      <Col xs={12} md={5} className="mt-4">
        {DoctorInfo && <Navbar />}
      </Col>
      <Col xs={12} md={5} className="py-3">
        <Image
          placeholder="blur"
          blurDataURL={imageBlurDataUrl}
          src="/images/logo.png"
          width={180}
          height={70}
          alt="mobile-logo"
          className="pt-2"
        />
      </Col>
      <Col className="mt-3">
        {/* Toggle Switch with Status Text */}
        <div className="d-flex flex-column align-items-center">
          <div
            className="toggle-switch"
            onClick={handleToggle}
            style={{
              display: "inline-flex",
              alignItems: "center",
              cursor: "pointer",
              width: "40px",
              height: "20px",
              borderRadius: "15px",
              backgroundColor: doctorStatus ? "green" : "gray",
              position: "relative",
            }}
          >
            <div
              className="toggle-knob"
              style={{
                position: "absolute",
                top: "2px",
                left: doctorStatus ? "20px" : "2px",
                width: "16px",
                height: "16px",
                borderRadius: "50%",
                backgroundColor: "white",
                transition: "left 0.2s ease",
              }}
            ></div>
          </div>
          <small className="mt-1" style={{ color: "black" }}>
            {doctorStatus ? "Active" : "Inactive"}
          </small>
          {statusError ? (
            <small className="mt-1 text-danger" role="alert">
              {statusError}
            </small>
          ) : null}
        </div>
      </Col>
      <Col className="mb-3">
        {DoctorInfo && (
          <div>
            <RightSideMenu
              user={DoctorInfo}
              onLogout={handleLogout}
              handleShowLeaveReqestModel={handleShowLeaveReqestModel}
            />
          </div>
        )}
      </Col>
      <div>
        <LeaveRequestModel
          show={leaveRequestModelShow}
          onClose={handleCloseLeaveReqestModel}
          onConfirm={handleLeaveRequestSubmit}
        />
      </div>
      {loader ? (
        <div>
          <Preloader />
        </div>
      ) : null}
    </Row>
  );
};

export default RegisterDocLoginHeader;
