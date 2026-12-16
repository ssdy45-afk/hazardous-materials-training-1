import { createCertificateNumber, getKoreaCertificateDate } from "./schedule.js";

const LEGACY_COMPLETED_KEY = "completed_courses_v9";
const COMPLETION_META_KEY = "hazmat_completion_meta_v2";
const AUDIO_AUTOPLAY_PREF_KEY = "hazmat_audio_autoplay_v1";

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadCompletionMetaMap() {
  return safeReadJson(COMPLETION_META_KEY, {});
}

export function loadLegacyCompletedIds() {
  const arr = safeReadJson(LEGACY_COMPLETED_KEY, []);
  return Array.isArray(arr) ? arr : [];
}

export function getCourseCompletionRecord(metaMap, legacyIds, courseId, yearMonth) {
  const cycleKey = `${courseId}:${yearMonth}`;
  if (metaMap && metaMap[cycleKey]) return metaMap[cycleKey];
  // Legacy fallback if completed in current cycle before v2 upgrade
  if (Array.isArray(legacyIds) && legacyIds.includes(courseId) && metaMap?.[`legacy:${courseId}`]) {
    return metaMap[`legacy:${courseId}`];
  }
  if (Array.isArray(legacyIds) && legacyIds.includes(courseId)) {
    return {
      courseId,
      yearMonth,
      bestScore: null,
      completedAt: getKoreaCertificateDate(),
      certNo: createCertificateNumber(courseId)
    };
  }
  return null;
}

export function saveCourseCompletionRecord(courseId, yearMonth, score) {
  const metaMap = loadCompletionMetaMap();
  const cycleKey = `${courseId}:${yearMonth}`;
  const prev = metaMap[cycleKey];
  const numericScore = Number.isFinite(score) ? score : prev?.bestScore ?? 80;
  const record = {
    courseId,
    yearMonth,
    bestScore: prev?.bestScore ? Math.max(prev.bestScore, numericScore) : numericScore,
    completedAt: prev?.completedAt || getKoreaCertificateDate(),
    certNo: prev?.certNo || createCertificateNumber(courseId)
  };
  const nextMap = { ...metaMap, [cycleKey]: record };
  safeWriteJson(COMPLETION_META_KEY, nextMap);

  const legacy = loadLegacyCompletedIds();
  if (!legacy.includes(courseId)) {
    safeWriteJson(LEGACY_COMPLETED_KEY, [...legacy, courseId]);
  }
  return { nextMap, record };
}

export function getCourseSessionKey(courseId, yearMonth) {
  return `hazmat_course_session_v2_${courseId}_${yearMonth}`;
}

export function loadCourseSession(courseId, yearMonth) {
  return safeReadJson(getCourseSessionKey(courseId, yearMonth), null);
}

export function saveCourseSession(courseId, yearMonth, sessionData) {
  safeWriteJson(getCourseSessionKey(courseId, yearMonth), {
    ...sessionData,
    updatedAt: Date.now()
  });
}

export function getDailyWorkerSessionKey(dateCode) {
  return `hazmat_dw_session_v1_${dateCode}`;
}

export function loadDailyWorkerSession(dateCode) {
  return safeReadJson(getDailyWorkerSessionKey(dateCode), null);
}

export function saveDailyWorkerSession(dateCode, sessionData) {
  safeWriteJson(getDailyWorkerSessionKey(dateCode), {
    ...sessionData,
    updatedAt: Date.now()
  });
}

export function isVideoSlotCompleted(scopeId, kind, videoObj, fallbackSec) {
  if (!videoObj) return false;
  const acceptedIds = [
    videoObj.youtubeId,
    ...(Array.isArray(videoObj.fallbackYoutubeIds) ? videoObj.fallbackYoutubeIds : []),
    videoObj.fallbackYoutubeId
  ].filter(Boolean);

  try {
    const recoveryKey = `hazmat_video_recovery_v1_${scopeId}_${kind}_${videoObj.youtubeId}`;
    const recovery = JSON.parse(localStorage.getItem(recoveryKey) || "null");
    if (recovery?.completed === true) return true;

    const key = `hazmat_video_progress_v2_${scopeId}_${kind}_${videoObj.youtubeId}`;
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && saved.version === 2 && acceptedIds.includes(saved.videoId)) {
      const dur = Math.max(1, Math.floor(saved.duration || fallbackSec));
      const req = Math.max(1, Math.ceil(dur * 0.9));
      const watchedCount = Array.isArray(saved.watchedSeconds)
        ? saved.watchedSeconds.filter(s => s >= 0 && s < dur).length
        : 0;
      return watchedCount >= req;
    }
  } catch {
    // ignore
  }
  return false;
}

export function saveVideoRecoveryRecord(scopeId, kind, videoObj, reason) {
  if (!videoObj) return;
  safeWriteJson(`hazmat_video_recovery_v1_${scopeId}_${kind}_${videoObj.youtubeId}`, {
    completed: true,
    reason,
    youtubeId: videoObj.youtubeId,
    recoveredAt: Date.now()
  });
}

export function clearDailyWorkerSession(dateCode) {
  try {
    localStorage.removeItem(getDailyWorkerSessionKey(dateCode));
    localStorage.removeItem(`hazmat_video_progress_v2_DW_accident_0fOGeYk5CFY`);
    localStorage.removeItem(`hazmat_video_progress_v2_DW_accident_1vUInfHGm88`);
    localStorage.removeItem(`hazmat_video_progress_v2_DW_lecture_DHxx_cuzVq8`);
    localStorage.removeItem(`hazmat_video_recovery_v1_DW_accident_0fOGeYk5CFY`);
    localStorage.removeItem(`hazmat_video_recovery_v1_DW_accident_1vUInfHGm88`);
    localStorage.removeItem(`hazmat_video_recovery_v1_DW_lecture_DHxx_cuzVq8`);
  } catch {
    // ignore
  }
}

export function loadAudioAutoplayPref() {
  return safeReadJson(AUDIO_AUTOPLAY_PREF_KEY, false) === true;
}

export function saveAudioAutoplayPref(enabled) {
  safeWriteJson(AUDIO_AUTOPLAY_PREF_KEY, Boolean(enabled));
}
