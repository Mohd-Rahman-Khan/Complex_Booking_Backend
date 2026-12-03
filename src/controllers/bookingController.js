const mongoose = require("mongoose");
const crypto = require("crypto");

const User = require("../models/User");
const Complex = require("../models/Complex");
const Booking = require("../models/Booking");
const BookingDayLock = require("../models/BookingDayLock");

const {
  timeToMinutes,
  minutesToTime,
  isValidDate,
  isDateUnavailable,
  isBookingWindowValid,
  hasBookingOverlap,
  getCurrentMinutes,
} = require("../utils/availabilityUtils");

const { calculateBookingPrice } = require("../utils/pricingUtils");

const {
  getAvailableCoach,
  reserveCoach,
  releaseCoach,
  addCoachPrice,
} = require("../utils/coachBookingService");

// ==========================================
// BOOKING CONFIGURATION
// ==========================================

const MIN_BOOKING_DURATION = 15;
const MAX_BOOKING_DURATION = 1440;
const BOOKING_INTERVAL = 15;
const START_TIME_INTERVAL = 60;

// ==========================================
// HELPERS
// ==========================================

const createError = (message, statusCode = 400) => {
  const error = new Error(message);

  error.statusCode = statusCode;

  return error;
};

const isValidId = (id) => {
  return typeof id === "string" && mongoose.Types.ObjectId.isValid(id);
};

const normalizeCoachId = (coachId) => {
  if (coachId === null || coachId === undefined || coachId === "") {
    return null;
  }

  if (!isValidId(coachId)) {
    throw createError("Invalid coach ID");
  }

  return coachId;
};

const roundAmount = (amount) => {
  return Math.round(amount * 100) / 100;
};

const getAmount = (value) => {
  const amount = Number(value || 0);

  return Number.isFinite(amount) ? amount : 0;
};

const getActiveCustomer = async (req, session = null) => {
  if (!req.user?.userId) {
    throw createError("User authentication required", 401);
  }

  const user = await User.findOne({
    _id: req.user.userId,
    role: "customer",
    isActive: true,
  }).session(session);

  if (!user) {
    throw createError("Customer access required", 403);
  }

  return user;
};

const getBookingErrorResponse = (res, error, fallbackMessage) => {
  console.error("BOOKING ERROR:", {
    name: error.name,
    message: error.message,
    code: error.code,
    stack: error.stack,
  });

  const duplicateLock =
    error.code === 11000 ||
    error.writeErrors?.some((item) => item.code === 11000);

  if (duplicateLock) {
    return res.status(409).json({
      success: false,
      message:
        "Ground or coach has just been booked. Please select another time.",
    });
  }

  if (error.code === 20 && error.message?.includes("replica set")) {
    return res.status(503).json({
      success: false,
      message: "MongoDB replica set is required for booking transactions.",
    });
  }

  if (error.name === "ValidationError") {
    return res.status(400).json({
      success: false,
      message: "Booking validation failed",
      ...(process.env.NODE_ENV === "development"
        ? { details: error.message }
        : {}),
    });
  }

  const statusCode = error.statusCode || 500;

  return res.status(statusCode).json({
    success: false,

    message: statusCode < 500 ? error.message : fallbackMessage,

    ...(process.env.NODE_ENV === "development"
      ? {
          details: error.message,
          errorCode: error.code,
        }
      : {}),
  });
};

// ==========================================
// 1. VALIDATE BOOKING CONTEXT
// ==========================================

