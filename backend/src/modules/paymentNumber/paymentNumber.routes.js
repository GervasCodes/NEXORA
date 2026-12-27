const publicMessage = require("../../utils/publicMessage");
const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const auth = require("../../middleware/auth.middleware");
const service = require("./paymentNumber.service");

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const handle = (fn) => async (req, res) => {
    try {
        res.json({ success: true, data: (await fn(req)) || null });
    } catch (error) {
        res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

router.use(auth);
router.get("/", handle((req) => service.list(req.user.id)));
router.post("/", limiter, handle((req) => service.requestCode(req.user.id, req.body.phone, req.body.label)));
router.post("/:id/verify", limiter, handle((req) => service.verify(req.user.id, req.params.id, req.body.code)));
router.patch("/:id/default", handle((req) => service.setDefault(req.user.id, req.params.id)));
router.delete("/:id", handle((req) => service.remove(req.user.id, req.params.id)));
module.exports = router;
