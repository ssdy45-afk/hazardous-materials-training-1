import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import ReactDOM from "react-dom";
import { IS_LOCAL_FILE, IS_ADMIN_REVIEW } from "../config/buildMode.js";
import { Icon } from "./Icon.jsx";
import { TrackedYouTubePlayer, SequentialVideoPlaceholder } from "./TrackedYouTubePlayer.jsx";
import { VideoRecoveryPanel } from "./VideoRecoveryPanel.jsx";
import { ChapterAudioPlayer } from "./ChapterAudioPlayer.jsx";
import { CertificateModal } from "./CertificateModal.jsx";
import { createRandomQuiz } from "../utils/quiz.js";
import { parseDurationSeconds } from "../utils/schedule.js";
import {
  isVideoSlotCompleted,
  loadCourseSession,
  saveCourseSession,
  saveVideoRecoveryRecord
} from "../utils/storage.js";

const STEP_TITLES = [
  "01. 학습 목표",
  "02. 핵심 교육",
  "03. Basic 01",
  "04. Basic 02",
  "05. Basic 03",
  "06. Basic 04",
  "07. Basic 05",
  "08. 사고/강의영상",
  "09. 실무 1~5",
  "10. 실무 6~10",
  "11. 현장판단",
  "12. 과정평가",
  "13. 이수완료"
];

