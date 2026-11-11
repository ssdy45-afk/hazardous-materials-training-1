export function getKoreaYearMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const year = Number(parts.find(part => part.type === "year")?.value || 2026);
  const month = Number(parts.find(part => part.type === "month")?.value || 1);
  const day = Number(parts.find(part => part.type === "day")?.value || 1);
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return {
    year,
    month,
    day,
    yearMonth: `${year}-${mm}`,
    dateCode: `${year}${mm}${dd}`
  };
}

export function getCourseSchedule(courses, date = new Date()) {
  const { year, month, yearMonth, dateCode } = getKoreaYearMonth(date);
  const monthDiff = (year - 2026) * 12 + (month - 8);
  let activeIndex = (11 + monthDiff) % 36;
  if (activeIndex < 0) activeIndex += 36;
  const currentCourseId = activeIndex + 1;

  const getNextOpenLabel = courseId => {
    const offset = (courseId - currentCourseId + 36) % 36;
    const nextDate = new Date(Date.UTC(year, month - 1 + offset, 1, 12));
    return `${nextDate.getUTCFullYear()}년 ${String(nextDate.getUTCMonth() + 1).padStart(2, "0")}월`;
  };

  return {
    year,
    month,
    yearMonth,
    dateCode,
    displayMonth: `${year}년 ${String(month).padStart(2, "0")}월`,
    currentCourseId,
    currentCourse: courses.find(course => course.id === currentCourseId),
    getNextOpenLabel
  };
}

export function getKoreaCertificateDate(date = new Date()) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric"
  }).format(date);
}

export function createCertificateNumber(courseIdOrPrefix, date = new Date()) {
  const { dateCode } = getKoreaYearMonth(date);
  const randomCode = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "0");
  if (courseIdOrPrefix === "DW") {
    return `DW-${dateCode}-${randomCode}`;
  }
  return `HM-${dateCode}-${String(courseIdOrPrefix).padStart(2, "0")}-${randomCode}`;
}

export function parseDurationSeconds(durationStr) {
  if (!durationStr) return 120;
  let totalSec = 120;
  const minMatch = String(durationStr).match(/(\d+)\s*분/);
  const secMatch = String(durationStr).match(/(\d+)\s*초/);
  if (minMatch) {
    totalSec = parseInt(minMatch[1], 10) * 60;
    if (secMatch) totalSec += parseInt(secMatch[1], 10);
  } else if (secMatch) {
    totalSec = parseInt(secMatch[1], 10);
  }
  return Math.max(30, totalSec);
}
