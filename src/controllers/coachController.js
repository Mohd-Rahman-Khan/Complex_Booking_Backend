const mongoose = require("mongoose");

const User = require("../models/User");
const Coach = require("../models/Coach");
const Complex = require("../models/Complex");
const Booking = require("../models/Booking");

const { getAvailableCoach } = require("../utils/coachBookingService");

// ==========================================
// COMMON HELPERS
// ==========================================

const isValidId = (id) =>
  typeof id === "string" && mongoose.Types.ObjectId.isValid(id);

const getAdmin = async (req) => {
  if(req.user?.role === "agency_admin" && req.agencyAccess) return User.findOne({_id:req.agencyAccess.ownerId,role:"complex_admin",isActive:true});
  if (!req.user?.userId) return null;

  return User.findOne({
    _id: req.user.userId,
    role: "complex_admin",
    isActive: true,
  });
};

const getSafeAmount = (value) => {
  const amount = Number(value ?? 0);

  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
};

const roundAmount = (amount) => {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
};

const isValidDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

// ==========================================
// FORMAT COACH
// ==========================================

const formatCoach = (coach, complexes = []) => {
  const assignedSports = [];

  complexes.forEach((complex) => {
    (complex.sports || []).forEach((sport) => {
      const assigned = (sport.coachIds || []).some(
        (id) => String(id) === String(coach._id),
      );

      if (assigned) {
        assignedSports.push({
          complexId: complex._id,
          complexName: complex.name,
          sportId: sport._id,
          sportName: sport.name,
          icon: sport.icon || "",
          isActive: sport.isActive,
        });
      }
    });
  });

  return {
    _id: coach._id,

    userId: coach.userId?._id || coach.userId,

    name: coach.userId?.name || "",
    phone: coach.userId?.phone || "",
    email: coach.userId?.email || "",

    profileImage: coach.profileImage || "",
    experience: coach.experience || 0,
    specialization: coach.specialization || "",
    qualification: coach.qualification || "",
    description: coach.description || "",

    hourlyFee: coach.hourlyFee,

    workingDays: coach.workingDays || [],
    openingTime: coach.openingTime,
    closingTime: coach.closingTime,

    unavailableRanges: coach.unavailableRanges || [],

    isActive: coach.isActive,

    assignedSports,

    createdAt: coach.createdAt,
    updatedAt: coach.updatedAt,
  };
};

// ==========================================
// CREATE COACH
// POST /api/coaches
// ==========================================

exports.createCoach = async (req, res) => {
  let createdUser = null;
  let createdCoach = null;

  try {
    const admin = await getAdmin(req);

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    // Normalize request body
    let body = req.body;

    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid JSON request body",
        });
      }
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid request body",
      });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";

    const rawPhone = body.phone ?? body.mobile ?? body.mobileNumber ?? "";

    const normalizedPhone = String(rawPhone)
      .trim()
      .replace(/[\s()-]/g, "")
      .replace(/^\+?91(?=\d{10}$)/, "");

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    const profileImage = String(body.profileImage ?? "").trim();

    const specialization = String(body.specialization ?? "").trim();

    const qualification = String(body.qualification ?? "").trim();

    const description = String(body.description ?? "").trim();

    const experience = Number(body.experience ?? 0);

    const hourlyFee = Number(body.hourlyFee);

    const workingDays = body.workingDays ?? [0, 1, 2, 3, 4, 5, 6];

    const openingTime = String(body.openingTime ?? "06:00").trim();

    const closingTime = String(body.closingTime ?? "22:00").trim();

    // Validate name

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Coach name is required",
      });
    }

    // Validate mobile number

    if (!/^[0-9]{10}$/.test(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: "Valid 10-digit mobile number required",
      });
    }

    // Validate email

    if (body.email != null && typeof body.email !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid email address",
      });
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Invalid email address",
      });
    }

    // Validate experience

    if (!Number.isFinite(experience) || experience < 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid coach experience",
      });
    }

    // Validate hourly fee

    if (
      body.hourlyFee == null ||
      !["string", "number"].includes(typeof body.hourlyFee) ||
      String(body.hourlyFee).trim() === "" ||
      !Number.isFinite(hourlyFee) ||
      hourlyFee < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid coaching hourly fee",
      });
    }

    // Validate working days

    if (
      !Array.isArray(workingDays) ||
      workingDays.length === 0 ||
      workingDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please select valid working days",
      });
    }

    // Validate working hours

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (
      !timeRegex.test(openingTime) ||
      !timeRegex.test(closingTime) ||
      openingTime >= closingTime
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid coach working hours",
      });
    }

    // Check existing mobile number or email

    const conditions = [
      { phone: normalizedPhone },
      { phone: `+91${normalizedPhone}` },
      { phone: `91${normalizedPhone}` },
    ];

    if (email) {
      conditions.push({ email });
    }

    const existingUser = await User.findOne({
      $or: conditions,
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Mobile number or email already registered",
      });
    }

    // Create coach login account

    createdUser = await User.create({
      name,
      phone: normalizedPhone,

      ...(email ? { email } : {}),

      role: "coach",
      createdBy: admin._id,
      createdByUserId: req.user.userId,
      complexId: null,
      isActive: true,
      isPhoneVerified: false,
    });

    // Create professional coach profile

    createdCoach = await Coach.create({
      userId: createdUser._id,
      createdBy: admin._id,
      createdByUserId: req.user.userId,
      createdByAgencyId: req.agencyAccess?.agencyId || null,

      profileImage,
      experience,
      specialization,
      qualification,
      description,
      hourlyFee,

      workingDays: [...new Set(workingDays)],

      openingTime,
      closingTime,

      isActive: true,
    });

    // Get created coach details

    const coach = await Coach.findById(createdCoach._id)
      .populate("userId", "name phone email")
      .lean();

    return res.status(201).json({
      success: true,
      message: "Coach created successfully",

      data: {
        coach: formatCoach(coach),
      },
    });
  } catch (error) {
    console.error("Create Coach Error:", error);

    // Rollback coach profile

    if (createdCoach) {
      await Coach.deleteOne({
        _id: createdCoach._id,
      }).catch(console.error);
    }

    // Rollback user account

    if (createdUser) {
      await User.deleteOne({
        _id: createdUser._id,
      }).catch(console.error);
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Mobile number or email already registered",
      });
    }

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create coach",
    });
  }
};

