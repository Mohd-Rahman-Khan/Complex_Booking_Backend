const {
  requireComplexAccess,
  requireSportAccess,
} = require("../utils/agencyPermissionService");

const agencyPermission = ({
  resource = "complex",
  permissions = [],
  getId,
}) => {
  return async (req, res, next) => {
    try {
      // Existing users continue with their
      // existing controller authorization.

      if (req.user?.role !== "agency_admin") {
        return next();
      }

      const resourceId = getId(req);

      const requiredPermissions =
        typeof permissions === "function" ? permissions(req) : permissions;

      const access =
        resource === "sport"
          ? await requireSportAccess({
              user: req.user,
              sportId: resourceId,
              permissions: requiredPermissions,
            })
          : await requireComplexAccess({
              user: req.user,
              complexId: resourceId,
              permissions: requiredPermissions,
            });

      req.agencyAccess = access;
      if (req.method !== "GET") {
        res.once("finish", () => {
          if (res.statusCode < 200 || res.statusCode >= 300) return;
          require("../utils/auditLogService")(req, `${req.method} ${req.route.path}`, resource, {
            complexId: access.complexId, ownerId: access.ownerId,
            agencyId: access.agencyId, assignmentId: access.assignmentId,
            resourceId: String(resourceId),
          });
        });
      }

      return next();
    } catch (error) {
      const status = error.statusCode || 500;

      return res.status(status).json({
        success: false,
        message:
          status === 500 ? "Unable to validate agency access" : error.message,
      });
    }
  };
};

module.exports = agencyPermission;
