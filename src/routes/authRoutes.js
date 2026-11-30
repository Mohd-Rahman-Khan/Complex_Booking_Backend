const express = require("express");

const rateLimit = require("express-rate-limit");

const router = express.Router();

const authController = require("../controllers/authController");

const authMiddleware = require("../middleware/authMiddleware");

// ==========================================
// OTP REQUEST RATE LIMIT
// ==========================================

const requestOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  max: 10,

  standardHeaders: true,

  legacyHeaders: false,

  message: {
    success: false,
    message: "Too many OTP requests. Please try again later.",
  },
});

// ==========================================
// OTP VERIFY RATE LIMIT
// ==========================================

const verifyOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  max: 20,

  standardHeaders: true,

  legacyHeaders: false,

  message: {
    success: false,
    message: "Too many verification attempts. Please try again later.",
  },
});

// ==========================================
// COMMON REQUEST OTP
// ==========================================

router.post("/request-otp", requestOtpLimiter, authController.requestOtp);

// ==========================================
// COMMON VERIFY OTP
// ==========================================

router.post("/verify-otp", verifyOtpLimiter, authController.verifyOtp);

// ==========================================
// ADMIN REGISTRATION
// ==========================================

router.post("/register-admin", authController.registerAdmin);

// ==========================================
// LOGGED-IN USER PROFILE
// ==========================================

router.get("/me", authMiddleware, authController.getMe);

module.exports = router;