const getBookingContext = async ({
  complexId,
  sportId,
  bookingDate,
  startTime,
  durationMinutes,
  session = null,
}) => {
  // Validate IDs

  if (!isValidId(complexId) || !isValidId(sportId)) {
    throw createError("Invalid complex or sport ID");
  }

  // Validate booking date

  if (!isValidDate(bookingDate)) {
    throw createError("Valid bookingDate is required in YYYY-MM-DD format");
  }

  // Validate start time

  if (
    typeof startTime !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)
  ) {
    throw createError("Valid startTime is required in HH:mm format");
  }

  const start = timeToMinutes(startTime);

  if (!Number.isInteger(start) || start < 0 || start >= 1440) {
    throw createError("Invalid booking start time");
  }

  // Validate duration

  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < MIN_BOOKING_DURATION ||
    durationMinutes > MAX_BOOKING_DURATION ||
    durationMinutes % BOOKING_INTERVAL !== 0
  ) {
    throw createError(
      "Duration must be between 15 and 1440 minutes in 15-minute increments",
    );
  }

  // Validate booking lock interval

  if (start % BOOKING_INTERVAL !== 0) {
    throw createError("Booking start time must be in 15-minute increments");
  }

  const end = start + durationMinutes;

  // Prevent midnight crossing

  if (end > 1440) {
    throw createError("Booking cannot cross midnight");
  }

  // Fetch active complex

  const complex = await Complex.findOne({
    _id: complexId,
    isActive: true,
  }).session(session);

  if (!complex) {
    throw createError("Complex not found or inactive", 404);
  }

  // Find embedded sport

  const sport = complex.sports.id(sportId);

  if (!sport || !sport.isActive) {
    throw createError("Sport not found or inactive in this complex", 404);
  }

  // Validate booking window

  if (!isBookingWindowValid(bookingDate, sport.bookingWindowDays)) {
    throw createError(
      `Bookings are allowed only within ${sport.bookingWindowDays} days`,
    );
  }

  // Check unavailable dates

  if (isDateUnavailable(complex, bookingDate)) {
    throw createError("Complex is unavailable on this date", 409);
  }

  // Opening and closing time

  const opening = timeToMinutes(complex.openingTime);

  const closing = timeToMinutes(complex.closingTime);

  if (
    !Number.isInteger(opening) ||
    !Number.isInteger(closing) ||
    closing <= opening
  ) {
    throw createError("Invalid complex opening or closing time");
  }

  // Check operating hours

  if (start < opening || end > closing) {
    throw createError(
      `Booking must be between ${complex.openingTime} and ${complex.closingTime}`,
    );
  }

  // ======================================
  // DYNAMIC SLOT VALIDATION
  // ======================================

  const isValidDynamicStart = (start - opening) % START_TIME_INTERVAL === 0;

  if (!isValidDynamicStart) {
    throw createError("Please select a valid booking start time");
  }

  // Current date

  const today = new Date();

  const todayString = [
    today.getFullYear(),

    String(today.getMonth() + 1).padStart(2, "0"),

    String(today.getDate()).padStart(2, "0"),
  ].join("-");

  // Prevent past date booking

  if (bookingDate < todayString) {
    throw createError("Cannot create a booking for a past date");
  }

  // Prevent past time booking

  if (bookingDate === todayString && start <= getCurrentMinutes()) {
    throw createError("Cannot book a time that has already passed");
  }

  return {
    complex,
    sport,
    start,
    end,
    opening,
    closing,
  };
};

// ==========================================
// 2. GET EXISTING BOOKINGS
// ==========================================

const getExistingBookings = async ({
  complexId,
  sportId,
  bookingDate,
  session = null,
}) => {
  return Booking.find({
    complexId,
    sportId,
    bookingDate,
    status: "confirmed",
  })
    .select("startTime endTime status")
    .session(session)
    .lean();
};

// ==========================================
// VALIDATE GROUND AVAILABILITY
// ==========================================

const validateGroundAvailability = async ({
  complexId,
  sportId,
  bookingDate,
  context,
  session = null,
}) => {
  const bookings = await getExistingBookings({
    complexId,
    sportId,
    bookingDate,
    session,
  });

  if (hasBookingOverlap(context.start, context.end, bookings)) {
    throw createError("Selected time is already booked", 409);
  }

  const existingLock = await BookingDayLock.exists({
    complexId,
    sportId,
    bookingDate,

    bucketStart: {
      $gte: context.start,
      $lt: context.end,
    },
  }).session(session);

  if (existingLock) {
    throw createError("Selected time is already reserved", 409);
  }
};

