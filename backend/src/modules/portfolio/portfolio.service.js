const portfolioRepository = require("./portfolio.repository");
const { uploadToCloudinary, deleteFromCloudinary } = require("../../utils/cloudinaryUpload");
const { MAX_IMAGE_BYTES, MAX_PORTFOLIO_ITEMS } = require("../../config/mediaLimits");

exports.getPublic = (sellerId) => portfolioRepository.findPublicBySeller(sellerId);

exports.getMine = (sellerId) => portfolioRepository.findBySeller(sellerId);

// A piece is a photo, a short video, or a link to work hosted elsewhere.
exports.addItem = async (sellerId, { title, description, link_url: linkUrl }, file) => {
    const link = (linkUrl || "").trim() || null;

    if (!file && !link) {
        throw new Error("Add a photo, a video or a link to your work");
    }
    if (link && !/^https?:\/\/[^\s]+$/i.test(link)) {
        throw new Error("The link must start with http:// or https://");
    }
    if (file && file.mimetype.startsWith("image/") && file.size > MAX_IMAGE_BYTES) {
        throw new Error("Photos must be 5 MB or smaller");
    }
    if (await portfolioRepository.countBySeller(sellerId) >= MAX_PORTFOLIO_ITEMS) {
        throw new Error(`A portfolio can hold up to ${MAX_PORTFOLIO_ITEMS} pieces. Remove one first`);
    }

    let mediaType = "link";
    let mediaUrl = null;
    if (file) {
        mediaType = file.mimetype.startsWith("video/") ? "video" : "image";
        const uploaded = await uploadToCloudinary(file.buffer, "nexora/portfolio", mediaType);
        mediaUrl = uploaded.secure_url;
    }

    const id = await portfolioRepository.create({
        sellerId,
        title: title.trim(),
        description: (description || "").trim(),
        mediaType,
        mediaUrl,
        linkUrl: link
    });

    return portfolioRepository.findOwned(id, sellerId);
};

exports.removeItem = async (sellerId, id) => {
    const item = await portfolioRepository.findOwned(id, sellerId);
    if (!item) {
        throw new Error("Portfolio item not found");
    }
    await portfolioRepository.remove(item.id);
    if (item.media_url) {
        await deleteFromCloudinary(item.media_url, item.media_type);
    }
};
