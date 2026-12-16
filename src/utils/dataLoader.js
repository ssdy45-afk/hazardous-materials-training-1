import catalog from "../../data/catalog.json";
import dailyWorkerData from "../../data/daily_worker.json";
import embeddedCourses from "virtual:embedded-courses";

const courseCache = new Map();

export function getCatalog() {
  return catalog;
}

export function getDailyWorkerProgram() {
  return dailyWorkerData;
}

const COURSE_DATA_VERSION = "20261216b";

export async function loadCourseDetail(courseId) {
  const id = Number(courseId);
  if (courseCache.has(id)) {
    return courseCache.get(id);
  }

  // In local admin single-HTML build (file://), embeddedCourses contains all 36 courses inline
  if (embeddedCourses && embeddedCourses[id]) {
    courseCache.set(id, embeddedCourses[id]);
    return embeddedCourses[id];
  }

  const padded = String(id).padStart(2, "0");
  const response = await fetch(`./course_data/course_${padded}.json?v=${COURSE_DATA_VERSION}`);
  if (!response.ok) {
    throw new Error(`교육 ${id} 데이터를 불러오지 못했습니다. (HTTP ${response.status})`);
  }
  const detail = await response.json();
  courseCache.set(id, detail);
  return detail;
}
