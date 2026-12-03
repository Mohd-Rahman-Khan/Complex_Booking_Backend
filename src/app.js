const express = require("express");
const cors = require("cors");
const path = require("path");
const app = express();
app.use(
  "/uploads",
  express.static(path.join(__dirname, "../uploads"), {
    dotfiles: "deny",
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.get("/api/health", (req, res) =>
  res.json({ success: true, message: "SportsArena Backend is running" }),
);
for (const [prefix, file] of Object.entries({
  auth: "authRoutes",
  complexes: "complexRoutes",
  sports: "sportRoutes",
  "master-sports": "masterSportRoutes",
  availability: "availabilityRoutes",
  bookings: "bookingRoutes",
  subadmins: "subadminRoutes",
  coaches: "coachRoutes",
  agencies: "agencyRoutes",
  "agency-assignments": "agencyAssignmentRoutes",
}))
  app.use("/api/" + prefix, require("./routes/" + file));
module.exports = app;