// ==========================================
// GET ADMIN'S COACHES
// GET /api/coaches/my
// ==========================================

exports.getMyCoaches = async (req, res) => {
  try {
    if(req.user.role === "agency_admin") {
      const complexes = await require("../utils/agencyPermissionService").getAccessibleComplexes(req.user,["manageCoaches"]);
      const ids = complexes.flatMap(c=>c.sports.flatMap(s=>s.coachIds||[]));
      const coaches = await Coach.find({$or:[{_id:{$in:ids}},{createdByUserId:req.user.userId,createdBy:{$in:complexes.map(c=>c.adminId)}}]}).populate("userId","name phone email").lean();
      return res.json({success:true,count:coaches.length,data:{coaches:coaches.map(c=>formatCoach(c,complexes)),totalCoaches:coaches.length,activeCoaches:coaches.filter(c=>c.isActive).length,inactiveCoaches:coaches.filter(c=>!c.isActive).length}});
    }
    const admin = await getAdmin(req);

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    const [coaches, complexes] = await Promise.all([
      Coach.find({
        createdBy: admin._id,
      })
        .populate("userId", "name phone email")
        .sort({ createdAt: -1 })
        .lean(),

      Complex.find({
        adminId: admin._id,
      })
        .select("name sports")
        .lean(),
    ]);

    const formattedCoaches = coaches.map((coach) =>
      formatCoach(coach, complexes),
    );

    return res.status(200).json({
      success: true,

      count: formattedCoaches.length,

      data: {
        coaches: formattedCoaches,

        totalCoaches: coaches.length,

        activeCoaches: coaches.filter((coach) => coach.isActive).length,

        inactiveCoaches: coaches.filter((coach) => !coach.isActive).length,
      },
    });
  } catch (error) {
    console.error("Get Coaches Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch coaches",
    });
  }
};

// ==========================================
// GET COACH DETAILS
// GET /api/coaches/:coachId
// ==========================================

exports.getCoachById = async (req, res) => {
  try {
    const admin = await getAdmin(req);

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    const { coachId } = req.params;

    if (!isValidId(coachId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coach ID",
      });
    }

    const coach = await Coach.findOne({
      _id: coachId,

      createdBy: admin._id,
    })
      .populate("userId", "name phone email")
      .lean();

    if (!coach) {
      return res.status(404).json({
        success: false,
        message: "Coach not found",
      });
    }

    const complexes = await Complex.find({
      adminId: admin._id,
    })
      .select("name sports")
      .lean();

    return res.status(200).json({
      success: true,

      data: {
        coach: formatCoach(coach, complexes),
      },
    });
  } catch (error) {
    console.error("Get Coach Details Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch coach details",
    });
  }
};

// ==========================================
// UPDATE COACH
// PUT /api/coaches/:coachId
// ==========================================

