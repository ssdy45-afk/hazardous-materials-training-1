import React, { useState, useEffect, useMemo, useCallback } from "react";
import { IS_ADMIN_REVIEW } from "./config/buildMode.js";
import { getCatalog, getDailyWorkerProgram, loadCourseDetail } from "./utils/dataLoader.js";
import { getCourseSchedule } from "./utils/schedule.js";
import {
  getCourseCompletionRecord,
  loadCompletionMetaMap,
  loadLegacyCompletedIds,
  saveCourseCompletionRecord
} from "./utils/storage.js";
import { PortalHome } from "./components/PortalHome.jsx";
import { CourseView } from "./components/CourseView.jsx";
import { DailyWorkerView } from "./components/DailyWorkerView.jsx";

function parseHashRoute(hashStr, courses, currentCourseId) {
  const clean = String(hashStr || "").replace(/^#\/?/, "");
  if (clean === "daily-worker") {
    return { mode: "daily-worker", courseId: null };
  }
  const match = clean.match(/^course\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);
    const exists = courses.some(c => c.id === id);
    if (exists && (IS_ADMIN_REVIEW || id === currentCourseId)) {
      return { mode: "course", courseId: id };
    }
  }
  return { mode: "home", courseId: null };
}

export function App() {
  const catalog = useMemo(() => getCatalog(), []);
  const dailyWorkerData = useMemo(() => getDailyWorkerProgram(), []);
  const courses = catalog.courses;
  const schedule = useMemo(() => getCourseSchedule(courses), [courses]);

  const [completionMetaMap, setCompletionMetaMap] = useState(() => loadCompletionMetaMap());
  const [legacyCompletedIds, setLegacyCompletedIds] = useState(() => loadLegacyCompletedIds());

  const [route, setRoute] = useState(() =>
    parseHashRoute(window.location.hash, courses, schedule.currentCourseId)
  );
  const [courseDetail, setCourseDetail] = useState(null);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Sync browser Back/Forward buttons via hashchange / popstate
  useEffect(() => {
    const syncFromLocation = () => {
      setRoute(parseHashRoute(window.location.hash, courses, schedule.currentCourseId));
    };
    window.addEventListener("hashchange", syncFromLocation);
    window.addEventListener("popstate", syncFromLocation);
    return () => {
      window.removeEventListener("hashchange", syncFromLocation);
      window.removeEventListener("popstate", syncFromLocation);
    };
  }, [courses, schedule.currentCourseId]);

  const navigateHome = useCallback(() => {
    if (window.location.hash) {
      window.history.pushState(null, "", window.location.pathname + window.location.search);
    }
    setRoute({ mode: "home", courseId: null });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const navigateCourse = useCallback(
    courseId => {
      const id = Number(courseId);
      if (!IS_ADMIN_REVIEW && id !== schedule.currentCourseId) return;
      const targetHash = `#course/${id}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, "", targetHash);
      }
      setRoute({ mode: "course", courseId: id });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [schedule.currentCourseId]
  );

  const navigateDailyWorker = useCallback(() => {
    const targetHash = "#daily-worker";
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, "", targetHash);
    }
    setRoute({ mode: "daily-worker", courseId: null });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Lazy-load selected course JSON (or resolve synchronously in local admin file:// build)
  useEffect(() => {
    if (route.mode !== "course" || !route.courseId) {
      setCourseDetail(null);
      setLoadError("");
      setLoadingCourse(false);
      return;
    }

    let cancelled = false;
    setLoadingCourse(true);
    setLoadError("");

    loadCourseDetail(route.courseId)
      .then(detail => {
        if (!cancelled) {
          setCourseDetail(detail);
          setLoadingCourse(false);
        }
      })
      .catch(err => {
        if (!cancelled) {
          setLoadError(err?.message || "과정 데이터를 불러오는 중 오류가 발생했습니다.");
          setLoadingCourse(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [route.mode, route.courseId]);

  const handleCompleteCourse = useCallback(
    (courseId, score) => {
      const { nextMap } = saveCourseCompletionRecord(courseId, schedule.yearMonth, score);
      setCompletionMetaMap(nextMap);
      setLegacyCompletedIds(loadLegacyCompletedIds());
    },
    [schedule.yearMonth]
  );

  if (route.mode === "daily-worker") {
    return <DailyWorkerView data={dailyWorkerData} onBack={navigateHome} />;
  }

  if (route.mode === "course" && route.courseId) {
    const selectedCourse = courses.find(c => c.id === route.courseId);
    if (!selectedCourse) {
      return (
        <PortalHome
          courses={courses}
          dailyProgram={dailyWorkerData?.program}
          completionMetaMap={completionMetaMap}
          legacyCompletedIds={legacyCompletedIds}
          onSelectCourse={navigateCourse}
          onOpenDailyWorker={navigateDailyWorker}
        />
      );
    }

    if (loadingCourse || !courseDetail) {
      return (
        <div className="loading-state-screen">
          <div className="loading-state-card">
            {loadError ? (
              <>
                <h2>데이터 로드 오류</h2>
                <p>{loadError}</p>
                <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn-nav next"
                    onClick={() => setRoute({ mode: "course", courseId: route.courseId })}
                  >
                    다시 시도
                  </button>
                  <button type="button" className="btn-nav" onClick={navigateHome}>
                    포털 홈으로 이동
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="loading-spinner" aria-hidden="true" />
                <h2>교육 {selectedCourse.id} 데이터를 불러오는 중입니다…</h2>
                <p>{selectedCourse.title}</p>
              </>
            )}
          </div>
        </div>
      );
    }

    const completionRecord = getCourseCompletionRecord(
      completionMetaMap,
      legacyCompletedIds,
      selectedCourse.id,
      schedule.yearMonth
    );

    return (
      <CourseView
        key={`${selectedCourse.id}-${schedule.yearMonth}`}
        course={selectedCourse}
        detail={courseDetail}
        completionRecord={completionRecord}
        yearMonth={schedule.yearMonth}
        onBack={navigateHome}
        onComplete={score => handleCompleteCourse(selectedCourse.id, score)}
      />
    );
  }

  return (
    <PortalHome
      courses={courses}
      dailyProgram={dailyWorkerData?.program}
      completionMetaMap={completionMetaMap}
      legacyCompletedIds={legacyCompletedIds}
      onSelectCourse={navigateCourse}
      onOpenDailyWorker={navigateDailyWorker}
    />
  );
}
