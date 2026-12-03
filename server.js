require("dotenv").config();
const app = require("./src/app");
const connectDB = require("./src/config/db");
const PORT = process.env.PORT || 5001;
async function startServer() {
  try {
    await connectDB();
    for (const name of ["Agency", "AgencyMember", "AgencyAssignment"]) {
      const Model = require("./src/models/" + name);
      await Model.createIndexes();
    }
    app.listen(PORT, "0.0.0.0", () =>
      console.log(`API: http://localhost:${PORT}/api/health`),
    );
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}
startServer();