exports.updateCoach = async (req, res) => {
  try {
    const admin = await getAdmin(req);

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    const { coachId } = req.params;

    if (!isValidId(coachId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coach ID",
      });
    }

    const coach = await Coach.findOne({
      _id: coachId,

      createdBy: admin._id,
    });

    if (!coach) {
      return res.status(404).json({
        success: false,
        message: "Coach not found",
      });
    }

    const allowedFields = [
      "profileImage",
      "experience",
      "specialization",
      "qualification",
      "description",
      "hourlyFee",
      "workingDays",
      "openingTime",
      "closingTime",
      "unavailableRanges",
    ];

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        coach[field] = req.body[field];
      }
    });

    // Validate working hours

    if (
      !timeRegex.test(coach.openingTime) ||
      !timeRegex.test(coach.closingTime) ||
      coach.openingTime >= coach.closingTime
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid working hours",
      });
    }

    // Validate unavailable dates

    for (const range of coach.unavailableRanges || []) {
      if (
        !isValidDate(range.fromDate) ||
        !isValidDate(range.toDate) ||
        range.fromDate > range.toDate
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid unavailable date range",
        });
      }
    }

    // Validate coach model

    await coach.validate();

    // Update user name

    if (req.body.name !== undefined) {
      if (typeof req.body.name !== "string" || !req.body.name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Valid name required",
        });
      }

      await User.updateOne(
        {
          _id: coach.userId,

          createdBy: admin._id,

          role: "coach",
        },
        {
          $set: {
            name: req.body.name.trim(),
          },
        },
        {
          runValidators: true,
        },
      );
    }

    await coach.save();

    const updatedCoach = await Coach.findById(coachId)
      .populate("userId", "name phone email")
      .lean();

    const complexes = await Complex.find({
      adminId: admin._id,
    })
      .select("name sports")
      .lean();

    return res.status(200).json({
      success: true,

      message: "Coach updated successfully",

      data: {
        coach: formatCoach(updatedCoach, complexes),
      },
    });
  } catch (error) {
    console.error("Update Coach Error:", error);

    return res
      .status(
        error.name === "ValidationError" || error.name === "CastError"
          ? 400
          : 500,
      )
      .json({
        success: false,
        message: "Unable to update coach",
      });
  }
};

// ==========================================
// ACTIVATE / DEACTIVATE COACH
// PATCH /api/coaches/:coachId/status
// ==========================================

exports.updateCoachStatus = async (req, res) => {
  try {
    const admin = await getAdmin(req);

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    const { coachId } = req.params;

    const { isActive } = req.body;

    if (!isValidId(coachId) || typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Invalid coach status",
      });
    }

    const coach = await Coach.findOne({
      _id: coachId,

      createdBy: admin._id,
    });

    if (!coach) {
      return res.status(404).json({
        success: false,
        message: "Coach not found",
      });
    }

    // Update coach login account

    await User.updateOne(
      {
        _id: coach.userId,

        createdBy: admin._id,

        role: "coach",
      },
      {
        $set: {
          isActive,
        },
      },
    );

    // Update coach profile

    coach.isActive = isActive;

    await coach.save();

    return res.status(200).json({
      success: true,

      message: isActive
        ? "Coach activated successfully"
        : "Coach deactivated successfully",

      data: {
        coachId: coach._id,

        isActive: coach.isActive,
      },
    });
  } catch (error) {
    console.error("Coach Status Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update coach status",
    });
  }
};

// ==========================================
// ASSIGN / UNASSIGN COACH TO SPORT
// PATCH /api/coaches/:coachId/assign-sport
// ==========================================

// ==========================================
// ASSIGN / UNASSIGN COACH TO SPORT
// PATCH /api/coaches/:coachId/assign-sport
// ==========================================

