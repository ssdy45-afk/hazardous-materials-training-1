import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const daily = JSON.parse(fs.readFileSync(path.join(root, "data", "daily_worker.json"), "utf8"));
const videoEntries = [];

for (let cid = 1; cid <= 36; cid++) {
  const padded = String(cid).padStart(2, "0");
  const detail = JSON.parse(fs.readFileSync(path.join(root, "data", "courses", `course_${padded}.json`), "utf8"));
  for (const kind of ["accident", "lecture"]) {
    const v = detail.dualVideo?.[kind];
    if (v?.youtubeId) videoEntries.push({ scope: `Course ${cid} (${kind})`, id: v.youtubeId, fallbacks: v.fallbackYoutubeIds || [] });
  }
}
for (const kind of ["accident", "lecture"]) {
  const v = daily.videos?.[kind];
  if (v?.youtubeId) videoEntries.push({ scope: `DailyWorker (${kind})`, id: v.youtubeId, fallbacks: v.fallbackYoutubeIds || [] });
}

const uniqueIds = [...new Set(videoEntries.map(v => v.id))];
console.log(`Checking ${uniqueIds.length} unique primary YouTube IDs (${videoEntries.length} total slots)...`);

const failures = [];
for (const ytId of uniqueIds) {
  const oembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ytId}`)}&format=json`;
  const res = await fetch(oembed);
  if (!res.ok) {
    failures.push({ youtubeId: ytId, status: res.status });
    console.error(`FAIL [${res.status}] https://www.youtube.com/watch?v=${ytId}`);
  }
}

if (failures.length > 0) {
  console.error(`YouTube healthcheck failed for ${failures.length} video(s).`);
  process.exit(1);
}
console.log(JSON.stringify({ checkedUniqueVideos: uniqueIds.length, totalSlots: videoEntries.length, status: "PASS" }));
