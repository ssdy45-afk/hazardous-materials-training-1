import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function embeddedCoursesPlugin(mode) {
  const virtualModuleId = "virtual:embedded-courses";
  const resolvedVirtualModuleId = "\0" + virtualModuleId;

  return {
    name: "hazmat-embedded-courses",
    resolveId(id) {
      if (id === virtualModuleId) return resolvedVirtualModuleId;
      return null;
    },
    load(id) {
      if (id !== resolvedVirtualModuleId) return null;
      if (mode !== "admin") {
        return "export default {};";
      }
      const coursesDir = path.join(__dirname, "data", "courses");
      const map = {};
      for (let cid = 1; cid <= 36; cid++) {
        const padded = String(cid).padStart(2, "0");
        const filePath = path.join(coursesDir, `course_${padded}.json`);
        if (fs.existsSync(filePath)) {
          map[cid] = JSON.parse(fs.readFileSync(filePath, "utf8"));
        }
      }
      return `export default ${JSON.stringify(map)};`;
    }
  };
}

export default defineConfig(() => {
  const buildMode = process.env.VITE_BUILD_MODE === "admin" ? "admin" : "public";
  const outDir = buildMode === "admin" ? "dist-admin" : "dist";

  return {
    base: "./",
    plugins: [react(), embeddedCoursesPlugin(buildMode)],
    build: {
      outDir,
      emptyOutDir: true,
      target: "es2020",
      assetsInlineLimit: buildMode === "admin" ? 100_000_000 : 4096,
      cssCodeSplit: false,
      rollupOptions: {
        input: path.resolve(__dirname, "portal_template.html"),
        output:
          buildMode === "admin"
            ? {
                inlineDynamicImports: true
              }
            : undefined
      }
    }
  };
});