exports.assignCoach = async (req, res) => {
  try {
    // Check logged-in admin

    const admin = await getAdmin(req);

    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Complex admin access required",
      });
    }

    // Validate request body

    const body = req.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON request body",
      });
    }

    const coachId =
      typeof req.params.coachId === "string" ? req.params.coachId.trim() : "";

    const complexId =
      typeof body.complexId === "string" ? body.complexId.trim() : "";

    const sportId = typeof body.sportId === "string" ? body.sportId.trim() : "";

    const assign = body.assign;

    // Development debugging

    if (process.env.NODE_ENV === "development") {
      console.log("========== ASSIGN COACH ==========");

      console.log("Content-Type:", req.headers["content-type"]);

      console.log("Body Fields:", Object.keys(body));

      console.log("Coach ID:", coachId);
      console.log("Complex ID:", complexId);
      console.log("Sport ID:", sportId);
      console.log("Assign:", assign);
      console.log("Assign Type:", typeof assign);
    }

    // Validate coach ID

    if (!isValidId(coachId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coach ID",
      });
    }

    // Validate complex ID

    if (!isValidId(complexId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid or missing complex ID",
      });
    }

    // Validate sport ID

    if (!isValidId(sportId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid or missing sport ID",
      });
    }

    // Validate assignment status

    if (typeof assign !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Assign must be true or false",
      });
    }

    // Check coach ownership

    const coach = await Coach.findOne({
      _id: coachId,
      createdBy: admin._id,
    });

    if (!coach) {
      return res.status(404).json({
        success: false,
        message: "Coach not found",
      });
    }

    // Inactive coach cannot receive new assignments

    if (assign && !coach.isActive) {
      return res.status(400).json({
        success: false,
        message: "Coach is inactive",
      });
    }

    // Check complex ownership

    const existingComplex = await Complex.findOne({
      _id: complexId,
      adminId: admin._id,
    });

    if (!existingComplex) {
      return res.status(404).json({
        success: false,
        message: "Sports complex not found",
      });
    }

    // Find embedded sport

    const existingSport = existingComplex.sports.id(sportId);

    if (!existingSport) {
      return res.status(404).json({
        success: false,
        message: "Sport not found in selected complex",
      });
    }

    if (assign && !existingComplex.isActive) {
      return res.status(400).json({
        success: false,
        message: "Sports complex is inactive",
      });
    }

    if (assign && !existingSport.isActive) {
      return res.status(400).json({
        success: false,
        message: "Sport is inactive",
      });
    }

    // Atomic assignment filter

    const filter = {
      _id: complexId,

      adminId: admin._id,

      ...(assign ? { isActive: true } : {}),

      sports: {
        $elemMatch: {
          _id: sportId,

          ...(assign ? { isActive: true } : {}),
        },
      },
    };

    // Add or remove coach

    const update = assign
      ? {
          $addToSet: {
            "sports.$.coachIds": coach._id,
          },
        }
      : {
          $pull: {
            "sports.$.coachIds": coach._id,
          },
        };

    // Update database

    const updatedComplex = await Complex.findOneAndUpdate(filter, update, {
      new: true,
      runValidators: true,
    });

    if (!updatedComplex) {
      return res.status(409).json({
        success: false,
        message: "Complex or sport changed. Please refresh and try again.",
      });
    }

    const updatedSport = updatedComplex.sports.id(sportId);

    if (!updatedSport) {
      return res.status(404).json({
        success: false,
        message: "Updated sport not found",
      });
    }

    // Return updated assignment details

    const coachIds = (updatedSport.coachIds || []).map((id) => String(id));

    const isAssigned = coachIds.includes(String(coach._id));

    return res.status(200).json({
      success: true,

      message: assign
        ? "Coach assigned successfully"
        : "Coach assignment removed successfully",

      data: {
        coachId: String(coach._id),

        complexId: String(updatedComplex._id),

        complexName: updatedComplex.name,

        sportId: String(updatedSport._id),

        sportName: updatedSport.name,

        isAssigned,

        coachIds,
      },
    });
  } catch (error) {
    console.error("Assign Coach Error:", error);

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to assign coach",
    });
  }
};

// ==========================================
// GET COACHES ASSIGNED TO SPORT
// GET /api/coaches/complex/:complexId/sport/:sportId
// ==========================================

exports.getSportCoaches = async (req, res) => {
  try {
    const { complexId, sportId } = req.params;

    if (!isValidId(complexId) || !isValidId(sportId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complex or sport ID",
      });
    }

    const complex = await Complex.findOne({
      _id: complexId,

      isActive: true,
    });

    if (!complex) {
      return res.status(404).json({
        success: false,
        message: "Complex not found",
      });
    }

    const sport = complex.sports.id(sportId);

    if (!sport || !sport.isActive) {
      return res.status(404).json({
        success: false,
        message: "Sport not found",
      });
    }

    const coaches = await Coach.find({
      _id: {
        $in: sport.coachIds || [],
      },

      createdBy: complex.adminId,

      isActive: true,
    })
      .populate({
        path: "userId",

        select: "name isActive",

        match: {
          role: "coach",

          isActive: true,
        },
      })
      .lean();

    const formattedCoaches = coaches
      .filter((coach) => coach.userId)
      .map((coach) => ({
        _id: coach._id,

        name: coach.userId.name,

        profileImage: coach.profileImage,

        experience: coach.experience,

        specialization: coach.specialization,

        qualification: coach.qualification,

        description: coach.description,

        hourlyFee: coach.hourlyFee,

        workingDays: coach.workingDays,

        openingTime: coach.openingTime,

        closingTime: coach.closingTime,
      }));

    return res.status(200).json({
      success: true,

      count: formattedCoaches.length,

      data: {
        complexId,

        sportId,

        coaches: formattedCoaches,
      },
    });
  } catch (error) {
    console.error("Get Sport Coaches Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch sport coaches",
    });
  }
};

// ==========================================
// GET AVAILABLE COACHES FOR BOOKING
// GET /api/coaches/availability
// ==========================================

