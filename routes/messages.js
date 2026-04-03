var express = require("express");
var router = express.Router();
let mongoose = require("mongoose");
let { checkLogin } = require("../utils/authHandler");
let { uploadMessageFile } = require("../utils/upload");
let messageModel = require("../schemas/messages");
let userController = require("../controllers/users");

function isValidObjectId(id) {
    return mongoose.Types.ObjectId.isValid(id);
}

/** GET / — tin nhắn cuối cùng với từng user đã từng chat */
router.get("/", checkLogin, async function (req, res, next) {
    try {
        let meId = req.user._id;
        let groups = await messageModel.aggregate([
            {
                $match: {
                    $or: [{ from: meId }, { to: meId }]
                }
            },
            { $sort: { createdAt: -1 } },
            {
                $group: {
                    _id: {
                        $cond: [{ $eq: ["$from", meId] }, "$to", "$from"]
                    },
                    lastMsgId: { $first: "$_id" }
                }
            }
        ]);
        let ids = groups.map((g) => g.lastMsgId);
        if (ids.length === 0) {
            return res.send([]);
        }
        let list = await messageModel
            .find({ _id: { $in: ids } })
            .populate("from", "username fullName avatarUrl email")
            .populate("to", "username fullName avatarUrl email")
            .sort({ createdAt: -1 });
        res.send(list);
    } catch (err) {
        next(err);
    }
});

/** POST / — gửi tin (text hoặc multipart có file) */
router.post(
    "/",
    checkLogin,
    uploadMessageFile.single("file"),
    async function (req, res, next) {
        try {
            let toId = req.body.to;
            if (!toId || !isValidObjectId(toId)) {
                return res.status(400).send("to phai la userId hop le");
            }
            if (String(toId) === String(req.user._id)) {
                return res.status(400).send("khong the gui tin cho chinh minh");
            }
            let peer = await userController.FindById(toId);
            if (!peer) {
                return res.status(404).send("user nhan khong ton tai");
            }

            let messageContent;
            if (req.file) {
                let filePath = "/api/v1/upload/" + req.file.filename;
                messageContent = { type: "file", text: filePath };
            } else {
                let text = req.body.text;
                if (text === undefined || text === null || String(text).trim() === "") {
                    return res.status(400).send("text khong duoc de trong khi khong gui file");
                }
                messageContent = { type: "text", text: String(text) };
            }

            let doc = await messageModel.create({
                from: req.user._id,
                to: toId,
                messageContent
            });
            let saved = await messageModel
                .findById(doc._id)
                .populate("from", "username fullName avatarUrl email")
                .populate("to", "username fullName avatarUrl email");
            res.status(201).send(saved);
        } catch (err) {
            next(err);
        }
    }
);

/** GET /:userId — toàn bộ tin giữa user hiện tại và userId */
router.get("/:userId", checkLogin, async function (req, res, next) {
    try {
        let userId = req.params.userId;
        if (!isValidObjectId(userId)) {
            return res.status(400).send("userId khong hop le");
        }
        if (String(userId) === String(req.user._id)) {
            return res.status(400).send("khong the lay hop thoai voi chinh minh");
        }
        let peer = await userController.FindById(userId);
        if (!peer) {
            return res.status(404).send("user khong ton tai");
        }
        let meId = req.user._id;
        let list = await messageModel
            .find({
                $or: [
                    { from: meId, to: userId },
                    { from: userId, to: meId }
                ]
            })
            .populate("from", "username fullName avatarUrl email")
            .populate("to", "username fullName avatarUrl email")
            .sort({ createdAt: 1 });
        res.send(list);
    } catch (err) {
        next(err);
    }
});

module.exports = router;
