const express = require("express");

const router = express.Router();

const bookingController = require("../controllers/bookingController");

const authMiddleware = require("../middleware/authMiddleware");

// ==========================================
// AUTHENTICATION
// ==========================================

router.use(authMiddleware);

// ==========================================
// CUSTOMER BOOKINGS
// ==========================================

router.get("/my-bookings", bookingController.getMyBookings);

// ==========================================
// ADMIN BOOKINGS
// ==========================================

router.get("/admin/bookings", bookingController.getAdminBookings);

// ==========================================
// PRICE PREVIEW
// Ground + Optional Coach
// ==========================================

router.post("/price-preview", bookingController.pricePreview);

// ==========================================
// CREATE BOOKING
// Ground + Optional Coach
// ==========================================

router.post("/", bookingController.createBooking);

// ==========================================
// CANCEL BOOKING
// ==========================================

router.patch("/:bookingId/cancel", bookingController.cancelBooking);

module.exports = router;
