const express = require("express");

const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const allowRoles = require("../middleware/roleMiddleware");

const {
  createSport,
  getSportsByComplex,
  getMySports,
  getSportById,
  updateSport,
  assignPrimarySubAdmin,
  updateBookingWindow,
  updateSportPricing,
  updateSportStatus,
  updateDurationDiscount,
} = require("../controllers/sportController");

// ==========================================
// PUBLIC ROUTES
// ==========================================

router.get("/complex/:complexId", getSportsByComplex);

// ==========================================
// ADMIN SPORTS
// ==========================================

router.get(
  "/my",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin"),
  getMySports,
);

// ==========================================
// SPORT DETAILS
// ==========================================

router.get(
  "/:sportId",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin"),
  getSportById,
);

// ==========================================
// CREATE SPORT
// ==========================================

router.post("/", authMiddleware, allowRoles("complex_admin"), createSport);

// ==========================================
// UPDATE SPORT
// ==========================================

router.put(
  "/:sportId",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin"),
  updateSport,
);

// ==========================================
// ASSIGN SUBADMIN
// ==========================================

router.patch(
  "/:sportId/subadmin",
  authMiddleware,
  allowRoles("complex_admin"),
  assignPrimarySubAdmin,
);

// ==========================================
// UPDATE BOOKING WINDOW
// ==========================================

router.patch(
  "/:sportId/booking-window",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin"),
  updateBookingWindow,
);

// ==========================================
// UPDATE HOURLY PRICING
// ==========================================

router.patch(
  "/:sportId/pricing",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin"),
  updateSportPricing,
);

// ==========================================
// UPDATE DURATION DISCOUNT
// ==========================================

router.patch(
  "/:sportId/duration-discount",
  authMiddleware,
  allowRoles("complex_admin"),
  updateDurationDiscount,
);

// ==========================================
// UPDATE SPORT STATUS
// ==========================================

router.patch(
  "/:sportId/status",
  authMiddleware,
  allowRoles("complex_admin"),
  updateSportStatus,
);

module.exports = router;
