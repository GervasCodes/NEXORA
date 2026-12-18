const multer = require("multer");
const { validateFileContent } = require("./fileContentValidation.middleware");
const { wrapUpload } = require("../utils/wrapUploadMiddleware");
const { MAX_VIDEO_BYTES } = require("../config/mediaLimits");

// Server-relay for product photos AND videos (POST /products/:id/media/upload).
// This is the fallback used when the browser cannot reach Cloudinary directly
// (blocked by CSP, ad-blocker, firewall, flaky mobile network). The cap here is
// the larger video limit; the service enforces the exact per-kind limit.
const uploadProductMedia = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/")) cb(null, true);
        else cb(new Error("Only image or video files are allowed."));
    }
});

module.exports = wrapUpload(uploadProductMedia, validateFileContent(["image", "video"]));