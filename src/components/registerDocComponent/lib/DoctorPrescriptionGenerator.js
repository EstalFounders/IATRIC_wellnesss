// DocPrescriptionGeneratePdf.js
import React, { useEffect, useRef, useState } from "react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { Button } from "react-bootstrap";
import { api, style_schema, color_schema, contact_no, imageBlurDataUrl } from "../../../constant";
import Preloader from "../../Preloader";
import Image from "next/image";
import { capitalize, formatData } from "../utils/helper";
import CircleLoader from "../../circleLoader";
import { sendPrescriptionToFirebase } from "../../../lib/firebaseUploads";
import { markPrescriptionSigned } from "../utils/prescriptionApi";
import { stampDataUrl, drawStampOnPdf } from "./DoctorStampGenerator";
import { hasAdviceContent, sanitizeAdviceHtml } from "./adviceHtml";
import { doctorDisplayName } from "../../../utils/doctorName";
import { AiOutlineGlobal } from "react-icons/ai";
import { MdEmail, MdPhone } from "react-icons/md";

/**
 * STANDARD PRESCRIPTION FORMAT (applies to every doctor profile, existing and
 * newly added). The sheet is printed in this exact block order so that the PDF
 * always matches the on-screen form in `prescriptionComp.js`:
 *
 *   1. Green header bar + HealthPath watermark
 *   2. Logo (left) + doctor identity (right) — degree comes from the doctor's
 *      `educationTraining`; this header's own registration line is only printed
 *      when the profile carries a `doctorRegistrationNo` (no hard-coded fallback)
 *   2b. The stamp below repeats the same identity as three blue lines:
 *      name / area of expertise / `Reg. No:` (`lib/DoctorStampGenerator.js`).
 *      The stamp's registration row is compulsory, so it prints for every
 *      profile and reads `Reg. No: Not provided` until the number is filled in -
 *      unlike the header line in 2 above, which stays hidden while it is blank.
 *   3. Patient details (left) + date (right)
 *   4. History — HOPI / provisional diagnosis, known case / known allergy
 *   5. Rx mark + Medicines table
 *   6. Diagnosis & advice (Advice + Notes)
 *   7. Test advices
 *   8. Signature + stamp
 *   8b. Disclaimer — 5 legal points in a pale company-gold box (replaced the old
 *      single "Not For Medico Legal Purpose" line)
 *   9. Footer (website / email / phone)
 *
 * Keep this order here only: this one component renders the prescription for
 * all doctors, so no per-doctor template exists or should be introduced.
 */

const PDF_WIDTH = 720; // design width of #pdfContainer (px)
const A4_WIDTH_MM = 210; // A4 width in mm - used to map DOM rects into PDF units

// A sheet is one A4 page by design (1018 px tall at the 720 px design width). A
// real prescription passes that as soon as it has three medicines, so a small
// overflow is absorbed by shrinking the whole sheet uniformly - 12 % is invisible
// (a 15 px line still prints at ~10 pt) and keeps the disclaimer off a second
// page. Anything longer keeps its exact size and is paginated instead.
const SINGLE_PAGE_TOLERANCE = 1.12;

// Where the stamp/signature go if a DOM rect can't be measured for any reason.
const STAMP_FALLBACK_MM = { x: 150, y: 248, w: 45, h: 27 };
const SIGNATURE_FALLBACK_MM = { x: 150, y: 222, w: 42, h: 25 };

// The two marks that are embedded into the PDF as real images instead of being
// left to the html2canvas raster (html2canvas stretched/mis-sized the next/image
// copies and ignored their `mix-blend-mode`). The natural pixel size keeps their
// aspect ratio on the page, whatever the DOM box happens to be.
const LOGO_SRC = "/images/Doctor/prescriptionlogo.jpg";
const LOGO_NATURAL = { w: 893, h: 828 };
const RX_SRC = "/images/Doctor/RXIcon.png";
const RX_NATURAL = { w: 512, h: 512 };

// Section labels on the sheet (Patient id / HOPI / Known Case of / Provisional
// diagnosis / History of known allergy / Advice / Test advices) print bold, so
// they stay readable on a printed or scanned copy of the prescription.
const LABEL_WEIGHT = 700;

// Legal disclaimer printed at the foot of every prescription. It replaced the
// single "Not For Medico Legal Purpose" line, which is now its last point.
const PRESCRIPTION_DISCLAIMER = [
  "The information and advice provided here is provisional in nature as it is based on the limited information made available by the patient.",
  "The patient is advised to visit in person for thorough examination at the earliest.",
  "The information is confidential in nature and for recipient's use only.",
  "The Prescription is generated on a Teleconsultation.",
  "Not valid for medico-legal purpose.",
];

// Company gold (#916f38) at a light tint - the box the disclaimer prints in.
const DISCLAIMER_BG = "#fdf6e4";
const DISCLAIMER_BORDER = "#e3cf9f";
const DISCLAIMER_TEXT = "#6b5526";

