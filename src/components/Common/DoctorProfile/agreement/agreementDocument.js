// agreementDocument.js
// Print / download for the Service Provider Onboarding Agreement sheet.
//
// Both actions work on the rendered sheet element (the same DOM the panel and
// the super-admin view show), so what is printed is exactly what was read -
// there is no second copy of the agreement text to keep in sync.
//
// PDF uses the same stack as the prescription (html2canvas + jsPDF, see
// lib/DoctorPrescriptionGenerator.js): the A4-proportioned sheet is rasterised
// and sliced across A4 pages. Printing goes through a throwaway window that
// carries a copy of the document's own stylesheets, because a `@media print`
// rule alone would leave the rest of the panel in the flow and pad the output
// with blank pages.
import html2canvas from "html2canvas";
import jsPDF from "jspdf";

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

/** Fire-and-forget print of `element` in an isolated window. */
export async function printAgreementSheet(element) {
  if (typeof window === "undefined" || !element) return;

  const printWindow = window.open("", "_blank", "width=1000,height=760");
  if (!printWindow) {
    // Popup blocked - fall back to the browser's own print dialog, where the
    // sheet's `@media print` rules take over.
    window.print();
    return;
  }

  const stylesheets = Array.from(
    document.querySelectorAll('style, link[rel="stylesheet"]')
  )
    .map((node) => node.outerHTML)
    .join("\n");

  printWindow.document.write(
    `<!doctype html><html><head><meta charset="utf-8" />` +
      `<title>Service Provider Onboarding Agreement</title>` +
      `${stylesheets}` +
      `<style>@page{size:A4;margin:12mm}html,body{margin:0;padding:0;background:#fff}` +
      `.print-shell{padding:0;margin:0}</style></head>` +
      `<body><div class="print-shell">${element.outerHTML}</div></body></html>`
  );
  printWindow.document.close();

  // Images (the signature on file) and the copied stylesheets must be in place
  // before the dialog opens, otherwise the printout drops the signature.
  await Promise.all(
    Array.from(printWindow.document.images).map(
      (image) =>
        new Promise((resolve) => {
          if (image.complete) return resolve();
          image.onload = resolve;
          image.onerror = resolve;
          return undefined;
        })
    )
  );

  printWindow.focus();
  printWindow.print();
}

/**
 * Rasterise the sheet and save it as a multi-page A4 PDF.
 * Returns the file name that was saved.
 */
export async function downloadAgreementPdf(element, fileName = "service-provider-agreement") {
  if (typeof window === "undefined" || !element) return "";

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: "#ffffff",
    scrollY: -window.scrollY,
  });

  const image = canvas.toDataURL("image/png");
  const imageHeight = (canvas.height * A4_WIDTH_MM) / canvas.width;

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  // Slice: the same image is drawn on every page with a growing negative
  // offset, and jsPDF clips whatever falls outside the page.
  let offset = 0;
  let remaining = imageHeight;

  while (remaining > 0) {
    pdf.addImage(image, "PNG", 0, offset, A4_WIDTH_MM, imageHeight);
    remaining -= A4_HEIGHT_MM;
    if (remaining > 0) {
      pdf.addPage();
      offset -= A4_HEIGHT_MM;
    }
  }

  pdf.save(`${fileName}.pdf`);
  return `${fileName}.pdf`;
}

const agreementDocument = { printAgreementSheet, downloadAgreementPdf };

export default agreementDocument;
