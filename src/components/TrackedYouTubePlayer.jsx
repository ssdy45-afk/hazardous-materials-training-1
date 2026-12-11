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
    }, 10000);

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

  const [candidateIndex, setCandidateIndex] = useState(0);
  const [playerHost, setPlayerHost] = useState("https://www.youtube.com");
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
  const [showDirectFallback, setShowDirectFallback] = useState(false);

  const activeVideoId = candidateIds[candidateIndex] || video.youtubeId;
  const usedFallback = candidateIndex > 0;

  useEffect(() => {
    setCandidateIndex(0);
    setPlayerHost("https://www.youtube.com");
    setReloadNonce(0);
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
  }, []);

  const tryNextCandidateOrHost = useCallback(
    reasonMessage => {
      if (playerHost === "https://www.youtube.com") {
        setPlayerHost("https://www.youtube-nocookie.com");
        return true;
      }
      if (candidateIndex + 1 < candidateIds.length) {
        setPlayerHost("https://www.youtube.com");
        setCandidateIndex(prev => prev + 1);
        return true;
      }
      setErrorMessage(reasonMessage);
      setShowDirectFallback(true);
      setPlayerStatus("error");
      const dur = video.durationSec || parseDurationSeconds(video.duration);
      const next = {
        watched: trackerRef.current.watched.size,
        required: Math.max(1, Math.ceil(dur * 0.9)),
        duration: dur,
        completed: false,
        percent: Math.min(100, Math.round((trackerRef.current.watched.size / Math.max(1, Math.ceil(dur * 0.9))) * 100)),
        error: reasonMessage,
        recoveryEligible: true
      };
      setProgress(next);
      onProgressRef.current(next);
      return false;
    },
    [candidateIds.length, candidateIndex, playerHost, video.duration, video.durationSec]
  );

  const startPlaybackWatchdog = useCallback(() => {
    if (playbackTimeoutRef.current) window.clearTimeout(playbackTimeoutRef.current);
    setShowDirectFallback(false);
    playbackTimeoutRef.current = window.setTimeout(() => {
      setPlayerStatus(status => (status === "playing" ? status : "stalled"));
      setShowDirectFallback(true);
      onProgressRef.current({
        ...progressRef.current,
        error: "12초 이상 영상 버퍼링 또는 네트워크 지연이 감지되었습니다.",
        recoveryEligible: true
      });
    }, 12000);
  }, []);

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
        recoveryEligible: Boolean(extra.recoveryEligible)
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
      setPlayerStatus("local-preview");
      onProgressRef.current(localPreviewProgress);
      return undefined;
    }

    // Preserve accumulated watched seconds when switching host/fallback inside the same course video slot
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

    // Guard against silent network/proxy blocks where YouTube onReady never fires
    initTimeoutRef.current = window.setTimeout(() => {
      if (cancelled) return;
      tryNextCandidateOrHost("사내 보안망·프록시 영향으로 YouTube 플레이어 초기화가 지연되고 있습니다.");
    }, 12000);

    loadYouTubeIframeAPI()
      .then(YT => {
        if (cancelled || !hostRef.current) return;
        playerRef.current = new YT.Player(hostRef.current, {
          host: playerHost,
          width: "100%",
          height: "100%",
          videoId: activeVideoId,
          playerVars: {
            rel: 0,
            controls: 1,
            disablekb: 1,
            enablejsapi: 1,
            playsinline: 1,
            fs: 1,
            origin: window.location.origin,
            widget_referrer: window.location.href
          },
          events: {
            onReady: event => {
              if (cancelled) return;
              if (initTimeoutRef.current) {
                window.clearTimeout(initTimeoutRef.current);
                initTimeoutRef.current = null;
              }
              try {
                const iframe = event.target.getIframe?.();
                if (iframe) {
                  iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
                  iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
                }
              } catch {
                // ignore
              }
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
              publishProgress();
            },
            onStateChange: event => {
              if (event.data === YT.PlayerState.PLAYING) {
                clearTimers();
                setShowDirectFallback(false);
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
              tryNextCandidateOrHost(message);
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
        setErrorMessage(message);
        setShowDirectFallback(true);
        setPlayerStatus("error");
        onProgressRef.current({
          watched: 0,
          required: 1,
          duration: video.durationSec || 0,
          completed: false,
          percent: 0,
          error: message,
          recoveryEligible: true
        });
      });

    return () => {
      cancelled = true;
      if (pollRef.current) window.clearInterval(pollRef.current);
      clearTimers();
      if (playerRef.current && typeof playerRef.current.destroy === "function") {
        playerRef.current.destroy();
      }
      playerRef.current = null;
    };
  }, [
    activeVideoId,
    clearTimers,
    playerHost,
    publishProgress,
    reloadNonce,
    startPlaybackWatchdog,
    storageKey,
    tryNextCandidateOrHost,
    video.duration,
    video.durationSec
  ]);

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playerStatus === "playing") {
      if (playbackTimeoutRef.current) {
        window.clearTimeout(playbackTimeoutRef.current);
        playbackTimeoutRef.current = null;
      }
      player.pauseVideo();
    } else {
      setPlayerStatus("starting");
      startPlaybackWatchdog();
      player.playVideo();
    }
  };

  const restartVideo = () => {
    const player = playerRef.current;
    if (!player) return;
    player.seekTo(0, true);
    trackerRef.current.lastTime = 0;
    setPlayerStatus("starting");
    startPlaybackWatchdog();
    player.playVideo();
  };

  const retryVideoLoad = () => {
    const nextIdx = (candidateIndex + 1) % candidateIds.length;
    setPlayerHost("https://www.youtube.com");
    setCandidateIndex(nextIdx);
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
      <div className="video-frame">
        <div key={`${activeVideoId}-${playerHost}-${reloadNonce}`} ref={hostRef} />
      </div>
      <div className="tracked-video-controls">
        <div>
          <strong>
            {label} 시청률 {progress.percent}% {usedFallback ? `(예비 영상 ${candidateIndex + 1})` : ""}
          </strong>
          <span>
            {progress.watched}초 / 필수 {progress.required}초 {progress.completed ? "· 시청 완료" : ""}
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
          <button
            type="button"
            onClick={restartVideo}
            disabled={playerStatus === "loading" || playerStatus === "error"}
          >
            처음부터
          </button>
          {(playerStatus === "error" || playerStatus === "stalled") && (
            <button type="button" onClick={retryVideoLoad}>
              {candidateIds.length > 1 ? "예비 영상 전환" : "다시 불러오기"}
            </button>
          )}
        </div>
      </div>
      <div className="tracked-video-progress" aria-label={`${label} 시청 진행률 ${progress.percent}%`}>
        <span style={{ width: `${progress.percent}%` }} />
      </div>
      {errorMessage && (
        <div className="tracked-video-error">
          ⚠ {errorMessage} 아래 [예비 영상 전환] 또는 [영상 장애 시 대체 학습 확인]으로 진행할 수 있습니다.
        </div>
      )}
      {showDirectFallback && !errorMessage && (
        <div className="tracked-video-fallback">
          <div>
            <strong>12초 동안 영상 재생이 시작되지 않았습니다.</strong>
            <span>사내 보안망(프록시 429) 또는 브라우저 설정 영향일 수 있습니다. 외부 창 확인 후 아래 대체 학습 확인을 진행하세요.</span>
          </div>
          <a href={`https://www.youtube.com/watch?v=${activeVideoId}`} target="_blank" rel="noopener noreferrer">
            YouTube에서 직접 보기 ↗
          </a>
        </div>
      )}
    </div>
  );
}
