const express = require("express");

const router = express.Router();
const guard = require("../middleware/agencyPermissionMiddleware");
const sport = permissions => guard({resource:"sport",permissions,getId:req=>req.params.sportId});
const complex = permissions => guard({permissions,getId:req=>req.body?.complexId});
const updatePermissions = req => {
 const b=req.body||{}; const result=[];
 if (["name","icon","description"].some(k=>b[k]!==undefined)) result.push("manageSports");
 if(b.slots!==undefined) result.push("manageSlots");
 if(b.bookingWindowDays!==undefined) result.push("manageAvailability");
 if(b.pricing!==undefined) result.push("managePricing");
 return result.length?result:["manageSports"];
};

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
  allowRoles("complex_admin", "sport_admin", "agency_admin"),
  getMySports,
);

// ==========================================
// SPORT DETAILS
// ==========================================

router.get(
  "/:sportId",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin", "agency_admin"),
  sport(["manageSports"]),
  getSportById,
);

// ==========================================
// CREATE SPORT
// ==========================================

router.post("/", authMiddleware, allowRoles("complex_admin", "agency_admin"), complex(["manageSports"]), createSport);

// ==========================================
// UPDATE SPORT
// ==========================================

router.put(
  "/:sportId",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin", "agency_admin"),
  sport(updatePermissions),
  updateSport,
);

// ==========================================
// ASSIGN SUBADMIN
// ==========================================

router.patch(
  "/:sportId/subadmin",
  authMiddleware,
  allowRoles("complex_admin", "agency_admin"),
  sport(["manageSubadmins"]),
  assignPrimarySubAdmin,
);

// ==========================================
// UPDATE BOOKING WINDOW
// ==========================================

router.patch(
  "/:sportId/booking-window",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin", "agency_admin"),
  sport(["manageAvailability"]),
  updateBookingWindow,
);

// ==========================================
// UPDATE HOURLY PRICING
// ==========================================

router.patch(
  "/:sportId/pricing",
  authMiddleware,
  allowRoles("complex_admin", "sport_admin", "agency_admin"),
  sport(["managePricing"]),
  updateSportPricing,
);

// ==========================================
// UPDATE DURATION DISCOUNT
// ==========================================

router.patch(
  "/:sportId/duration-discount",
  authMiddleware,
  allowRoles("complex_admin", "agency_admin"),
  sport(["manageDiscounts"]),
  updateDurationDiscount,
);

// ==========================================
// UPDATE SPORT STATUS
// ==========================================

router.patch(
  "/:sportId/status",
  authMiddleware,
  allowRoles("complex_admin", "agency_admin"),
  sport(["manageSports"]),
  updateSportStatus,
);

module.exports = router;
