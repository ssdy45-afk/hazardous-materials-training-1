import React, { useState } from "react";
import { Icon } from "./Icon.jsx";

const RECOVERY_REASONS = [
  "사내 보안망·프록시(429/방화벽) 영향으로 사내 PC에서 YouTube 재생이 차단됨",
  "모바일 또는 외부 네트워크에서 공식 YouTube 링크로 직접 시청을 완료함",
  "임베드 플레이어 오류(150/153 등)로 예비 영상 전환 후에도 재생되지 않아 핵심 요점을 숙지함"
];

export function VideoRecoveryPanel({ video, slotLabel, progressState, onRecover }) {
  const [checkedPoints, setCheckedPoints] = useState({});
  const [reason, setReason] = useState(RECOVERY_REASONS[0]);

  if (!video || progressState?.completed || !progressState?.recoveryEligible) {
    return null;
  }

  const points = Array.isArray(video.learningPoints) && video.learningPoints.length > 0
    ? video.learningPoints
    : [video.summary || video.title];
  const allPointsChecked = points.every((_, idx) => checkedPoints[idx] === true);
  const canConfirm = allPointsChecked && reason.trim().length > 0;

  return (
    <div className="video-recovery-panel" role="region" aria-label={`${slotLabel} 재생 장애 대체 학습 확인`}>
      <div className="video-recovery-head">
        <strong>🛠 {slotLabel} 재생 장애·네트워크 차단 대응(대체 학습 확인)</strong>
        <p>
          {progressState.error || "영상 임베드 또는 네트워크 지연이 감지되었습니다."} 사내망 환경에서는 위{" "}
          <strong>[예비 영상 전환]</strong>을 시도하거나{" "}
          <a href={video.url} target="_blank" rel="noopener noreferrer">
            YouTube 직접 시청 ↗
          </a>
          (모바일·예외 단말) 후 아래 핵심 안전요점 3가지를 모두 확인하면 정상 학습으로 인정됩니다.
        </p>
      </div>

      <div className="video-recovery-checks">
        {points.map((pt, idx) => (
          <label key={idx}>
            <input
              type="checkbox"
              checked={checkedPoints[idx] === true}
              onChange={e => setCheckedPoints(prev => ({ ...prev, [idx]: e.target.checked }))}
            />
            <span>{pt}</span>
          </label>
        ))}
      </div>

      <div className="video-recovery-footer">
        <select value={reason} onChange={e => setReason(e.target.value)} aria-label="대체 확인 사유 선택">
          {RECOVERY_REASONS.map(r => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="video-recovery-btn"
          disabled={!canConfirm}
          onClick={() => onRecover(reason)}
        >
          <Icon name="check" size={16} /> 대체 학습 확인 완료
        </button>
      </div>
    </div>
  );
}