exports.getAvailableCoaches = async (req, res) => {
  try {
    const { complexId, sportId, bookingDate, startTime, durationMinutes } =
      req.query;

    const duration = Number(durationMinutes);

    // Validate booking details

    if (
      !isValidId(complexId) ||
      !isValidId(sportId) ||
      !isValidDate(bookingDate) ||
      typeof startTime !== "string" ||
      !timeRegex.test(startTime) ||
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 1440 ||
      duration % 15 !== 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking details",
      });
    }

    // Convert selected time into minutes

    const [hours, minutes] = startTime.split(":").map(Number);

    const start = hours * 60 + minutes;

    const end = start + duration;

    if (start % 15 !== 0 || end > 1440) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking time",
      });
    }

    const complex = await Complex.findOne({
      _id: complexId,

      isActive: true,
    });

    const sport = complex?.sports.id(sportId);

    if (!sport || !sport.isActive) {
      return res.status(404).json({
        success: false,
        message: "Complex or sport not found",
      });
    }

    // Check all assigned coaches

    const results = await Promise.all(
      (sport.coachIds || []).map(async (coachId) => {
        try {
          const result = await getAvailableCoach({
            coachId: String(coachId),

            complex,

            sport,

            bookingDate,

            start,

            end,
          });

          return {
            _id: result.coachId,

            name: result.name,

            profileImage: result.profileImage,

            experience: result.experience,

            specialization: result.specialization,

            hourlyFee: result.hourlyFee,

            coachAmount: result.amount,

            isAvailable: true,
          };
        } catch (error) {
          // Coach is already booked,
          // inactive or unavailable

          if (error.statusCode === 409) {
            return null;
          }

          throw error;
        }
      }),
    );

    const coaches = results.filter(Boolean);

    return res.status(200).json({
      success: true,

      count: coaches.length,

      data: {
        complexId,

        sportId,

        bookingDate,

        startTime,

        durationMinutes: duration,

        coaches,
      },
    });
  } catch (error) {
    console.error("Coach Availability Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch available coaches",
    });
  }
};

// ==========================================
// GET SPORT ADMIN'S ASSIGNED COACHES
// GET /api/coaches/my-assigned
// ==========================================

exports.getSubadminCoaches = async (req, res) => {
  try {
    const subadmin = await User.findOne({
      _id: req.user?.userId,

      role: "sport_admin",

      isActive: true,
    });

    if (!subadmin || !subadmin.createdBy) {
      return res.status(403).json({
        success: false,
        message: "Sport admin access required",
      });
    }

    const complexes = await Complex.find({
      adminId: subadmin.createdBy,

      isActive: true,

      sports: {
        $elemMatch: {
          primarySubAdminId: subadmin._id,

          isActive: true,
        },
      },
    }).lean();

    const assignedSports = [];

    complexes.forEach((complex) => {
      (complex.sports || []).forEach((sport) => {
        if (
          sport.isActive &&
          String(sport.primarySubAdminId) === String(subadmin._id)
        ) {
          assignedSports.push({
            complexId: complex._id,

            complexName: complex.name,

            sportId: sport._id,

            sportName: sport.name,

            icon: sport.icon || "",

            coachIds: sport.coachIds || [],
          });
        }
      });
    });

    const coachIds = [
      ...new Set(assignedSports.flatMap((sport) => sport.coachIds.map(String))),
    ];

    const coaches = await Coach.find({
      _id: {
        $in: coachIds,
      },

      createdBy: subadmin.createdBy,
    })
      .populate("userId", "name")
      .lean();

    const formattedCoaches = coaches.map((coach) => ({
      _id: coach._id,

      name: coach.userId?.name || "Coach",

      profileImage: coach.profileImage,

      specialization: coach.specialization,

      experience: coach.experience,

      hourlyFee: coach.hourlyFee,

      isActive: coach.isActive,

      assignedSports: assignedSports
        .filter((sport) =>
          sport.coachIds.some((id) => String(id) === String(coach._id)),
        )
        .map(({ coachIds, ...sport }) => sport),
    }));

    return res.status(200).json({
      success: true,

      count: formattedCoaches.length,

      data: {
        coaches: formattedCoaches,
      },
    });
  } catch (error) {
    console.error("Subadmin Coaches Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch assigned coaches",
    });
  }
};

// ==========================================
// COACH DASHBOARD HELPERS
// ==========================================

// Get logged-in coach

const getLoggedInCoach = async (req) => {
  const userId = req.user?.userId;

  if (!userId) {
    return null;
  }

  const user = await User.findOne({
    _id: userId,

    role: "coach",

    isActive: true,
  }).lean();

  if (!user || !user.createdBy) {
    return null;
  }

  const coach = await Coach.findOne({
    userId: user._id,

    createdBy: user.createdBy,

    isActive: true,
  })
    .populate("userId", "name phone email role")
    .lean();

  return coach;
};

