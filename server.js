import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use((req, res, next) => {
  if (
    req.path === "/server.js" ||
    req.path === "/package.json" ||
    req.path === "/package-lock.json" ||
    req.path === "/metadata.json"
  ) {
    return res.status(404).sendFile(path.join(__dirname, "not_found.html"));
  }
  next();
});

app.get("/posts/index.json", (req, res) => {
  const postsDir = path.join(__dirname, "posts");
  const files = fs.existsSync(postsDir)
    ? fs
        .readdirSync(postsDir)
        .filter((file) => /^\d{4}-\d{2}-\d{2}\.md$/.test(file))
        .sort()
        .reverse()
    : [];
  res.json(files);
});

app.use(express.static(__dirname, { extensions: ["html"] }));

app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, "not_found.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
