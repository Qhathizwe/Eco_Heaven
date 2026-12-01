
import "dotenv/config";

import multer from "multer";

// Load Cloudinary's root package.
const cloudinaryPackage = require("cloudinary");

const cloudinaryV2 =
  cloudinaryPackage.v2 ??
  cloudinaryPackage.default?.v2;

// Fail immediately if the expected Cloudinary API is unavailable.
if (!cloudinaryV2?.uploader?.upload_stream) {
  throw new Error(
    "Cloudinary v2 uploader is unavailable. Check the installed cloudinary package."
  );
}

// Configure Cloudinary.
cloudinaryV2.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// The storage adapter expects an object containing a v2 property.
const cloudinaryClient = {
  v2: cloudinaryV2,
};

// Load the multer-storage-cloudinary factory.
const storageModule = require("multer-storage-cloudinary");

const cloudinaryStorage =
  storageModule.default ?? storageModule;

if (typeof cloudinaryStorage !== "function") {
  throw new Error(
    "multer-storage-cloudinary did not export a storage factory."
  );
}

// Configure Cloudinary storage.
const storage = cloudinaryStorage({
  cloudinary: cloudinaryClient,
  folder: "wildheaven_accommodations",
  allowedFormats: ["jpg", "jpeg", "png", "webp"],

  filename: (
    _req: Express.Request,
    file: Express.Multer.File,
    callback: (
      error: Error | null,
      filename?: string
    ) => void
  ) => {
    const safeBaseName =
      file.originalname
        .replace(/\.[^.]+$/, "")
        .replace(/[^a-zA-Z0-9_-]/g, "-")
        .replace(/-+/g, "-")
        .slice(0, 80) || "accommodation";

    const uniqueSuffix =
      `${Date.now()}-${Math.round(Math.random() * 1e9)}`;

    callback(
      null,
      `${safeBaseName}-${uniqueSuffix}`
    );
  },
});

// Accept only supported image formats.
const imageFileFilter: multer.Options["fileFilter"] = (
  _req,
  file,
  callback
) => {
  const allowedMimeTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedMimeTypes.includes(file.mimetype)) {
    const error = new Error(
      "Only JPG, PNG and WEBP image files are allowed."
    ) as Error & { status?: number };

    error.status = 400;
    callback(error);
    return;
  }

  callback(null, true);
};

// Export the configured upload middleware.
export const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    files: 10,
    fileSize: 8 * 1024 * 1024,
  },
});
