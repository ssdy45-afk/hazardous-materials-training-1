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
    if (v?.youtubeId) {
      videoEntries.push({
        scope: `Course ${cid} (${kind})`,
        id: v.youtubeId,
        fallbacks: v.fallbackYoutubeIds || (v.fallbackYoutubeId ? [v.fallbackYoutubeId] : [])
      });
    }
  }
}
for (const kind of ["accident", "lecture"]) {
  const v = daily.videos?.[kind];
  if (v?.youtubeId) {
    videoEntries.push({
      scope: `DailyWorker (${kind})`,
      id: v.youtubeId,
      fallbacks: v.fallbackYoutubeIds || (v.fallbackYoutubeId ? [v.fallbackYoutubeId] : [])
    });
  }
}

const primaryIds = [...new Set(videoEntries.map(v => v.id))];
const fallbackIds = [...new Set(videoEntries.flatMap(v => v.fallbacks))];
const allIds = [...new Set([...primaryIds, ...fallbackIds])];
console.log(`Checking ${primaryIds.length} primary + ${fallbackIds.length} fallback YouTube IDs (${allIds.length} unique)...`);

async function verifyVideo(ytId) {
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ytId}`)}&format=json`;
  const oe = await fetch(oembedUrl);
  if (!oe.ok) {
    return { ytId, ok: false, stage: "oembed", status: oe.status };
  }

  const embedRes = await fetch(`https://www.youtube.com/embed/${ytId}?enablejsapi=1&origin=https%3A%2F%2Fssdy45-afk.github.io`, {
    headers: {
      "Referer": "https://ssdy45-afk.github.io/",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "ko-KR,ko;q=0.9"
    }
  });
  const embedHtml = await embedRes.text();
  const embedBlocked =
    !embedRes.ok ||
    embedHtml.includes("UNPLAYABLE") ||
    embedHtml.includes("LOGIN_REQUIRED") ||
    embedHtml.includes("playerErrorMessageRenderer") ||
    embedHtml.includes('"playableInEmbed":false');
  if (embedBlocked) {
    return { ytId, ok: false, stage: "embed", status: embedRes.status };
  }
  return { ytId, ok: true };
}

const failures = [];
for (let i = 0; i < allIds.length; i += 8) {
  const results = await Promise.all(allIds.slice(i, i + 8).map(verifyVideo));
  for (const r of results) {
    if (!r.ok) {
      failures.push(r);
      console.error(`FAIL [${r.stage}:${r.status}] https://www.youtube.com/watch?v=${r.ytId}`);
    }
  }
}

if (failures.length > 0) {
  console.error(`YouTube healthcheck failed for ${failures.length} video(s).`);
  process.exit(1);
}
console.log(JSON.stringify({
  checkedPrimaryVideos: primaryIds.length,
  checkedFallbackVideos: fallbackIds.length,
  uniqueTotal: allIds.length,
  totalSlots: videoEntries.length,
  status: "PASS"
}));
