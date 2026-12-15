import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const deepEmbed = process.argv.includes("--deep-embed");
const daily = JSON.parse(fs.readFileSync(path.join(root, "data", "daily_worker.json"), "utf8"));
const videoEntries = [];
const idToSlots = new Map();

const trackSlot = (ytId, label) => {
  if (!ytId) return;
  const list = idToSlots.get(ytId) || [];
  list.push(label);
  idToSlots.set(ytId, list);
};

for (let cid = 1; cid <= 36; cid++) {
  const padded = String(cid).padStart(2, "0");
  const detail = JSON.parse(fs.readFileSync(path.join(root, "data", "courses", `course_${padded}.json`), "utf8"));
  for (const kind of ["accident", "lecture"]) {
    const v = detail.dualVideo?.[kind];
    if (v?.youtubeId) {
      const fallbacks = v.fallbackYoutubeIds || (v.fallbackYoutubeId ? [v.fallbackYoutubeId] : []);
      videoEntries.push({ scope: `Course ${cid} (${kind})`, id: v.youtubeId, fallbacks });
      trackSlot(v.youtubeId, `Course ${cid} (${kind}) [primary]`);
      for (const fb of fallbacks) trackSlot(fb, `Course ${cid} (${kind}) [fallback]`);
    }
  }
}

for (const kind of ["accident", "lecture"]) {
  const v = daily.videos?.[kind];
  if (v?.youtubeId) {
    const fallbacks = v.fallbackYoutubeIds || (v.fallbackYoutubeId ? [v.fallbackYoutubeId] : []);
    videoEntries.push({ scope: `DailyWorker (${kind})`, id: v.youtubeId, fallbacks });
    trackSlot(v.youtubeId, `DailyWorker (${kind}) [primary]`);
    for (const fb of fallbacks) trackSlot(fb, `DailyWorker (${kind}) [fallback]`);
  }
}

const primaryIds = [...new Set(videoEntries.map(v => v.id))];
const fallbackIds = [...new Set(videoEntries.flatMap(v => v.fallbacks))];
const allIds = [...new Set([...primaryIds, ...fallbackIds])];
console.log(
  `Checking ${primaryIds.length} primary + ${fallbackIds.length} fallback YouTube IDs (${allIds.length} unique, deepEmbed=${deepEmbed})...`
);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fetchWithRetry(url, options = {}, maxAttempts = 3) {
  const retryDelays = [700, 1800, 3500];
  let lastError = null;
  let lastResponse = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
      if (res.status !== 429 && res.status < 500) {
        return res;
      }
      lastResponse = res;
    } catch (err) {
      lastError = err;
    }
    if (attempt < maxAttempts) {
      await sleep(retryDelays[attempt - 1] ?? 3500);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError || new Error(`Request failed after ${maxAttempts} attempts: ${url}`);
}

async function verifyVideo(ytId) {
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ytId}`)}&format=json`;
  const oe = await fetchWithRetry(oembedUrl);
  if (!oe.ok) {
    return {
      ytId,
      ok: false,
      stage: "oembed",
      status: oe.status,
      detail: oe.status === 401 ? "private or embed disabled" : "unavailable"
    };
  }

  let oeJson = null;
  try {
    oeJson = await oe.json();
  } catch {
    return { ytId, ok: false, stage: "oembed-payload", status: oe.status, detail: "invalid JSON" };
  }
  if (!oeJson?.title || typeof oeJson?.html !== "string" || !oeJson.html.includes("/embed/")) {
    return { ytId, ok: false, stage: "oembed-payload", status: oe.status, detail: "missing title/iframe" };
  }

  const thumbUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  let thumb = await fetchWithRetry(thumbUrl, { method: "HEAD" });
  if (thumb.status === 405) {
    thumb = await fetchWithRetry(thumbUrl, { method: "GET" });
  }
  if (!thumb.ok) {
    return { ytId, ok: false, stage: "thumbnail", status: thumb.status, detail: "thumbnail unavailable" };
  }

  if (deepEmbed) {
    const embedRes = await fetchWithRetry(
      `https://www.youtube.com/embed/${ytId}?enablejsapi=1&origin=https%3A%2F%2Fssdy45-afk.github.io`,
      {
        headers: {
          Referer: "https://ssdy45-afk.github.io/",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "ko-KR,ko;q=0.9"
        }
      }
    );
    const embedHtml = await embedRes.text();
    if (!embedRes.ok || embedHtml.includes('"playableInEmbed":false') || embedHtml.includes('"status":"ERROR"')) {
      return {
        ytId,
        ok: false,
        stage: "deep-embed",
        status: embedRes.status,
        detail: "embed disabled or error status"
      };
    }
  }

  return { ytId, ok: true };
}

const failures = [];
for (let i = 0; i < allIds.length; i += 4) {
  const results = await Promise.all(allIds.slice(i, i + 4).map(verifyVideo));
  for (const r of results) {
    if (!r.ok) {
      failures.push(r);
      const slots = (idToSlots.get(r.ytId) || []).join(", ");
      console.error(`FAIL [${r.stage}:${r.status}] ${r.detail} | Slots: ${slots} | https://www.youtube.com/watch?v=${r.ytId}`);
    }
  }
  if (i + 4 < allIds.length) {
    await sleep(150);
  }
}

const summaryObj = {
  checkedPrimaryVideos: primaryIds.length,
  checkedFallbackVideos: fallbackIds.length,
  uniqueTotal: allIds.length,
  totalSlots: videoEntries.length,
  deepEmbed,
  status: failures.length === 0 ? "PASS" : "FAIL"
};

if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = [
    "### YouTube Video Healthcheck Summary",
    "",
    "| Metric | Value |",
    "| :--- | :--- |",
    `| Primary videos | ${primaryIds.length} |`,
    `| Fallback videos | ${fallbackIds.length} |`,
    `| Unique IDs checked | ${allIds.length} |`,
    `| Total curriculum slots | ${videoEntries.length} |`,
    `| Result | **${summaryObj.status}** |`,
    ""
  ];
  if (failures.length > 0) {
    rows.push("| Video ID | Stage | Status | Detail | Affected Courses |");
    rows.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const f of failures) {
      rows.push(`| \`${f.ytId}\` | ${f.stage} | ${f.status} | ${f.detail} | ${(idToSlots.get(f.ytId) || []).join(", ")} |`);
    }
    rows.push("");
  }
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, rows.join("\n"), "utf8");
}

if (failures.length > 0) {
  console.error(`YouTube healthcheck failed for ${failures.length} video(s).`);
  process.exit(1);
}

console.log(JSON.stringify(summaryObj));
