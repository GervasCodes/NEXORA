jest.mock("../../../src/modules/portfolio/portfolio.repository");
jest.mock("../../../src/utils/cloudinaryUpload");

const repository = require("../../../src/modules/portfolio/portfolio.repository");
const cloud = require("../../../src/utils/cloudinaryUpload");
const service = require("../../../src/modules/portfolio/portfolio.service");

beforeEach(() => {
    jest.resetAllMocks();
    repository.countBySeller.mockResolvedValue(0);
    repository.create.mockResolvedValue(1);
    repository.findOwned.mockResolvedValue({ id: 1, media_url: "https://res.cloudinary.com/x/video/upload/a.mp4", media_type: "video" });
    cloud.uploadToCloudinary.mockResolvedValue({ secure_url: "https://cdn/a" });
});

describe("portfolio", () => {
    it("needs a file or a link", async () => {
        await expect(service.addItem(1, { title: "Art" })).rejects.toThrow("photo, a video or a link");
    });

    it("only accepts web links", async () => {
        await expect(service.addItem(1, { title: "Art", link_url: "javascript:alert(1)" })).rejects.toThrow("http");
        expect(repository.create).not.toHaveBeenCalled();
    });

    it("limits photo size and number of pieces", async () => {
        const big = { mimetype: "image/png", size: 6 * 1024 * 1024, buffer: Buffer.from("") };
        await expect(service.addItem(1, { title: "Art" }, big)).rejects.toThrow("5 MB");
        repository.countBySeller.mockResolvedValue(24);
        await expect(service.addItem(1, { title: "Art", link_url: "https://a.tz" })).rejects.toThrow("up to 24");
    });

    it("uploads a video as a video", async () => {
        await service.addItem(1, { title: "Reel" }, { mimetype: "video/mp4", size: 10, buffer: Buffer.from("") });
        expect(cloud.uploadToCloudinary).toHaveBeenCalledWith(expect.anything(), "nexora/portfolio", "video");
    });

    it("removes the stored file with the item, and only for its owner", async () => {
        await service.removeItem(1, 1);
        expect(cloud.deleteFromCloudinary).toHaveBeenCalled();
        repository.findOwned.mockResolvedValue(undefined);
        await expect(service.removeItem(2, 1)).rejects.toThrow("not found");
    });
});