// ==========================================
// GET COACH ASSIGNED COMPLEXES
// ==========================================

const getCoachComplexes = async (coach) => {
  return Complex.find({
    adminId: coach.createdBy,

    isActive: true,

    sports: {
      $elemMatch: {
        coachIds: coach._id,

        isActive: true,
      },
    },
  }).lean();
};

// ==========================================
// FORMAT COACH ASSIGNED SPORTS
// ==========================================

const getCoachAssignedSports = (coach, complexes = []) => {
  const assignedSports = [];

  complexes.forEach((complex) => {
    (complex.sports || []).forEach((sport) => {
      const isAssigned = (sport.coachIds || []).some(
        (id) => String(id) === String(coach._id),
      );

      if (sport.isActive && isAssigned) {
        assignedSports.push({
          _id: sport._id,

          sportId: sport._id,

          name: sport.name,

          sportName: sport.name,

          icon: sport.icon || "",

          description: sport.description || "",

          complexId: complex._id,

          complexName: complex.name,

          address: complex.address,

          city: complex.city,

          openingTime: complex.openingTime,

          closingTime: complex.closingTime,

          complexImage: complex.image || "",

          hourlyFee: coach.hourlyFee,

          isActive: sport.isActive,
        });
      }
    });
  });

  return assignedSports;
};

// ==========================================
// FORMAT COACH BOOKINGS
// ==========================================

const formatCoachBookings = async (bookings, coach) => {
  const complexIds = [
    ...new Set(
      bookings
        .filter((booking) => booking.complexId)
        .map((booking) => String(booking.complexId)),
    ),
  ];

  const complexes = await Complex.find({
    _id: {
      $in: complexIds,
    },

    adminId: coach.createdBy,
  })
    .select("name address city image sports")
    .lean();

  const complexMap = new Map(
    complexes.map((complex) => [String(complex._id), complex]),
  );

  return bookings.map((booking) => {
    const complex = complexMap.get(String(booking.complexId));

    const sport = (complex?.sports || []).find(
      (item) => String(item._id) === String(booking.sportId),
    );

    const coachAmount = getSafeAmount(
      booking.price?.coachAmount ?? booking.coachDetails?.amount,
    );

    const coachGstAmount = getSafeAmount(booking.price?.coachGstAmount);

    const coachTotalAmount = roundAmount(coachAmount + coachGstAmount);

    const totalAmount = getSafeAmount(booking.price?.totalAmount);

    const groundAmount = getSafeAmount(
      booking.price?.groundAmount ??
        Math.max(0, totalAmount - coachTotalAmount),
    );

    return {
      _id: booking._id,

      bookingNumber: booking.bookingNumber,

      // Customer details

      userId: booking.userId?._id || null,

      customerName: booking.userId?.name || "Customer",

      customerPhone: booking.userId?.phone || "",

      // Complex details

      complexId: booking.complexId,

      complexName: complex?.name || "Sports Complex",

      address: complex?.address || "",

      city: complex?.city || "",

      complexImage: complex?.image || "",

      // Sport details

      sportId: booking.sportId,

      sportName: sport?.name || "Sport",

      icon: sport?.icon || "",

      // Coach details

      coachId: booking.coachId,

      coachName: booking.coachDetails?.name || "",

      hourlyFee: getSafeAmount(booking.coachDetails?.hourlyFee),

      // Booking details

      bookingDate: booking.bookingDate,

      startTime: booking.startTime,

      endTime: booking.endTime,

      durationMinutes: booking.durationMinutes,

      durationHours: booking.durationMinutes / 60,

      // Pricing details

      coachAmount,

      coachGstAmount,

      coachTotalAmount,

      groundAmount,

      totalAmount,

      // Status details

      status: String(booking.status || "").toLowerCase(),

      paymentStatus: String(booking.paymentStatus || "").toLowerCase(),

      createdAt: booking.createdAt,

      cancelledAt: booking.cancelledAt || null,

      cancellationReason: booking.cancellationReason || "",
    };
  });
};

// ==========================================
// GET COACH BOOKING RECORDS
// ==========================================

const getCoachBookingRecords = async (coach) => {
  const bookings = await Booking.find({
    coachId: coach._id,
  })
    .populate("userId", "name phone")
    .sort({
      bookingDate: -1,

      startTime: -1,
    })
    .lean();

  return formatCoachBookings(bookings, coach);
};

// ==========================================
// GET CURRENT DATE AND TIME IN INDIA
// ==========================================

