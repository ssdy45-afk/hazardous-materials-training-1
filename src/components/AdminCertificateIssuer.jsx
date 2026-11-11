import React, { useState } from "react";
import ReactDOM from "react-dom";
import { Icon } from "./Icon.jsx";
import { CertificateModal } from "./CertificateModal.jsx";

export function AdminCertificateIssuer({ courses, dailyProgram }) {
  const [selectedCourseKey, setSelectedCourseKey] = useState("");
  const [completionConfirmed, setCompletionConfirmed] = useState(false);
  const [modalTarget, setModalTarget] = useState(null);

  const isDailySelected = selectedCourseKey === "DW";
  const selectedCourse = isDailySelected
    ? dailyProgram
    : courses.find(course => course.id === Number(selectedCourseKey));
  const canPrepareCertificate = Boolean(selectedCourse && completionConfirmed);

  const handleCourseChange = event => {
    setSelectedCourseKey(event.target.value);
    setCompletionConfirmed(false);
  };

  const handlePrepareCertificate = () => {
    if (!selectedCourse) {
      window.alert("수료증을 발급할 교육과정을 선택하세요.");
      return;
    }
    if (!completionConfirmed) {
      window.alert("해당 교육생의 과정 이수 사실을 먼저 확인하세요.");
      return;
    }
    setModalTarget({
      course: selectedCourse,
      isDailyWorker: isDailySelected
    });
  };

  return (
    <section
      id="admin-certificate-issuer"
      className="admin-certificate-center"
      aria-labelledby="admin-certificate-title"
    >
      <div className="admin-certificate-head">
        <div>
          <h3 id="admin-certificate-title">관리자 수료증·이수증 발급 센터</h3>
          <p>
            관리자가 교육생의 이수 사실을 확인한 뒤 정규 과정(1~36) 또는 일일 근무자 안전교육 이수증을 작성·출력합니다.
          </p>
        </div>
        <span className="admin-certificate-badge">관리자 전용</span>
      </div>

      <div className="admin-certificate-grid">
        <div className="admin-certificate-field">
          <label htmlFor="admin-certificate-course">발급 과정</label>
          <select
            id="admin-certificate-course"
            value={selectedCourseKey}
            onChange={handleCourseChange}
          >
            <option value="">교육과정을 선택하세요</option>
            {dailyProgram && (
              <option value="DW">[상시] {dailyProgram.title}</option>
            )}
            {courses.map(course => (
              <option key={course.id} value={course.id}>
                교육 {course.id} · {course.title}
              </option>
            ))}
          </select>
        </div>

        <div className="admin-certificate-field">
          <span className="admin-certificate-label">이수 확인</span>
          <label className="admin-certificate-confirm" htmlFor="admin-certificate-confirm">
            <input
              id="admin-certificate-confirm"
              type="checkbox"
              checked={completionConfirmed}
              onChange={event => setCompletionConfirmed(event.target.checked)}
              disabled={!selectedCourse}
            />
            영상 시청·체크리스트·평가 이수 사실을 확인했습니다.
          </label>
        </div>

        <button
          type="button"
          className="admin-certificate-issue-btn"
          disabled={!canPrepareCertificate}
          onClick={handlePrepareCertificate}
        >
          <Icon name="cert" size={17} /> 수료증 작성 및 출력
        </button>
      </div>

      <p className="admin-certificate-note">
        교육생 이름과 소속은 다음 화면에서 입력합니다. 입력정보와 관리번호는 인쇄 화면에서만 사용되며 별도 서버나 파일에 저장되지 않습니다.
      </p>

      {modalTarget &&
        ReactDOM.createPortal(
          <CertificateModal
            course={modalTarget.course}
            isDailyWorker={modalTarget.isDailyWorker}
            scoreLabel="관리자 이수 확인"
            onClose={() => setModalTarget(null)}
          />,
          document.body
        )}
    </section>
  );
}
