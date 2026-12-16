import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { IS_LOCAL_FILE } from "../config/buildMode.js";
import { parseDurationSeconds } from "../utils/schedule.js";

function loadYouTubeIframeAPI() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (window.__hazmatYouTubeApiPromise) return window.__hazmatYouTubeApiPromise;

  window.__hazmatYouTubeApiPromise = new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        window.__hazmatYouTubeApiPromise = null;
        reject(new Error("YouTube 플레이어 API 응답 시간이 초과되었습니다."));
      }
    }, 8000);

    const previousReadyHandler = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReadyHandler === "function") previousReadyHandler();
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(window.YT);
      }
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (existingScript && !window.YT) {
      existingScript.remove();
    }
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeoutId);
        window.__hazmatYouTubeApiPromise = null;
        reject(new Error("YouTube API를 불러오지 못했습니다."));
      }
    };
    document.head.appendChild(script);
  });

  return window.__hazmatYouTubeApiPromise;
}

export function SequentialVideoPlaceholder({ video, label, locked, completed, onActivate }) {
  const statusText = locked ? "순차 시청 대기" : completed ? "90% 이상 시청 완료" : "재생 준비";
  const description = locked
    ? "영상 1을 90% 이상 시청(또는 대체 학습 확인)하면 영상 2가 열립니다."
    : completed
      ? "이 영상의 필수 시청 조건을 충족했습니다. 필요하면 다시 볼 수 있습니다."
      : "현재 재생 중인 영상을 닫고 이 영상을 이어서 시청합니다.";

  return (
    <div className={`video-sequence-placeholder ${locked ? "locked" : ""}`}>
      <img src={`https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`} alt="" />
      <div className="video-sequence-placeholder-overlay">
        <span className="sequence-status">{statusText}</span>
        <strong>{label}</strong>
        <span>{description}</span>
        <button type="button" disabled={locked} onClick={onActivate}>
          {locked ? "영상 1 완료 후 열림" : completed ? "다시 보기" : "이 영상 재생"}
        </button>
      </div>
    </div>
  );
}

