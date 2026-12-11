import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirSync(s, d);
    else fs.copyFileSync(s, d);
  }
}

// 1. Build Public Web Bundle (dist/ + sync to root index.html, assets/, course_data/)
console.log("[1/2] Building Public Web Portal...");
execSync("npx vite build", {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_BUILD_MODE: "public" }
});

const distDir = path.join(root, "dist");
const tplHtmlPath = path.join(distDir, "portal_template.html");
if (fs.existsSync(tplHtmlPath)) {
  fs.renameSync(tplHtmlPath, path.join(distDir, "index.html"));
}
copyDirSync(path.join(root, "data", "courses"), path.join(distDir, "course_data"));
if (fs.existsSync(path.join(root, "audio_web"))) {
  copyDirSync(path.join(root, "audio_web"), path.join(distDir, "audio_web"));
}

// Sync public build to repository root for GitHub Pages compatibility
fs.copyFileSync(path.join(distDir, "index.html"), path.join(root, "index.html"));
if (fs.existsSync(path.join(root, "assets"))) {
  fs.rmSync(path.join(root, "assets"), { recursive: true, force: true });
}
copyDirSync(path.join(distDir, "assets"), path.join(root, "assets"));
copyDirSync(path.join(root, "data", "courses"), path.join(root, "course_data"));

// 2. Build Standalone Offline Admin File (위험물_실무교육_포털.html) for file:// double-click
console.log("[2/2] Building Local Admin Standalone HTML (위험물_실무교육_포털.html)...");
execSync("npx vite build", {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_BUILD_MODE: "admin" }
});

const adminDist = path.join(root, "dist-admin");
let adminHtml = fs.readFileSync(path.join(adminDist, "portal_template.html"), "utf8");
adminHtml = adminHtml.replace(/<title>.*?<\/title>/, "<title>[관리자 전체열람] 위험물 안전관리 실무교육 포털</title>");

// Inline CSS & JS into a single standalone HTML file so file:// works without CORS errors
adminHtml = adminHtml.replace(/<link[^>]+rel="stylesheet"[^>]+href="\.\/assets\/([^"]+)"[^>]*>/g, (match, file) => {
  const cssPath = path.join(adminDist, "assets", file);
  if (!fs.existsSync(cssPath)) return match;
  return `<style>\n${fs.readFileSync(cssPath, "utf8")}\n</style>`;
});
adminHtml = adminHtml.replace(/<script[^>]+src="\.\/assets\/([^"]+)"[^>]*><\/script>/g, (match, file) => {
  const jsPath = path.join(adminDist, "assets", file);
  if (!fs.existsSync(jsPath)) return match;
  const jsCode = fs.readFileSync(jsPath, "utf8").replace(/<\/script>/gi, "<\\/script>");
  return `<script type="module">\n${jsCode}\n</script>`;
});

fs.writeFileSync(path.join(root, "위험물_실무교육_포털.html"), adminHtml, "utf8");
fs.writeFileSync(path.join(root, "index 관리자.html"), adminHtml, "utf8");
fs.rmSync(adminDist, { recursive: true, force: true });
console.log("Build complete: index.html + assets/ + course_data/ + 위험물_실무교육_포털.html + index 관리자.html");
