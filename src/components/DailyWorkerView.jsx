import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import ReactDOM from "react-dom";
import { IS_LOCAL_FILE } from "../config/buildMode.js";
import { Icon } from "./Icon.jsx";
import { TrackedYouTubePlayer, SequentialVideoPlaceholder } from "./TrackedYouTubePlayer.jsx";
import { VideoRecoveryPanel } from "./VideoRecoveryPanel.jsx";
import { CertificateModal } from "./CertificateModal.jsx";
import { createDailyWorkerQuiz } from "../utils/quiz.js";
import {
  createCertificateNumber,
  getKoreaCertificateDate,
  getKoreaYearMonth,
  parseDurationSeconds
} from "../utils/schedule.js";
import {
  clearDailyWorkerSession,
  isVideoSlotCompleted,
  loadDailyWorkerSession,
  saveDailyWorkerSession,
  saveVideoRecoveryRecord
} from "../utils/storage.js";

const DW_STEP_TITLES = [
  "01. 출입 안전수칙",
  "02. 위험물·상하차",
  "03. 비상대응·대피",
  "04. 필수 안전영상",
  "05. 안전서약 체크",
  "06. 안전 이해도 평가",
  "07. 일일 이수증 발급"
];

export function DailyWorkerView({ data, onBack }) {
  const { program, modules, videos, safetyPledge, questionBank } = data;
  const { dateCode } = useMemo(() => getKoreaYearMonth(), []);

  const savedSession = useMemo(() => loadDailyWorkerSession(dateCode), [dateCode]);

  const [currentStep, setCurrentStep] = useState(() => {
    const saved = savedSession?.currentStep;
    return Number.isInteger(saved) && saved >= 0 && saved < DW_STEP_TITLES.length ? saved : 0;
  });
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(() => {
    const saved = savedSession?.maxUnlockedStep;
    return Number.isInteger(saved) && saved >= 0 && saved < DW_STEP_TITLES.length ? saved : 0;
  });
  const [pledgeChecked, setPledgeChecked] = useState(() => savedSession?.pledgeChecked || {});
  const [quiz, setQuiz] = useState(() =>
    Array.isArray(savedSession?.quiz) && savedSession.quiz.length === 10
      ? savedSession.quiz
      : createDailyWorkerQuiz(questionBank)
  );
  const [answers, setAnswers] = useState(() => savedSession?.answers || {});
  const [submitted, setSubmitted] = useState(() => Boolean(savedSession?.submitted));
  const [completionInfo, setCompletionInfo] = useState(() => savedSession?.completionInfo || null);
  const [showCertificate, setShowCertificate] = useState(false);
  const [activeVideoKind, setActiveVideoKind] = useState("accident");
  const previousAccidentCompletedRef = useRef(false);

  const accSec = useMemo(
    () => videos.accident.durationSec || parseDurationSeconds(videos.accident.duration),
    [videos.accident]
  );
  const lecSec = useMemo(
    () => videos.lecture.durationSec || parseDurationSeconds(videos.lecture.duration),
    [videos.lecture]
  );

  const [videoProgress, setVideoProgress] = useState(() => {
    const accDone = isVideoSlotCompleted("DW", "accident", videos.accident, accSec);
    const lecDone = isVideoSlotCompleted("DW", "lecture", videos.lecture, lecSec);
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

  const handleVideoRecover = useCallback((kind, videoObj, reason) => {
    saveVideoRecoveryRecord("DW", kind, videoObj, reason);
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
  }, []);

  const done = Boolean(completionInfo);
  const allVideosWatched =
    done || IS_LOCAL_FILE || (videoProgress.accident.completed && videoProgress.lecture.completed);
  const firstVideoGateComplete = done || IS_LOCAL_FILE || videoProgress.accident.completed;
  const combinedElapsed = videoProgress.accident.watched + videoProgress.lecture.watched;
  const combinedReq = videoProgress.accident.required + videoProgress.lecture.required;

  useEffect(() => {
    const completedNow = videoProgress.accident.completed;
    if (completedNow && !previousAccidentCompletedRef.current) {
      setActiveVideoKind("lecture");
    }
    previousAccidentCompletedRef.current = completedNow;
  }, [videoProgress.accident.completed]);

  useEffect(() => {
    saveDailyWorkerSession(dateCode, {
      currentStep,
      maxUnlockedStep,
      pledgeChecked,
      quiz,
      answers,
      submitted,
      completionInfo
    });
  }, [
    dateCode,
    currentStep,
    maxUnlockedStep,
    pledgeChecked,
    quiz,
    answers,
    submitted,
    completionInfo
  ]);

  const isPledgeComplete = useMemo(
    () => safetyPledge.every((_, idx) => pledgeChecked[idx] === true),
    [pledgeChecked, safetyPledge]
  );

  const score = quiz.reduce(
    (sum, q) => sum + (answers[q.id] === q.answer ? 10 : 0),
    0
  );
  const passed = submitted && score >= program.passScore;
  const scoreLabel = completionInfo?.bestScore
    ? `${completionInfo.bestScore}점`
    : `${score}점`;

  const totalSteps = DW_STEP_TITLES.length;

  const arePrerequisitesMetUpTo = useCallback(
    targetStep => {
      if (done) return true;
      if (targetStep > 3 && !allVideosWatched) return false;
      if (targetStep > 4 && !isPledgeComplete) return false;
      if (targetStep > 5 && !passed) return false;
      return true;
    },
    [allVideosWatched, done, isPledgeComplete, passed]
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

  const handleCompleteDailyProgram = () => {
    const nextRecord = {
      bestScore: Math.max(score, completionInfo?.bestScore || 0),
      completedAt: completionInfo?.completedAt || getKoreaCertificateDate(),
      certNo: completionInfo?.certNo || createCertificateNumber("DW")
    };
    setCompletionInfo(nextRecord);
    goToStep(6);
  };

  const handleResetForNextWorker = () => {
    if (!window.confirm("다음 일일 근무자 교육을 위해 현재 진행 기록과 시청 상태를 초기화하시겠습니까?")) {
      return;
    }
    clearDailyWorkerSession(dateCode);
    setCurrentStep(0);
    setMaxUnlockedStep(0);
    setPledgeChecked({});
    setQuiz(createDailyWorkerQuiz(questionBank));
    setAnswers({});
    setSubmitted(false);
    setCompletionInfo(null);
    setActiveVideoKind("accident");
    setVideoProgress({
      accident: {
        watched: 0,
        required: Math.ceil(accSec * 0.9),
        duration: accSec,
        percent: 0,
        completed: false,
        error: ""
      },
      lecture: {
        watched: 0,
        required: Math.ceil(lecSec * 0.9),
        duration: lecSec,
        percent: 0,
        completed: false,
        error: ""
      }
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="course-view-page fade-in">
      <header className="course-nav-bar" style={{ borderBottomColor: "#ea580c" }}>
        <button type="button" className="back-home-btn" onClick={onBack}>
          <Icon name="back" size={16} /> 포털 홈으로 돌아가기
        </button>
        <div className="course-top-title">
          <span
            className="slide-badge"
            style={{ background: "#ea580c", color: "white", marginBottom: 0 }}
          >
            상시 오픈 · 일일 출입자 전용
          </span>
          <h2>{program.title}</h2>
        </div>
        <div>
          <span style={{ fontSize: 13, color: "#cbd5e1" }}>{program.duration}</span>
        </div>
      </header>

      <nav className="course-stepper-bar" aria-label="일일 근무자 교육 단계">
        {DW_STEP_TITLES.map((title, idx) => {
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
        {currentStep >= 0 && currentStep <= 2 && (() => {
          const mod = modules[currentStep];
          return (
            <section className="book-slide fade-in" key={currentStep}>
              <div className="book-slide-header">
                <span className="slide-badge basic-badge">{mod.badge}</span>
                <h2>{mod.title}</h2>
                <p className="slide-sub">{mod.summary}</p>
              </div>

              <div className="basic-book-field" style={{ marginBottom: 24 }}>
                <b>🚨 일일 근무자 핵심 절대 수칙</b>
                <p>{mod.keyRule}</p>
              </div>

              <div className="core-slide-grid">
                {mod.cards.map((card, idx) => (
                  <article key={idx} className="core-slide-card">
                    <div className="core-card-head">
                      <strong>{card.code}</strong>
                      <h3>{card.title}</h3>
                    </div>
                    <p>{card.body}</p>
                  </article>
                ))}
              </div>
            </section>
          );
        })()}

        {currentStep === 3 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <div className="video-header-badges">
                <span className="slide-badge video-badge">STEP 04 · 일일 출입자 필수 안전영상 2종</span>
                <span className="video-duration-badge">⏱ 영상별 90% 시청 인증</span>
              </div>
              <h2>누출 초동대응 및 비상대피·인원점검 필수 영상</h2>
              <p className="slide-sub">
                두 영상을 순서대로 각각 90% 이상 실제 시청하면 다음 단계(안전서약 체크리스트)가 자동으로 열립니다.
              </p>
            </div>

            <div className="dual-videos-grid">
              <div className="dual-video-card">
                <div className="dual-video-card-header accident">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>🚨</span>
                    <h3>[1/2] 화학물질 누출 초동 행동수칙</h3>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      background: "rgba(255,255,255,0.2)",
                      padding: "3px 8px",
                      borderRadius: 4
                    }}
                  >
                    {videos.accident.duration}
                  </span>
                </div>

                <div className="video-player-box">
                  {activeVideoKind === "accident" ? (
                    <TrackedYouTubePlayer
                      video={videos.accident}
                      label="안전영상 1"
                      storageKey={`hazmat_video_progress_v2_DW_accident_${videos.accident.youtubeId}`}
                      onProgress={next => updateVideoProgress("accident", next)}
                    />
                  ) : (
                    <SequentialVideoPlaceholder
                      video={videos.accident}
                      label="안전영상 1 다시 보기"
                      locked={false}
                      completed={done || videoProgress.accident.completed}
                      onActivate={() => setActiveVideoKind("accident")}
                    />
                  )}
                  <div className="video-direct-bar">
                    <span>외부 창에서 본 시간은 시청률에 포함되지 않습니다.</span>
                    <a
                      href={videos.accident.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="video-direct-link"
                    >
                      📺 공식 채널에서 직접 시청 ↗
                    </a>
                  </div>
                </div>

                <div className="dual-video-info-box">
                  <strong style={{ fontSize: 14.5, color: "#0f172a" }}>{videos.accident.title}</strong>
                  <p className="video-summary-text">{videos.accident.summary}</p>
                  <div className="learning-points-box">
                    <h4>🎯 핵심 행동수칙 3가지</h4>
                    <ul>
                      {videos.accident.learningPoints.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                  <VideoRecoveryPanel
                    video={videos.accident}
                    slotLabel="안전영상 1"
                    progressState={videoProgress.accident}
                    onRecover={reason => handleVideoRecover("accident", videos.accident, reason)}
                  />
                </div>
              </div>

              <div className="dual-video-card">
                <div className="dual-video-card-header lecture">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>🏃</span>
                    <h3>[2/2] 비상대피동선 및 인원점검(롤콜)</h3>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      background: "rgba(255,255,255,0.2)",
                      padding: "3px 8px",
                      borderRadius: 4
                    }}
                  >
                    {videos.lecture.duration}
                  </span>
                </div>

                <div className="video-player-box">
                  {activeVideoKind === "lecture" && firstVideoGateComplete ? (
                    <TrackedYouTubePlayer
                      video={videos.lecture}
                      label="안전영상 2"
                      storageKey={`hazmat_video_progress_v2_DW_lecture_${videos.lecture.youtubeId}`}
                      onProgress={next => updateVideoProgress("lecture", next)}
                    />
                  ) : (
                    <SequentialVideoPlaceholder
                      video={videos.lecture}
                      label="안전영상 2 · 비상대피 및 롤콜"
                      locked={!firstVideoGateComplete}
                      completed={done || videoProgress.lecture.completed}
                      onActivate={() => setActiveVideoKind("lecture")}
                    />
                  )}
                  <div className="video-direct-bar">
                    <span>외부 창에서 본 시간은 시청률에 포함되지 않습니다.</span>
                    <a
                      href={videos.lecture.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="video-direct-link"
                    >
                      📺 공식 채널에서 직접 시청 ↗
                    </a>
                  </div>
                </div>

                <div className="dual-video-info-box">
                  <strong style={{ fontSize: 14.5, color: "#0f172a" }}>{videos.lecture.title}</strong>
                  <p className="video-summary-text">{videos.lecture.summary}</p>
                  <div className="learning-points-box">
                    <h4>🎯 대피·집결 핵심 요점 3가지</h4>
                    <ul>
                      {videos.lecture.learningPoints.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                  <VideoRecoveryPanel
                    video={videos.lecture}
                    slotLabel="안전영상 2"
                    progressState={videoProgress.lecture}
                    onRecover={reason => handleVideoRecover("lecture", videos.lecture, reason)}
                  />
                </div>
              </div>
            </div>

            <div className="combined-video-action-bar">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <strong>
                  {allVideosWatched
                    ? "🎉 일일 출입 필수 영상 2종 시청 완료"
                    : `필수 시청 진행률: 1번 ${videoProgress.accident.percent}% · 2번 ${videoProgress.lecture.percent}%`}
                </strong>
                <span style={{ fontWeight: 800, color: allVideosWatched ? "#16a34a" : "#ea580c" }}>
                  {allVideosWatched
                    ? "✓ 다음 단계 이동 가능"
                    : `남은 필수 시간 ${Math.max(0, combinedReq - combinedElapsed)}초`}
                </span>
              </div>
            </div>
          </section>
        )}

        {currentStep === 4 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <span className="slide-badge basic-badge">STEP 05 · 작업 투입 전 8대 안전서약 확인</span>
              <h2>일일 근무자 출입 전 안전수칙 서약 체크리스트</h2>
              <p className="slide-sub">
                아래 8개 안전수칙을 한 항목씩 직접 읽고 모두 체크해야 안전 이해도 평가 단계로 이동할 수 있습니다.
              </p>
            </div>

            <div className="basic-book-card">
              <div className="dw-pledge-grid">
                {safetyPledge.map((item, idx) => (
                  <label
                    key={idx}
                    className={`dw-pledge-item ${pledgeChecked[idx] ? "checked" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={pledgeChecked[idx] === true}
                      onChange={e =>
                        setPledgeChecked(prev => ({ ...prev, [idx]: e.target.checked }))
                      }
                    />
                    <span className="dw-pledge-num">0{idx + 1}</span>
                    <span className="dw-pledge-text">{item}</span>
                  </label>
                ))}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: isPledgeComplete ? "#166534" : "#ea580c" }}>
                  서약 완료 현황: {Object.values(pledgeChecked).filter(Boolean).length} / {safetyPledge.length}개 항목
                </span>
                {isPledgeComplete && (
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: "#16a34a" }}>
                    ✓ 모든 서약 항목 확인 완료 — 하단 [다음 쪽 →]으로 평가를 진행하세요.
                  </span>
                )}
              </div>
            </div>
          </section>
        )}

        {currentStep === 5 && (
          <section className="book-slide fade-in">
            <div className="book-slide-header">
              <div className="video-header-badges">
                <span className="slide-badge exam-badge">STEP 06 · 일일 근무자 안전 이해도 평가 (10문항)</span>
                <span
                  className="video-duration-badge"
                  style={{ background: "#e0f2fe", borderColor: "#7dd3fc", color: "#0369a1" }}
                >
                  🎲 80점(8문항) 이상 합격 시 당일 이수증 즉시 발급
                </span>
              </div>
              <h2>출입 안전수칙 확인 평가</h2>
              <p className="slide-sub">10문항 중 8문항(80점) 이상 정답 시 일일 근무자 안전교육 이수증을 출력할 수 있습니다.</p>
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
                    {passed ? "🎉 합격하셨습니다!" : "⚠️ 80점 미만입니다. 해설을 확인한 뒤 재응시해 주세요."}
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
                      <small>{q.format === "ox" ? "OX 핵심판단" : q.tag}</small>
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
                              name={`dw-quiz-${q.id}`}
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
                10문항을 모두 선택한 뒤 채점하기를 누르세요.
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
                      onClick={() => {
                        setQuiz(createDailyWorkerQuiz(questionBank));
                        setAnswers({});
                        setSubmitted(false);
                      }}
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
                        onClick={handleCompleteDailyProgram}
                      >
                        <Icon name="check" size={16} /> 이수 완료 및 이수증 발급으로 이동 →
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {currentStep === 6 && (
          <section className="book-slide fade-in completion-slide">
            <div className="completion-card">
              <div className="completion-icon">
                <Icon name="check" size={48} />
              </div>
              <h2>일일 근무자 안전교육 이수 완료!</h2>
              <p style={{ margin: "0 0 18px", color: "#475569", fontSize: 15, lineHeight: 1.6 }}>
                <strong>[{program.title}]</strong>을 모두 마쳤습니다. 아래 버튼을 눌러 이수증을 인쇄하거나 PDF로 저장하여 현장 안전교육 담당자에게 제출해 주세요.
              </p>

              <div className="completion-stats">
                <div>
                  <span>교육 구분</span>
                  <b>일일 출입 안전교육</b>
                </div>
                <div>
                  <span>평가 결과</span>
                  <strong style={{ color: "#16a34a", fontSize: 24 }}>{scoreLabel}</strong>
                </div>
                <div>
                  <span>유효 일자</span>
                  <b>{completionInfo?.completedAt || getKoreaCertificateDate()}</b>
                </div>
              </div>

              <div className="completion-actions">
                {!IS_LOCAL_FILE && (done || passed) && (
                  <button
                    type="button"
                    className="admin-action-btn"
                    style={{ background: "#0f2335", color: "white", padding: "12px 26px" }}
                    onClick={() => setShowCertificate(true)}
                  >
                    <Icon name="cert" size={17} /> 일일 안전교육 이수증 출력 / PDF 저장
                  </button>
                )}
                {IS_LOCAL_FILE && (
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
                    이수증은 웹 게시 주소에서 실제 영상 시청 및 평가를 완료한 경우 발급됩니다. (관리자 로컬본은 홈 화면 발급 센터 이용)
                  </span>
                )}
                <button
                  type="button"
                  className="admin-action-btn"
                  style={{ background: "#f1f5f9", color: "#0f172a", border: "1px solid #cbd5e1", padding: "12px 20px" }}
                  onClick={handleResetForNextWorker}
                >
                  <Icon name="refresh" size={16} /> 다음 근무자 교육 시작 (초기화)
                </button>
                <button
                  type="button"
                  className="admin-action-btn"
                  style={{ background: "var(--tf-red)", color: "white", padding: "12px 24px" }}
                  onClick={onBack}
                >
                  포털 홈으로 돌아가기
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
          onClick={() => {
            setCurrentStep(prev => Math.max(prev - 1, 0));
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          ← 이전 쪽
        </button>

        <div style={{ textAlign: "center" }}>
          <strong style={{ fontSize: 15, color: "#0f172a", display: "block" }}>
            {DW_STEP_TITLES[currentStep]}
          </strong>
          <span style={{ fontSize: 12, color: "#64748b" }}>
            {currentStep + 1} / {totalSteps} 쪽
          </span>
        </div>

        <button
          type="button"
          className={`bottom-nav-btn next ${canGoNext() ? "highlight" : ""}`}
          disabled={!canGoNext()}
          onClick={() => {
            if (canGoNext()) goToStep(currentStep + 1);
          }}
        >
          다음 쪽 →
        </button>
      </footer>

      {!IS_LOCAL_FILE &&
        showCertificate &&
        ReactDOM.createPortal(
          <CertificateModal
            course={program}
            isDailyWorker
            scoreLabel={scoreLabel}
            initialIssuedOn={completionInfo?.completedAt}
            initialCertNo={completionInfo?.certNo}
            onClose={() => setShowCertificate(false)}
          />,
          document.body
        )}
    </div>
  );
}
