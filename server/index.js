const express = require("express");
const path = require("path");
const cors = require("cors");
const dotenv = require("dotenv");

const apiRoutes = require("./routes/api");

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Strip /index.js prefix added by iisnode (IIS without URL Rewrite)
app.use((req, res, next) => {
  if (req.url.startsWith("/index.js")) {
    req.url = req.url.slice("/index.js".length) || "/";
  }
  next();
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", apiRoutes);

// Serve static client files in production
const clientDir = path.join(__dirname, "public");
app.use(express.static(clientDir));
app.get("*", (req, res) => {
  res.sendFile(path.join(clientDir, "index.html"));
});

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
