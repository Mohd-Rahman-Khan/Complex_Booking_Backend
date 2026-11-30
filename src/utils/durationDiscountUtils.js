const MAX_DISCOUNT_PERCENTAGE = 20;

const DEFAULT_DISCOUNT_SLABS = [
  {
    minDurationMinutes: 180,
    discountPercentage: 5,
  },
  {
    minDurationMinutes: 240,
    discountPercentage: 10,
  },
  {
    minDurationMinutes: 300,
    discountPercentage: 15,
  },
  {
    minDurationMinutes: 360,
    discountPercentage: 20,
  },
];

const roundAmount = (amount) => {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
};

// ==========================================
// DEFAULT DISCOUNT CONFIGURATION
// ==========================================

const getDefaultDurationDiscount = () => ({
  enabled: false,

  maxDiscountPercentage: MAX_DISCOUNT_PERCENTAGE,

  slabs: DEFAULT_DISCOUNT_SLABS.map((slab) => ({
    ...slab,
  })),
});

// ==========================================
// VALIDATE DISCOUNT CONFIGURATION
// ==========================================

const validateDurationDiscount = (config) => {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Invalid duration discount configuration");
  }

  if (typeof config.enabled !== "boolean") {
    throw new Error("enabled must be true or false");
  }

  const maxDiscountPercentage =
    config.maxDiscountPercentage ?? MAX_DISCOUNT_PERCENTAGE;

  if (
    typeof maxDiscountPercentage !== "number" ||
    !Number.isFinite(maxDiscountPercentage) ||
    maxDiscountPercentage < 0 ||
    maxDiscountPercentage > MAX_DISCOUNT_PERCENTAGE
  ) {
    throw new Error("Maximum discount must be between 0 and 20 percent");
  }

  if (!Array.isArray(config.slabs)) {
    throw new Error("Discount slabs must be an array");
  }

  if (config.slabs.length > 88) {
    throw new Error("Too many discount slabs");
  }

  if (config.enabled && config.slabs.length === 0) {
    throw new Error("At least one discount slab is required");
  }

  const slabs = config.slabs.map((slab) => {
    if (!slab || typeof slab !== "object" || Array.isArray(slab)) {
      throw new Error("Invalid discount slab");
    }

    const { minDurationMinutes, discountPercentage } = slab;

    if (
      !Number.isInteger(minDurationMinutes) ||
      minDurationMinutes <= 120 ||
      minDurationMinutes > 1440 ||
      minDurationMinutes % 15 !== 0
    ) {
      throw new Error(
        "Discount duration must be above 2 hours and in 15-minute increments",
      );
    }

    if (
      typeof discountPercentage !== "number" ||
      !Number.isFinite(discountPercentage) ||
      discountPercentage < 0 ||
      discountPercentage > maxDiscountPercentage
    ) {
      throw new Error(
        `Discount must be between 0 and ${maxDiscountPercentage} percent`,
      );
    }

    return {
      minDurationMinutes,
      discountPercentage,
    };
  });

  // Sort slabs by duration

  slabs.sort((a, b) => a.minDurationMinutes - b.minDurationMinutes);

  // Prevent duplicate durations and decreasing discounts

  for (let index = 1; index < slabs.length; index++) {
    const previous = slabs[index - 1];

    const current = slabs[index];

    if (current.minDurationMinutes === previous.minDurationMinutes) {
      throw new Error("Duplicate discount durations are not allowed");
    }

    if (current.discountPercentage < previous.discountPercentage) {
      throw new Error(
        "Longer durations cannot have a lower discount percentage",
      );
    }
  }

  return {
    enabled: config.enabled,
    maxDiscountPercentage,
    slabs,
  };
};

// ==========================================
// CALCULATE DURATION DISCOUNT
// ==========================================

const calculateDurationDiscount = ({
  baseAmount,
  durationMinutes,
  pricing,
}) => {
  if (!Number.isFinite(baseAmount) || baseAmount < 0) {
    throw new Error("Invalid base amount");
  }

  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 15 ||
    durationMinutes > 1440 ||
    durationMinutes % 15 !== 0
  ) {
    throw new Error("Invalid discount duration");
  }

  const noDiscount = {
    discountPercentage: 0,
    discountAmount: 0,
    discountedAmount: baseAmount,
    appliedDiscountSlab: null,
  };

  const config = pricing?.durationDiscount;

  // Existing sports without discount configuration
  // will continue using normal hourly pricing.

  if (!config || config.enabled !== true) {
    return noDiscount;
  }

  const validatedConfig = validateDurationDiscount(config);

  const eligibleSlabs = validatedConfig.slabs.filter(
    (slab) => durationMinutes >= slab.minDurationMinutes,
  );

  if (!eligibleSlabs.length) {
    return noDiscount;
  }

  // Apply highest eligible duration slab only.

  const selectedSlab = eligibleSlabs[eligibleSlabs.length - 1];

  const discountPercentage = Math.min(
    selectedSlab.discountPercentage,
    validatedConfig.maxDiscountPercentage,
    MAX_DISCOUNT_PERCENTAGE,
  );

  const discountAmount = roundAmount((baseAmount * discountPercentage) / 100);

  const discountedAmount = roundAmount(
    Math.max(0, baseAmount - discountAmount),
  );

  return {
    discountPercentage,

    discountAmount,

    discountedAmount,

    appliedDiscountSlab: {
      minDurationMinutes: selectedSlab.minDurationMinutes,

      discountPercentage,
    },
  };
};

module.exports = {
  MAX_DISCOUNT_PERCENTAGE,
  getDefaultDurationDiscount,
  validateDurationDiscount,
  calculateDurationDiscount,
};