const getCurrentDateTime = () => {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",

    year: "numeric",

    month: "2-digit",

    day: "2-digit",

    hour: "2-digit",

    minute: "2-digit",

    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(new Date());

  const values = {};

  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return {
    date: `${values.year}-${values.month}-${values.day}`,

    time: `${values.hour}:${values.minute}`,
  };
};

// ==========================================
// CHECK UPCOMING BOOKING
// ==========================================

const isUpcomingCoachBooking = (booking, currentDateTime) => {
  if (booking.status !== "confirmed") {
    return false;
  }

  if (booking.bookingDate > currentDateTime.date) {
    return true;
  }

  return (
    booking.bookingDate === currentDateTime.date &&
    booking.endTime > currentDateTime.time
  );
};

// ==========================================
// CHECK COMPLETED BOOKING
// ==========================================

const isCompletedCoachBooking = (booking, currentDateTime) => {
  if (booking.status !== "confirmed") {
    return false;
  }

  return (
    booking.bookingDate < currentDateTime.date ||
    (booking.bookingDate === currentDateTime.date &&
      booking.endTime <= currentDateTime.time)
  );
};

// ==========================================
// CALCULATE COACH DASHBOARD STATS
// ==========================================

const calculateCoachStats = (bookings) => {
  const currentDateTime = getCurrentDateTime();

  const confirmedBookings = bookings.filter(
    (booking) => booking.status === "confirmed",
  );

  const cancelledBookings = bookings.filter(
    (booking) => booking.status === "cancelled",
  );

  const todayBookings = confirmedBookings.filter(
    (booking) => booking.bookingDate === currentDateTime.date,
  );

  const upcomingBookings = confirmedBookings.filter((booking) =>
    isUpcomingCoachBooking(booking, currentDateTime),
  );

  const completedBookings = confirmedBookings.filter((booking) =>
    isCompletedCoachBooking(booking, currentDateTime),
  );

  const paidBookings = confirmedBookings.filter(
    (booking) => booking.paymentStatus === "paid",
  );

  const pendingPaymentBookings = confirmedBookings.filter(
    (booking) => booking.paymentStatus === "pending",
  );

  // Total confirmed coaching fees

  const totalCoachAmount = roundAmount(
    confirmedBookings.reduce(
      (total, booking) => total + booking.coachAmount,
      0,
    ),
  );

  // Paid coaching fees

  const totalRevenue = roundAmount(
    paidBookings.reduce((total, booking) => total + booking.coachAmount, 0),
  );

  // Pending coaching fees

  const pendingAmount = roundAmount(
    pendingPaymentBookings.reduce(
      (total, booking) => total + booking.coachAmount,
      0,
    ),
  );

  // Today's coaching fees

  const todayAmount = roundAmount(
    todayBookings.reduce((total, booking) => total + booking.coachAmount, 0),
  );

  // Total coaching hours

  const totalCoachingHours = roundAmount(
    confirmedBookings.reduce(
      (total, booking) => total + getSafeAmount(booking.durationMinutes) / 60,
      0,
    ),
  );

  return {
    totalBookings: bookings.length,

    confirmedBookings: confirmedBookings.length,

    cancelledBookings: cancelledBookings.length,

    todayBookings: todayBookings.length,

    upcomingBookings: upcomingBookings.length,

    completedBookings: completedBookings.length,

    paidBookings: paidBookings.length,

    pendingPaymentBookings: pendingPaymentBookings.length,

    totalCoachAmount,

    totalRevenue,

    pendingAmount,

    todayAmount,

    totalCoachingHours,

    // Compatibility fields

    totalCoachingAmount: totalCoachAmount,

    paidCoachingAmount: totalRevenue,
  };
};

// ==========================================
// GET LOGGED-IN COACH PROFILE
// GET /api/coaches/profile
// ==========================================

exports.getProfile = async (req, res) => {
  try {
    const coach = await getLoggedInCoach(req);

    if (!coach) {
      return res.status(403).json({
        success: false,
        message: "Active coach account required",
      });
    }

    const complexes = await getCoachComplexes(coach);

    const assignedSports = getCoachAssignedSports(coach, complexes);

    const profile = {
      ...formatCoach(coach),

      role: "coach",

      assignedSports,

      totalAssignedSports: assignedSports.length,

      totalComplexes: complexes.length,
    };

    return res.status(200).json({
      success: true,

      message: "Coach profile fetched successfully",

      data: {
        coach: profile,
      },
    });
  } catch (error) {
    console.error("Get Coach Profile Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch coach profile",
    });
  }
};

// ==========================================
// GET COACH ASSIGNED SPORTS
// GET /api/coaches/my-sports
// ==========================================