// ==========================================
// CALCULATE GROUND + COACH PRICE
// ==========================================

const getFinalBookingPrice = async ({
  context,
  bookingDate,
  coachId,
  session = null,
}) => {
  // Existing dynamic ground pricing

  const groundPrice = calculateBookingPrice({
    sport: context.sport,
    bookingDate,
    start: context.start,
    end: context.end,
  });

  let coachDetails = null;

  // Coach is optional

  if (coachId) {
    coachDetails = await getAvailableCoach({
      coachId,

      complex: context.complex,

      sport: context.sport,

      bookingDate,

      start: context.start,

      end: context.end,

      session,
    });
  }

  const price = addCoachPrice(groundPrice, coachDetails);

  return {
    price,
    coachDetails,
  };
};

// ==========================================
// FORMAT COACH DETAILS
// ==========================================

const formatCoachDetails = (coachDetails) => {
  if (!coachDetails) {
    return null;
  }

  return {
    name: coachDetails.name,

    specialization: coachDetails.specialization || "",

    hourlyFee: coachDetails.hourlyFee,

    amount: coachDetails.amount,
  };
};

// ==========================================
// 3. PRICE PREVIEW API
// POST /api/bookings/price-preview
// ==========================================

exports.pricePreview = async (req, res) => {
  try {
    await getActiveCustomer(req);

    const {
      complexId,
      sportId,
      bookingDate,
      startTime,
      durationMinutes,
      coachId: requestedCoachId = null,
    } = req.body;

    const coachId = normalizeCoachId(requestedCoachId);

    // Validate booking context

    const context = await getBookingContext({
      complexId,
      sportId,
      bookingDate,
      startTime,
      durationMinutes,
    });

    // Validate ground availability

    await validateGroundAvailability({
      complexId,
      sportId,
      bookingDate,
      context,
    });

    // Calculate ground and optional coach price

    const { price, coachDetails } = await getFinalBookingPrice({
      context,
      bookingDate,
      coachId,
    });

    return res.status(200).json({
      success: true,

      message: "Price calculated successfully",

      data: {
        complexId,
        sportId,
        bookingDate,
        startTime,

        endTime: minutesToTime(context.end),

        durationMinutes,

        // Coach information

        hasCoach: Boolean(coachDetails),

        coachId: coachDetails?.coachId || null,

        coachDetails: formatCoachDetails(coachDetails),

        // Final price

        price,
      },
    });
  } catch (error) {
    console.error("Price Preview Error:", error);

    return getBookingErrorResponse(res, error, "Unable to calculate price");
  }
};

// ==========================================
// 4. CREATE BOOKING API
// POST /api/bookings
// ==========================================

// ==========================================
// CREATE BOOKING API
// POST /api/bookings
// Supports standalone MongoDB
// ==========================================

