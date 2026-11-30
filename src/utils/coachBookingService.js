const mongoose = require("mongoose");

const Coach = require("../models/Coach");
const Booking = require("../models/Booking");

const CoachBookingLock = require("../models/CoachBookingLock");

const BOOKING_INTERVAL = 15;

const COACH_GST_RATE = 0.18;

// ==========================================
// HELPERS
// ==========================================

const timeToMinutes = (time) => {
  if (typeof time !== "string") {
    return NaN;
  }

  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
};

const roundAmount = (amount) => {
  return Math.round(amount * 100) / 100;
};

const unavailableError = (message) => {
  const error = new Error(message);

  error.statusCode = 409;

  return error;
};

// ==========================================
// GET AVAILABLE COACH
// ==========================================

exports.getAvailableCoach = async ({
  coachId,
  complex,
  sport,
  bookingDate,
  start,
  end,
  session = null,
}) => {
  if (!coachId || !mongoose.Types.ObjectId.isValid(coachId)) {
    throw unavailableError("Invalid coach ID");
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    start >= end ||
    start % BOOKING_INTERVAL !== 0 ||
    end % BOOKING_INTERVAL !== 0
  ) {
    throw unavailableError("Invalid coaching time");
  }

  const date = new Date(`${bookingDate}T00:00:00Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== bookingDate
  ) {
    throw unavailableError("Invalid booking date");
  }

  // ======================================
  // CHECK COACH ASSIGNMENT
  // ======================================

  const isAssigned = (sport.coachIds || []).some(
    (id) => String(id) === String(coachId),
  );

  if (!isAssigned) {
    throw unavailableError("Coach is not assigned to this sport");
  }

  // ======================================
  // GET ACTIVE COACH
  // ======================================

  const coach = await Coach.findOne({
    _id: coachId,

    createdBy: complex.adminId,

    isActive: true,
  })
    .session(session)
    .populate({
      path: "userId",

      select: "name isActive",

      match: {
        role: "coach",
        isActive: true,
      },
    })
    .lean();

  if (!coach || !coach.userId) {
    throw unavailableError("Coach is unavailable");
  }

  // ======================================
  // CHECK WORKING DAYS
  // ======================================

  const day = date.getUTCDay();

  if (!(coach.workingDays || []).includes(day)) {
    throw unavailableError("Coach is not working on this day");
  }

  // ======================================
  // CHECK WORKING HOURS
  // ======================================

  const opening = timeToMinutes(coach.openingTime);

  const closing = timeToMinutes(coach.closingTime);

  if (
    !Number.isFinite(opening) ||
    !Number.isFinite(closing) ||
    closing <= opening ||
    start < opening ||
    end > closing
  ) {
    throw unavailableError("Selected time is outside coach working hours");
  }

  // ======================================
  // CHECK COACH LEAVE
  // ======================================

  const isOnLeave = (coach.unavailableRanges || []).some(
    (range) => bookingDate >= range.fromDate && bookingDate <= range.toDate,
  );

  if (isOnLeave) {
    throw unavailableError("Coach is unavailable on selected date");
  }

  // ======================================
  // CHECK EXISTING BOOKINGS
  // Across all complexes and sports
  // ======================================

  const existingBookings = await Booking.find({
    coachId: coach._id,

    bookingDate,

    status: "confirmed",
  })
    .select("startTime endTime")
    .session(session)
    .lean();

  const hasOverlap = existingBookings.some((booking) => {
    const bookingStart = timeToMinutes(booking.startTime);

    const bookingEnd = timeToMinutes(booking.endTime);

    return start < bookingEnd && end > bookingStart;
  });

  if (hasOverlap) {
    throw unavailableError("Coach is already booked for selected time");
  }

  // ======================================
  // CHECK COACH LOCKS
  // ======================================

  const existingLock = await CoachBookingLock.exists({
    coachId: coach._id,

    bookingDate,

    bucketStart: {
      $gte: start,
      $lt: end,
    },
  }).session(session);

  if (existingLock) {
    throw unavailableError("Coach is already reserved for selected time");
  }

  // ======================================
  // CALCULATE COACH PRICE
  // ======================================

  const durationMinutes = end - start;

  const hourlyFee = Number(coach.hourlyFee);

  if (!Number.isFinite(hourlyFee) || hourlyFee < 0) {
    throw unavailableError("Invalid coach hourly fee");
  }

  const amount = roundAmount((hourlyFee * durationMinutes) / 60);

  return {
    coachId: coach._id,

    name: coach.userId.name,

    profileImage: coach.profileImage,

    experience: coach.experience,

    specialization: coach.specialization,

    hourlyFee,

    amount,
  };
};

// ==========================================
// RESERVE COACH TIME
// ==========================================

exports.reserveCoach = async ({
  coachId,
  bookingId,
  bookingDate,
  start,
  end,
  session = null,
}) => {
  const lockDocuments = [];

  for (let minute = start; minute < end; minute += 15) {
    lockDocuments.push({
      coachId,

      bookingId,

      bookingDate,

      bucketStart: minute,
    });
  }

  if (lockDocuments.length === 0) {
    throw new Error("Invalid coach booking duration");
  }

  return CoachBookingLock.insertMany(lockDocuments, {
    ordered: true,

    ...(session ? { session } : {}),
  });
};

// ==========================================
// RELEASE COACH TIME
// ==========================================

exports.releaseCoach = async (bookingId, session = null) => {
  return CoachBookingLock.deleteMany(
    {
      bookingId,
    },
    session ? { session } : {},
  );
};

// ==========================================
// ADD COACH PRICE TO GROUND PRICE
// ==========================================

exports.addCoachPrice = (groundPrice, coachDetails) => {
  const groundAmount = Number(groundPrice.totalAmount);

  const coachAmount = Number(coachDetails?.amount || 0);

  const groundGstAmount = Number(groundPrice.gstAmount || 0);

  if (
    !Number.isFinite(groundAmount) ||
    !Number.isFinite(coachAmount) ||
    !Number.isFinite(groundGstAmount)
  ) {
    throw new Error("Invalid booking price");
  }

  const coachGstAmount = roundAmount(coachAmount * COACH_GST_RATE);

  const totalGstAmount = roundAmount(groundGstAmount + coachGstAmount);

  const totalAmount = roundAmount(groundAmount + coachAmount + coachGstAmount);

  return {
    ...groundPrice,

    // Ground total including existing GST

    groundAmount,

    // Coaching fee excluding GST

    coachAmount,

    coachGstAmount,

    // Combined GST

    gstAmount: totalGstAmount,

    // Ground + Coach + Coach GST

    totalAmount,
  };
};
