import React, { useMemo } from "react";
import { IS_ADMIN_REVIEW } from "../config/buildMode.js";
import { LOGO_SRC } from "../assets/logoDataUrl.js";
import { Icon } from "./Icon.jsx";
import { AdminCertificateIssuer } from "./AdminCertificateIssuer.jsx";
import { getCourseSchedule } from "../utils/schedule.js";
import { getCourseCompletionRecord } from "../utils/storage.js";

const CATEGORY_ORDER = [
  "1차년도: 기본 교육 (01~12)",
  "2차년도: 실무 해설서 심화 (13~24)",
  "3차년도: ICDC 현장심화 (25~36)"
];

export function PortalHome({
  courses,
  dailyProgram,
  completionMetaMap,
  legacyCompletedIds,
  onSelectCourse,
  onOpenDailyWorker
}) {
  const schedule = useMemo(() => getCourseSchedule(courses), [courses]);
  const currentActiveCourseId = schedule.currentCourseId;
  const currentCourseRecord = getCourseCompletionRecord(
    completionMetaMap,
    legacyCompletedIds,
    currentActiveCourseId,
    schedule.yearMonth
  );

  const groupedCourses = useMemo(() => {
    return CATEGORY_ORDER.map(cat => ({
      category: cat,
      items: courses.filter(c => c.category === cat)
    }));
  }, [courses]);

  return (
    <div className="portal-page fade-in">
      <header className="portal-hero">
        <div className="portal-hero-inner">
          <div className="portal-brand-row">
            <div className="portal-brand">
              <img src={LOGO_SRC} alt="Thermo Fisher Scientific" className="portal-logo" />
              <div>
                <span className="portal-kicker">HAZARDOUS MATERIALS SAFETY PORTAL</span>
                <h1>위험물 안전관리 실무교육 포털</h1>
              </div>
            </div>
            <div className="portal-schedule-pill">
              <Icon name="calendar" size={16} />
              <span>
                {IS_ADMIN_REVIEW
                  ? `${schedule.displayMonth} 기준 · 관리자 전체 열람 모드`
                  : `${schedule.displayMonth} 이달의 교육: 교육 ${currentActiveCourseId}`}
              </span>
            </div>
          </div>

          <p className="portal-hero-desc">
            위험물안전관리법·실무해설서·옥내저장소 예방규정에 기반한 월별 정기 안전교육(36개월 순환) 및
            일일 근무자·단기 출입자 상시 안전교육 통합 과정입니다.
          </p>

          <div className="portal-kpi-strip">
            <div className="portal-kpi-item">
              <span className="kpi-label">정기 교육 운영</span>
              <strong>36개 정규 과정 · 월 1회 순환 오픈</strong>
            </div>
            <div className="portal-kpi-item">
              <span className="kpi-label">시설 안전 기준</span>
              <strong>관할 소방서 허가 기준 · 옥내저장소 예방규정</strong>
            </div>
            <div className="portal-kpi-item">
              <span className="kpi-label">비상 대응 원칙</span>
              <strong>경보·대피 최우선 · 지정 집결지 전원 인원점검</strong>
            </div>
            <div className="portal-kpi-item">
              <span className="kpi-label">이수 인정 기준</span>
              <strong>필수 영상 90% 시청 + 평가 80점 이상(수료증 제출)</strong>
            </div>
          </div>
        </div>
      </header>

      <main className="portal-main">
        {/* 상시 오픈: 일일 근무자 / 협력업체 단기 출입자 전용 교육 프로그램 */}
        {dailyProgram && (
          <section className="daily-worker-banner" aria-labelledby="daily-worker-heading">
            <div className="daily-worker-banner-left">
              <div className="dw-badge-row">
                <span className="dw-open-badge">연중 365일 상시 오픈</span>
                <span className="dw-sub-badge">일일 근무자 · 단기 계약직 · 협력업체 · 운송기사 전용</span>
              </div>
              <h2 id="daily-worker-heading">{dailyProgram.title}</h2>
              <p>{dailyProgram.subtitle}</p>
              <div className="dw-feature-chips">
                <span>⏱️ {dailyProgram.duration}</span>
                <span>🎥 필수 안전영상 2편(90% 이상)</span>
                <span>✅ 작업 전 8대 안전수칙 서약</span>
                <span>📝 핵심 10문항 평가(80점 통과)</span>
                <span>🖨️ 일일 안전교육 이수증 즉시 발급</span>
              </div>
            </div>
            <div className="daily-worker-banner-right">
              <button
                type="button"
                className="dw-start-btn"
                onClick={onOpenDailyWorker}
              >
                <span>일일 근무자 안전교육 시작하기</span>
                <Icon name="arrowRight" size={18} />
              </button>
              <small>작업 투입 당일 이수 후 이수증을 출력·PDF 저장하여 담당자에게 제출하세요.</small>
            </div>
          </section>
        )}

        {/* 이달의 정규 안전교육 하이라이트 */}
        {schedule.currentCourse && (
          <section className="active-month-banner" aria-labelledby="active-month-heading">
            <div className="active-month-info">
              <div className="active-month-badges">
                <span className="month-live-badge">{schedule.displayMonth} 정규 안전교육</span>
                {currentCourseRecord ? (
                  <span className="month-done-badge">
                    ✓ 이달 이수 완료
                    {Number.isFinite(currentCourseRecord.bestScore)
                      ? ` (${currentCourseRecord.bestScore}점)`
                      : ""}
                  </span>
                ) : (
                  <span className="month-pending-badge">수강 가능</span>
                )}
              </div>
              <h2 id="active-month-heading">
                교육 {schedule.currentCourse.id}. {schedule.currentCourse.title}
              </h2>
              <p>{schedule.currentCourse.subtitle}</p>
            </div>
            <button
              type="button"
              className="active-month-cta"
              onClick={() => onSelectCourse(schedule.currentCourse.id)}
            >
              <span>{currentCourseRecord ? "이달의 과정 복습 · 수료증 재출력" : "이달의 교육 시작하기"}</span>
              <Icon name="arrowRight" size={18} />
            </button>
          </section>
        )}

        {/* 관리자 전용 수료증 발급 센터 (로컬 관리자 빌드에서만 노출) */}
        {IS_ADMIN_REVIEW && (
          <AdminCertificateIssuer courses={courses} dailyProgram={dailyProgram} />
        )}

        {/* 운영 안내 배너 (민감 내부 메모 제거 및 운영 원칙 명시) */}
        <div className="portal-policy-notice">
          <Icon name="info" size={18} />
          <div>
            <strong>월별 순환 안전교육 운영 안내:</strong> 정규 36개 과정은 법정 안전교육 대체를 위해 매월 지정된
            1개 과정만 열리며, 순환 주기가 도래할 때 재학습하도록 설계되어 있습니다. 과정 통과 후 출력한 수료증(인쇄물 또는 PDF)은
            안전교육 담당자에게 제출해 주시기 바랍니다.
          </div>
        </div>

        {/* 3개년 36개 정규 과정 그리드 */}
        {groupedCourses.map(group => (
          <section key={group.category} className="curriculum-section">
            <div className="curriculum-section-header">
              <h2>{group.category}</h2>
              <span>총 {group.items.length}개 과정</span>
            </div>

            <div className="course-grid">
              {group.items.map(course => {
                const isOpen = IS_ADMIN_REVIEW || course.id === currentActiveCourseId;
                const isCurrentMonth = course.id === currentActiveCourseId;
                const completion = isCurrentMonth
                  ? currentCourseRecord
                  : IS_ADMIN_REVIEW
                    ? getCourseCompletionRecord(
                        completionMetaMap,
                        legacyCompletedIds,
                        course.id,
                        schedule.yearMonth
                      )
                    : null;
                const nextOpenLabel = schedule.getNextOpenLabel(course.id);

                return (
                  <article
                    key={course.id}
                    className={`course-card ${isOpen ? "open" : "locked"} ${isCurrentMonth ? "current-month" : ""}`}
                  >
                    <div className="course-card-top">
                      <span className="course-num-badge">
                        교육 {String(course.id).padStart(2, "0")}
                      </span>
                      {isCurrentMonth ? (
                        completion ? (
                          <span className="course-status-pill completed">✓ 이달 이수 완료</span>
                        ) : (
                          <span className="course-status-pill active">● 이달 오픈</span>
                        )
                      ) : IS_ADMIN_REVIEW ? (
                        <span className="course-status-pill admin-open">관리자 열람</span>
                      ) : (
                        <span className="course-status-pill locked">
                          <Icon name="lock" size={12} /> {nextOpenLabel} 오픈 예정
                        </span>
                      )}
                    </div>

                    <h3 className="course-card-title">{course.title}</h3>
                    <p className="course-card-sub">{course.subtitle}</p>

                    <div className="course-card-meta">
                      <span>📚 {course.track}</span>
                      <span>⏱️ {course.duration}</span>
                    </div>

                    <button
                      type="button"
                      className={`course-card-btn ${isOpen ? "primary" : "disabled"}`}
                      disabled={!isOpen}
                      onClick={() => isOpen && onSelectCourse(course.id)}
                    >
                      {isOpen ? (
                        <>
                          <span>{completion ? "다시 학습 / 수료증 출력" : "과정 학습하기"}</span>
                          <Icon name="arrowRight" size={16} />
                        </>
                      ) : (
                        <>
                          <Icon name="lock" size={14} />
                          <span>{nextOpenLabel} 순환 오픈</span>
                        </>
                      )}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </main>

      <footer className="portal-footer">
        <div className="portal-footer-inner">
          <span>위험물 안전관리 실무교육 포털 · 현장 물질별 최신 SDS 및 승인 예방규정 기준 적용</span>
          <span>Thermo Fisher Scientific Korea EHS / Hazardous Materials Safety</span>
        </div>
      </footer>
    </div>
  );
}
