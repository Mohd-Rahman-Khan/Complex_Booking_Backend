const { checkComplexAccess } = require("../utils/complexAccessService");

const requireComplexAccess = (
  permission,
  resolveComplexId = (req) => req.params.complexId,
) => {
  return async (req, res, next) => {
    try {
      if (!req.user?.userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized access",
        });
      }

      const complexId = await resolveComplexId(req);

      const access = await checkComplexAccess({
        userId: req.user.userId,
        complexId,
        permission,
      });

      req.complexAccess = access;

      next();
    } catch (error) {
      const statusCode = error.statusCode || 500;

      if (statusCode === 500) {
        console.error("Complex Access Error:", error);
      }

      return res.status(statusCode).json({
        success: false,

        message:
          statusCode === 500
            ? "Unable to verify complex access"
            : error.message,
      });
    }
  };
};

module.exports = requireComplexAccess;
