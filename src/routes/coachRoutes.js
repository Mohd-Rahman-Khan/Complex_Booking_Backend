const express = require("express");

const router = express.Router();
const scoped = require("../middleware/agencyPermissionMiddleware")({permissions:["manageCoaches"],getId:req=>req.body?.complexId});

const coachController = require("../controllers/coachController");

const authMiddleware = require("../middleware/authMiddleware");

// ==========================================
// PUBLIC CUSTOMER APIs
// ==========================================

router.get("/availability", coachController.getAvailableCoaches);

router.get(
  "/complex/:complexId/sport/:sportId",
  coachController.getSportCoaches,
);

// ==========================================
// AUTHENTICATED APIs
// ==========================================

router.use(authMiddleware);

// ==========================================
// COMPLEX ADMIN APIs
// ==========================================

router.post("/", scoped, coachController.createCoach);

router.get("/my", coachController.getMyCoaches);

// ==========================================
// SPORT ADMIN APIs
// ==========================================

router.get("/my-assigned", coachController.getSubadminCoaches);

// ==========================================
// COACH APIs
// ==========================================

router.get("/profile", coachController.getProfile);

router.get("/dashboard", coachController.getDashboard);

router.get("/my-sports", coachController.getMySports);

router.get("/my-bookings", coachController.getMyBookings);

// ==========================================
// COACH MANAGEMENT APIs
// ==========================================

router.get("/:coachId", coachController.getCoachById);

router.put("/:coachId", coachController.updateCoach);

router.patch("/:coachId/status", coachController.updateCoachStatus);

router.patch("/:coachId/assign-sport", scoped, coachController.assignCoach);

module.exports = router;