export function CourseView({ course, detail, completionRecord, yearMonth, onBack, onComplete }) {
  const done = Boolean(completionRecord);
  const units = detail?.trainingUnits ?? [];
  const basicTopics = detail?.basicTopics ?? [];
  const questionBank = detail?.questionBank ?? [];
  const dualVideo = detail?.dualVideo;

  const savedSession = useMemo(
    () => loadCourseSession(course.id, yearMonth),
    [course.id, yearMonth]
  );

  const [currentStep, setCurrentStep] = useState(() => {
    const saved = savedSession?.currentStep;
    return Number.isInteger(saved) && saved >= 0 && saved < STEP_TITLES.length ? saved : 0;
  });
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(() => {
    if (done) return STEP_TITLES.length - 1;
    const saved = savedSession?.maxUnlockedStep;
    return Number.isInteger(saved) && saved >= 0 && saved < STEP_TITLES.length ? saved : 0;
  });
  const [quiz, setQuiz] = useState(() =>
    Array.isArray(savedSession?.quiz) && savedSession.quiz.length === 10
      ? savedSession.quiz
      : createRandomQuiz(questionBank)
  );
  const [answers, setAnswers] = useState(() => savedSession?.answers || {});
  const [submitted, setSubmitted] = useState(() => Boolean(savedSession?.submitted));
  const [checkedItems, setCheckedItems] = useState(() => savedSession?.checkedItems || {});
  const [showCertificate, setShowCertificate] = useState(false);
  const [activeVideoKind, setActiveVideoKind] = useState("accident");
  const previousAccidentCompletedRef = useRef(false);

  const accSec = useMemo(
    () => dualVideo?.accident?.durationSec || parseDurationSeconds(dualVideo?.accident?.duration),
    [dualVideo]
  );
  const lecSec = useMemo(
    () => dualVideo?.lecture?.durationSec || parseDurationSeconds(dualVideo?.lecture?.duration),
    [dualVideo]
  );

  const [videoProgress, setVideoProgress] = useState(() => {
    const accDone = isVideoSlotCompleted(course.id, "accident", dualVideo?.accident, accSec);
    const lecDone = isVideoSlotCompleted(course.id, "lecture", dualVideo?.lecture, lecSec);
    const accReq = Math.ceil(accSec * 0.9);
    const lecReq = Math.ceil(lecSec * 0.9);
    return {
      accident: {
        watched: accDone ? accReq : 0,
        required: accReq,
        duration: accSec,
        percent: accDone ? 100 : 0,
        completed: accDone,
        error: "",
        recoveryEligible: false
      },
      lecture: {
        watched: lecDone ? lecReq : 0,
        required: lecReq,
        duration: lecSec,
        percent: lecDone ? 100 : 0,
        completed: lecDone,
        error: "",
        recoveryEligible: false
      }
    };
  });

  const updateVideoProgress = useCallback((kind, next) => {
    setVideoProgress(prev => ({
      ...prev,
      [kind]: prev[kind]?.completed ? prev[kind] : next
    }));
  }, []);

  const handleVideoRecover = useCallback(
    (kind, videoObj, reason) => {
      saveVideoRecoveryRecord(course.id, kind, videoObj, reason);
      setVideoProgress(prev => {
        const cur = prev[kind] || { required: 1, duration: 60 };
        return {
          ...prev,
          [kind]: {
            ...cur,
            watched: cur.required,
            percent: 100,
            completed: true,
            recovered: true,
            recoveryEligible: false,
            error: ""
          }
        };
      });
    },
    [course.id]
  );

  const combinedElapsed = videoProgress.accident.watched + videoProgress.lecture.watched;
  const combinedReq = videoProgress.accident.required + videoProgress.lecture.required;
  const allVideosWatched =
    done || IS_LOCAL_FILE || (videoProgress.accident.completed && videoProgress.lecture.completed);
  const firstVideoGateComplete = done || IS_LOCAL_FILE || videoProgress.accident.completed;

  useEffect(() => {
    const completedNow = videoProgress.accident.completed;
    if (completedNow && !previousAccidentCompletedRef.current) {
      setActiveVideoKind("lecture");
    }
    previousAccidentCompletedRef.current = completedNow;
  }, [videoProgress.accident.completed]);

  // Persist in-progress session state so refresh / accidental navigation never loses work
  useEffect(() => {
    saveCourseSession(course.id, yearMonth, {
      currentStep,
      maxUnlockedStep,
      checkedItems,
      quiz,
      answers,
      submitted
    });
  }, [course.id, yearMonth, currentStep, maxUnlockedStep, checkedItems, quiz, answers, submitted]);

  // Warn before closing/reloading browser tab if exam answers are partially filled
  useEffect(() => {
    const hasUnsavedExam = !done && Object.keys(answers).length > 0 && !submitted;
    if (!hasUnsavedExam) return undefined;
    const handleBeforeUnload = event => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [answers, done, submitted]);

  const updateChecklistItem = (step, itemIndex, checked) => {
    setCheckedItems(prev => ({
      ...prev,
      [step]: { ...(prev[step] || {}), [itemIndex]: checked }
    }));
  };

  const isChecklistComplete = useCallback(
    (step, checklist) => {
      if (!checklist || checklist.length === 0) return true;
      return checklist.every((_, index) => checkedItems[step]?.[index] === true);
    },
    [checkedItems]
  );

  const score = quiz.reduce(
    (sum, question) => sum + (answers[question.id] === question.answer ? 10 : 0),
    0
  );
  const passed = submitted && score >= 80;
  const effectiveScore = passed
    ? score
    : Number.isFinite(completionRecord?.bestScore)
      ? completionRecord.bestScore
      : null;
  const completionScoreLabel = effectiveScore !== null ? `${effectiveScore}점` : done ? "80점 이상 통과" : `${score}점`;

  const totalSteps = STEP_TITLES.length;

  // Validate all gates strictly prior to targetStep (prevents skipping Basic 01-05 checklists)
  const arePrerequisitesMetUpTo = useCallback(
    targetStep => {
      if (done) return true;
      for (let s = 2; s <= 6 && s < targetStep; s++) {
        const checklist = basicTopics[s - 2]?.checklist || ["작업 전 점검"];
        if (!isChecklistComplete(s, checklist)) return false;
      }
      if (targetStep > 7 && !allVideosWatched) return false;
      if (targetStep > 10 && !isChecklistComplete(10, course.checklist)) return false;
      if (targetStep > 11 && !passed) return false;
      return true;
    },
    [allVideosWatched, basicTopics, course.checklist, done, isChecklistComplete, passed]
  );

  const canGoNext = () => {
    if (currentStep >= totalSteps - 1) return false;
    return arePrerequisitesMetUpTo(currentStep + 1);
  };

  const canAccessStepTab = idx => {
    if (done) return true;
    const highestAllowed = Math.max(
      currentStep,
      maxUnlockedStep,
      arePrerequisitesMetUpTo(currentStep + 1) ? currentStep + 1 : currentStep
    );
    return idx <= highestAllowed && arePrerequisitesMetUpTo(idx);
  };

  const goToStep = nextStep => {
    const clamped = Math.max(0, Math.min(nextStep, totalSteps - 1));
    setCurrentStep(clamped);
    setMaxUnlockedStep(prev => Math.max(prev, clamped));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNext = () => {
    if (canGoNext()) {
      goToStep(currentStep + 1);
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(prev => Math.max(prev - 1, 0));
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const restartQuiz = () => {
    setQuiz(createRandomQuiz(questionBank));
    setAnswers({});
    setSubmitted(false);
  };

  const handlePassAndComplete = () => {
    onComplete(score);
    goToStep(12);
  };

  return (
    <div className="course-view-page fade-in">
      <header className="course-nav-bar">
        <button type="button" className="back-home-btn" onClick={onBack}>
          <Icon name="back" size={16} /> 위험물 교육 포털 홈으로 돌아가기
        </button>
        <div className="course-top-title">
          <span
            className="slide-badge"
            style={{ background: "var(--tf-red)", color: "white", marginBottom: 0 }}
          >
            교육 {course.id} · {course.track}
          </span>
          <h2>{course.title}</h2>
        </div>
        <div>
          <span style={{ fontSize: 13, color: "#94a3b8" }}>{course.duration} 소요</span>
        </div>
      </header>

      <nav className="course-stepper-bar" aria-label="학습 목차">
        {STEP_TITLES.map((title, idx) => {
          const isActive = currentStep === idx;
          const unlocked = canAccessStepTab(idx);
          const isPassed = (idx < maxUnlockedStep && unlocked) || done;
          return (
            <button
              key={idx}
              type="button"
              disabled={!unlocked}
              className={`step-tab-btn ${isActive ? "active" : ""} ${isPassed && !isActive ? "completed" : ""} ${!unlocked ? "locked-step" : ""}`}
              onClick={() => {
                if (unlocked) goToStep(idx);
              }}
            >
              <span className="num">{idx + 1}</span>
              <span>{title}</span>
            </button>
          );
        })}
      </nav>

      <main className="course-main-content">
        <ChapterAudioPlayer
          courseId={course.id}
          step={currentStep}
          stepTitle={STEP_TITLES[currentStep]}
        />

        {currentStep === 0 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <span className="slide-badge">STEP 01 · 과정 개요 & 학습 목표</span>
              <h2>{course.title}</h2>
              <p className="slide-sub">{course.subtitle}</p>
            </div>

            <div className="objective-grid">
              {course.objectives.map((obj, i) => (
                <div key={i} className="objective-card">
                  <span className="obj-num">{i + 1}</span>
                  <p>{obj}</p>
                </div>
              ))}
            </div>

            <div className="ebook-guide-banner">
              <Icon name="book" size={24} />
              <div>
                <strong>전자책(E-Book) 슬라이드 학습 안내</strong>
                <p>
                  하단 <strong>[다음 쪽 →]</strong> 버튼을 눌러 Basic 기초이론 체크리스트, 필수 교육영상(2종 각 90%), 실무단원, 최종평가 순으로 진행하세요. 이미 통과한 단계는 상단 목차 탭을 눌러 자유롭게 복습하고 돌아올 수 있습니다.
                </p>
              </div>
            </div>
          </section>
        )}

        {currentStep === 1 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <span className="slide-badge">STEP 02 · 과정별 핵심 교육</span>
              <h2>이번 과정에서 확인할 {course.core.length}가지 핵심 주제</h2>
              <p className="slide-sub">각 주제의 기준을 확인하고 뒤의 Basic 강의와 실무 사례에 적용합니다.</p>
            </div>
            <div className="core-slide-grid">
              {course.core.map((item, idx) => (
                <article key={idx} className="core-slide-card">
                  <div className="core-card-head">
                    <strong>PILLAR 0{idx + 1}</strong>
                    <h3>{item.title}</h3>
                  </div>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {currentStep >= 2 &&
          currentStep <= 6 &&
          (() => {
            const bIdx = currentStep - 2;
            const item = basicTopics[bIdx] || {
              title: `기본수칙 0${bIdx + 1}`,
              explanation: "현장 안전 기준을 준수합니다.",
              fieldPoint: "사전 점검 철저",
              details: ["규정 준수"],
              checklist: ["작업 전 점검"],
              cautions: "안전 기준 미준수 시 사고 위험이 있습니다."
            };
            const stepChecklist = item.checklist || ["작업 전 점검"];
            const checklistDone = done || isChecklistComplete(currentStep, stepChecklist);

            return (
              <section className="book-slide fade-in" key={currentStep}>
                <div className="book-slide-header">
                  <span className="slide-badge basic-badge">
                    STEP 0{currentStep + 1} · 기본교육 BASIC 0{bIdx + 1}
                  </span>
                  <h2>{item.title}</h2>
                  <p className="slide-sub">{item.explanation}</p>
                </div>

                <div className="basic-book-card">
                  <div className="basic-book-field">
                    <b>📌 현장 핵심 포인트</b>
                    <p>{item.fieldPoint}</p>
                  </div>

                  <div className="basic-book-grid-2col">
                    <div className="basic-deep-dive">
                      <h5>📖 법적·기술적 상세 해설</h5>
                      <ul>
                        {(item.details || [item.explanation]).map((det, dIdx) => (
                          <li key={dIdx}>{det}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="basic-right-col">
                      <div className="basic-checklist-box">
                        <h5>
                          ✅ 작업 전 현장 점검 항목 {!checklistDone && <small>(모두 체크 시 다음 단계 이동)</small>}
                        </h5>
                        <div className="basic-checks">
                          {stepChecklist.map((chk, cIdx) => (
                            <label key={cIdx}>
                              <input
                                type="checkbox"
                                checked={checkedItems[currentStep]?.[cIdx] === true}
                                onChange={event =>
                                  updateChecklistItem(currentStep, cIdx, event.target.checked)
                                }
                              />
                              <span>{chk}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="basic-caution-alert">
                        <b>⚠️ 위반 시 위험 및 법적 행정처분</b>
                        <p>{item.cautions || "안전사고 및 법정 처분 위험이 있습니다."}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

        {currentStep === 7 && course.videoStudyGuide && (
          <section className="basic-book-card" style={{ marginBottom: 24 }} aria-label="영상과 학습목표 연결">
            <h3 style={{ margin: 0, fontSize: 18 }}>영상과 학습목표 연결</h3>
            <p style={{ margin: 0, color: "#475569", lineHeight: 1.65 }}>{course.videoStudyGuide.note}</p>
            <ul style={{ margin: 0, paddingLeft: 20, color: "#334155", lineHeight: 1.75 }}>
              {course.videoStudyGuide.questions.map((question, i) => (
                <li key={i}>{question}</li>
              ))}
            </ul>
          </section>
        )}

        {currentStep === 7 && dualVideo && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <div className="video-header-badges">
                <span className="slide-badge video-badge">STEP 08 · 필수 교육영상 2종 순차 시청</span>
                <span className="video-duration-badge">⏱ 영상별 90% 시청 인증</span>
              </div>
              <h2>
                [교육 {course.id}]{" "}
                {course.id <= 12
                  ? "사고사례 분석 및 실무 핵심 강의 (2종 필수 시청)"
                  : "실무 안전교육 및 핵심 해설 강의 (2종 필수 시청)"}
              </h2>
              <p className="slide-sub">
                <strong>{course.id <= 12 ? "실제 사고사례 영상" : "실무 예방수칙 영상"}</strong>을 먼저 90% 이상 시청하면{" "}
                <strong>법령·실무 강의</strong>가 자동으로 열립니다. 네트워크 부하를 줄이기 위해 YouTube 플레이어는 한 번에 하나만 불러옵니다.
              </p>
            </div>

            <div className="dual-videos-grid">
              <div className="dual-video-card">
                <div className={`dual-video-card-header ${course.id <= 12 ? "accident" : "lecture"}`}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>{course.id <= 12 ? "🚨" : "🛡️"}</span>
                    <h3>
                      {course.id <= 12
                        ? "[1/2] 실제 사고사례 뉴스·감식 영상"
                        : "[1/2] 실무 안전수칙 및 현장 교육 영상"}
                    </h3>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      background: "rgba(255,255,255,0.2)",
                      padding: "3px 8px",
                      borderRadius: 4
                    }}
                  >
                    {dualVideo.accident.duration}
                  </span>
                </div>

                <div className="video-player-box">
                  {activeVideoKind === "accident" ? (
                    <TrackedYouTubePlayer
                      video={dualVideo.accident}
                      label={course.id <= 12 ? "사고영상" : "교육영상 1"}
                      storageKey={`hazmat_video_progress_v2_${course.id}_accident_${dualVideo.accident.youtubeId}`}
                      onProgress={next => updateVideoProgress("accident", next)}
                    />
                  ) : (
                    <SequentialVideoPlaceholder
                      video={dualVideo.accident}
                      label={course.id <= 12 ? "사고영상 1 다시 보기" : "교육영상 1 다시 보기"}
                      locked={false}
                      completed={done || videoProgress.accident.completed}
                      onActivate={() => setActiveVideoKind("accident")}
                    />
                  )}
                  <div className="video-direct-bar">
                    <span>외부 창에서 본 시간은 시청률에 포함되지 않습니다.</span>
                    <a
                      href={dualVideo.accident.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="video-direct-link"
                    >
                      📺 공식 채널에서 직접 시청 ↗
                    </a>
                  </div>
                </div>

                <div className="dual-video-info-box">
                  <strong style={{ fontSize: 14.5, color: "#0f172a", lineHeight: 1.4 }}>
                    {dualVideo.accident.title}
                  </strong>
                  <p className="video-summary-text">{dualVideo.accident.summary}</p>
                  <div className="learning-points-box">
                    <h4>🎯 {course.id <= 12 ? "사고사례 핵심 교훈 3가지" : "실무 안전수칙 핵심 요점 3가지"}</h4>
                    <ul>
                      {dualVideo.accident.learningPoints.map((point, pIdx) => (
                        <li key={pIdx}>{point}</li>
                      ))}
                    </ul>
                  </div>
                  <VideoRecoveryPanel
                    video={dualVideo.accident}
                    slotLabel={course.id <= 12 ? "사고영상 1" : "교육영상 1"}
                    progressState={videoProgress.accident}
                    onRecover={reason => handleVideoRecover("accident", dualVideo.accident, reason)}
                  />
                </div>
              </div>

              <div className="dual-video-card">
                <div className="dual-video-card-header lecture">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>📺</span>
                    <h3>[2/2] 법령·실무 핵심 해설 강의</h3>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      background: "rgba(255,255,255,0.2)",
                      padding: "3px 8px",
                      borderRadius: 4
                    }}
                  >
                    {dualVideo.lecture.duration}
                  </span>
                </div>

                <div className="video-player-box">
                  {activeVideoKind === "lecture" && firstVideoGateComplete ? (
                    <TrackedYouTubePlayer
                      video={dualVideo.lecture}
                      label="교육영상 2"
                      storageKey={`hazmat_video_progress_v2_${course.id}_lecture_${dualVideo.lecture.youtubeId}`}
                      onProgress={next => updateVideoProgress("lecture", next)}
                    />
                  ) : (
                    <SequentialVideoPlaceholder
                      video={dualVideo.lecture}
                      label="교육영상 2 · 법령·실무 핵심 해설"
                      locked={!firstVideoGateComplete}
                      completed={done || videoProgress.lecture.completed}
                      onActivate={() => setActiveVideoKind("lecture")}
                    />
                  )}
                  <div className="video-direct-bar">
                    <span>외부 창에서 본 시간은 시청률에 포함되지 않습니다.</span>
                    <a
                      href={dualVideo.lecture.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="video-direct-link"
                    >
                      📺 공식 채널에서 직접 시청 ↗
                    </a>
                  </div>
                </div>

                <div className="dual-video-info-box">
                  <strong style={{ fontSize: 14.5, color: "#0f172a", lineHeight: 1.4 }}>
                    {dualVideo.lecture.title}
                  </strong>
                  <p className="video-summary-text">{dualVideo.lecture.summary}</p>
                  <div className="learning-points-box">
                    <h4>🎯 실무 강의 핵심 요점 3가지</h4>
                    <ul>
                      {dualVideo.lecture.learningPoints.map((point, pIdx) => (
                        <li key={pIdx}>{point}</li>
                      ))}
                    </ul>
                  </div>
                  <VideoRecoveryPanel
                    video={dualVideo.lecture}
                    slotLabel="교육영상 2"
                    progressState={videoProgress.lecture}
                    onRecover={reason => handleVideoRecover("lecture", dualVideo.lecture, reason)}
                  />
                </div>
              </div>
            </div>

            <div className="combined-video-action-bar">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 22 }}>{allVideosWatched ? "🎉" : "⏱️"}</span>
                  <div>
                    <strong style={{ fontSize: 15, color: allVideosWatched ? "#166534" : "#0f172a" }}>
                      {allVideosWatched
                        ? "2종 영상 수강 완료 (각 영상 90% 이상)"
                        : "2종 영상별 필수 시청 진행 현황"}
                    </strong>
                    <span style={{ display: "block", fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                      1번 {videoProgress.accident.percent}% ({videoProgress.accident.watched}/
                      {videoProgress.accident.required}초) · 2번 {videoProgress.lecture.percent}% (
                      {videoProgress.lecture.watched}/{videoProgress.lecture.required}초) — 두 영상 모두 각각 90% 이상이어야 합니다.
                    </span>
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: allVideosWatched ? "#16a34a" : "#ea580c"
                    }}
                  >
                    {allVideosWatched
                      ? "✓ 자동 확인 완료"
                      : `필수 시청 ${Math.max(0, combinedReq - combinedElapsed)}초 남음`}
                  </span>
                </div>
              </div>

              {!allVideosWatched && (
                <div style={{ height: 8, background: "#e2e8f0", borderRadius: 4, overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.min(100, Math.round((combinedElapsed / Math.max(1, combinedReq)) * 100))}%`,
                      background: "#ea580c",
                      transition: "width 1s linear"
                    }}
                  />
                </div>
              )}

              <div>
                {allVideosWatched ? (
                  <div className="video-confirmed-tag">
                    <Icon name="check" size={20} /> 🎉 2종 영상 시청 확인 완료 (다음 단계 '실무단원'으로 이동 가능)
                  </div>
                ) : (
                  <button
                    type="button"
                    className="confirm-watch-button"
                    disabled
                    style={{
                      background: "#cbd5e1",
                      color: "#64748b",
                      cursor: "not-allowed",
                      border: "1.5px solid #94a3b8"
                    }}
                  >
                    ⏱ 사고·교육영상 각각 90% 이상 실제 재생하면 다음 단계가 자동으로 열립니다. (
                    {Math.max(0, combinedReq - combinedElapsed)}초 남음)
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {currentStep === 8 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <span className="slide-badge">STEP 09 · 실무 10대 단원 (1~5단원)</span>
              <h2>상황별 필수 안전조치 vs 위험 행동·오개념 비교</h2>
              <p className="slide-sub">각 실무 상황별로 작업자가 취해야 할 올바른 조치와 법적·기술적 이유를 숙지하세요.</p>
            </div>
            <div className="training-units-list">
              {units.slice(0, 5).map((unit, idx) => (
                <article key={idx} className="training-unit-card">
                  <header className="unit-header">
                    <span className="unit-tag">단원 0{idx + 1}</span>
                    <h3>{unit.topic}</h3>
                  </header>
                  <div className="unit-context-box">
                    <b>🚨 현장 상황:</b> {unit.context}
                  </div>
                  <div className="unit-action-grid">
                    <div className="safe-action">
                      <b>✅ 필수 안전 조치</b>
                      <p>{unit.safeAction}</p>
                    </div>
                    <div className="unsafe-action">
                      <b>❌ 절대 피해야 할 행동·오판</b>
                      <p>{unit.unsafeAction}</p>
                    </div>
                  </div>
                  <div className="unit-reason">
                    <b>💡 이유 및 법적 근거:</b> {unit.reason}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {currentStep === 9 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <span className="slide-badge">STEP 10 · 실무 10대 단원 (6~10단원)</span>
              <h2>심화 관리 및 비상 대응 실무 지침</h2>
              <p className="slide-sub">지정수량 관리, 소방 설비, 비상 보고 및 대피 절차를 확인합니다.</p>
            </div>
            <div className="training-units-list">
              {units.slice(5, 10).map((unit, idx) => (
                <article key={idx} className="training-unit-card">
                  <header className="unit-header">
                    <span className="unit-tag">
                      단원 {idx + 6 >= 10 ? idx + 6 : "0" + (idx + 6)}
                    </span>
                    <h3>{unit.topic}</h3>
                  </header>
                  <div className="unit-context-box">
                    <b>🚨 현장 상황:</b> {unit.context}
                  </div>
                  <div className="unit-action-grid">
                    <div className="safe-action">
                      <b>✅ 필수 안전 조치</b>
                      <p>{unit.safeAction}</p>
                    </div>
                    <div className="unsafe-action">
                      <b>❌ 절대 피해야 할 행동·오판</b>
                      <p>{unit.unsafeAction}</p>
                    </div>
                  </div>
                  <div className="unit-reason">
                    <b>💡 이유 및 법적 근거:</b> {unit.reason}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {currentStep === 10 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <span className="slide-badge">STEP 11 · 현장 판단 훈련 & 5점 점검</span>
              <h2>돌발 상황 시나리오 및 작업 전 점검표</h2>
              <p className="slide-sub">비정상 상태 발생 시의 현장 대응 흐름과 5대 필수 점검 항목을 확인합니다.</p>
            </div>

            <div
              style={{
                padding: 24,
                background: "#fff7ed",
                borderLeft: "6px solid #ea580c",
                borderRadius: 8,
                marginBottom: 24
              }}
            >
              <h3 style={{ margin: "0 0 10px", fontSize: 18, color: "#c2410c", fontWeight: 900 }}>
                대표 시나리오 판단 훈련
              </h3>
              <p style={{ margin: "0 0 8px", fontSize: 15, color: "#0f172a" }}>
                <strong>상황:</strong> {course.scenario.situation}
              </p>
              <p style={{ margin: 0, fontSize: 15, color: "#0f172a" }}>
                <strong>권장 조치:</strong> {course.scenario.action}
              </p>
            </div>

            <div
              style={{
                padding: 24,
                background: "#ffffff",
                border: "1px solid var(--line)",
                borderRadius: 8
              }}
            >
              <h3 style={{ margin: "0 0 16px", fontSize: 18, fontWeight: 900 }}>
                작업 전 5점 필수 확인표{" "}
                {!done && !isChecklistComplete(10, course.checklist) && (
                  <small style={{ fontSize: 13, color: "#ea580c" }}>(5개 항목 모두 확인 후 평가 응시)</small>
                )}
              </h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 12
                }}
              >
                {course.checklist.map((item, idx) => (
                  <label
                    key={idx}
                    style={{
                      padding: 14,
                      background: "#f8fafc",
                      border: "1px solid #cbd5e1",
                      borderRadius: 6,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      cursor: "pointer"
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checkedItems[10]?.[idx] === true}
                      onChange={event => updateChecklistItem(10, idx, event.target.checked)}
                      style={{ marginTop: 3 }}
                    />
                    <span style={{ fontSize: 13.5, color: "#0f172a", fontWeight: 600 }}>{item}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>
        )}

        {currentStep === 11 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <div className="video-header-badges">
                <span className="slide-badge exam-badge">STEP 12 · 과정 최종 평가 (10문항)</span>
                <span
                  className="video-duration-badge"
                  style={{ background: "#e0f2fe", borderColor: "#7dd3fc", color: "#0369a1" }}
                >
                  🎲 객관식·OX 포함 10문항 랜덤 출제 & 보기 무작위 셔플
                </span>
              </div>
              <h2>실전 현장판단 평가</h2>
              <p className="slide-sub">10문항 중 8문항(80점) 이상 맞추셔야 본 과정 이수가 완료됩니다.</p>
            </div>

            <div className="exam-status-bar">
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                응시 현황: {Object.keys(answers).length} / 10문항 완료
              </div>
              {submitted && (
                <div className={`course-score ${passed ? "pass" : ""}`}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#64748b" }}>최종 점수: </span>
                  <strong>{score}점</strong>
                  <span style={{ marginLeft: 12, fontWeight: 700 }}>
                    {passed ? "🎉 합격하셨습니다!" : "⚠️ 80점 미만입니다. 오답 해설 확인 후 재응시해 주세요."}
                  </span>
                </div>
              )}
            </div>

            <div className="course-quiz-list">
              {quiz.map((q, qIndex) => {
                const selected = answers[q.id];
                const isCorrect = selected === q.answer;
                return (
                  <article key={q.id} className="course-quiz-item">
                    <div className="course-quiz-top">
                      <span>문항 0{qIndex + 1}</span>
                      <small>{q.format === "ox" ? "OX 핵심판단" : q.category || q.tag}</small>
                    </div>
                    <h4>{q.question}</h4>
                    <div className="course-quiz-options">
                      {q.options.map((opt, optIndex) => {
                        const isChecked = selected === optIndex;
                        let statusClass = "";
                        if (submitted) {
                          if (optIndex === q.answer) statusClass = "correct";
                          else if (isChecked) statusClass = "wrong";
                        }
                        return (
                          <label key={optIndex} className={statusClass}>
                            <input
                              type="radio"
                              name={`quiz-${q.id}`}
                              checked={isChecked}
                              onChange={() =>
                                !submitted && setAnswers(prev => ({ ...prev, [q.id]: optIndex }))
                              }
                            />
                            <span>{optIndex + 1}</span>
                            <p>{opt}</p>
                          </label>
                        );
                      })}
                    </div>
                    {submitted && (
                      <div className={`course-rationale ${isCorrect ? "correct" : "wrong"}`}>
                        <b>{isCorrect ? "정답 해설" : "오답 해설"}</b>
                        <p>{q.rationale}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="exam-submit">
              <p style={{ margin: 0, fontSize: 14.5, color: "#475569" }}>
                10문항을 모두 선택하신 후 채점 버튼을 누르세요.
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {!submitted ? (
                  <button
                    type="button"
                    className="admin-action-btn"
                    style={{
                      background: Object.keys(answers).length === 10 ? "var(--tf-red)" : "#cbd5e1",
                      color: "white",
                      padding: "12px 28px",
                      fontSize: 15
                    }}
                    disabled={Object.keys(answers).length < 10}
                    onClick={() => setSubmitted(true)}
                  >
                    시험 채점하기 →
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="admin-action-btn"
                      style={{ background: "#e2e8f0" }}
                      onClick={restartQuiz}
                    >
                      새 문제 10개 풀기
                    </button>
                    {passed && (
                      <button
                        type="button"
                        className="admin-action-btn"
                        style={{
                          background: "#16a34a",
                          color: "white",
                          padding: "12px 28px",
                          fontSize: 15
                        }}
                        onClick={handlePassAndComplete}
                      >
                        <Icon name="check" size={16} /> 이수 완료하기 →
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {currentStep === 12 && (
          <section className="book-slide fade-in completion-slide">
            <div className="completion-card">
              <div className="completion-icon">
                <Icon name="check" size={48} />
              </div>
              <h2>교육 {course.id} 이수를 축하합니다!</h2>
              <p style={{ margin: "0 0 24px", color: "#475569", fontSize: 15 }}>
                <strong>[{course.title}]</strong>의 모든 학습과 평가({completionScoreLabel})를 마쳤습니다.
              </p>

              <div className="completion-stats">
                <div>
                  <span>학습 과정</span>
                  <b>교육 {course.id}</b>
                </div>
                <div>
                  <span>평가 결과</span>
                  <strong style={{ color: "#16a34a", fontSize: 24 }}>{completionScoreLabel}</strong>
                </div>
                <div>
                  <span>이수 일자</span>
                  <b style={{ color: "#0f172a" }}>{completionRecord?.completedAt || "금일 완료"}</b>
                </div>
              </div>

              <div className="completion-actions">
                {!IS_LOCAL_FILE && !IS_ADMIN_REVIEW && (done || passed) && (
                  <button
                    type="button"
                    className="admin-action-btn"
                    style={{ background: "#0f2335", color: "white", padding: "12px 28px" }}
                    onClick={() => setShowCertificate(true)}
                  >
                    <Icon name="cert" size={17} /> 수료증 발급
                  </button>
                )}
                {IS_LOCAL_FILE && !IS_ADMIN_REVIEW && (
                  <span
                    style={{
                      width: "100%",
                      padding: "11px 14px",
                      borderRadius: 7,
                      background: "#eff6ff",
                      color: "#1d4ed8",
                      fontSize: 12.5,
                      fontWeight: 700
                    }}
                  >
                    수료증은 웹 게시 주소에서 실제 이수 조건을 충족한 경우에만 발급됩니다.
                  </span>
                )}
                <button
                  type="button"
                  className="admin-action-btn"
                  style={{ background: "var(--tf-red)", color: "white", padding: "12px 28px" }}
                  onClick={onBack}
                >
                  교육 포털 홈으로 돌아가기
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="bottom-course-bar">
        <button
          type="button"
          className="bottom-nav-btn"
          disabled={currentStep === 0}
          onClick={handlePrev}
        >
          ← 이전 쪽
        </button>

        <div style={{ textAlign: "center" }}>
          <strong style={{ fontSize: 15, color: "#0f172a", display: "block" }}>
            {STEP_TITLES[currentStep]}
          </strong>
          <span style={{ fontSize: 12, color: "#64748b" }}>
            {currentStep + 1} / {totalSteps} 쪽
          </span>
        </div>

        <button
          type="button"
          className={`bottom-nav-btn next ${canGoNext() ? "highlight" : ""}`}
          disabled={!canGoNext()}
          onClick={handleNext}
        >
          다음 쪽 →
        </button>
      </footer>

      {!IS_LOCAL_FILE &&
        !IS_ADMIN_REVIEW &&
        showCertificate &&
        ReactDOM.createPortal(
          <CertificateModal
            course={course}
            scoreLabel={completionScoreLabel}
            initialIssuedOn={completionRecord?.completedAt}
            initialCertNo={completionRecord?.certNo}
            onClose={() => setShowCertificate(false)}
          />,
          document.body
        )}
    </div>
  );
}
