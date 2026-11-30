import { consultation_file_folder } from "../constant";

const safeSegment = (value, fallback, maxLength = 80) =>
  String(value || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, maxLength) || fallback;

const extensionFor = (name) => {
  const extension = String(name || "").split(".").pop();
  return extension && /^[a-zA-Z0-9]+$/.test(extension)
    ? extension.toLowerCase().slice(0, 12)
    : "bin";
};

/** Upload a consultation file and return a durable Firebase download URL. */
export const uploadConsultationFile = async (file, { meetingId } = {}) => {
  if (!file || !file.size) throw new Error("No file selected or the file is empty");

  const [{ ref, uploadBytes, getDownloadURL }, { storage }] = await Promise.all([
    import("firebase/storage"),
    import("../../lib/firebase"),
  ]);

  const safeMeetingId = safeSegment(meetingId, "meeting", 60);
  const safeName = safeSegment(
    String(file.name || "file").replace(/\.[^.]*$/, ""),
    "file",
    80
  );
  const storageRef = ref(
    storage,
    `${consultation_file_folder}/${safeMeetingId}/${Date.now()}-${safeName}.${extensionFor(file.name)}`
  );
  const snapshot = await uploadBytes(storageRef, file, {
    contentType: file.type || "application/octet-stream",
  });

  return getDownloadURL(snapshot.ref);
};
