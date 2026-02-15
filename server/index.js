const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

const apiRoutes = require("./routes/api");

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", apiRoutes);

app.use((err, req, res, next) => {
  if (!err) {
    return next();
  }

  const status = err.status || 500;
  res.status(status).json({ error: err.message || "Unexpected error" });
});

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
