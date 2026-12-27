const multer = require("multer");
const { validateFileContent } = require("./fileContentValidation.middleware");
const { wrapUpload } = require("../utils/wrapUploadMiddleware");
const { MAX_PORTFOLIO_VIDEO_BYTES } = require("../config/mediaLimits");

// A portfolio piece is one photo or one short video. The smaller image limit is checked in
// portfolio.service.js, since multer only supports one size limit per upload.
const uploadPortfolio = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PORTFOLIO_VIDEO_BYTES, files: 1 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/")) {
            cb(null, true);
        } else {
            cb(new Error("Only image and video files are allowed."));
        }
    }
});

module.exports = wrapUpload(uploadPortfolio, validateFileContent(["image", "video"]));
