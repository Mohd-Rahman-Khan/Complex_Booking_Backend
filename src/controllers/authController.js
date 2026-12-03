const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const Coach = require("../models/Coach");

const generateToken = require("../utils/generateToken");

const OTP_EXPIRY_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES || 5);

const MAX_OTP_ATTEMPTS = 5;
const BLOCK_MINUTES = 15;

const ALLOWED_ROLES = [
  "customer",
  "complex_admin",
  "agency_admin",
  "sport_admin",
  "coach",
  "super_admin",
];

// ==========================================
// HELPERS
// ==========================================

const isValidPhone = (phone) => {
  return typeof phone === "string" && /^\+?[0-9]{10,15}$/.test(phone.trim());
};

const isDevelopmentOtp = () => {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.OTP_MODE === "development"
  );
};

const getCoachProfile = async (user) => {
  if (user.role !== "coach") {
    return null;
  }

  return Coach.findOne({
    userId: user._id,
    isActive: true,
  }).lean();
};

const formatUser = (user, coach = null) => {
  return {
    id: user._id.toString(),
    name: user.name,
    phone: user.phone,
    email: user.email,
    role: user.role,

    complexId: user.complexId || null,

    createdBy: user.createdBy || null,

    profileImage: coach?.profileImage || user.profileImage || null,

    coachId: coach?._id || null,

    coachDetails: coach
      ? {
          experience: coach.experience,
          specialization: coach.specialization,
          qualification: coach.qualification,
          hourlyFee: coach.hourlyFee,
          description: coach.description,
          workingDays: coach.workingDays,
          openingTime: coach.openingTime,
          closingTime: coach.closingTime,
        }
      : null,
  };
};

// ==========================================
// COMMON REQUEST OTP
// Customer, Complex Admin, Sport Admin, Coach
// POST /api/auth/request-otp
// ==========================================

exports.requestOtp = async (req, res) => {
  try {
    const { phone } = req.body;

    if (!isValidPhone(phone)) {
      return res.status(400).json({
        success: false,
        message: "Valid mobile number is required",
      });
    }

    const normalizedPhone = phone.trim();

    let user = await User.findOne({
      phone: normalizedPhone,
    }).select("+otpHash +otpExpiresAt +otpAttempts +otpBlockedUntil");

    // Only customers can register automatically.
    // Admin, Subadmin and Coach accounts
    // must already exist.

    if (!user) {
      try {
        user = await User.create({
          name: "Customer",
          phone: normalizedPhone,
          role: "customer",
          isActive: true,
        });
      } catch (error) {
        if (error.code !== 11000) {
          throw error;
        }

        user = await User.findOne({
          phone: normalizedPhone,
        }).select("+otpHash +otpExpiresAt +otpAttempts +otpBlockedUntil");
      }
    }

    if (!user || !user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Your account is inactive",
      });
    }

    if (!ALLOWED_ROLES.includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: "Invalid user role",
      });
    }

    // Validate coach profile

    if (user.role === "coach") {
      const coach = await getCoachProfile(user);

      if (!coach) {
        return res.status(403).json({
          success: false,
          message: "Coach account is inactive or unavailable",
        });
      }
    }

    // Prevent blocked users from requesting new OTP

    if (user.otpBlockedUntil && user.otpBlockedUntil > new Date()) {
      return res.status(429).json({
        success: false,
        message: "Too many incorrect attempts. Try again after 15 minutes",
      });
    }

    // Production SMS provider must be configured.
    // Do not report successful delivery without sending SMS.

    if (!isDevelopmentOtp()) {
      return res.status(503).json({
        success: false,
        message: "SMS provider is not configured",
      });
    }

    const otp = isDevelopmentOtp()
      ? "123456"
      : crypto.randomInt(100000, 1000000).toString();

    const otpHash = await bcrypt.hash(otp, 10);

    const now = new Date();

    // Preserve failed attempts during OTP resend.
    // Reset attempts only after block period expires.

    const resetAttempts = user.otpBlockedUntil && user.otpBlockedUntil <= now;

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        isActive: true,

        $or: [{ otpBlockedUntil: null }, { otpBlockedUntil: { $lte: now } }],
      },
      {
        $set: {
          otpHash,

          otpExpiresAt: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000),

          ...(resetAttempts
            ? {
                otpAttempts: 0,
                otpBlockedUntil: null,
              }
            : {}),
        },
      },
      {
        new: true,
      },
    );

    if (!updatedUser) {
      return res.status(429).json({
        success: false,
        message: "Unable to request OTP. Please try again later",
      });
    }

    // Development OTP

    console.log(`SportsArena OTP for ${normalizedPhone}: ${otp}`);

    const data = {
      phone: normalizedPhone,
      expiresIn: OTP_EXPIRY_MINUTES * 60,
    };

    if (isDevelopmentOtp()) {
      data.devOtp = otp;
    }

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully",
      data,
    });
  } catch (error) {
    console.error("Request OTP Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to send OTP",
    });
  }
};

// ==========================================
// COMMON VERIFY OTP
// POST /api/auth/verify-otp
// ==========================================

