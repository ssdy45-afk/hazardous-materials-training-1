import React, { useState, useEffect, useRef } from "react";
import { loadAudioAutoplayPref, saveAudioAutoplayPref } from "../utils/storage.js";

export function ChapterAudioPlayer({ courseId, step, stepTitle }) {
  const [loadError, setLoadError] = useState(false);
  const [autoPlayEnabled, setAutoPlayEnabled] = useState(() => loadAudioAutoplayPref());
  const [autoPlayBlocked, setAutoPlayBlocked] = useState(false);
  const audioRef = useRef(null);
  const audioSrc = `audio_web/course_${courseId}_step_${step}.mp3?v=20261111`;

  useEffect(() => {
    setLoadError(false);
    setAutoPlayBlocked(false);
    // Only attempt auto-start on step transition if learner explicitly enabled continuous narration
    if (autoPlayEnabled && audioRef.current) {
      const playPromise = audioRef.current.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => setAutoPlayBlocked(false))
          .catch(() => setAutoPlayBlocked(true));
      }
    }
  }, [audioSrc, autoPlayEnabled]);

  useEffect(() => {
    const pauseForVideo = () => {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener("hazmat:video-playing", pauseForVideo);
    return () => window.removeEventListener("hazmat:video-playing", pauseForVideo);
  }, []);

  const startAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => setAutoPlayBlocked(false))
        .catch(() => setAutoPlayBlocked(true));
    }
  };

  const handleToggleAutoPlay = event => {
    const next = event.target.checked;
    setAutoPlayEnabled(next);
    saveAudioAutoplayPref(next);
    if (!next) {
      setAutoPlayBlocked(false);
    }
  };

  return (
    <section className="chapter-audio-panel" aria-label={`교육 ${courseId} ${stepTitle} 강사 음성 해설`}>
      <div className="chapter-audio-icon" aria-hidden="true">
        🎙️
      </div>
      <div className="chapter-audio-copy">
        <strong>강사 음성 해설 · {stepTitle}</strong>
        <span>
          한국어 AI 목소리로 제공하는 챕터 해설입니다. 교육영상 재생 시작 시 자동으로 일시정지됩니다.
        </span>
      </div>
      {loadError ? (
        <div className="chapter-audio-error">
          음성 파일을 불러오지 못했습니다. audio_web 폴더가 함께 게시되었는지 확인하세요.
        </div>
      ) : (
        <div className="chapter-audio-controls">
          <audio
            ref={audioRef}
            key={audioSrc}
            className="chapter-audio-player"
            controls
            preload="metadata"
            src={audioSrc}
            onLoadedMetadata={() => setLoadError(false)}
            onPlay={() => setAutoPlayBlocked(false)}
            onError={() => setLoadError(true)}
            aria-label={`${stepTitle} 음성 해설 재생`}
          >
            이 브라우저는 음성 재생을 지원하지 않습니다.
          </audio>
          <div className="chapter-audio-subrow">
            <label className="chapter-audio-toggle">
              <input
                type="checkbox"
                checked={autoPlayEnabled}
                onChange={handleToggleAutoPlay}
              />
              <span>챕터 이동 시 음성 자동 재생</span>
            </label>
            {autoPlayBlocked && (
              <button type="button" className="chapter-audio-autoplay-btn" onClick={startAudio}>
                음성 시작 ▶
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
