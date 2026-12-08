// Client-side Firebase Storage helpers for the marketing panel.
// Uses the shared Firebase app from lib/firebase.js (same as utils.js).
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "../../lib/firebase";
import { blog_img_folder, service_img_folder } from "../constant";

/** Blog cover images live here; each upload gets a unique name (no overwrites). */
export const BLOG_IMAGE_FOLDER = blog_img_folder;

/** Service-tab images; each upload gets a unique name so a replace never races. */
export const SERVICE_IMAGE_FOLDER = service_img_folder;

/** Decode a File into an <img> element (object URL is revoked either way). */
const loadImageElement = (file) =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new window.Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read the selected image"));
    };

    image.src = objectUrl;
  });

const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });

/**
 * Shrink + re-encode an image in the browser before it is uploaded. A 3 MB phone
 * PNG becomes a ~150-250 KB WebP, which keeps marketing images light.
 *
 * Best effort by design: any failure (no canvas, unsupported codec, already tiny
 * file) returns the original File so saving in the panel never breaks.
 */
export const optimizeImageFile = async (
  file,
  { maxWidth = 1600, maxHeight = 1600, quality = 0.85 } = {}
) => {
  if (!file || typeof window === "undefined" || !file.type?.startsWith("image/")) {
    return file;
  }

  try {
    const image = await loadImageElement(file);
    const scale = Math.min(
      1,
      maxWidth / image.naturalWidth,
      maxHeight / image.naturalHeight
    );

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const context = canvas.getContext("2d");
    if (!context) return file;

    // White backdrop so transparent PNGs do not turn black in a JPEG fallback.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let blob = await canvasToBlob(canvas, "image/webp", quality);
    // Unsupported codec silently falls back to PNG - ask for JPEG instead.
    if (blob && blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }

    // Never upload something bigger than what the user picked.
    if (!blob || blob.size >= file.size) return file;

    const baseName = (file.name || "image").replace(/\.[a-z0-9]+$/i, "") || "image";
    const extension = blob.type === "image/webp" ? "webp" : "jpg";

    return new File([blob], `${baseName}.${extension}`, { type: blob.type });
  } catch (error) {
    return file;
  }
};

/**
 * Upload a blog cover image to Firebase Storage (metadata/blogImg) and return
 * its public download URL. The filename is unique, so covers never overwrite
 * each other.
 */
export const uploadBlogCover = async (file, slug) => {
  if (!file) throw new Error("No file selected");

  const safeSlug =
    (slug || "post").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60) || "post";
  const rawExtension = (file.name || "").split(".").pop() || "jpg";
  const extension = rawExtension.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const storageRef = ref(
    storage,
    `${BLOG_IMAGE_FOLDER}/${safeSlug}-${Date.now()}.${extension}`
  );

  const snapshot = await uploadBytes(storageRef, file, {
    contentType: file.type || "image/jpeg",
    cacheControl: "public, max-age=86400",
  });

  return getDownloadURL(snapshot.ref);
};

/**
 * Upload a service-tab image to Firebase Storage (`images/serviceImg` or the
 * production-scoped folder) and return its public download URL. The SuperAdmin
 * panel writes that URL into `serviceOffered.image`.
 */
export const uploadServiceImage = async (file, serviceName) => {
  if (!file) throw new Error("No file selected");

  const optimised = await optimizeImageFile(file);
  const safeName =
    String(serviceName || "service")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "service";
  const rawExtension = (optimised.name || file.name || "").split(".").pop() || "jpg";
  const extension = rawExtension.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const storageRef = ref(
    storage,
    `${SERVICE_IMAGE_FOLDER}/${safeName}-${Date.now()}.${extension}`
  );

  const snapshot = await uploadBytes(storageRef, optimised, {
    contentType: optimised.type || file.type || "image/jpeg",
    cacheControl: "public, max-age=31536000",
  });

  return getDownloadURL(snapshot.ref);
};