exports.verifyOtp = async (req, res) => {
  try {
    const { phone, otp } = req.body;

    if (!isValidPhone(phone) || !/^[0-9]{6}$/.test(String(otp))) {
      return res.status(400).json({
        success: false,
        message: "Valid phone number and 6-digit OTP are required",
      });
    }

    const user = await User.findOne({
      phone: phone.trim(),
    }).select("+otpHash +otpExpiresAt +otpAttempts +otpBlockedUntil");

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "OTP not found. Please request a new OTP",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Your account is inactive",
      });
    }

    if (!ALLOWED_ROLES.includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: "Invalid user role",
      });
    }

    if (user.otpBlockedUntil && user.otpBlockedUntil > new Date()) {
      return res.status(429).json({
        success: false,
        message: "Too many incorrect attempts. Try again after 15 minutes",
      });
    }

    if (!user.otpHash || !user.otpExpiresAt) {
      return res.status(400).json({
        success: false,
        message: "OTP not found. Please request a new OTP",
      });
    }

    if (user.otpExpiresAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "OTP expired. Please request a new OTP",
      });
    }

    // Validate coach account

    const coach = await getCoachProfile(user);

    if (user.role === "coach" && !coach) {
      return res.status(403).json({
        success: false,
        message: "Coach account is inactive or unavailable",
      });
    }

    const isOtpValid = await bcrypt.compare(String(otp), user.otpHash);

    // ======================================
    // INVALID OTP
    // ======================================

    if (!isOtpValid) {
      const updatedUser = await User.findOneAndUpdate(
        {
          _id: user._id,
          otpHash: user.otpHash,
          otpExpiresAt: { $gt: new Date() },

          $or: [
            { otpBlockedUntil: null },
            { otpBlockedUntil: { $lte: new Date() } },
          ],
        },
        [
          {
            $set: {
              otpAttempts: {
                $add: [{ $ifNull: ["$otpAttempts", 0] }, 1],
              },
            },
          },
          {
            $set: {
              otpBlockedUntil: {
                $cond: [
                  {
                    $gte: ["$otpAttempts", MAX_OTP_ATTEMPTS],
                  },
                  new Date(Date.now() + BLOCK_MINUTES * 60 * 1000),
                  null,
                ],
              },
            },
          },
        ],
        {
          new: true,
        },
      ).select("+otpAttempts +otpBlockedUntil");

      if (!updatedUser) {
        return res.status(400).json({
          success: false,
          message: "OTP changed or expired. Please request a new OTP",
        });
      }

      const attempts = updatedUser.otpAttempts || 0;

      return res.status(attempts >= MAX_OTP_ATTEMPTS ? 429 : 400).json({
        success: false,

        message:
          attempts >= MAX_OTP_ATTEMPTS
            ? "Too many incorrect attempts. Try again after 15 minutes"
            : "Invalid OTP",

        remainingAttempts: Math.max(0, MAX_OTP_ATTEMPTS - attempts),
      });
    }

    // ======================================
    // VALID OTP
    // ======================================

    // Atomic update prevents reuse of same OTP.

    const verifiedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        isActive: true,
        otpHash: user.otpHash,
        otpExpiresAt: { $gt: new Date() },

        $or: [
          { otpBlockedUntil: null },
          { otpBlockedUntil: { $lte: new Date() } },
        ],
      },
      {
        $unset: {
          otpHash: 1,
          otpExpiresAt: 1,
        },

        $set: {
          otpAttempts: 0,
          otpBlockedUntil: null,
          isPhoneVerified: true,
          lastLoginAt: new Date(),
        },
      },
      {
        new: true,
      },
    );

    if (!verifiedUser) {
      return res.status(400).json({
        success: false,
        message: "OTP already used or expired",
      });
    }

    const token = generateToken(verifiedUser);

    return res.status(200).json({
      success: true,
      message: "Login successful",

      data: {
        token,
        user: formatUser(verifiedUser, coach),
      },
    });
  } catch (error) {
    console.error("Verify OTP Error:", error);

    return res.status(500).json({
      success: false,
      message: "OTP verification failed",
    });
  }
};

// ==========================================
// GET LOGGED-IN USER PROFILE
// GET /api/auth/me
// ==========================================

exports.getMe = async (req, res) => {
  try {
    if (!req.user?.userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized access",
      });
    }

    const user = await User.findById(req.user.userId).select(
      "-password -otpHash -otpExpiresAt -otpAttempts -otpBlockedUntil",
    );

    if (!user || !user.isActive) {
      return res.status(404).json({
        success: false,
        message: "User not found or inactive",
      });
    }

    const coach = await getCoachProfile(user);

    if (user.role === "coach" && !coach) {
      return res.status(403).json({
        success: false,
        message: "Coach account is inactive",
      });
    }

    return res.status(200).json({
      success: true,

      data: {
        user: {
          ...user.toObject(),
          ...formatUser(user, coach),
        },
      },
    });
  } catch (error) {
    console.error("Get Profile Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to get profile",
    });
  }
};

// ==========================================
// ADMIN REGISTRATION
// ==========================================

exports.registerAdmin = async (req, res) => {
  try {
    const { name, phone, email } = req.body;

    if (typeof name !== "string" || !name.trim() || !isValidPhone(phone)) {
      return res.status(400).json({
        success: false,
        message: "Valid name and mobile number are required",
      });
    }

    if (
      email != null &&
      (typeof email !== "string" ||
        (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email address",
      });
    }

    const normalizedPhone = phone.trim();

    const normalizedEmail = email?.trim().toLowerCase();

    const duplicateConditions = [
      {
        phone: normalizedPhone,
      },
    ];

    if (normalizedEmail) {
      duplicateConditions.push({
        email: normalizedEmail,
      });
    }

    const existingUser = await User.findOne({
      $or: duplicateConditions,
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "This mobile number or email is already registered",
      });
    }

    const user = await User.create({
      name: name.trim(),
      phone: normalizedPhone,
      email: normalizedEmail || undefined,

      role: "complex_admin",

      complexId: null,

      isActive: true,
      isPhoneVerified: false,
    });

    return res.status(201).json({
      success: true,

      message:
        "Admin registered successfully. Please login using your mobile number.",

      data: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Admin Registration Error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Mobile number or email already registered",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to register admin",
    });
  }
};