exports.createBooking = async (req, res) => {
  let bookingId = null;
  let locksStarted = false;
  let bookingWriteStarted = false;
  let bookingCreated = false;

  try {
    // Validate customer

    const customer = await getActiveCustomer(req);

    const {
      complexId,
      sportId,
      bookingDate,
      startTime,
      durationMinutes,
      coachId: requestedCoachId = null,
    } = req.body || {};

    const coachId = normalizeCoachId(requestedCoachId);

    // ======================================
    // VALIDATE BOOKING CONTEXT
    // ======================================

    const context = await getBookingContext({
      complexId,
      sportId,
      bookingDate,
      startTime,
      durationMinutes,
    });

    // ======================================
    // CHECK GROUND AVAILABILITY
    // ======================================

    await validateGroundAvailability({
      complexId,
      sportId,
      bookingDate,
      context,
    });

    // ======================================
    // CALCULATE GROUND + COACH PRICE
    // ======================================

    const { price, coachDetails } = await getFinalBookingPrice({
      context,
      bookingDate,
      coachId,
    });

    // Generate booking ID

    bookingId = new mongoose.Types.ObjectId();

    // Generate booking number

    const bookingNumber = `SA-${Date.now()}-${crypto
      .randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;

    // Prepare booking document

    const agencySnapshot = await require("../utils/agencyRevenueService").buildAgencyBookingSnapshot({complex:context.complex,price});
    const booking = new Booking({
      ...agencySnapshot,
      _id: bookingId,

      bookingNumber,

      userId: customer._id,

      complexId,

      sportId,

      bookingDate,

      startTime: minutesToTime(context.start),

      endTime: minutesToTime(context.end),

      durationMinutes,

      // Optional coach

      coachId: coachDetails?.coachId || null,

      coachDetails: formatCoachDetails(coachDetails),

      // Backend calculated price

      price,

      status: "confirmed",

      paymentStatus: "pending",
    });

    // Validate booking before reserving locks

    await booking.validate();

    // ======================================
    // PREPARE GROUND BOOKING LOCKS
    // ======================================

    const lockDocuments = [];

    for (
      let minute = context.start;
      minute < context.end;
      minute += BOOKING_INTERVAL
    ) {
      lockDocuments.push({
        complexId,

        sportId,

        bookingDate,

        bucketStart: minute,

        bookingId,
      });
    }

    // ======================================
    // RESERVE GROUND
    // ======================================

    locksStarted = true;

    await BookingDayLock.insertMany(lockDocuments, {
      ordered: true,
    });

    console.log("Ground reserved:", String(bookingId));

    // ======================================
    // RESERVE COACH IF SELECTED
    // ======================================

    if (coachDetails) {
      await reserveCoach({
        coachId: coachDetails.coachId,

        bookingId,

        bookingDate,

        start: context.start,

        end: context.end,
      });

      console.log("Coach reserved:", String(coachDetails.coachId));
    }

    // ======================================
    // SAVE BOOKING
    // ======================================

    bookingWriteStarted = true;

    const createdBooking = await booking.save();

    bookingCreated = true;

    console.log("Booking confirmed:", createdBooking.bookingNumber);

    // ======================================
    // SUCCESS RESPONSE
    // ======================================

    return res.status(201).json({
      success: true,

      message: "Booking confirmed successfully",

      data: {
        booking: publicBooking(createdBooking),
      },
    });
  } catch (error) {
    console.error("Create Booking Error:", error);

    // ======================================
    // MANUAL ROLLBACK
    // ======================================

    if (bookingId && locksStarted && !bookingCreated) {
      try {
        // Check whether booking was saved before
        // a database/network error occurred.

        const existingBooking = bookingWriteStarted
          ? await Booking.findById(bookingId)
          : null;

        if (existingBooking) {
          return res.status(201).json({
            success: true,

            message: "Booking confirmed successfully",

            data: {
              booking: publicBooking(existingBooking),
            },
          });
        }

        // Remove only locks created by this request.
        // Also handles partially inserted locks.

        const cleanupResults = await Promise.allSettled([
          BookingDayLock.deleteMany({
            bookingId,
          }),

          releaseCoach(bookingId),
        ]);

        cleanupResults.forEach((result) => {
          if (result.status === "rejected") {
            console.error(
              "Booking lock cleanup failed:",
              String(bookingId),
              result.reason,
            );
          }
        });
      } catch (rollbackError) {
        console.error(
          "Booking rollback error:",
          String(bookingId),
          rollbackError,
        );
      }
    }

    return getBookingErrorResponse(res, error, "Unable to create booking");
  }
};

// ==========================================
// 5. CANCEL BOOKING API
// PATCH /api/bookings/:bookingId/cancel
// ==========================================

// ==========================================
// CANCEL BOOKING API
// PATCH /api/bookings/:bookingId/cancel
// Supports standalone MongoDB
// ==========================================

exports.cancelBooking = async (req, res) => {
  try {
    const manager = ["agency_admin","complex_admin"].includes(req.user?.role);
    const customer = manager ? null : await getActiveCustomer(req);

    const { bookingId } = req.params;

    // Validate booking ID

    if (!isValidId(bookingId)) {
      return res.status(400).json({
        success: false,

        message: "Invalid booking ID",
      });
    }

    // ======================================
    // FIND CUSTOMER BOOKING
    // ======================================

    const booking = await Booking.findOne({_id:bookingId,...(manager?{}:{userId:customer._id})});
    if(manager && booking) await require("../utils/agencyPermissionService").requireComplexAccess({user:req.user,complexId:String(booking.complexId),permissions:["manageCancellation"]});
    const scope = manager ? {complexId:booking?.complexId} : {userId:customer._id};
    if(manager && booking?.paymentStatus === "paid") return res.status(409).json({success:false,message:"Paid booking requires refund workflow"});

    if (!booking) {
      return res.status(404).json({
        success: false,

        message: "Booking not found",
      });
    }

    let cancelledBooking = booking;

    // Allow retry for an already cancelled booking
    // in case previous lock cleanup failed.

    if (booking.status !== "cancelled") {
      if (booking.status !== "confirmed") {
        return res.status(400).json({
          success: false,

          message: "This booking cannot be cancelled",
        });
      }

      // ======================================
      // VALIDATE BOOKING DATE AND TIME
      // ======================================

      const today = new Date();

      const todayString = [
        today.getFullYear(),

        String(today.getMonth() + 1).padStart(2, "0"),

        String(today.getDate()).padStart(2, "0"),
      ].join("-");

      if (
        booking.bookingDate < todayString ||
        (booking.bookingDate === todayString &&
          timeToMinutes(booking.startTime) <= getCurrentMinutes())
      ) {
        return res.status(400).json({
          success: false,

          message: "Started or completed bookings cannot be cancelled",
        });
      }

      // ======================================
      // UPDATE BOOKING STATUS
      // ======================================

      const cancellationReason =
        typeof req.body?.reason === "string" && req.body.reason.trim()
          ? req.body.reason.trim()
          : (manager ? "Cancelled by management" : "Cancelled by customer");

      cancelledBooking = await Booking.findOneAndUpdate(
        {
          _id: bookingId,

          ...scope,

          status: "confirmed",
        },
        {
          $set: {
            status: "cancelled",

            cancelledAt: new Date(),

            cancellationReason,
          },
        },
        {
          new: true,

          runValidators: true,
        },
      );

      if (!cancelledBooking) {
        cancelledBooking = await Booking.findOne({
          _id: bookingId,
          ...scope,
          status: "cancelled",
        });

        if (!cancelledBooking) {
          return res.status(409).json({
            success: false,

            message: "Booking status changed. Please refresh.",
          });
        }
      }
    }

    // ======================================
    // RELEASE GROUND AND COACH LOCKS
    // ======================================

    const cleanupResults = await Promise.allSettled([
      BookingDayLock.deleteMany({
        bookingId: cancelledBooking._id,
      }),

      releaseCoach(cancelledBooking._id),
    ]);

    const cleanupFailed = cleanupResults.some(
      (result) => result.status === "rejected",
    );

    if (cleanupFailed) {
      console.error(
        "Cancellation lock cleanup failed:",
        bookingId,
        cleanupResults,
      );

      return res.status(503).json({
        success: false,

        message:
          "Booking cancelled but slot release is incomplete. Retry cancellation.",

        data: {
          booking: publicBooking(cancelledBooking),
        },
      });
    }

    if(manager) await require("../utils/auditLogService")(req,"booking.cancel","Booking",{complexId:booking.complexId,resourceId:String(booking._id)});
    console.log("Booking cancelled:", cancelledBooking.bookingNumber);

    // ======================================
    // SUCCESS RESPONSE
    // ======================================

    return res.status(200).json({
      success: true,

      message: "Booking cancelled successfully",

      data: {
        booking: publicBooking(cancelledBooking),
      },
    });
  } catch (error) {
    console.error("Cancel Booking Error:", error);

    return getBookingErrorResponse(res, error, "Unable to cancel booking");
  }
};

// ==========================================
// FORMAT BOOKING RESPONSE
// ==========================================

const publicBooking = booking => {
  const obj = booking.toObject ? booking.toObject() : {...booking};
  delete obj.agencyDetails;
  delete obj.agencySettlementStatus;
  return obj;
};
const formatBooking = (booking, complexMap) => {
  const complex = complexMap.get(String(booking.complexId));

  const sport = complex?.sports?.find(
    (item) => String(item._id) === String(booking.sportId),
  );

  return {
    ...booking,

    groundName: complex?.name || "Sports Complex",

    complexName: complex?.name || "Sports Complex",

    groundLocation: [complex?.address, complex?.city]
      .filter(Boolean)
      .join(", "),

    sportName: sport?.name || "Sport",

    sportIcon: sport?.icon || "🏆",

    // Coach information

    hasCoach: Boolean(booking.coachId),

    coachId: booking.coachId || null,

    coachName: booking.coachDetails?.name || null,

    coachDetails: booking.coachId ? booking.coachDetails || null : null,

    coachAmount: getAmount(
      booking.price?.coachAmount ?? booking.coachDetails?.amount,
    ),
    // Duration discount information

    discountPercentage: getAmount(booking.price?.discountPercentage),

    discountAmount: getAmount(booking.price?.discountAmount),

    appliedDiscountSlab: booking.price?.appliedDiscountSlab || null,

    hasDurationDiscount: getAmount(booking.price?.discountAmount) > 0,

    totalAmount: getAmount(booking.price?.totalAmount),
  };
};

// ==========================================
// 6. GET MY BOOKINGS API
// GET /api/bookings/my-bookings
// ==========================================

exports.getMyBookings = async (req, res) => {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication required",
      });
    }

    // Fetch logged-in user's bookings

    const bookings = await Booking.find({
      userId,
    })
      .sort({
        bookingDate: -1,
        startTime: -1,
      })
      .lean();

    // Fetch related complexes

    const complexIds = [
      ...new Set(bookings.map((item) => String(item.complexId))),
    ];

    const complexes = await Complex.find({
      _id: {
        $in: complexIds,
      },
    })
      .select("name address city sports")
      .lean();

    // Create complex lookup map

    const complexMap = new Map(
      complexes.map((item) => [String(item._id), item]),
    );

    // Format booking response

    const formattedBookings = bookings.map((booking) =>
      formatBooking(publicBooking(booking), complexMap),
    );

    return res.status(200).json({
      success: true,

      message: "Bookings fetched successfully",

      count: formattedBookings.length,

      data: {
        bookings: formattedBookings,
      },
    });
  } catch (error) {
    console.error("Get My Bookings Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch bookings",
    });
  }
};

// ==========================================
// 7. GET ADMIN BOOKINGS API
// GET /api/bookings/admin/bookings
// ==========================================

exports.getAdminBookings = async (req, res) => {
  try {
    const adminId = req.user?.userId;

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    // Validate admin role

    const admin = await User.findOne({
      _id: adminId,
      role: {$in:["complex_admin","agency_admin"]},
      isActive: true,
    }).lean();

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    // ======================================
    // GET ALL COMPLEXES OWNED BY ADMIN
    // ======================================

    const complexes = admin.role === "agency_admin" ? await require("../utils/agencyPermissionService").getAccessibleComplexes(req.user,["manageBookings","viewRevenue"]) : await Complex.find({adminId:admin._id}).lean();

    const complexIds = complexes.map((item) => item._id);

    // ======================================
    // FETCH BOOKINGS ACROSS ALL COMPLEXES
    // ======================================

    const bookings = await Booking.find({
      complexId: {
        $in: complexIds,
      },
    })
      .populate("userId", "name mobile phone")
      .sort({
        bookingDate: -1,
        startTime: -1,
        createdAt: -1,
      })
      .lean();

    // Create complex lookup map

    const complexMap = new Map(
      complexes.map((item) => [String(item._id), item]),
    );

    // Format booking response

    const formattedBookings = bookings.map((booking) => ({
      ...formatBooking(admin.role === "agency_admin" && !complexes.some(c=>String(c._id)===String(booking.complexId)&&String(c.assignmentId)===String(booking.agencyDetails?.assignmentId)) ? publicBooking(booking) : booking, complexMap),

      customerName: booking.userId?.name || "Customer",

      customerMobile: booking.userId?.mobile || booking.userId?.phone || "",
    }));

    // ======================================
    // BOOKING STATISTICS
    // ======================================

    const confirmed = bookings.filter((item) => item.status === "confirmed");

    const cancelled = bookings.filter((item) => item.status === "cancelled");

    const paidBookings = confirmed.filter(
      (item) => item.paymentStatus === "paid",
    );

    const withCoach = confirmed.filter((item) => Boolean(item.coachId));

    const withoutCoach = confirmed.filter((item) => !item.coachId);

    // Total confirmed booking amount

    const totalBookingAmount = roundAmount(
      confirmed.reduce(
        (total, item) => total + getAmount(item.price?.totalAmount),
        0,
      ),
    );

    // Paid revenue

    const revenue = roundAmount(
      paidBookings.reduce(
        (total, item) => total + getAmount(item.price?.totalAmount),
        0,
      ),
    );

    // Total confirmed coaching charges
    // Excluding GST

    const totalCoachAmount = roundAmount(
      withCoach.reduce(
        (total, item) =>
          total +
          getAmount(item.price?.coachAmount ?? item.coachDetails?.amount),
        0,
      ),
    );

    // Total ground booking charges
    // Includes ground GST as defined in service

    const totalGroundAmount = roundAmount(
      confirmed.reduce((total, item) => {
        const groundAmount = item.price?.groundAmount;

        if (
          groundAmount !== undefined &&
          groundAmount !== null &&
          (item.coachId || Number(groundAmount) > 0)
        ) {
          return total + getAmount(groundAmount);
        }

        return total + getAmount(item.price?.totalAmount);
      }, 0),
    );

    const paidCoachAmount = roundAmount(
      paidBookings.reduce(
        (total, item) =>
          total +
          getAmount(item.price?.coachAmount ?? item.coachDetails?.amount),
        0,
      ),
    );
    // ==========================================
    // DURATION DISCOUNT STATISTICS
    // ==========================================

    const discountedBookings = confirmed.filter(
      (item) => getAmount(item.price?.discountAmount) > 0,
    );

    const totalDiscountAmount = roundAmount(
      confirmed.reduce(
        (total, item) => total + getAmount(item.price?.discountAmount),
        0,
      ),
    );

    return res.status(200).json({
      success: true,

      message: "Admin bookings fetched successfully",

      data: {
        adminId,

        totalComplexes: complexes.length,

        complexes: complexes.map((item) => ({
          _id: item._id,
          name: item.name,
        })),

        stats: {
          total: bookings.length,

          confirmed: confirmed.length,

          cancelled: cancelled.length,

          totalBookingAmount,

          revenue,

          // Coach statistics

          bookingsWithCoach: withCoach.length,

          bookingsWithoutCoach: withoutCoach.length,

          totalGroundAmount,

          totalCoachAmount,

          paidCoachAmount,
        },

        bookings: formattedBookings,
        bookingsWithDiscount: discountedBookings.length,

        totalDiscountAmount,
      },
    });
  } catch (error) {
    console.error("Get Admin Bookings Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch admin bookings",
    });
  }
};