exports.getMySports = async (req, res) => {
  try {
    const coach = await getLoggedInCoach(req);

    if (!coach) {
      return res.status(403).json({
        success: false,
        message: "Active coach account required",
      });
    }

    const complexes = await getCoachComplexes(coach);

    const assignedSports = getCoachAssignedSports(coach, complexes);

    return res.status(200).json({
      success: true,

      count: assignedSports.length,

      data: {
        sports: assignedSports,

        totalAssignedSports: assignedSports.length,

        totalComplexes: complexes.length,
      },
    });
  } catch (error) {
    console.error("Get Coach Sports Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch assigned sports",
    });
  }
};

// ==========================================
// GET COACH BOOKINGS
// GET /api/coaches/my-bookings
// ==========================================

exports.getMyBookings = async (req, res) => {
  try {
    const coach = await getLoggedInCoach(req);

    if (!coach) {
      return res.status(403).json({
        success: false,
        message: "Active coach account required",
      });
    }

    const {
      status = "all",

      bookingDate,

      paymentStatus = "all",
    } = req.query;

    const allowedStatuses = [
      "all",
      "confirmed",
      "cancelled",
      "upcoming",
      "completed",
    ];

    const allowedPaymentStatuses = [
      "all",
      "pending",
      "paid",
      "failed",
      "refunded",
    ];

    if (
      !allowedStatuses.includes(status) ||
      !allowedPaymentStatuses.includes(paymentStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking filter",
      });
    }

    if (bookingDate !== undefined && !isValidDate(bookingDate)) {
      return res.status(400).json({
        success: false,
        message: "Booking date must be a valid YYYY-MM-DD date",
      });
    }

    const allBookings = await getCoachBookingRecords(coach);

    const stats = calculateCoachStats(allBookings);

    const currentDateTime = getCurrentDateTime();

    let bookings = [...allBookings];

    // Filter by booking date

    if (bookingDate) {
      bookings = bookings.filter(
        (booking) => booking.bookingDate === bookingDate,
      );
    }

    // Filter by status

    if (status === "upcoming") {
      bookings = bookings.filter((booking) =>
        isUpcomingCoachBooking(booking, currentDateTime),
      );
    } else if (status === "completed") {
      bookings = bookings.filter((booking) =>
        isCompletedCoachBooking(booking, currentDateTime),
      );
    } else if (status !== "all") {
      bookings = bookings.filter((booking) => booking.status === status);
    }

    // Filter by payment status

    if (paymentStatus !== "all") {
      bookings = bookings.filter(
        (booking) => booking.paymentStatus === paymentStatus,
      );
    }

    return res.status(200).json({
      success: true,

      message: "Coach bookings fetched successfully",

      count: bookings.length,

      data: {
        bookings,

        ...stats,
      },
    });
  } catch (error) {
    console.error("Get Coach Bookings Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch coach bookings",
    });
  }
};

// ==========================================
// GET COACH DASHBOARD
// GET /api/coaches/dashboard
// ==========================================

exports.getDashboard = async (req, res) => {
  try {
    const coach = await getLoggedInCoach(req);

    if (!coach) {
      return res.status(403).json({
        success: false,
        message: "Active coach account required",
      });
    }

    // Fetch assigned complexes and bookings

    const [complexes, bookings] = await Promise.all([
      getCoachComplexes(coach),

      getCoachBookingRecords(coach),
    ]);

    const assignedSports = getCoachAssignedSports(coach, complexes);

    const stats = calculateCoachStats(bookings);

    const currentDateTime = getCurrentDateTime();

    // Today's bookings

    const todayBookings = bookings
      .filter(
        (booking) =>
          booking.status === "confirmed" &&
          booking.bookingDate === currentDateTime.date,
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    // Upcoming bookings

    const upcomingBookings = bookings
      .filter((booking) => isUpcomingCoachBooking(booking, currentDateTime))
      .sort((a, b) => {
        const dateComparison = a.bookingDate.localeCompare(b.bookingDate);

        if (dateComparison !== 0) {
          return dateComparison;
        }

        return a.startTime.localeCompare(b.startTime);
      });

    // Recent bookings

    const recentBookings = [...bookings]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(0, 10);

    return res.status(200).json({
      success: true,

      message: "Coach dashboard fetched successfully",

      data: {
        // Coach profile

        coach: {
          ...formatCoach(coach),

          role: "coach",

          assignedSports,
        },

        // Dashboard statistics

        stats: {
          ...stats,

          totalAssignedSports: assignedSports.length,

          totalComplexes: complexes.length,
        },

        // Assigned sports

        assignedSports,

        // Booking lists

        bookings,

        todayBookings,

        upcomingBookings: upcomingBookings.slice(0, 10),

        recentBookings,
      },
    });
  } catch (error) {
    console.error("Coach Dashboard Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch coach dashboard",
    });
  }
};
