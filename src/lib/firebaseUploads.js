// Firebase Storage uploads for the two generated PDFs (prescriptions and
// invoices).
//
// These live in their own module, not in src/utils.js, because utils.js is
// imported by the app shell (Layouts, _app, commonUi, safeJsonParse in the
// doctor/admin screens). A top-level `firebase/storage` + `lib/firebase` import
// there put the whole Firebase SDK (app + storage + messaging) into the initial
// bundle of *every* page. Only the two components that actually upload now pay
// for it.
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { invoice_img_path, prescription_img_path } from "../constant";
import { storage } from "../../lib/firebase";
import { v4 as uuidv4 } from "uuid";

export const sendPrescriptionToFirebase = async (file, details) => {
  const storageRef = ref(
    storage,
    `${prescription_img_path}/patient=${details.patientName},doctor=${
      details.doctorName
    }_${uuidv4()}`
  );
  const metadata = {
    contentType: file.type || "application/pdf",
  };
  const snapshot = await uploadBytes(storageRef, file, metadata);
  const url = await getDownloadURL(snapshot.ref);
  return url;
};

/**
 * Uploads a generated invoice PDF to Firebase Storage and returns its download
 * URL - the invoice twin of `sendPrescriptionToFirebase` above, so both documents
 * are produced the same way: html2canvas + jsPDF in the browser, uploaded here,
 * and only the URL is stored in Mongo.
 *
 * @param {Blob} file - the jsPDF output blob
 * @param {object} details - `{ invoiceNumber, patientName }`, used in the path
 * @returns {Promise<string>} Firebase download URL
 */
export const sendInvoiceToFirebase = async (file, details) => {
  const storageRef = ref(
    storage,
    `${invoice_img_path}invoiceNo=${details.invoiceNumber},patient=${
      details.patientName || "NA"
    }_${uuidv4()}`
  );
  const metadata = {
    contentType: file.type || "application/pdf",
  };
  const snapshot = await uploadBytes(storageRef, file, metadata);
  const url = await getDownloadURL(snapshot.ref);
  return url;
};