export function TrackedYouTubePlayer({ video, storageKey, label, onProgress }) {
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const pollRef = useRef(null);
  const playbackTimeoutRef = useRef(null);
  const initTimeoutRef = useRef(null);
  const playRetryTimeoutRef = useRef(null);
  const trackerRef = useRef({ watched: new Set(), lastTime: 0, lastAllowedTime: 0, duration: 0 });
  const onProgressRef = useRef(onProgress);
  const progressRef = useRef({
    watched: 0,
    required: 1,
    percent: 0,
    completed: false,
    duration: video.durationSec || 0,
    recoveryEligible: false
  });

  const candidateIds = useMemo(() => {
    const raw = [
      video.youtubeId,
      ...(Array.isArray(video.fallbackYoutubeIds) ? video.fallbackYoutubeIds : []),
      video.fallbackYoutubeId
    ].filter(Boolean);
    return [...new Set(raw)];
  }, [video.fallbackYoutubeId, video.fallbackYoutubeIds, video.youtubeId]);

  const attempts = useMemo(() => {
    const primary = candidateIds[0] || video.youtubeId;
    const list = [
      { videoId: primary, host: "https://www.youtube.com" },
      { videoId: primary, host: "https://www.youtube-nocookie.com" }
    ];
    for (const fb of candidateIds.slice(1, 3)) {
      list.push({ videoId: fb, host: "https://www.youtube-nocookie.com" });
    }
    return list;
  }, [candidateIds, video.youtubeId]);

  const [attemptIndex, setAttemptIndex] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [playerStatus, setPlayerStatus] = useState("loading");
  const [progress, setProgress] = useState({
    watched: 0,
    required: 1,
    percent: 0,
    completed: false,
    duration: video.durationSec || 0,
    recoveryEligible: false
  });
  const [errorMessage, setErrorMessage] = useState("");
  const [switchNotice, setSwitchNotice] = useState("");
  const [mutedNotice, setMutedNotice] = useState("");
  const [showDirectFallback, setShowDirectFallback] = useState(false);

  const currentAttempt = attempts[Math.min(attemptIndex, attempts.length - 1)] || {
    videoId: video.youtubeId,
    host: "https://www.youtube.com"
  };
  const activeVideoId = currentAttempt.videoId;
  const playerHost = currentAttempt.host;
  const usedFallback = activeVideoId !== video.youtubeId;

  useEffect(() => {
    setAttemptIndex(0);
    setReloadNonce(0);
    setSwitchNotice("");
    setMutedNotice("");
  }, [video.youtubeId]);

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  const clearTimers = useCallback(() => {
    if (playbackTimeoutRef.current) {
      window.clearTimeout(playbackTimeoutRef.current);
      playbackTimeoutRef.current = null;
    }
    if (initTimeoutRef.current) {
      window.clearTimeout(initTimeoutRef.current);
      initTimeoutRef.current = null;
    }
    if (playRetryTimeoutRef.current) {
      window.clearTimeout(playRetryTimeoutRef.current);
      playRetryTimeoutRef.current = null;
    }
  }, []);

  const markRecoveryEligible = useCallback((reasonMsg, statusValue = null) => {
    const prev = progressRef.current;
    const next = {
      ...prev,
      error: reasonMsg || prev.error,
      recoveryEligible: !prev.completed
    };
    progressRef.current = next;
    setProgress(next);
    onProgressRef.current(next);
    if (statusValue) setPlayerStatus(statusValue);
  }, []);

  const advanceAttemptOrFail = useCallback(
    reasonMessage => {
      if (attemptIndex + 1 < attempts.length) {
        const nextAttempt = attempts[attemptIndex + 1];
        const notice =
          nextAttempt.videoId === activeVideoId
            ? "예비 서버(youtube-nocookie)로 전환 중…"
            : "예비 영상으로 전환 중…";
        setSwitchNotice(notice);
        markRecoveryEligible(reasonMessage);
        setAttemptIndex(prev => prev + 1);
        return true;
      }

      setSwitchNotice("");
      setErrorMessage(reasonMessage);
      setShowDirectFallback(true);
      setPlayerStatus("error");
      const dur = video.durationSec || parseDurationSeconds(video.duration);
      const req = Math.max(1, Math.ceil(dur * 0.9));
      const watchedCount = trackerRef.current.watched.size;
      const next = {
        watched: watchedCount,
        required: req,
        duration: dur,
        completed: watchedCount >= req,
        percent: Math.min(100, Math.round((watchedCount / req) * 100)),
        error: reasonMessage,
        recoveryEligible: true
      };
      progressRef.current = next;
      setProgress(next);
      onProgressRef.current(next);
      return false;
    },
    [activeVideoId, attemptIndex, attempts, markRecoveryEligible, video.duration, video.durationSec]
  );

  const startPlaybackWatchdog = useCallback(() => {
    if (playbackTimeoutRef.current) window.clearTimeout(playbackTimeoutRef.current);
    setShowDirectFallback(false);
    playbackTimeoutRef.current = window.setTimeout(() => {
      setPlayerStatus(status => (status === "playing" ? status : "stalled"));
      setShowDirectFallback(true);
      markRecoveryEligible("10초 이상 영상 버퍼링 또는 네트워크 지연이 감지되었습니다.");
    }, 10000);
  }, [markRecoveryEligible]);

  const publishProgress = useCallback(
    (extra = {}) => {
      const tracker = trackerRef.current;
      const duration = Math.max(
        1,
        Math.floor(tracker.duration || video.durationSec || parseDurationSeconds(video.duration))
      );
      const watched = [...tracker.watched].filter(sec => sec >= 0 && sec < duration).length;
      const required = Math.max(1, Math.ceil(duration * 0.9));
      const completed = watched >= required;
      const next = {
        watched,
        required,
        duration,
        completed,
        percent: Math.min(100, Math.round((watched / required) * 100)),
        error: "",
        recoveryEligible: completed
          ? false
          : Boolean(extra.recoveryEligible ?? progressRef.current.recoveryEligible)
      };
      progressRef.current = next;
      setProgress(next);
      onProgressRef.current(next);

      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            version: 2,
            videoId: activeVideoId,
            watchedSeconds: [...tracker.watched].sort((a, b) => a - b),
            lastAllowedTime: tracker.lastAllowedTime,
            duration
          })
        );
      } catch {
        // ignore storage errors
      }
    },
    [activeVideoId, storageKey, video.duration, video.durationSec]
  );

  useEffect(() => {
    let cancelled = false;

    if (IS_LOCAL_FILE) {
      const localPreviewProgress = {
        watched: 0,
        required: 0,
        duration: video.durationSec || parseDurationSeconds(video.duration),
        completed: false,
        percent: 0,
        error: "",
        localPreview: true,
        recoveryEligible: true
      };
      progressRef.current = localPreviewProgress;
      setPlayerStatus("local-preview");
      onProgressRef.current(localPreviewProgress);
      return undefined;
    }

    const restoreProgress = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
        if (saved && saved.version === 2) {
          trackerRef.current.watched = new Set(Array.isArray(saved.watchedSeconds) ? saved.watchedSeconds : []);
          trackerRef.current.lastAllowedTime =
            saved.videoId === activeVideoId ? Number(saved.lastAllowedTime) || 0 : 0;
        }
      } catch {
        // ignore
      }
    };

    restoreProgress();
    setPlayerStatus("loading");
    setErrorMessage("");
    setShowDirectFallback(false);

    // 7s fast watchdog: avoid 72s wait if corporate network or proxy blocks YouTube
    initTimeoutRef.current = window.setTimeout(() => {
      if (cancelled) return;
      advanceAttemptOrFail("사내 보안망·프록시 영향으로 YouTube 플레이어 초기화가 지연되고 있습니다.");
    }, 7000);

    loadYouTubeIframeAPI()
      .then(YT => {
        if (cancelled || !hostRef.current) return;
        const container = hostRef.current;
        container.innerHTML = "";

        const iframe = document.createElement("iframe");
        iframe.width = "100%";
        iframe.height = "100%";
        iframe.title = video.title || label;
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        iframe.allow =
          "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
        iframe.allowFullscreen = true;
        iframe.frameBorder = "0";
        const originParam = encodeURIComponent(window.location.origin);
        const refParam = encodeURIComponent(window.location.href);
        iframe.src = `${playerHost}/embed/${activeVideoId}?enablejsapi=1&rel=0&controls=1&disablekb=1&playsinline=1&fs=1&origin=${originParam}&widget_referrer=${refParam}`;
        container.appendChild(iframe);

        playerRef.current = new YT.Player(iframe, {
          events: {
            onReady: event => {
              if (cancelled) return;
              if (initTimeoutRef.current) {
                window.clearTimeout(initTimeoutRef.current);
                initTimeoutRef.current = null;
              }
              setSwitchNotice("");
              const actualDuration =
                Number(event.target.getDuration()) ||
                video.durationSec ||
                parseDurationSeconds(video.duration);
              trackerRef.current.duration = actualDuration;
              trackerRef.current.lastAllowedTime = Math.min(
                trackerRef.current.lastAllowedTime,
                actualDuration
              );
              trackerRef.current.lastTime = Number(event.target.getCurrentTime()) || 0;
              setPlayerStatus("ready");
              publishProgress({ recoveryEligible: attemptIndex >= 1 });
            },
            onStateChange: event => {
              if (event.data === YT.PlayerState.PLAYING) {
                clearTimers();
                setShowDirectFallback(false);
                setSwitchNotice("");
                setPlayerStatus("playing");
                window.dispatchEvent(
                  new CustomEvent("hazmat:video-playing", { detail: { videoId: activeVideoId } })
                );
              } else if (event.data === YT.PlayerState.BUFFERING) {
                setPlayerStatus("buffering");
                startPlaybackWatchdog();
              } else if (event.data === YT.PlayerState.PAUSED) {
                if (playbackTimeoutRef.current) {
                  window.clearTimeout(playbackTimeoutRef.current);
                  playbackTimeoutRef.current = null;
                }
                if (playRetryTimeoutRef.current) {
                  window.clearTimeout(playRetryTimeoutRef.current);
                  playRetryTimeoutRef.current = null;
                }
                setPlayerStatus("paused");
              } else if (event.data === YT.PlayerState.ENDED) {
                clearTimers();
                setPlayerStatus("ended");
                publishProgress();
              }
            },
            onPlaybackRateChange: event => {
              if (Number(event.data) !== 1 && playerRef.current) {
                playerRef.current.setPlaybackRate(1);
              }
            },
            onError: event => {
              clearTimers();
              const code = Number(event.data);
              const message =
                code === 153
                  ? "YouTube 사이트 식별정보(Referer) 확인 실패(오류 153)로 임베드 재생이 차단되었습니다."
                  : code === 101 || code === 150
                    ? "원본 영상의 외부 웹사이트 임베드 재생이 제한되었습니다(오류 150)."
                    : "영상이 비공개·삭제되었거나 네트워크 환경에서 재생할 수 없습니다.";
              advanceAttemptOrFail(message);
            }
          }
        });

        pollRef.current = window.setInterval(() => {
          const player = playerRef.current;
          if (!player || typeof player.getPlayerState !== "function" || typeof player.getCurrentTime !== "function" || document.visibilityState !== "visible") return;
          if (player.getPlayerState() !== YT.PlayerState.PLAYING) return;

          const tracker = trackerRef.current;
          const currentTime = Number(player.getCurrentTime());
          if (!Number.isFinite(currentTime)) return;
          const delta = currentTime - tracker.lastTime;

          if (currentTime > tracker.lastAllowedTime + 2.5 && delta > 2.5) {
            player.seekTo(Math.max(0, tracker.lastAllowedTime), true);
            tracker.lastTime = tracker.lastAllowedTime;
            return;
          }

          if (delta >= -0.25 && delta <= 2.5) {
            const second = Math.floor(currentTime);
            if (second >= 0 && second < tracker.duration) tracker.watched.add(second);
            tracker.lastAllowedTime = Math.max(tracker.lastAllowedTime, currentTime);
          }
          tracker.lastTime = currentTime;
          publishProgress();
        }, 1000);
      })
      .catch(err => {
        clearTimers();
        const message = err?.message || "영상 재생 모듈을 불러오지 못했습니다. 네트워크 연결을 확인하세요.";
        setSwitchNotice("");
        setErrorMessage(message);
        setShowDirectFallback(true);
        setPlayerStatus("error");
        const dur = video.durationSec || parseDurationSeconds(video.duration);
        const req = Math.max(1, Math.ceil(dur * 0.9));
        const next = {
          watched: trackerRef.current.watched.size,
          required: req,
          duration: dur,
          completed: false,
          percent: Math.min(100, Math.round((trackerRef.current.watched.size / req) * 100)),
          error: message,
          recoveryEligible: true
        };
        progressRef.current = next;
        setProgress(next);
        onProgressRef.current(next);
      });

    return () => {
      cancelled = true;
      if (pollRef.current) window.clearInterval(pollRef.current);
      clearTimers();
      try {
        if (playerRef.current && typeof playerRef.current.destroy === "function") {
          playerRef.current.destroy();
        }
      } catch {
        // ignore DOM cleanup errors
      }
      playerRef.current = null;
      if (hostRef.current) {
        hostRef.current.innerHTML = "";
      }
    };
  }, [
    activeVideoId,
    advanceAttemptOrFail,
    attemptIndex,
    clearTimers,
    label,
    playerHost,
    publishProgress,
    reloadNonce,
    startPlaybackWatchdog,
    storageKey,
    video.duration,
    video.durationSec,
    video.title
  ]);

  const playMuted = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    try {
      if (typeof player.mute === "function") player.mute();
      setMutedNotice("브라우저 자동재생 정책으로 음소거 재생을 시작했습니다. 영상 우측 하단 스피커 아이콘으로 소리를 켜세요.");
      setPlayerStatus("starting");
      startPlaybackWatchdog();
      player.playVideo();
    } catch {
      // ignore
    }
  }, [startPlaybackWatchdog]);

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playerStatus === "playing") {
      if (playbackTimeoutRef.current) {
        window.clearTimeout(playbackTimeoutRef.current);
        playbackTimeoutRef.current = null;
      }
      if (playRetryTimeoutRef.current) {
        window.clearTimeout(playRetryTimeoutRef.current);
        playRetryTimeoutRef.current = null;
      }
      player.pauseVideo();
    } else {
      setMutedNotice("");
      setPlayerStatus("starting");
      startPlaybackWatchdog();
      player.playVideo();
      if (playRetryTimeoutRef.current) window.clearTimeout(playRetryTimeoutRef.current);
      playRetryTimeoutRef.current = window.setTimeout(() => {
        try {
          const state = playerRef.current?.getPlayerState?.();
          if (state !== 1 && state !== 3) {
            playMuted();
          }
        } catch {
          // ignore
        }
      }, 3500);
    }
  };

  const restartVideo = () => {
    const player = playerRef.current;
    if (!player) return;
    setMutedNotice("");
    player.seekTo(0, true);
    trackerRef.current.lastTime = 0;
    setPlayerStatus("starting");
    startPlaybackWatchdog();
    player.playVideo();
  };

  const retryVideoLoad = () => {
    const nextIdx = (attemptIndex + 1) % attempts.length;
    setSwitchNotice("예비 영상/서버로 전환 중…");
    setAttemptIndex(nextIdx);
    setReloadNonce(n => n + 1);
  };

  if (IS_LOCAL_FILE) {
    return (
      <div className="local-video-fallback">
        <img src={`https://i.ytimg.com/vi/${activeVideoId}/hqdefault.jpg`} alt="" />
        <div className="local-video-fallback-overlay">
          <strong>로컬 미리보기에서는 YouTube 임베드가 제한됩니다.</strong>
          <span>실제 영상 재생과 시청률 판정은 웹 게시 주소에서 작동합니다.</span>
          <a href={video.url} target="_blank" rel="noopener noreferrer">
            YouTube에서 영상 보기 ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="tracked-video-player">
      <div className="video-frame" ref={hostRef} />
      <div className="tracked-video-controls">
        <div>
          <strong>
            {label} 시청률 {progress.percent}% {usedFallback ? "(예비 영상)" : ""}
          </strong>
          <span>
            {progress.watched}초 / 필수 {progress.required}초 {progress.completed ? "· 시청 완료" : ""}
          </span>
          <span className="tracked-video-helper">
            재생이 안 되면 영상 중앙 ▶ 버튼 또는 [음소거 재생]을 눌러주세요.
          </span>
        </div>
        <div className="tracked-video-buttons">
          <button
            type="button"
            onClick={togglePlayback}
            disabled={playerStatus === "loading" || playerStatus === "error"}
          >
            {playerStatus === "playing"
              ? "일시정지"
              : playerStatus === "starting" || playerStatus === "buffering"
                ? "재생 중…"
                : playerStatus === "loading"
                  ? "불러오는 중…"
                  : "재생"}
          </button>
          {playerStatus !== "playing" && (
            <button
              type="button"
              onClick={playMuted}
              disabled={playerStatus === "loading" || playerStatus === "error"}
            >
              음소거 재생
            </button>
          )}
          <button
            type="button"
            onClick={restartVideo}
            disabled={playerStatus === "loading" || playerStatus === "error"}
          >
            처음부터
          </button>
          {(playerStatus === "error" || playerStatus === "stalled" || attemptIndex >= 1) && (
            <button type="button" onClick={retryVideoLoad}>
              예비 영상 전환
            </button>
          )}
        </div>
      </div>
      <div className="tracked-video-progress" aria-label={`${label} 시청 진행률 ${progress.percent}%`}>
        <span style={{ width: `${progress.percent}%` }} />
      </div>
      {switchNotice && (
        <div className="tracked-video-notice">
          ⏳ {switchNotice}
        </div>
      )}
      {mutedNotice && (
        <div className="tracked-video-notice">
          🔇 {mutedNotice}
        </div>
      )}
      {errorMessage && (
        <div className="tracked-video-error">
          ⚠ {errorMessage} 아래 [예비 영상 전환] 또는 [영상 장애 시 대체 학습 확인]으로 진행할 수 있습니다.
        </div>
      )}
      {showDirectFallback && !errorMessage && (
        <div className="tracked-video-fallback">
          <div>
            <strong>10초 동안 영상 재생이 시작되지 않았습니다.</strong>
            <span>사내 보안망(프록시 429) 또는 브라우저 설정 영향일 수 있습니다. [예비 영상 전환]이나 외부 창 확인 후 아래 대체 학습 확인을 진행하세요.</span>
          </div>
          <a href={`https://www.youtube.com/watch?v=${activeVideoId}`} target="_blank" rel="noopener noreferrer">
            YouTube에서 직접 보기 ↗
          </a>
        </div>
      )}
    </div>
  );
}
