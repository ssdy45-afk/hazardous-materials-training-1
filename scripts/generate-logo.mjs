import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const logoBytes = fs.readFileSync(path.join(root, "logo.png"));
const b64 = logoBytes.toString("base64");
const outDir = path.join(root, "src", "assets");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "logoDataUrl.js"),
  `export const LOGO_SRC = "data:image/png;base64,${b64}";\n`,
  "utf8"
);
console.log("Generated src/assets/logoDataUrl.js (" + b64.length + " chars)");
