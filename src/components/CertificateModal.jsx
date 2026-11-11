import React, { useState, useEffect } from "react";
import { LOGO_SRC } from "../assets/logoDataUrl.js";
import { Icon } from "./Icon.jsx";
import { createCertificateNumber, getKoreaCertificateDate } from "../utils/schedule.js";

export function CertificateModal({
  course,
  scoreLabel,
  initialIssuedOn,
  initialCertNo,
  isDailyWorker = false,
  onClose
}) {
  const [recipientName, setRecipientName] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [workArea, setWorkArea] = useState("");
  const [issuedOn] = useState(() => initialIssuedOn || getKoreaCertificateDate());
  const [certificateNumber] = useState(
    () => initialCertNo || createCertificateNumber(isDailyWorker ? "DW" : course.id)
  );
  const canIssue = recipientName.trim().length > 0 && (!isDailyWorker || affiliation.trim().length > 0);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    if (!recipientName.trim()) {
      window.alert("수료증에 표시할 교육생 이름을 입력하세요.");
      return;
    }
    if (isDailyWorker && !affiliation.trim()) {
      window.alert("일일 근무자 소속 업체명(또는 부서)을 입력하세요.");
      return;
    }
    window.print();
  };

  const courseDisplayLabel = isDailyWorker
    ? `일일 안전교육 · ${course.title}`
    : `교육 ${course.id} · ${course.title}`;

  return (
    <div
      className="cert-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="certificate-title"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cert-card">
        <div className="cert-head">
          <div>
            <strong style={{ display: "block", fontSize: 18 }}>
              {isDailyWorker ? "일일 근무자 안전교육 이수증 발급" : "수료증 발급"}
            </strong>
            <span style={{ display: "block", marginTop: 4, color: "#cbd5e1", fontSize: 12 }}>
              교육생 정보를 입력한 뒤 인쇄하거나 PDF로 저장해 안전교육 담당자에게 제출하세요.
            </span>
          </div>
          <button
            type="button"
            className="admin-action-btn"
            style={{ background: "transparent", color: "white", border: "1px solid #64748b" }}
            onClick={onClose}
            aria-label="수료증 창 닫기"
          >
            <Icon name="x" size={18} /> 닫기
          </button>
        </div>

        <div className="cert-body">
          <div className="cert-form-grid">
            <div className="cert-field">
              <label htmlFor="certificate-name">교육생 이름 *</label>
              <input
                id="certificate-name"
                value={recipientName}
                onChange={event => setRecipientName(event.target.value)}
                placeholder="예: 홍길동"
                maxLength={40}
                autoFocus
              />
            </div>
            <div className="cert-field">
              <label htmlFor="certificate-affiliation">
                {isDailyWorker ? "소속 업체명 (필수) *" : "소속 또는 업체명"}
              </label>
              <input
                id="certificate-affiliation"
                value={affiliation}
                onChange={event => setAffiliation(event.target.value)}
                placeholder={isDailyWorker ? "예: ○○물류 / 단기계약" : "예: 물류운영팀 / 협력사명"}
                maxLength={60}
              />
            </div>
            {isDailyWorker && (
              <div className="cert-field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="certificate-work-area">투입 구역 / 담당 작업 (선택)</label>
                <input
                  id="certificate-work-area"
                  value={workArea}
                  onChange={event => setWorkArea(event.target.value)}
                  placeholder="예: 상하차장 하역 보조 / 일반 포장구역 정리"
                  maxLength={60}
                />
              </div>
            )}
            <div className="cert-field">
              <label>수료 과정</label>
              <div className="cert-fixed-course-box">
                <Icon name="check" size={17} /> {courseDisplayLabel}
              </div>
            </div>
            <div className="cert-field">
              <label>발급일 (유효일자)</label>
              <div
                className="cert-fixed-course-box"
                style={{ background: "#f8fafc", borderColor: "#cbd5e1", color: "#334155" }}
              >
                {issuedOn}
              </div>
            </div>
            <p className="cert-required-note">
              * 입력 내용은 수료증 인쇄 화면에만 표시되며 별도의 개인정보 파일이나 외부 서버로 자동 저장되지 않습니다.
            </p>
          </div>

          <article className="cert-paper" aria-label="위험물 안전교육 수료증 미리보기">
            <img className="cert-paper-logo" src={LOGO_SRC} alt="Thermo Fisher Scientific" />
            <h2 className="cert-paper-title" id="certificate-title">
              {isDailyWorker ? "일일 근무자 위험물 안전교육 이수증" : "위험물 안전교육 수료증"}
            </h2>
            <p className="cert-recipient">{recipientName.trim() || "교육생 성명"}</p>
            {(affiliation.trim() || workArea.trim()) && (
              <p style={{ margin: "-10px 0 20px", color: "#475569", fontSize: 14, fontWeight: 700 }}>
                {[affiliation.trim(), workArea.trim()].filter(Boolean).join(" · ")}
              </p>
            )}
            {isDailyWorker ? (
              <p className="cert-paper-details">
                위 사람은 위험물 저장·물류 사업장 출입 전 <strong>「{course.title}」</strong>의 필수 안전수칙·비상대피 영상·안전서약 및 이해도 평가를 모두 충족하였으므로 이 이수증을 발급합니다.
              </p>
            ) : (
              <p className="cert-paper-details">
                위 사람은 위험물 취급자 안전교육 <strong>교육 {course.id} 「{course.title}」</strong> 과정을 이수하고
                <br />
                과정평가 기준을 충족하였으므로 이 수료증을 발급합니다.
              </p>
            )}
            <div className="cert-paper-meta">
              <span>{isDailyWorker ? "구분: 일일 출입 안전교육" : `과정: 교육 ${course.id}`}</span>
              <span>평가: {scoreLabel}</span>
              <span>발급일: {issuedOn}</span>
            </div>
            <div className="cert-seal-area">
              <div style={{ textAlign: "left", color: "#475569", fontSize: 12, lineHeight: 1.6 }}>
                관리번호
                <br />
                <strong style={{ color: "#0f172a" }}>{certificateNumber}</strong>
              </div>
              <div style={{ textAlign: "right", color: "#0f172a", fontSize: 13, lineHeight: 1.7 }}>
                위험물 옥내저장소 안전관리 포털
                <br />
                <strong style={{ fontSize: 16 }}>위험물 안전교육 담당</strong>
              </div>
            </div>
            <p className="cert-disclaimer">
              이 수료증의 성명·소속은 인쇄 시점에만 출력되며 브라우저나 외부 서버에 개인정보로 저장되지 않습니다. 발급 후 안전교육 담당자에게 제출하여 보관하세요.
            </p>
          </article>
        </div>

        <div className="cert-actions">
          <button
            type="button"
            className="admin-action-btn"
            style={{ background: "#e2e8f0" }}
            onClick={onClose}
          >
            취소
          </button>
          <button
            type="button"
            className="admin-action-btn"
            style={{
              background: canIssue ? "var(--tf-red)" : "#cbd5e1",
              color: canIssue ? "white" : "#64748b",
              padding: "11px 22px"
            }}
            onClick={handlePrint}
            disabled={!canIssue}
          >
            <Icon name="print" size={17} /> 인쇄 / PDF로 저장
          </button>
        </div>
      </div>
    </div>
  );
}