// Map an element's on-screen box to millimetres relative to the print container.
const getMmRect = (node, container) => {
  if (!node || !container) return null;
  const c = container.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  if (!c.width || !r.width || !r.height) return null;
  const scale = A4_WIDTH_MM / c.width;
  return {
    x: (r.left - c.left) * scale,
    y: (r.top - c.top) * scale,
    w: r.width * scale,
    h: r.height * scale,
  };
};

// Fit a `naturalW x naturalH` image inside `box` (millimetres) without ever
// stretching it: the mark keeps its own aspect ratio and is centred in the box,
// so a distorted DOM box can never produce a stretched mark in the PDF.
const fitContain = (box, naturalW, naturalH) => {
  if (!box || !naturalW || !naturalH) return box;
  const scale = Math.min(box.w / naturalW, box.h / naturalH);
  const w = naturalW * scale;
  const h = naturalH * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
};

// Never capture before images finish loading - on mobile a slow blob would come out blank.
const waitForImages = async (root) => {
  if (!root) return;
  const images = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    images.map((img) =>
      img.decode
        ? img.decode().catch(() => {})
        : Promise.resolve()
    )
  );
};

// Turn a signature scan into a PNG with the white paper knocked out, so the PDF looks
// the same as the preview's `mix-blend-mode: multiply` on every PDF viewer.
const urlToTransparentPngDataUrl = (url) =>
  new Promise((resolve) => {
    if (!url || typeof document === "undefined") return resolve(null);
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.data.length; i += 4) {
          const luminance =
            (data.data[i] + data.data[i + 1] + data.data[i + 2]) / 3;
          if (luminance > 235) {
            data.data[i + 3] = 0; // pure paper -> fully transparent
          } else if (luminance > 200) {
            data.data[i + 3] = Math.round(
              data.data[i + 3] * (1 - (luminance - 200) / 35)
            );
          }
        }
        ctx.putImageData(data, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch (error) {
        console.warn("Signature transparency pass failed:", error);
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });

// `chargeNotice` is `{ amount }` when this sheet is a manual one that still has
// to be paid for, and null otherwise (appointment sheets, Company providers,
// sheets that were already charged). The fee is taken on download/send, so the
// warning belongs next to those buttons rather than only in the editor card.
const DocPrescriptionGeneratePdf = ({
  data,
  onSigned,
  onSent,
  chargeNotice,
}) => {
  const [loading, setLoading] = useState(false);
  const [signNstampLoader, setSignNstampLoader] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState(null);
  const [signaturePng, setSignaturePng] = useState(null);
  // Letterhead logo + Rx mark as transparent PNG data URLs (white paper knocked
  // out), embedded straight into the PDF so html2canvas can't stretch or drop them.
  const [logoPng, setLogoPng] = useState(null);
  const [rxPng, setRxPng] = useState(null);
  const [stampUrl, setStampUrl] = useState(null);
  const [previewScale, setPreviewScale] = useState(1);

  // DOM anchors used to place the vector stamp / transparent signature in the PDF.
  const stampRef = useRef(null);
  const signatureRef = useRef(null);
  // DOM anchors of the two marks drawn as images on the page (see LOGO_SRC/RX_SRC).
  const logoRef = useRef(null);
  const rxRef = useRef(null);

  // The patient's copy is only released signed: `signPrescription` fetches the
  // signature and draws the stamp, so while either is missing they are the two
  // gates that keep Send / Download locked.
  const isSigned = Boolean(signatureUrl && stampUrl);

  useEffect(() => {
    const updateScale = () => {
      const padding = 32;
      const available = window.innerWidth - padding;
      setPreviewScale(available < PDF_WIDTH ? available / PDF_WIDTH : 1);
    };
    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, []);

  // Prepare the letterhead logo and the Rx mark once: fetch the original files
  // (not the down-scaled `/_next/image` variant) and knock the white paper out,
  // exactly like the signature. The PDF then gets a crisp, correctly proportioned
  // image at the measured DOM box instead of an html2canvas raster of a
  // `next/image` copy. A failed fetch simply leaves the old capture path in place.
  useEffect(() => {
    let cancelled = false;

    const loadMark = async (src) => {
      try {
        const response = await fetch(src);
        if (!response.ok) return null;
        const objectUrl = URL.createObjectURL(await response.blob());
        const png = await urlToTransparentPngDataUrl(objectUrl);
        URL.revokeObjectURL(objectUrl);
        return png;
      } catch (error) {
        console.warn(`Prescription mark ${src} could not be prepared:`, error);
        return null;
      }
    };

    Promise.all([loadMark(LOGO_SRC), loadMark(RX_SRC)]).then(([logo, rx]) => {
      if (cancelled) return;
      setLogoPng(logo);
      setRxPng(rx);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const signPrescription = () => {
    setSignNstampLoader(true);
    const fetchImage = async (firebasePath, setter) => {
      if (firebasePath) {
        try {
          const response = await fetch(
            `${api.getImageFomrFirebase}?imageUrl=${encodeURIComponent(firebasePath)}`,
          );
          if (response.ok) {
            const blob = await response.blob();
            await setter(URL.createObjectURL(blob));
          }
        } catch (error) {
          console.error(`Error fetching image:`, error);
        } finally {
          setSignNstampLoader(false);
        }
      } else {
        setter(null);
      }
    };

    if (data.doctorSignatureUrl) {
      fetchImage(data.doctorSignatureUrl, async (url) => {
        setSignatureUrl(url);
        setSignaturePng(await urlToTransparentPngDataUrl(url));
      });
    }

    const dynamicStampUrl = stampDataUrl({
      name: data.doctorName,
      // The stamp shows the doctor's primary speciality (`expertise`), not the
      // joined `serviceOffered` list used by the sheet header above.
      specialization: data.doctorExpertise || "",
      // The stamp's Reg. No row is compulsory: `DoctorStampGenerator` prints the
      // number here or its "Not provided" placeholder - never a borrowed number.
      regNo: data.doctorRegNo || "",
    });
    setStampUrl(dynamicStampUrl);
    setSignNstampLoader(false);

    // Tell the panel the sheet is signed now: a draft becomes "signed" (still
    // editable) but is never marked "sent" - only WhatsApp delivery does that.
    // Persisted (not just local) so the history list and the "missing signature"
    // badge agree with what the doctor just did.
    if (data.prescriptionId) {
      markPrescriptionSigned({ doctorId: data.doctorId, id: data.prescriptionId })
        .then(() => onSigned?.({}))
        .catch((error) => console.error("Failed to record the signature:", error));
    }

    return () => {
      if (signatureUrl) URL.revokeObjectURL(signatureUrl);
    };
  };

  const generateCanvas = async () => {
    const element = document.getElementById("pdfContainer");
    const originalTransform = element.style.transform;
    element.style.transform = "none";

    // Wait for every image so a slow-loading signature/stamp is never captured blank.
    await waitForImages(element);

    // Rect measurement happens with the mobile preview transform removed, so the
    // millimetre mapping matches the captured (untransformed) layout exactly.
    const stampRect = getMmRect(stampRef.current, element);
    const signatureRect = getMmRect(signatureRef.current, element);
    // Only measured for marks that really will be embedded as images - if the
    // fetch failed they stay in the raster like they used to.
    const logoRect = logoPng ? getMmRect(logoRef.current, element) : null;
    const rxRect = rxPng ? getMmRect(rxRef.current, element) : null;

    // Hide the DOM copies: the PDF gets a crisp vector stamp, a pre-multiplied
    // signature and the logo/Rx as high-resolution PNGs instead (html2canvas
    // clips/mis-sizes <img> SVGs, ignores mix-blend-mode and stretched the
    // next/image copies, which is what made the stamp look cut off and the Rx
    // print at the wrong size).
    const hidden = [];
    [
      stampRef.current,
      // Only hide the marks the PDF really re-draws. A failed transparency pass
      // (`signaturePng === null`, e.g. a tainted canvas on a slow image) used to
      // hide the signature from the raster *and* skip the PDF copy, so the
      // patient's sheet came out unsigned while the preview showed the
      // signature. Leaving it in the raster is always better than dropping it.
      signaturePng && signatureRef.current,
      logoRect && logoRef.current,
      rxRect && rxRef.current,
    ].forEach((node) => {
      if (node) {
        hidden.push([node, node.style.visibility]);
        node.style.visibility = "hidden";
      }
    });

    let canvas;
    try {
      canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        windowWidth: PDF_WIDTH,
        scrollY: -window.scrollY,
      });
    } finally {
      hidden.forEach(([node, previous]) => {
        node.style.visibility = previous;
      });
      element.style.transform = originalTransform;
    }

    return {
      canvas,
      rects: { stampRect, signatureRect, logoRect, rxRect },
    };
  };

  const canvasToPDF = (canvas, rects = {}) => {
    const doc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // One sheet pixel is `1 / pixelsPerMm` millimetres, so the sheet prints at
    // exactly 210 mm wide with the proportions it has in the preview.
    const pixelsPerMm = canvas.width / pageWidth;
    const contentHeightMm = canvas.height / pixelsPerMm;
    // A sheet is one A4 page by design (720 px wide, 1018 px = 297 mm tall), and a
    // real prescription passes that as soon as it has three medicines - ten
    // medicines already capture at 1601 px = 467 mm. So:
    //   * a small overflow shrinks the whole sheet uniformly onto one page (never
    //     upscale), and
    //   * anything longer is sliced into A4 pages exactly like the invoice PDF
    //     (`src/lib/invoice/invoicePdf.js`) instead of being squeezed.
    // Both cases keep the raster and the marks on one scale - the old code drew
    // the raster 210 x 297 mm whatever the canvas was and left the logo / Rx /
    // signature / stamp at their unscaled millimetre boxes, so the raster lost up
    // to 37 % of its height while the marks stayed put: each mark slid down the
    // page, and a mark below 297 mm (the signature and the stamp of every real
    // prescription) was drawn off the page and never printed at all.
    const sheetScale =
      contentHeightMm > pageHeight &&
      contentHeightMm <= pageHeight * SINGLE_PAGE_TOLERANCE
        ? pageHeight / contentHeightMm
        : 1;
    // Sheet pixels covered by one page. The marks are mapped with the millimetre
    // equivalent of this same stride, so a mark can never drift from the row it
    // belongs to.
    const sliceHeight = Math.floor((pageHeight / sheetScale) * pixelsPerMm);
    const pageStrideMm = (sliceHeight / pixelsPerMm) * sheetScale;

    let offset = 0;
    let page = 0;
    while (offset < canvas.height) {
      const height = Math.min(sliceHeight, canvas.height - offset);
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = height;
      const context = slice.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, slice.width, slice.height);
      context.drawImage(
        canvas,
        0,
        offset,
        canvas.width,
        height,
        0,
        0,
        canvas.width,
        height,
      );

      if (page > 0) doc.addPage();
      doc.addImage(
        slice.toDataURL("image/png"),
        "PNG",
        0,
        0,
        pageWidth,
        (height / pixelsPerMm) * sheetScale,
      );

      offset += height;
      page += 1;
    }

    // Place one mark on the page that carries its sheet position. A mark that
    // straddles a page break is drawn on both pages inside a clip, so it splits
    // exactly where the raster above it splits - never moved, never dropped.
    const place = (rawBox, draw) => {
      if (!rawBox) return;
      const box = {
        x: rawBox.x * sheetScale,
        y: rawBox.y * sheetScale,
        w: rawBox.w * sheetScale,
        h: rawBox.h * sheetScale,
      };
      const first = Math.max(0, Math.floor(box.y / pageStrideMm));
      const last = Math.min(
        doc.getNumberOfPages() - 1,
        Math.floor((box.y + box.h) / pageStrideMm),
      );
      for (let index = first; index <= last; index += 1) {
        doc.setPage(index + 1);
        doc.saveGraphicsState();
        doc.rect(0, 0, pageWidth, pageHeight, null);
        doc.clip();
        doc.discardPath();
        draw(box.x, box.y - index * pageStrideMm, box.w, box.h);
        doc.restoreGraphicsState();
      }
    };

    // ── Letterhead logo + Rx mark: embedded PNGs at the measured DOM boxes ──────
    // Full-resolution source (893 / 512 px) fitted with `contain`, so the marks
    // keep their aspect ratio and can never come out stretched like the
    // html2canvas copies did. The logo's white paper is already knocked out, so
    // it sits on the watermark exactly like the preview's `multiply`.
    if (logoPng && rects.logoRect) {
      const logoBox = fitContain(rects.logoRect, LOGO_NATURAL.w, LOGO_NATURAL.h);
      place(logoBox, (x, y, w, h) =>
        doc.addImage(logoPng, "PNG", x, y, w, h),
      );
    }
    if (rxPng && rects.rxRect) {
      const rxBox = fitContain(rects.rxRect, RX_NATURAL.w, RX_NATURAL.h);
      place(rxBox, (x, y, w, h) => doc.addImage(rxPng, "PNG", x, y, w, h));
    }

    // ── Stamp: drawn as real PDF vectors, positioned from the DOM rect ──────────
    // Immune to the raster-capture sizing/clipping that hit the SVG <img>.
    place(rects.stampRect || STAMP_FALLBACK_MM, (x, y, w, h) =>
      drawStampOnPdf(
        doc,
        {
          // Exactly the three fields of the on-screen stamp above; a blank `regNo`
          // makes the generator print its "Not provided" row, never a fake number.
          name: data.doctorName,
          specialization: data.doctorExpertise || "",
          regNo: data.doctorRegNo || "",
        },
        x,
        y,
        w,
        h,
      ),
    );

    // ── Signature: PNG with the white paper already knocked out ────────────────
    if (signaturePng) {
      const sigBox = rects.signatureRect || SIGNATURE_FALLBACK_MM;
      place(sigBox, (x, y, w, h) =>
        doc.addImage(signaturePng, "PNG", x, y, w, h),
      );
    }

    return doc;
  };

  const handleDownloadPDF = async () => {
    if (!isSigned) {
      window.alert("Please sign the prescription before downloading.");
      return;
    }
    setLoading(true);
    try {
      const { canvas, rects } = await generateCanvas();
      const doc = canvasToPDF(canvas, rects);
      const blob = doc.output("blob");

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `Prescription_${data.patientName}_${Date.now()}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);

      const prescriptionUrl = await sendPrescriptionToFirebase(blob, {
        patientName: data.patientName,
        doctorName: data.doctorName,
      });
      if (prescriptionUrl) {
        // The saved copy is what the history screen shows for a sent
        // prescription, so the panel has to know its URL. (The old request sent
        // only `appointmentId` + URL, which failed schema validation on a manual
        // prescription and swallowed the error.)
        if (data.prescriptionId) {
          try {
            await markPrescriptionSigned({
              doctorId: data.doctorId,
              id: data.prescriptionId,
              pdfUrl: prescriptionUrl,
            });
          } catch (error) {
            console.error("Failed to link the downloaded PDF:", error);
          }
        }
        onSigned?.({ pdfUrl: prescriptionUrl });
      }
    } catch (error) {
      console.error("PDF download error:", error);
      window.alert("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePDF = async () => {
    if (!isSigned) {
      window.alert("Please sign the prescription before sending.");
      return;
    }
    setLoading(true);
    try {
      const { canvas, rects } = await generateCanvas();
      const doc = canvasToPDF(canvas, rects);
      const blob = doc.output("blob");

      const prescriptionUrl = await sendPrescriptionToFirebase(blob, {
        patientName: data.patientName,
        doctorName: data.doctorName,
      });
      if (!prescriptionUrl)
        throw new Error("Failed to upload PDF to Firebase.");

      const response = await fetch(api.prescriptionCall, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: data.appointmentId,
          // Ties the delivery to the row the doctor edited, so a manual
          // prescription (no booking) is still updated instead of duplicated.
          prescriptionId: data.prescriptionId,
          prescriptionUrl,
          patientNo: data.patientNo || "",
          name: data.patientName || "",
          prescriptionDetails: {
            doctorId: data.doctorId,
            doctorName: data.doctorName,
            doctorPhone: data.doctorMobNo,
            doctorRegistrationNo: data.doctorRegNo,
            doctorSpeciality: data.doctorSepecialization,
            doctorExpertise: data.doctorExpertise,
            doctorStampUrl: data.doctorStampUrl,
            doctorSignatureUrl: data.doctorSignatureUrl,
            patientId: data.patientId,
            patientName: data.patientName,
            patientAge: data.age,
            patientGender: data.gender,
            patientPhone: data.patientNo,
            chiefComplaints: data.cheifCompalaints,
            diagnosis: data.provisionalDiagnosis,
            medicalHistory: data.knownCases,
            allergies: data.anyDrugAllergy,
            knownCases: data.knownCases,
            underTreatmentSince: data.underTreatmentSince,
            lastHealthTest: data.lastHealthTest,
            medicines: data.medicineInfo,
            tests: data.testAdvices,
            advice: data.advices,
            advicesHtml: data.advicesHtml,
            notes: data.notes,
            notesHtml: data.notesHtml,
            followUpDate: data.followUpDate,
            // Exact snapshot, so the history screen can re-render this sheet.
            formData: data,
          },
        }),
      });

      if (response.ok) {
        const result = await response.json();
        // The appointment only becomes COMPLETED when the message really went
        // out, so never tell the doctor "sent" on a failed delivery.
        if (result.sent) {
          window.alert("Prescription sent successfully.");
        } else {
          window.alert(
            "Prescription saved, but the WhatsApp message could not be delivered. The appointment is still open.",
          );
        }
        // The panel refreshes either way: a failed delivery leaves the record
        // editable ("signed"), a successful one locks it for good ("sent").
        onSent?.({ sent: Boolean(result.sent), pdfUrl: prescriptionUrl });
      } else {
        window.alert("Something went wrong. Please try again.");
      }
    } catch (error) {
      console.error("PDF generation/upload error:", error.message);
      window.alert("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const adviceItems = data.advices
    ? String(data.advices)
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  // The advice box is a small rich-text field (bold / underline / tables), so it
  // is stored as `advicesHtml` and printed as HTML - html2canvas captures the
  // sheet, so nothing has to be re-drawn for the PDF. `advices` (plain text) is
  // still the fallback for data saved before the editor existed, and the empty
  // tables a doctor inserted but never filled in are dropped here.
  const adviceHtml = sanitizeAdviceHtml(data.advicesHtml || "", {
    dropEmptyTables: true,
  });
  const showRichAdvice = hasAdviceContent(adviceHtml);

  // The Notes box uses the same rich field, so it prints the same way (and the
  // plain `notes` string stays the fallback for older saved data / JSON APIs).
  const notesHtml = sanitizeAdviceHtml(data.notesHtml || "", {
    dropEmptyTables: true,
  });
  const showRichNotes = hasAdviceContent(notesHtml);

  const BORDER = "1px solid #aaa";
  const BOLD_BORDER = "2px solid #555";
  const GREEN = color_schema.green;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width: "100%",
        fontFamily: style_schema.font_family || "TT Ramillas, serif",
      }}
    >
      {/* Rich advice markup comes from the doctor's editor, so its table/list
          styling lives here instead of inline styles on the injected HTML.
          html2canvas reads the computed styles, so preview === PDF. */}
      <style>{`
        .rx-advice-rich p,
        .rx-advice-rich div {
          margin: 0;
        }
        .rx-advice-rich ul,
        .rx-advice-rich ol {
          margin: 0 0 0 18px;
          padding: 0;
        }
        .rx-advice-rich table {
          width: 100%;
          max-width: 100%;
          margin: 6px 0;
          font-size: 13px;
          border-collapse: collapse;
          table-layout: fixed;
        }
        .rx-advice-rich th,
        .rx-advice-rich td {
          padding: 4px 6px;
          vertical-align: top;
          border: 1px solid #aaa;
          word-break: break-word;
          overflow-wrap: anywhere;
        }
      `}</style>


      {/* Scaled preview wrapper */}
      <div
        style={{
          width: `${PDF_WIDTH * previewScale}px`,
          height: "auto",
          overflow: "visible",
          boxShadow: "0 2px 16px rgba(0,0,0,0.18)",
        }}
      >
        <div
          id="pdfContainer"
          style={{
            transformOrigin: "top left",
            transform: `scale(${previewScale})`,
            width: `${PDF_WIDTH}px`,
            height: "auto",
            backgroundColor: "#ffffff",
            boxSizing: "border-box",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
              1. TOP GREEN HEADER BAR
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          <div
            style={{ height: "12px", backgroundColor: GREEN, width: "100%" }}
          />

          {/* WATERMARK — absolute, covers full page */}
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              textAlign: "center",
              userSelect: "none",
              whiteSpace: "nowrap",
              pointerEvents: "none",
              zIndex: 0,
            }}
          >
            <div
              style={{
                fontSize: "92px",
                fontWeight: 900,
                color: "rgba(59,95,29,0.08)",
                fontFamily: "Georgia, serif",
                letterSpacing: "-2px",
                lineHeight: 1,
              }}
            >
              HealthPath
            </div>
            <div
              style={{
                fontSize: "30px",
                fontWeight: 700,
                color: "rgba(210,185,150,0.10)",
                fontFamily: "Georgia, serif",
                marginTop: "4px",
              }}
            >
              Your path to healthy living
            </div>
          </div>

          {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
              MAIN CONTENT (above watermark)
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          <div style={{ position: "relative", zIndex: 1, padding: "0 32px" }}>
            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                2. LOGO (left) + DOCTOR INFO (right)
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                // padding: "14px 0 14px 0",
              }}
            >
              {/* Intrinsic 893x828; the props carry the real ratio so `height:
                  auto` keeps the logo at 180x167 like the original <img> did.
                  (height={300} + CSS width only made next/image print a 300px
                  tall, stretched logo that pushed the whole sheet down.) The
                  wrapper is the anchor the PDF measures; `objectFit` keeps the
                  preview mark unstretched too. */}
              <div ref={logoRef} style={{ lineHeight: 0 }}>
                <Image
                  src={LOGO_SRC}
                  alt="HealthPath Logo"
                  width={LOGO_NATURAL.w}
                  height={LOGO_NATURAL.h}
                  priority={false}
                  loading="lazy"
                  style={{
                    width: "180px",
                    height: "auto",
                    objectFit: "contain",
                    display: "block",
                    mixBlendMode: "multiply",
                  }}
                />
              </div>
              <div style={{ textAlign: "right", lineHeight: "1.5" }}>
                <div
                  style={{ fontSize: "16px", fontWeight: 700, color: "#111" }}
                >
                  {doctorDisplayName(capitalize(data.doctorName))}
                </div>
                <div style={{ fontSize: "15px", color: "#222" }}>
                  {data.doctorSepecialization
                    ? data.doctorSepecialization.split(",")[0].trim()
                    : "Family Physician"}
                </div>
                {data.doctorRegNo && (
                  <div style={{ fontSize: "15px", color: "#222" }}>
                    Reg no : {data.doctorRegNo}
                  </div>
                )}
              </div>
            </div>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                3. PATIENT DETAILS (left) + DATE (right)
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                // borderTop: BOLD_BORDER,
                borderBottom: BOLD_BORDER,
                padding: "8px 0",

                fontSize: "15px",
              }}
            >
              <div style={{ lineHeight: "1.6" }}>
                <div>
                  <span style={{ fontWeight: LABEL_WEIGHT }}>Patient id:</span>
                  &nbsp;{data.patientId}
                </div>
                <div>
                  {data.patientName}&nbsp;,&nbsp;{data.age}&nbsp;yr&nbsp;,&nbsp;
                  {data.gender ? data.gender.slice(0, 1).toUpperCase() : ""}
                </div>
              </div>
              <div style={{ fontSize: "15px" }}>{formatData(new Date())}</div>
            </div>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                4. ILLNESS / ALLERGY 2-COLUMN ROW
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div
              style={{
                display: "flex",
                marginTop: "10px",
                paddingBottom: "10px",
                borderBottom: BORDER,
                fontSize: "15px",
              }}
            >
              <div style={{ flex: 1, paddingRight: "20px", lineHeight: "1.6" }}>
                <div style={{ fontWeight: LABEL_WEIGHT }}>
                  HOPI (History of present illness)
                </div>
                <div style={{ marginBottom: "8px" }}>
                  {data.cheifCompalaints || "—"}
                </div>
                <div style={{ fontWeight: LABEL_WEIGHT }}>Provisional diagnosis</div>
                <div>
                  {data.provisionalDiagnosis || data.underTreatmentSince || "—"}
                </div>
              </div>
              <div style={{ flex: 1, paddingLeft: "20px", lineHeight: "1.6" }}>
                <div style={{ fontWeight: LABEL_WEIGHT }}>Known Case of</div>
                <div style={{ marginBottom: "8px" }}>
                  {data.knownCases || "NA"}
                </div>
                <div style={{ fontWeight: LABEL_WEIGHT }}>History of known allergy</div>
                <div>{data.anyDrugAllergy || "NA"}</div>
              </div>
            </div>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                5. RX ICON ROW
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div style={{ marginTop: "8px", marginBottom: "4px" }}>
              {/* 512x512 source, printed at 34x34. Both dimensions must be set:
                  next/image emits the width/height props as HTML attributes, so a
                  CSS width alone left the 300px attribute height in place and the
                  mark stretched into a full-page-height black strip. The
                  inline-block wrapper is the box the PDF measures. */}
              <div ref={rxRef} style={{ lineHeight: 0, display: "inline-block" }}>
                <Image
                  src={RX_SRC}
                  alt="Rx"
                  width={34}
                  height={34}
                  priority={false}
                  loading="lazy"
                  style={{
                    width: "34px",
                    height: "34px",
                    objectFit: "contain",
                    display: "block",
                    mixBlendMode: "multiply",
                  }}
                />
              </div>
            </div>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                6. MEDICINE TABLE
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                border: "1px solid #bbb",
                fontSize: "14px",
                backgroundColor: "transparent",
              }}
            >
              <thead>
                <tr style={{ borderBottom: "1px solid #bbb" }}>
                  {[
                    ["S No.", "5%", "center"],
                    ["Medicine Name", "20%", "left"],
                    ["Generic Name", "20%", "left"],
                    ["Dosage", "38%", "left"],
                    ["Duration", "17%", "left"],
                  ].map(([label, width, align]) => (
                    <th
                      key={label}
                      style={{
                        width,
                        padding: "5px 8px",
                        textAlign: align,
                        fontWeight: 700,
                        // Opaque header: the centred page watermark sits behind
                        // this row, so a transparent header made the column
                        // labels unreadable.
                        background: "#fff",
                      }}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.medicineInfo.map((item, idx) => (
                  <tr key={idx} style={{ background: "transparent" }}>
                    <td
                      style={{
                        padding: "5px 8px",
                        textAlign: "center",
                        background: "transparent",
                      }}
                    >
                      {idx + 1}.
                    </td>
                    <td
                      style={{ padding: "5px 8px", background: "transparent" }}
                    >
                      {item.medicineName}
                    </td>
                    <td
                      style={{ padding: "5px 8px", background: "transparent" }}
                    >
                      {item.medicineGeneric || "—"}
                    </td>
                    <td
                      style={{
                        padding: "5px 8px",
                        lineHeight: "1.5",
                        background: "transparent",
                      }}
                    >
                      {item.noOfTimes && item.frequency && (
                        <div>
                          {item.noOfTimes === "1"
                            ? "Once"
                            : item.noOfTimes === "2"
                              ? "Twice"
                              : `${item.noOfTimes} times`}{" "}
                          daily
                        </div>
                      )}
                      {(item.medicationSchedule || item.time) && (
                        <div style={{ color: "#444" }}>
                          (
                          {[item.medicationSchedule, item.time]
                            .filter(Boolean)
                            .join(" ")}
                          )
                        </div>
                      )}
                      {item.dosage && item.unit && (
                        <div style={{ color: "#666", fontSize: "13px" }}>
                          {item.dosage} {item.unit}
                        </div>
                      )}
                    </td>
                    <td
                      style={{ padding: "5px 8px", background: "transparent" }}
                    >
                      {item.days} days
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                 7. TEST ADVICE + ADVICE, followed by SIGN + STAMP
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: "16px",
                fontSize: "15px",
                paddingBottom: "16px",
              }}
            >
              {/* Left: diagnosis & advice, then test advices — the same order as
                  the on-screen form and the standard block order documented at
                  the top of this file (every doctor profile prints this). */}
              <div style={{ flex: 1, paddingRight: "16px" }}>
                <div style={{ fontWeight: LABEL_WEIGHT }}>Advice &ndash;</div>
                {showRichAdvice ? (
                  <div
                    className="rx-advice-rich"
                    style={{
                      marginLeft: "20px",
                      lineHeight: "1.7",
                      // A long unbroken word or a wide table can never push the
                      // sheet past A4 - it wraps/shrinks inside this column.
                      wordBreak: "break-word",
                      overflowWrap: "anywhere",
                    }}
                    // Sanitised above: whitelist-only markup, no styles/handlers.
                    dangerouslySetInnerHTML={{ __html: adviceHtml }}
                  />
                ) : (
                  adviceItems.map((item, i) => (
                    <div
                      key={i}
                      style={{ marginLeft: "20px", lineHeight: "1.7" }}
                    >
                      {item}
                    </div>
                  ))
                )}
                {showRichNotes ? (
                  <div
                    className="rx-advice-rich"
                    style={{
                      marginLeft: "20px",
                      lineHeight: "1.7",
                      wordBreak: "break-word",
                      overflowWrap: "anywhere",
                    }}
                    // Sanitised above, exactly like the advice block.
                    dangerouslySetInnerHTML={{ __html: notesHtml }}
                  />
                ) : (
                  data.notes && (
                    <div style={{ marginLeft: "20px", lineHeight: "1.7" }}>
                      {data.notes}
                    </div>
                  )
                )}
                <div style={{ marginTop: "8px" }}>
                  <span style={{ fontWeight: LABEL_WEIGHT }}>Test advices</span>
                  &nbsp;&ndash;&nbsp;
                  <span>
                    {Array.isArray(data.testAdvices)
                      ? data.testAdvices.filter(Boolean).join(", ") || "NA"
                      : data.testAdvices?.trim() || "NA"}
                  </span>
                </div>
              </div>

              {/* Right: signature + stamp */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-end",
                  gap: "8px",
                  minWidth: "110px",
                  alignSelf: "flex-end",
                  marginTop: "8px",
                }}
              >
                {signNstampLoader && <CircleLoader />}
                {signatureUrl && (
                  <div ref={signatureRef} style={{ lineHeight: 0 }}>
                    <Image
                      placeholder="blur"
                      blurDataURL={imageBlurDataUrl}
                      src={signatureUrl}
                      alt="Doctor Signature"
                      width={100}
                      height={65}
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </div>
                )}
                {stampUrl && (
                  <div ref={stampRef} style={{ lineHeight: 0 }}>
                    <Image
                      placeholder="blur"
                      blurDataURL={imageBlurDataUrl}
                      src={stampUrl}
                      alt="Doctor Stamp"
                      width={100}
                      height={65}
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                8. DISCLAIMER — the legal points, in the company's light yellow
            ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div
              style={{
                marginTop: "10px",
                padding: "7px 10px 8px",
                backgroundColor: DISCLAIMER_BG,
                border: `1px solid ${DISCLAIMER_BORDER}`,
                borderRadius: "3px",
                fontSize: "9px",
                lineHeight: "1.45",
                color: DISCLAIMER_TEXT,
                textAlign: "left",
              }}
            >
              <div
                style={{
                  fontWeight: LABEL_WEIGHT,
                  fontSize: "10px",
                  marginBottom: "3px",
                }}
              >
                Disclaimer
              </div>
              <ol style={{ margin: 0, paddingLeft: "14px" }}>
                {PRESCRIPTION_DISCLAIMER.map((point) => (
                  <li key={point} style={{ marginBottom: "1px" }}>
                    {point}
                  </li>
                ))}
              </ol>
            </div>
          </div>
          {/* end main content */}

          {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
              9. BOTTOM GREEN FOOTER BAR
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          <div
            style={{
              // backgroundColor: GREEN,
              color: "#8c8686",
              display: "flex",
              justifyContent: "space-around",
              alignItems: "center",
              padding: "10px 0px",
              fontSize: "16px",
              fontWeight: "bold",
              gap: "12px",
            }}
          >
            <span>
              <AiOutlineGlobal size={23} />
              healthpath.co.in
            </span>
            <span>
              <MdEmail size={23} /> customercare@healthpath.co.in
            </span>
            {/* Patient-facing sheet: the customer-support number, not the
                staff/doctor helpline (that one lives in the doctor panel). */}
            <span>
              <MdPhone size={23} /> {contact_no}
            </span>
          </div>
          <div
            style={{ height: "12px", backgroundColor: GREEN, width: "100%" }}
          />
        </div>
        {/* end pdfContainer */}
      </div>
      {/* end preview wrapper */}

      {/* Same wording and colours as `.manualChargeNotice` in the editor, placed
          with the buttons so the fee is visible at the point it is charged. */}
      {chargeNotice && (
        <div
          role="status"
          style={{
            maxWidth: "560px",
            margin: "16px auto 0",
            padding: "12px 14px",
            background: "#fdf6e4",
            border: "1px solid #e3cf9f",
            borderLeft: "4px solid #b8860b",
            borderRadius: "10px",
            fontSize: "0.85rem",
            fontWeight: 600,
            lineHeight: 1.45,
            color: "#7d5c22",
            textAlign: "center",
          }}
        >
          Manual prescriptions incur a ₹{chargeNotice.amount} charge when
          downloaded or sent.
        </div>
      )}

      {/* Action buttons */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px",
          justifyContent: "center",
          padding: "20px 16px",
          width: "100%",
        }}
      >
        <Button
          onClick={handleCreatePDF}
          disabled={loading || !isSigned}
          title={isSigned ? undefined : "Sign the prescription first"}
          style={{ backgroundColor: color_schema.yellow, border: "none" }}
        >
          <strong>{loading ? "Sending..." : "Send PDF"}</strong>
        </Button>
        <Button
          onClick={handleDownloadPDF}
          disabled={loading || !isSigned}
          title={isSigned ? undefined : "Sign the prescription first"}
          style={{ backgroundColor: "#3a5e1c", border: "none" }}
        >
          <strong>Download PDF</strong>
        </Button>
        <Button
          onClick={signPrescription}
          disabled={loading || signNstampLoader}
          style={{ backgroundColor: color_schema.yellow, border: "none" }}
        >
          <strong>{signNstampLoader ? "Signing..." : "Sign PDF"}</strong>
        </Button>
      </div>

      {/* Send / Download stay locked until the signature and stamp are on the sheet. */}
      {!isSigned && (
        <div
          style={{
            fontSize: "13px",
            color: "#8a6d3b",
            textAlign: "center",
            padding: "0 16px 16px",
          }}
        >
          {!data.doctorSignatureUrl ? (
            <>
              No signature is saved on your profile yet &mdash; add your
              signature under Profile, then sign and send this prescription.
            </>
          ) : (
            <>
              Sign the prescription first &mdash; without the signature and stamp
              it can neither be sent nor downloaded.
            </>
          )}
        </div>
      )}

      <Preloader show={loading} />
    </div>
  );
};

export default DocPrescriptionGeneratePdf;
