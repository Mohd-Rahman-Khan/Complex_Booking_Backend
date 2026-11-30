const { timeToMinutes, getDateDay } = require("./availabilityUtils");

const { calculateDurationDiscount } = require("./durationDiscountUtils");

// ==========================================
// ROUND AMOUNT
// ==========================================

const roundAmount = (amount) => {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
};

// ==========================================
// FORMAT TIME
// ==========================================

const formatTime = (minutes) => {
  const hours = Math.floor(minutes / 60);

  const mins = minutes % 60;

  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
};

// ==========================================
// VALIDATE HOURLY RATE
// ==========================================

const validateRate = (value, fieldName) => {
  if (value === undefined || value === null || value === "") {
    throw new Error(`${fieldName} is not configured`);
  }

  const rate = Number(value);

  if (!Number.isFinite(rate) || rate < 0) {
    throw new Error(`Invalid ${fieldName}`);
  }

  return rate;
};

// ==========================================
// VALIDATE DATE
// ==========================================

const validateBookingDate = (bookingDate) => {
  if (
    typeof bookingDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)
  ) {
    throw new Error("Invalid booking date");
  }

  const date = new Date(`${bookingDate}T00:00:00Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== bookingDate
  ) {
    throw new Error("Invalid booking date");
  }
};

// ==========================================
// CALCULATE DYNAMIC BOOKING PRICE
// ==========================================

const calculateBookingPrice = ({
  sport,
  bookingDate,
  start,
  end,
  gstPercentage = 18,
}) => {
  // ======================================
  // VALIDATE SPORT
  // ======================================

  if (!sport) {
    throw new Error("Sport details are required");
  }

  validateBookingDate(bookingDate);

  // ======================================
  // VALIDATE BOOKING TIME
  // ======================================

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    end <= start
  ) {
    throw new Error("Invalid booking time range");
  }

  const durationMinutes = end - start;

  if (
    durationMinutes < 15 ||
    durationMinutes > 1440 ||
    durationMinutes % 15 !== 0
  ) {
    throw new Error("Invalid booking duration");
  }

  // ======================================
  // VALIDATE GST
  // ======================================

  if (!Number.isFinite(gstPercentage) || gstPercentage < 0) {
    throw new Error("Invalid GST percentage");
  }

  const pricing = sport.pricing;

  if (!pricing) {
    throw new Error("Sport pricing is not configured");
  }

  // ======================================
  // 1. WEEKDAY AND WEEKEND PRICING
  // ======================================

  const weekendDays = Array.isArray(pricing.weekendDays)
    ? pricing.weekendDays
    : [0, 6];

  const day = getDateDay(bookingDate);

  if (!Number.isInteger(day) || day < 0 || day > 6) {
    throw new Error("Invalid booking date");
  }

  const isWeekend = weekendDays.includes(day);

  const weekdayNormalRate = validateRate(
    pricing.weekdayPrice,
    "Weekday normal price",
  );

  const weekdayPeakRate = validateRate(
    pricing.weekdayPeakPrice,
    "Weekday peak price",
  );

  const weekendNormalRate = validateRate(
    pricing.weekendPrice,
    "Weekend normal price",
  );

  const weekendPeakRate = validateRate(
    pricing.weekendPeakPrice,
    "Weekend peak price",
  );

  // ======================================
  // 2. CONFIGURED PEAK HOURS
  // ======================================

  const peakHours = (
    Array.isArray(pricing.peakHours) ? pricing.peakHours : []
  ).map((item) => {
    const peakStart = timeToMinutes(item.startTime);

    const peakEnd = timeToMinutes(item.endTime);

    if (
      !Number.isInteger(peakStart) ||
      !Number.isInteger(peakEnd) ||
      peakStart < 0 ||
      peakStart >= 1440 ||
      peakEnd < 0 ||
      peakEnd > 1440 ||
      peakStart === peakEnd
    ) {
      throw new Error("Invalid peak hour configuration");
    }

    return {
      start: peakStart,
      end: peakEnd,
    };
  });

  // ======================================
  // CHECK PEAK MINUTE
  // ======================================

  const isPeakMinute = (minute) => {
    return peakHours.some((peak) => {
      // Normal peak range

      if (peak.start < peak.end) {
        return minute >= peak.start && minute < peak.end;
      }

      // Overnight peak range

      return minute >= peak.start || minute < peak.end;
    });
  };

  // ======================================
  // 3. CALCULATE DYNAMIC PRICE
  // ======================================

  const breakdown = [];

  for (let minute = start; minute < end; minute += 1) {
    const isPeak = isPeakMinute(minute);

    let hourlyRate;

    let label;

    if (isWeekend && isPeak) {
      hourlyRate = weekendPeakRate;

      label = "Weekend Peak";
    } else if (isWeekend) {
      hourlyRate = weekendNormalRate;

      label = "Weekend Normal";
    } else if (isPeak) {
      hourlyRate = weekdayPeakRate;

      label = "Weekday Peak";
    } else {
      hourlyRate = weekdayNormalRate;

      label = "Weekday Normal";
    }

    const last = breakdown[breakdown.length - 1];

    if (
      last &&
      last.label === label &&
      last.hourlyRate === hourlyRate &&
      last.endMinutes === minute
    ) {
      last.endMinutes = minute + 1;

      last.durationMinutes += 1;
    } else {
      breakdown.push({
        label,

        startMinutes: minute,

        endMinutes: minute + 1,

        durationMinutes: 1,

        hourlyRate,

        isPeak,

        isWeekend,
      });
    }
  }

  // ======================================
  // 4. FORMAT PRICE BREAKDOWN
  // ======================================

  const priceBreakdown = breakdown.map((item) => ({
    ...item,

    startTime: formatTime(item.startMinutes),

    endTime: formatTime(item.endMinutes),

    amount: roundAmount((item.hourlyRate * item.durationMinutes) / 60),
  }));

  // ======================================
  // 5. CALCULATE BASE AMOUNT
  // ======================================

  const baseAmount = roundAmount(
    priceBreakdown.reduce((sum, item) => sum + item.amount, 0),
  );

  // ======================================
  // 6. APPLY DURATION DISCOUNT
  // ======================================

  const {
    discountPercentage,

    discountAmount,

    discountedAmount,

    appliedDiscountSlab,
  } = calculateDurationDiscount({
    baseAmount,

    durationMinutes,

    pricing,
  });

  // ======================================
  // 7. CALCULATE TAXABLE AMOUNT
  // ======================================

  const taxableAmount = roundAmount(discountedAmount);

  // ======================================
  // 8. CALCULATE GST AFTER DISCOUNT
  // ======================================

  const gstAmount = roundAmount((taxableAmount * gstPercentage) / 100);

  // ======================================
  // 9. FINAL GROUND AMOUNT
  // ======================================

  const totalAmount = roundAmount(taxableAmount + gstAmount);

  // ======================================
  // 10. RETURN FINAL PRICE
  // ======================================

  return {
    // Original ground charges

    baseAmount,

    // Duration discount information

    discountPercentage,

    discountAmount,

    appliedDiscountSlab,

    // Ground amount after discount

    taxableAmount,

    // GST details

    gstPercentage,

    gstAmount,

    // Final payable amount

    totalAmount,

    durationMinutes,

    isWeekend,

    // Original dynamic price breakdown

    breakdown: priceBreakdown,

    // Coach module compatible fields

    groundAmount: totalAmount,

    coachAmount: 0,

    coachGstAmount: 0,
  };
};

module.exports = {
  calculateBookingPrice,
};
