/* ============================================================
 * 하오팅 중국어 관리자 시스템 - app.js
 *  - 순수 Vanilla JS (모듈 X, 단일 파일)
 *  - 학생 데이터: Firebase Firestore (window.HaotingDB 어댑터 사용)
 *  - 로그인: Firebase Authentication (이메일·비밀번호, 세션은 Firebase 가 유지)
 *  - 화면 전환: 메인 영역(#main-view) DOM 교체 방식의 SPA
 * ============================================================ */
(function () {
  "use strict";
  void 0;

  /* ==========================================================
   * 1. 상수 / 상태
   * ========================================================== */
  // 이전 버전(로컬 저장 전용) 의 학생 데이터 키 — Firestore 가 비어 있을 때
  // 한 번 마이그레이션해 올리는 용도로만 참조합니다.
  const LEGACY_STUDENTS_KEY = "haoting:students:v1";
  // 하오팅 중국어의 두 분 강사 (단일 출처). 학생 폼 select 옵션과 동기화됩니다.
  const INSTRUCTORS = ["박환희", "김정화"];

  /** 수업 요일 칩 순서 및 저장 시 요일 배열 정렬에 사용 (월 시작). 유동 단독 선택은 따로 처리합니다. */
  const SCHEDULE_DAY_DISPLAY_ORDER = ["월", "화", "수", "목", "금", "토", "일"];
  /** 커리큘럼 select 옵션 값 (index.html 의 option value 와 동기화). */
  const CURRICULUM_OPTIONS = [
    "유아",
    "초1,2",
    "초3,4",
    "초5,6",
    "기초 중국어",
    "회화 입문",
    "회화 초급",
    "회화 중급",
    "회화 고급",
    "HSK 3급",
    "HSK 4급",
    "HSK 5급",
    "HSK 6급",
  ];
  const STUDENT_SORT_OPTIONS = [
    { value: "default", label: "기본순" },
    { value: "name-asc", label: "이름 가나다순" },
    { value: "name-desc", label: "이름 역순" },
    { value: "session-price-desc", label: "수업 1회당 비용 높은순" },
    { value: "session-price-asc", label: "수업 1회당 비용 낮은순" },
  ];
  const COUNSELING_SORT_OPTIONS = [
    { value: "default", label: "상담일 최신순" },
    { value: "name-asc", label: "이름 가나다순" },
    { value: "name-desc", label: "이름 역순" },
  ];
  const COUNSELING_CLASS_FORMAT_OPTIONS = ["1:1", "소규모", "온라인", "방문"];
  const SCHEDULE_FLEXIBLE_DAY = "유동";
  const SESSION_NOTIFICATION_TEMPLATE = `[이름]님, 안녕하세요!
예정된 수업 안내드립니다.

[수업 안내 - 총 [총 회차]회차 중 [당 수업 회차]회]
일정: [수업 일정]

이번 주도 의미 있는 시간이 되도록 정성껏 준비하겠습니다. 곧 뵙겠습니다! 😊
수업 일정에 변경이 필요하신 경우, 언제든지 편하게 연락주세요! 😊`;

  /** Firebase User 를 UI·상태에서 쓰는 형태로 변환합니다. */
  function mapFirebaseUser(fbUser) {
    if (!fbUser) return null;
    const email = String(fbUser.email || "");
    const displayName = (fbUser.displayName && String(fbUser.displayName).trim()) || email.split("@")[0] || "선생님";
    return {
      uid: fbUser.uid,
      email,
      displayName,
    };
  }

  function firebaseAuthErrorMessage(err) {
    const code = err && err.code;
    const map = {
      "auth/invalid-email": "이메일 형식이 올바르지 않습니다.",
      "auth/user-disabled": "비활성화된 계정입니다. 관리자에게 문의해 주세요.",
      "auth/user-not-found": "등록되지 않은 이메일입니다.",
      "auth/wrong-password": "비밀번호가 올바르지 않습니다.",
      "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
      "auth/too-many-requests": "시도 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
      "auth/network-request-failed": "네트워크 오류입니다. 연결을 확인해 주세요.",
    };
    if (code && map[code]) return map[code];
    return err && err.message ? String(err.message) : "로그인에 실패했습니다.";
  }

  /** 수강생 상담 기록지 양식 — Firestore `counselingRecords` 필드와 동일 키 */
  function emptyCounselingDraft() {
    return {
      id: null,
      studentId: "",
      date: "",
      counselorName: "",
      assignedInstructor: "",
      recordGender: "",
      recordName: "",
      recordContact: "",
      recordRegion: "",
      classFormat: "",
      didRegister: false,
      chBanner: false,
      chInternet: false,
      chReferral: false,
      chReferralName: "",
      chOther: false,
      chOtherDetail: "",
      learningExperience: "",
      enrollmentPurpose: "",
      intConversation: false,
      intCertification: false,
      intEmployment: false,
      intTravel: false,
      intRemind: false,
      intMaintain: false,
      intOther: false,
      intOtherDetail: "",
      goalWithPeriod: "",
      availableTimes: "",
      specialNotes: "",
    };
  }

  const state = {
    route: "students", // "counseling" | "students" | "calendar" | "sales" | "records"
    students: [],
    isStudentsLoading: true, // Firestore 첫 스냅샷 도착 전까지 true
    counselingRecords: [],
    isCounselingLoading: true,
    /** 상담기록 목록 필터 */
    counselingStatusFilter: "all", // "all" | "registered" | "unregistered"
    counselingKeyword: "",
    counselingSort: "default",
    counselingMonthFilter: "", // "" | "YYYY-MM"
    /** 상단 작성/수정 폼 (수강생 상담 기록지 필드) */
    counselingDraft: emptyCounselingDraft(),
    studentTabs: [],
    isStudentTabsLoading: true,
    selectedStudentTabId: "all",
    filter: "active", // "all" | "active"
    keyword: "",
    courseTrackFilter: "all", // "all" | "basic" | "conversation" | "certification"
    instructorFilter: "all", // "all" | instructor name
    studentGenderFilter: "all", // "all" | "male" | "female"
    counselingGenderFilter: "all", // "all" | "male" | "female"
    studentSort: "default",
    studentDashboardFilter: null, // null | "today-class" | "renewal-due"
    sessionNotifySelectionByStudent: {}, // 학생별 안내 문자에 포함할 전체 회차 번호
    editingId: null, // 모달이 수정 모드일 때의 학생 id
    pendingDeleteId: null, // 확인 모달에서 삭제 대상
    salesFilter: "all", // 매출 화면 필터: "all" | "active"
    salesChartMode: "revenue", // 매출 추이 차트 표시 기준: "revenue" | "count" (신규 등록 학생 수)
    currentUser: null, // 로그인 한 선생님 정보 (없으면 비로그인)
    expandedRowIds: new Set(), // 회차 관리가 펼쳐진 학생 행 id 들
    selectedPaymentGroupByStudent: {}, // 학생별 현재 선택된 결제 묶음 id
    expandedSessionPanelByStudent: {}, // 학생별 현재 펼쳐진 회차 번호
    editingRenewalEntryByStudent: {}, // 학생별 현재 수정 중인 재등록 기록 id
    detailStudentId: null, // 읽기 전용 상세 모달에 표시 중인 학생 id
    detailCounselingId: null, // 읽기 전용 상담 상세 모달에 표시 중인 상담 기록 id
    calendarSyncFailures: [], // 구글 캘린더 → 사이트 반영에 실패한 일정 목록 { summary, sessionDate, startTime, endTime, reason }
    calendarSyncFailuresExpanded: false, // 캘린더 반영 실패 경고 배너의 상세 목록 펼침 여부
    calendarMonthCursor: "", // 수업 일정 캘린더에서 보고 있는 달 ("" 이면 이번 달), "YYYY-MM"
    calendarSelectedDate: null, // 캘린더에서 선택되어 상세 목록이 열려 있는 날짜 ("YYYY-MM-DD")
    calendarInstructorFilter: "all", // 수업 일정 캘린더 강사 필터: "all" | 강사명
    calendarAddSessionDraft: null, // 캘린더 탭 "새 일정 등록" 모달 입력값 (열려있지 않으면 null) { studentId, sessionNumber, sessionDate, startTime, endTime }
    pendingCounselingLinkId: null, // 상담 상세에서 학생 등록으로 넘어온 경우 연결할 상담 기록 id
    refundStudentId: null, // 환불 내역서 모달에 표시 중인 학생 id
    refundDraft: null, // 환불 내역서 작성 중인 임시 draft
    /** 숙제 기록 (구글 스프레드시트가 원본, /api/homework-records 를 통해 fetch) */
    homeworkRecords: [],
    homeworkRecordsLoading: false,
    homeworkRecordsLoadedOnce: false,
    homeworkRecordsError: null,
    homeworkStudentFilter: "all", // "all" | studentName
    dailyStudentFilter: "all", // 날짜별 진도(숙제+학습 한눈에 보기) 표의 학생 필터: "all" | studentName
    homeworkClassTypeFilter: "all", // "all" | "일반 회화반" | "자격증반"
    homeworkKeyword: "",
    homeworkDraft: emptyHomeworkDraft(),
    homeworkRecordsSkipped: false, // true면 서버에 구글 시트 연동이 아직 설정되지 않은 상태
    /** 학습 기록 (구글 스프레드시트가 원본, /api/study-records 를 통해 fetch) */
    studyRecords: [],
    studyRecordsLoading: false,
    studyRecordsLoadedOnce: false,
    studyRecordsError: null,
    studyStudentFilter: "all", // "all" | studentName
    studyClassTypeFilter: "all", // "all" | "일반 회화반" | "자격증반"
    studyKeyword: "",
    studyDraft: emptyStudyDraft(),
    studyRecordsSkipped: false, // true면 서버에 구글 시트 연동이 아직 설정되지 않은 상태
    recordsModalStudentId: null, // 숙제/학습 기록 화면에서 학생 이름을 눌러 연 학생별 기록 모달의 대상 학생 id
    recordsModalHomeworkDraft: emptyHomeworkDraft(),
    recordsModalStudyDraft: emptyStudyDraft(),
  };

  // Firestore 구독 해제 함수. 여러 번 구독되지 않도록 한 곳에서 보관합니다.
  let unsubscribeStudents = null;
  let unsubscribeStudentTabs = null;
  let unsubscribeCounselingRecords = null;
  let unsubscribeAuth = null;
  let authListenerWired = false;
  /** 로그인 세션당 한 번만 캘린더 → 사이트 역방향 동기화를 시도하기 위한 플래그 */
  let calendarPullRequested = false;
  /** 학생 폼 저장 중 중복 제출 방지 */
  let studentFormSubmitting = false;
  let counselingFormSubmitting = false;
  let refundPdfLibraryPromise = null;
  let studentSearchComposing = false;
  let counselingSearchComposing = false;
  let studyFormSubmitting = false;
  let studySearchComposing = false;
  let homeworkFormSubmitting = false;
  let homeworkSearchComposing = false;

  function emptyHomeworkDraft() {
    return {
      id: "",
      studentId: "",
      studentName: "",
      classDate: "",
      registeredSessions: "",
      classType: "",
      content: "",
      homeworkText: "",
      submitted: "미제출",
      checked: "미확인",
      feedback: "",
      recheck: "",
      nextCheckDate: "",
      memo: "",
    };
  }

  function emptyStudyDraft() {
    return {
      id: "",
      studentId: "",
      studentName: "",
      classDate: "",
      registeredSessions: "",
      classType: "",
      attendance: "",
      topic: "",
      goal: "",
      content: "",
      comprehension: "",
      participation: "",
      strengths: "",
      improvement: "",
      nextPlan: "",
      teacherMemo: "",
    };
  }

  /* ==========================================================
   * 2. 더미 데이터
   * ========================================================== */
  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

  const DUMMY_STUDENTS = [
    {
      id: "stu-0001",
      name: "김민서",
      assignedInstructor: "박환희",
      registeredSessions: 20,
      registrationDate: "2026-02-10",
      lastClassDate: "2026-05-06",
      birthDate: "2012-03-15",
      notes: "비즈니스 회화 중심 수업 희망. 주 2회 화/목 19:00.",
      location: "강남 본원 302호",
      durationMinutes: 60,
      tuitionFee: 720000,
      receivedAmountTotal: 1100000,
      contact: "010-1234-5678",
      inflowChannel: "인스타그램 광고",
      region: "서울 강남구",
      curriculum: "新실용중국어회화 중급 2",
      leaveReason: "",
      isActive: true,
      progress: "Lesson 8 / 12 진행 중. 발음 교정 단계.",
      homework: "Lesson 8 단어 50개 암기, 본문 낭독 녹음 제출",
      scheduleDays: ["화", "목"],
      scheduleDayTimes: { "화": "19:00", "목": "19:00" },
      renewalHistory: [
        {
          id: "renewal-001",
          renewalDate: "2026-04-28",
          addedSessions: 10,
          receivedAmount: 380000,
          note: "주 2회 유지로 재등록",
        },
      ],
    },
    {
      id: "stu-0002",
      name: "박지훈",
      assignedInstructor: "김정화",
      registeredSessions: 12,
      registrationDate: "2026-03-22",
      lastClassDate: "2026-05-08",
      birthDate: "2010-09-02",
      notes: "HSK 4급 단기 합격 목표. 어휘 보강 필요.",
      location: "온라인 (Zoom)",
      durationMinutes: 50,
      tuitionFee: 480000,
      receivedAmountTotal: 480000,
      contact: "010-2222-3344",
      inflowChannel: "지인 추천",
      region: "경기 성남시",
      curriculum: "HSK 4급 종합반",
      leaveReason: "",
      isActive: true,
      progress: "독해 정답률 72%, 듣기 64%. 모의고사 2회 완료.",
      homework: "기출 듣기 PART 2 풀이, 빈출 어휘 100개 정리",
      scheduleDays: ["월", "수", "토"],
      scheduleDayTimes: { "월": "18:30", "수": "18:30", "토": "10:00" },
    },
    {
      id: "stu-0003",
      name: "정수아",
      assignedInstructor: "박환희",
      registeredSessions: 10,
      registrationDate: "2025-11-05",
      lastClassDate: "2026-02-14",
      birthDate: "2014-11-30",
      notes: "학업 일정으로 휴원. 9월 복귀 예정.",
      location: "강남 본원 201호",
      durationMinutes: 45,
      tuitionFee: 350000,
      receivedAmountTotal: 350000,
      contact: "010-9876-5432",
      inflowChannel: "네이버 검색",
      region: "서울 서초구",
      curriculum: "어린이 중국어 STEP 3",
      leaveReason: "학업 일정으로 인한 일시 중단",
      isActive: false,
      progress: "Step 3 의 Unit 4 까지 완료.",
      homework: "방학 중 워크북 Unit 1~3 복습",
      scheduleDays: [],
    },
  ];

  /* ==========================================================
   * 3. 데이터 레이어 (Firebase 어댑터)
   *    - 학생 데이터: Firestore "students" (window.HaotingDB)
   *    - 로그인: Firebase Authentication (window.HaotingDB.signInWithEmailPassword 등)
   *    - app.js 는 Firebase SDK 를 직접 import 하지 않고 window.HaotingDB 만 호출합니다.
   * ========================================================== */

  /** Firestore 에 저장되는 요일→시간 맵 (키: "월"~"일", 값: "HH:MM") */
  function normalizeScheduleDayTimesMap(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    SCHEDULE_DAY_DISPLAY_ORDER.forEach((d) => {
      const v = raw[d];
      if (v != null && String(v).trim()) out[d] = String(v).trim();
    });
    return out;
  }

  function sanitizeNonNegativeAmount(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
  }

  function normalizeRenewalHistory(entries) {
    if (!Array.isArray(entries)) return [];
    return entries
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        const addedSessions = Number(item.addedSessions);
        if (!Number.isFinite(addedSessions) || addedSessions <= 0) return null;
        return {
          id: String(item.id || `renewal-${idx + 1}`),
          renewalDate: String(item.renewalDate || "").trim(),
          addedSessions: Math.round(addedSessions),
          receivedAmount: sanitizeNonNegativeAmount(item.receivedAmount, 0),
          note: String(item.note || "").trim(),
        };
      })
      .filter(Boolean)
      .sort((a, b) => String(b.renewalDate || "").localeCompare(String(a.renewalDate || "")));
  }

  function normalizeStringArray(values) {
    if (!Array.isArray(values)) return [];
    return Array.from(
      new Set(
        values
          .map((item) => String(item || "").trim())
          .filter(Boolean)
      )
    );
  }

  function normalizeStudentTab(tab) {
    if (!tab || typeof tab !== "object") return null;
    const name = String(tab.name || "").trim();
    if (!name) return null;
    const sortOrder = Number.isFinite(Number(tab.sortOrder)) ? Number(tab.sortOrder) : Date.now();
    return {
      id: String(tab.id || "").trim(),
      name,
      sortOrder,
    };
  }

  function normalizeRefundDraft(raw) {
    if (!raw || typeof raw !== "object") return null;
    const toAmount = (value) => {
      const n = Number(value);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };
    return {
      paymentGroupId: String(raw.paymentGroupId || "").trim(),
      lessonDescription: String(raw.lessonDescription || "").trim(),
      regularPrice: toAmount(raw.regularPrice),
      eventPrice: toAmount(raw.eventPrice),
      perSessionPrice: toAmount(raw.perSessionPrice),
      refundAmount: toAmount(raw.refundAmount),
      cardCancelAmount: toAmount(raw.cardCancelAmount),
      repaymentAmount: toAmount(raw.repaymentAmount),
      bankName: String(raw.bankName || "").trim(),
      accountNumber: String(raw.accountNumber || "").trim(),
      accountHolder: String(raw.accountHolder || "").trim(),
      issueDate: String(raw.issueDate || "").trim(),
      signerName: String(raw.signerName || "").trim(),
    };
  }

  // 신규/이전 버전 호환을 위해 누락된 필드를 안전한 기본값으로 채워 줍니다.
  function normalizeSessionRecords(records) {
    if (!Array.isArray(records)) return [];
    const map = new Map();
    records.forEach((item) => {
      if (!item || typeof item !== "object") return;
      const sessionNumber = Number(item.sessionNumber);
      if (!Number.isInteger(sessionNumber) || sessionNumber <= 0) return;
      const legacyCompletedAt = String(item.completedAt || "").trim();
      const sessionDate = String(item.sessionDate || legacyCompletedAt || item.scheduledDate || "").trim();
      const startTime = String(item.startTime || "").trim();
      const endTime = String(item.endTime || "").trim();
      const isCompleted = item.isCompleted != null ? !!item.isCompleted : !!legacyCompletedAt;
      const calendarEventId = String(item.calendarEventId || "").trim();
      const isCancelled = !!item.isCancelled;
      const makeupDate = String(item.makeupDate || "").trim();
      if (
        !sessionDate &&
        !startTime &&
        !endTime &&
        !isCompleted &&
        !calendarEventId &&
        !isCancelled &&
        !makeupDate
      )
        return;
      map.set(sessionNumber, {
        sessionNumber,
        sessionDate,
        startTime,
        endTime,
        isCompleted,
        calendarEventId,
        isCancelled,
        makeupDate,
      });
    });
    return Array.from(map.values()).sort((a, b) => a.sessionNumber - b.sessionNumber);
  }

  function normalizeGender(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (raw === "male" || raw === "m" || raw === "남" || raw === "남자") return "male";
    if (raw === "female" || raw === "f" || raw === "여" || raw === "여자") return "female";
    return "";
  }

  function formatGenderLabel(value) {
    if (value === "male") return "남";
    if (value === "female") return "여";
    return "-";
  }

  function setGenderOnForm(form, gender) {
    if (!form) return;
    const value = normalizeGender(gender);
    form.querySelectorAll('input[name="gender"]').forEach((radio) => {
      radio.checked = value ? radio.value === value : false;
    });
  }

  function readGenderFromForm(form) {
    if (!form) return "";
    const checked = form.querySelector('input[name="gender"]:checked');
    return checked ? normalizeGender(checked.value) : "";
  }

  function normalizeStudent(s) {
    if (!s || typeof s !== "object") return s;
    const tuitionFee = sanitizeNonNegativeAmount(s.tuitionFee, 0);
    const receivedAmountTotal = sanitizeNonNegativeAmount(s.receivedAmountTotal, tuitionFee);
    return Object.assign({}, s, {
      birthDate: String(s.birthDate || "").trim(),
      gender: normalizeGender(s.gender),
      tuitionFee,
      receivedAmountTotal,
      scheduleDays: Array.isArray(s.scheduleDays) ? s.scheduleDays : [],
      scheduleDayTimes: normalizeScheduleDayTimesMap(s.scheduleDayTimes),
      scheduleMemo: String(s.scheduleMemo || "").trim(),
      studentTabIds: normalizeStringArray(s.studentTabIds),
      sessionRecords: normalizeSessionRecords(s.sessionRecords),
      renewalHistory: normalizeRenewalHistory(s.renewalHistory),
      refundDraft: normalizeRefundDraft(s.refundDraft),
    });
  }

  function formatScheduleDaysWithTimes(days, times) {
    if (!Array.isArray(days) || days.length === 0) return "-";
    const t = times && typeof times === "object" && !Array.isArray(times) ? times : {};
    return days
      .map((d) => {
        const dayStr = String(d);
        const timeStr = t[dayStr] ? String(t[dayStr]).trim() : "";
        return timeStr ? `${dayStr} ${timeStr}` : dayStr;
      })
      .join(" · ");
  }

  function getStudentSessionCount(student) {
    return normalizeSessionRecords(student && student.sessionRecords).filter((item) => item.isCompleted).length;
  }

  function getStudentRenewalCount(student) {
    return normalizeRenewalHistory(student && student.renewalHistory).length;
  }

  function getStudentReceivedAmountTotal(student) {
    if (!student) return 0;
    const receivedAmountTotal = sanitizeNonNegativeAmount(student.receivedAmountTotal, -1);
    if (receivedAmountTotal >= 0) return receivedAmountTotal;
    return sanitizeNonNegativeAmount(student.tuitionFee, 0);
  }

  function getStudentUnitPrice(student) {
    const sessions = Math.max(0, Number(student && student.registeredSessions) || 0);
    if (sessions <= 0) return 0;
    return Math.round(getStudentReceivedAmountTotal(student) / sessions);
  }

  function getInitialPaymentAmount(student) {
    const totalReceivedAmount = getStudentReceivedAmountTotal(student);
    const renewalReceivedAmount = normalizeRenewalHistory(student && student.renewalHistory).reduce(
      (sum, entry) => sum + sanitizeNonNegativeAmount(entry.receivedAmount, 0),
      0
    );
    const derivedInitialAmount = totalReceivedAmount - renewalReceivedAmount;
    if (derivedInitialAmount > 0) return derivedInitialAmount;
    return sanitizeNonNegativeAmount(student && student.tuitionFee, totalReceivedAmount);
  }

  function formatRenewalHistoryForDisplay(entries) {
    const list = normalizeRenewalHistory(entries);
    if (list.length === 0) return "-";
    return list
      .map((item) => {
        const dateText = item.renewalDate ? formatDate(item.renewalDate) : "날짜 미입력";
        const amountText = item.receivedAmount > 0 ? ` / ${formatCurrency(item.receivedAmount)}` : "";
        const noteText = item.note ? ` · ${item.note}` : "";
        return `${dateText} / ${formatNumber(item.addedSessions)}회 추가${amountText}${noteText}`;
      })
      .join("\n");
  }

  function getStudentPaymentGroups(student) {
    const normalized = normalizeStudent(student);
    const sessionSlots = getStudentSessionSlots(normalized);
    const totalSessions = sessionSlots.length;
    const renewalsAsc = [...normalized.renewalHistory].sort((a, b) =>
      String(a.renewalDate || "").localeCompare(String(b.renewalDate || ""))
    );
    const renewalTotal = renewalsAsc.reduce(
      (sum, entry) => sum + Math.max(0, Number(entry.addedSessions) || 0),
      0
    );
    const baseSessions = Math.max(0, totalSessions - renewalTotal);
    const groupsSource = [];

    if (baseSessions > 0 || renewalsAsc.length === 0) {
      groupsSource.push({
        id: "initial",
        kind: "initial",
        paymentDate: String(normalized.registrationDate || "").trim(),
        totalSessions: baseSessions,
        receivedAmount: getInitialPaymentAmount(normalized),
      });
    }

    renewalsAsc.forEach((entry) => {
      groupsSource.push({
        id: String(entry.id || generateId()),
        kind: "renewal",
        paymentDate: String(entry.renewalDate || "").trim(),
        totalSessions: Math.max(0, Number(entry.addedSessions) || 0),
        receivedAmount: sanitizeNonNegativeAmount(entry.receivedAmount, 0),
      });
    });

    let cursor = 1;
    return groupsSource
      .filter((group) => group.totalSessions > 0)
      .map((group, idx) => {
        const startSessionNumber = cursor;
        const endSessionNumber = cursor + group.totalSessions - 1;
        const slots = sessionSlots.slice(startSessionNumber - 1, endSessionNumber).map((slot, slotIdx) =>
          Object.assign({}, slot, {
            localSessionNumber: slotIdx + 1,
            paymentGroupId: group.id,
            paymentGroupOrder: idx + 1,
            totalSessionsInGroup: group.totalSessions,
          })
        );
        cursor = endSessionNumber + 1;
        return Object.assign({}, group, {
          order: idx + 1,
          startSessionNumber,
          endSessionNumber,
          slots,
          completedCount: slots.filter((slot) => slot.isCompleted).length,
        });
      });
  }

  function getStudentPaymentGroupById(student, groupId) {
    const groups = getStudentPaymentGroups(student);
    if (groups.length === 0) return null;
    return groups.find((group) => group.id === groupId) || groups[0] || null;
  }

  function getSelectedPaymentGroupId(student, groups) {
    const list = Array.isArray(groups) ? groups : getStudentPaymentGroups(student);
    if (list.length === 0) return "";
    const selectedId = state.selectedPaymentGroupByStudent[student.id];
    if (list.some((group) => group.id === selectedId)) return selectedId;
    // groups are ordered oldest → newest (initial payment, then renewals by date), so with
    // no explicit selection yet, default to the most recent one.
    return list[list.length - 1].id;
  }

  function selectStudentPaymentGroup(studentId, groupId) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;
    const groups = getStudentPaymentGroups(student);
    const target = groups.find((group) => group.id === groupId);
    if (!target) return;
    state.selectedPaymentGroupByStudent[studentId] = target.id;
    const activeSessionNumber = state.expandedSessionPanelByStudent[studentId];
    const hasActiveInGroup = target.slots.some((slot) => slot.sessionNumber === activeSessionNumber);
    if (!hasActiveInGroup) {
      delete state.expandedSessionPanelByStudent[studentId];
    }
    const groupSessionNumbers = new Set(target.slots.map((slot) => slot.sessionNumber));
    const selection = getSessionNotifySelection(studentId).filter((n) => groupSessionNumbers.has(n));
    if (selection.length > 0) {
      state.sessionNotifySelectionByStudent[studentId] = selection;
    } else {
      delete state.sessionNotifySelectionByStudent[studentId];
    }
    render();
  }

  function getStudentTabCount(tabId) {
    if (tabId === "all") return state.students.length;
    return state.students.filter((student) => normalizeStringArray(student.studentTabIds).includes(tabId)).length;
  }

  function getStudentTabNames(student) {
    const ids = normalizeStringArray(student && student.studentTabIds);
    if (ids.length === 0) return [];
    const tabMap = new Map(
      (state.studentTabs || [])
        .map(normalizeStudentTab)
        .filter(Boolean)
        .map((tab) => [tab.id, tab.name])
    );
    return ids.map((id) => tabMap.get(id)).filter(Boolean);
  }

  function buildSessionRangeLabel(numbers) {
    const list = Array.from(
      new Set(
        (Array.isArray(numbers) ? numbers : [])
          .map((value) => Number(value))
          .filter((value) => Number.isInteger(value) && value > 0)
      )
    ).sort((a, b) => a - b);
    if (list.length === 0) return "-";
    if (list.length === 1) return `${formatNumber(list[0])}회차`;
    return list.map((value) => `${formatNumber(value)}회차`).join("/");
  }

  function buildRefundLessonEntries(student, paymentGroupId) {
    const group = getStudentPaymentGroupById(student, paymentGroupId);
    if (!group) return [];
    const completedSlots = group.slots.filter((slot) => slot.isCompleted && slot.sessionDate);
    if (completedSlots.length === 0) return [];

    const entries = [];
    let current = null;
    completedSlots.forEach((slot) => {
      if (current && current.sessionDate === slot.sessionDate) {
        current.localSessionNumbers.push(slot.localSessionNumber);
        return;
      }
      if (current) entries.push(current);
      current = {
        sessionDate: slot.sessionDate,
        localSessionNumbers: [slot.localSessionNumber],
      };
    });
    if (current) entries.push(current);
    return entries.map((entry) => ({
      label: buildSessionRangeLabel(entry.localSessionNumbers),
      sessionDate: entry.sessionDate,
    }));
  }

  function normalizeContactDigits(raw) {
    return String(raw || "").replace(/\D/g, "");
  }

  function findStudentByContact(contact) {
    const digits = normalizeContactDigits(contact);
    if (!digits) return null;
    return (
      state.students.find((student) => normalizeContactDigits(student.contact) === digits) || null
    );
  }

  function getLatestCompletedSessionDate(records) {
    const list = normalizeSessionRecords(records);
    if (list.length === 0) return "";
    return list
      .filter((item) => item.isCompleted)
      .map((item) => item.sessionDate)
      .filter(Boolean)
      .sort()
      .at(-1) || "";
  }

  function getWeekdayLabelFromISO(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "";
    const d = new Date(trimmed);
    if (Number.isNaN(d.getTime())) return "";
    return WEEKDAYS[d.getDay()];
  }

  function normalizeTimeInputValue(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "";
    const parts = trimmed.split(":");
    if (parts.length < 2) return trimmed;
    const hh = Number(parts[0]);
    const mm = Number(parts[1]);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return trimmed;
    const safeHh = Math.min(23, Math.max(0, Math.trunc(hh)));
    const safeMm = Math.min(59, Math.max(0, Math.trunc(mm)));
    return `${String(safeHh).padStart(2, "0")}:${String(safeMm).padStart(2, "0")}`;
  }

  function normalizeDateInputValue(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "";
    const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!match) return trimmed;
    const month = String(Number(match[2])).padStart(2, "0");
    const day = String(Number(match[3])).padStart(2, "0");
    return `${match[1]}-${month}-${day}`;
  }

  function wireTemporalInputAutoFormat(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('input[type="date"], input[type="time"]').forEach((input) => {
      if (input.dataset.temporalAutoFormat === "true") return;
      input.dataset.temporalAutoFormat = "true";
      input.addEventListener("blur", () => {
        const normalized =
          input.type === "date"
            ? normalizeDateInputValue(input.value)
            : normalizeTimeInputValue(input.value);
        if (normalized && normalized !== input.value) {
          input.value = normalized;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    });
  }

  function formatTimeForMessage(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "";
    const [hhRaw, mmRaw] = trimmed.split(":");
    const hh = Number(hhRaw);
    const mm = Number(mmRaw || 0);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return trimmed;
    const meridiem = hh < 12 ? "오전" : "오후";
    const hour12 = hh % 12 === 0 ? 12 : hh % 12;
    if (mm === 0) return `${meridiem} ${hour12}시`;
    return `${meridiem} ${hour12}시 ${mm}분`;
  }

  function formatScheduledDateForMessage(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "";
    const d = new Date(trimmed);
    if (Number.isNaN(d.getTime())) return trimmed;
    const weekday = WEEKDAYS[d.getDay()];
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekday})`;
  }

  function buildScheduledTimeRangeText(startTime, endTime) {
    const start = formatTimeForMessage(startTime);
    const end = formatTimeForMessage(endTime);
    if (start && end) return `${start} ~ ${end}`;
    return start || end || "";
  }

  function getSessionNotifySelection(studentId) {
    const list = state.sessionNotifySelectionByStudent[studentId];
    return Array.isArray(list) ? list.filter((n) => Number.isInteger(n) && n > 0) : [];
  }

  function getSessionSlotsForNotification(student, slots) {
    const slotList = (Array.isArray(slots) ? slots : slots ? [slots] : []).filter(Boolean);
    if (slotList.length === 0) return [];
    return slotList
      .filter((slot) => {
        if (slot.isCancelled) return false;
        const dateLabel = formatScheduledDateForMessage(slot.sessionDate);
        const timeLabel = buildScheduledTimeRangeText(slot.startTime, slot.endTime);
        return !!dateLabel && !!timeLabel;
      })
      .sort((a, b) => a.sessionNumber - b.sessionNumber);
  }

  function buildSessionNotificationMessage(student, slots) {
    if (!student) return "";
    const readySlots = getSessionSlotsForNotification(student, slots);
    if (readySlots.length === 0) return "";
    const rawName = String(student.name || "").trim();
    const studentName = rawName.length > 1 ? rawName.slice(1) : rawName;
    if (!studentName) return "";
    const first = readySlots[0];
    const totalSessions =
      Math.max(0, Number(first.totalSessionsInGroup) || 0) ||
      Math.max(0, Number(student.registeredSessions) || 0);
    const sessionNumbers = readySlots.map(
      (slot) => slot.localSessionNumber || slot.sessionNumber
    );
    const sessionLabel =
      sessionNumbers.length === 1
        ? String(sessionNumbers[0])
        : sessionNumbers.map((value) => formatNumber(value)).join("/");
    const scheduleText = readySlots
      .map((slot) => {
        const dateLabel = formatScheduledDateForMessage(slot.sessionDate);
        const timeLabel = buildScheduledTimeRangeText(slot.startTime, slot.endTime);
        return `${dateLabel} ${timeLabel}`.trim();
      })
      .join("\n");
    return SESSION_NOTIFICATION_TEMPLATE.replace("[이름]", studentName)
      .replace("[총 회차]", String(totalSessions))
      .replace("[당 수업 회차]", sessionLabel)
      .replace("[수업 일정]", scheduleText);
  }

  function getStudentSessionSlots(student) {
    const normalized = normalizeStudent(student);
    const map = new Map(
      normalized.sessionRecords.map((item) => [item.sessionNumber, item])
    );
    const registered = Math.max(0, Number(normalized.registeredSessions) || 0);
    const maxCompleted =
      normalized.sessionRecords.length > 0
        ? Math.max(...normalized.sessionRecords.map((item) => item.sessionNumber))
        : 0;
    const total = Math.max(registered, maxCompleted);
    return Array.from({ length: total }, (_, idx) => {
      const sessionNumber = idx + 1;
      const record = map.get(sessionNumber) || {};
      return {
        sessionNumber,
        sessionDate: record.sessionDate || "",
        startTime: record.startTime || "",
        endTime: record.endTime || "",
        isCompleted: !!record.isCompleted,
        isCancelled: !!record.isCancelled,
        makeupDate: record.makeupDate || "",
        calendarEventId: record.calendarEventId || "",
      };
    });
  }

  async function saveStudentSessionRecord(studentId, sessionNumber, patch) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      render();
      return;
    }

    const next = normalizeSessionRecords(student.sessionRecords);
    const nextMap = new Map(next.map((item) => [item.sessionNumber, Object.assign({}, item)]));
    const prev = nextMap.get(sessionNumber) || {
      sessionNumber,
      sessionDate: "",
      startTime: "",
      endTime: "",
      isCompleted: false,
      calendarEventId: "",
      isCancelled: false,
      makeupDate: "",
    };
    // Captured before the possible delete-if-empty branch below, since a fully
    // cleared record loses its calendarEventId and we still need it to delete
    // the corresponding Google Calendar event.
    const previousCalendarEventId = prev.calendarEventId || "";
    const merged = Object.assign({}, prev, patch || {}, { sessionNumber });
    if (
      !merged.sessionDate &&
      !merged.startTime &&
      !merged.endTime &&
      !merged.isCompleted &&
      !merged.isCancelled &&
      !merged.makeupDate
    ) {
      nextMap.delete(sessionNumber);
    } else {
      nextMap.set(sessionNumber, merged);
    }

    const payloadRecords = normalizeSessionRecords(
      Array.from(nextMap.values())
    );
    const latestCompletedDate = getLatestCompletedSessionDate(payloadRecords);

    student.sessionRecords = payloadRecords;
    student.lastClassDate = latestCompletedDate;
    render();

    try {
      await updateStudent(studentId, {
        sessionRecords: payloadRecords,
        lastClassDate: latestCompletedDate,
      });
      // Best-effort, non-blocking: a Calendar sync failure must never affect the
      // session save above, which has already succeeded by this point.
      syncSessionCalendarEvent(studentId, sessionNumber, merged, previousCalendarEventId);
    } catch (err) {
      console.error("[saveStudentSessionRecord]", err);
      showToast("회차 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      render();
    }
  }

  // Real authorization for /api/* is the Firebase ID token (server verifies it);
  // x-internal-api-token is only a secondary bot filter layered on top, since the
  // token itself lives in a publicly-served static file and can't be a secret.
  async function internalApiHeaders() {
    const token = (typeof window !== "undefined" && window.HAOTING_API_TOKEN) || "";
    const headers = { "Content-Type": "application/json" };
    if (token) headers["x-internal-api-token"] = token;
    const idToken = window.HaotingDB && (await window.HaotingDB.getIdToken());
    if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
    return headers;
  }

  // 최신 state.students 위에 fieldPatch 하나만 병합해 반영합니다(있으면 payload 반환,
  // 회차가 사라졌으면 null). 아래에서 낙관적 반영과 "쓰기 직전 재병합"에 공용으로 씁니다.
  function mergeSessionRecordFieldOntoLatest(studentId, sessionNumber, fieldPatch) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return null;
    const current = normalizeSessionRecords(student.sessionRecords);
    const map = new Map(current.map((item) => [item.sessionNumber, item]));
    const record = map.get(sessionNumber);
    if (!record) return null; // session was cleared/removed since — nothing to attach the id to
    map.set(sessionNumber, Object.assign({}, record, fieldPatch));
    const payload = normalizeSessionRecords(Array.from(map.values()));
    student.sessionRecords = payload;
    return payload;
  }

  // 캘린더 동기화(POST)가 끝난 뒤 생성된 이벤트 id를 회차에 조용히 붙여줍니다.
  // 이 write-back 은 saveStudentSessionRecord 같은 사용자 직접 수정과 동시에 일어날 수 있어,
  // Firestore 에 쓰기 직전 최신 상태 위에 다시 한 번 병합합니다 — 그래야 이 함수가
  // 네트워크 왕복을 기다리는 사이 사용자가 저장한 다른 변경(예: 휴강/취소 체크)을
  // 통째로 덮어써 버리는 일이 없습니다.
  // 저장까지 끝났을 때만 true 를 돌려줍니다.
  async function applySessionRecordFieldSilently(studentId, sessionNumber, fieldPatch) {
    if (!mergeSessionRecordFieldOntoLatest(studentId, sessionNumber, fieldPatch)) return false;
    try {
      const payload = mergeSessionRecordFieldOntoLatest(studentId, sessionNumber, fieldPatch);
      if (!payload) return false;
      await updateStudent(studentId, { sessionRecords: payload });
      return true;
    } catch (err) {
      console.error("[calendar sync write-back]", err);
      return false;
    }
  }

  async function requestCalendarEventDelete(calendarEventId, instructor) {
    const res = await fetch("/api/calendar/sync-session", {
      method: "DELETE",
      headers: await internalApiHeaders(),
      // 강사별 캘린더 매핑이 있으면 어느 캘린더에 만든 일정인지 알아야 하므로 강사도 보냅니다.
      body: JSON.stringify({ calendarEventId, instructor }),
    });
    if (!res.ok) throw new Error(`delete failed ${res.status}`);
  }

  // 날짜·시작·종료 시간은 칸마다 따로 저장되므로 같은 회차의 동기화가 겹칠 수 있습니다.
  // 겹치면 둘 다 옛 이벤트 id 를 들고 새 일정을 하나씩 만들어 중복이 생기므로, 회차별로
  // 줄을 세워 앞의 동기화가 끝난 뒤 다음 것을 실행합니다.
  const calendarSyncQueues = new Map();
  // 새 일정으로 교체된 옛 이벤트 id → 새 이벤트 id. 줄에서 기다리는 동안 id 가 바뀐 경우에 씁니다.
  const replacedCalendarEventIds = new Map();

  function currentCalendarEventId(calendarEventId) {
    let id = calendarEventId;
    while (replacedCalendarEventIds.has(id)) id = replacedCalendarEventIds.get(id);
    return id;
  }

  function syncSessionCalendarEvent(studentId, sessionNumber, merged, previousCalendarEventId) {
    const key = `${studentId}:${sessionNumber}`;
    const run = (calendarSyncQueues.get(key) || Promise.resolve()).then(() =>
      runSessionCalendarSync(studentId, sessionNumber, merged, previousCalendarEventId)
    );
    const settled = run
      .catch((err) => console.error("[calendar sync queue]", err))
      .then(() => {
        if (calendarSyncQueues.get(key) === settled) calendarSyncQueues.delete(key);
      });
    calendarSyncQueues.set(key, settled);
    return settled;
  }

  async function runSessionCalendarSync(studentId, sessionNumber, merged, savedCalendarEventId) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return;
    const instructor = student.assignedInstructor || "미배정";
    const latestRecord = normalizeSessionRecords(student.sessionRecords).find(
      (item) => item.sessionNumber === sessionNumber
    );
    // 앞선 동기화가 방금 일정을 만들었거나 교체했다면 그 새 id 를 이어서 씁니다.
    const previousCalendarEventId = currentCalendarEventId(
      savedCalendarEventId || (latestRecord && latestRecord.calendarEventId) || ""
    );
    const hasFullSchedule = merged.sessionDate && merged.startTime && merged.endTime;

    if (!hasFullSchedule) {
      if (!previousCalendarEventId) return;
      try {
        await requestCalendarEventDelete(previousCalendarEventId, instructor);
        // 교체 도중 회차가 비워져 옛 일정 정리를 건너뛴 경우까지 함께 지웁니다(이미 없으면 서버가 무시).
        if (savedCalendarEventId && savedCalendarEventId !== previousCalendarEventId) {
          await requestCalendarEventDelete(savedCalendarEventId, instructor);
        }
      } catch (err) {
        console.error("[calendar delete]", err);
        showToast("구글 캘린더 동기화에 실패했습니다.");
      }
      return;
    }

    try {
      const res = await fetch("/api/calendar/sync-session", {
        method: "POST",
        headers: await internalApiHeaders(),
        body: JSON.stringify({
          calendarEventId: previousCalendarEventId || undefined,
          studentName: student.name,
          instructor,
          location: student.location || "",
          curriculum: student.curriculum || "",
          sessionNumber,
          sessionDate: merged.sessionDate,
          startTime: merged.startTime,
          endTime: merged.endTime,
        }),
      });
      if (!res.ok) throw new Error(`sync failed ${res.status}`);
      const data = await res.json();
      if (data && data.skipped) return; // calendar sync not configured yet — nothing to store
      if (data && data.eventId && data.eventId !== previousCalendarEventId) {
        if (previousCalendarEventId) replacedCalendarEventIds.set(previousCalendarEventId, data.eventId);
        const stored = await applySessionRecordFieldSilently(studentId, sessionNumber, {
          calendarEventId: data.eventId,
        });
        // 담당 강사의 캘린더가 바뀌어 새 일정이 만들어졌으면 옛 캘린더의 일정을 지웁니다.
        // 반드시 새 id 를 저장한 뒤에 지웁니다 — 회차가 아직 옛 id 를 가리킬 때 지우면
        // 역방향 동기화가 "일정 취소"로 읽어 회차의 날짜·시간을 비워 버립니다.
        if (previousCalendarEventId && stored) {
          try {
            await requestCalendarEventDelete(previousCalendarEventId, instructor);
          } catch (err) {
            console.error("[calendar old event cleanup]", err);
            showToast("이전 캘린더 일정을 지우지 못했습니다. 구글 캘린더에서 직접 지워 주세요.");
          }
        }
      }
    } catch (err) {
      console.error("[calendar sync]", err);
      showToast("구글 캘린더 동기화에 실패했습니다. 수업 정보는 정상 저장되었습니다.");
    }
  }

  // ---- 구글 캘린더 → 사이트 역방향 동기화 -------------------------------------
  // 사이트에서 만든 이벤트는 summary가 "[강사] 학생명 N회차" 형식을 따르므로,
  // 캘린더에서 직접 만든 일정도 이 형식을 지키면 학생·회차로 역매칭할 수 있습니다.
  const CALENDAR_TIMEZONE = "Asia/Seoul";
  const CALENDAR_LAST_SYNC_STORAGE_KEY = "haoting_calendar_last_sync_v1";

  function parseGoogleEventDateTime(part) {
    if (!part) return null;
    if (part.date) return { sessionDate: part.date, time: "" };
    if (!part.dateTime) return null;
    const parsed = new Date(part.dateTime);
    if (Number.isNaN(parsed.getTime())) return null;
    // Format via Intl instead of slicing the ISO string, since a directly-edited
    // Calendar event's offset isn't guaranteed to match what we originally sent.
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: CALENDAR_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const map = {};
    fmt.formatToParts(parsed).forEach((p) => {
      map[p.type] = p.value;
    });
    return { sessionDate: `${map.year}-${map.month}-${map.day}`, time: `${map.hour}:${map.minute}` };
  }

  // 캘린더에 직접 넣는 표준 형식은 "[강사명] 학생명 N회차" (예: "[박환희] 홍길동 3회차")입니다.
  // 강사 이름을 빠뜨린 "학생명 N회차" 제목도, 이벤트가 온 캘린더의 instructorHint 또는
  // 학생 DB의 assignedInstructor 로 담당 강사를 맞춰 파싱해 줍니다.
  const CALENDAR_TITLE_PATTERN = /^\[(.*?)\]\s*(.+?)\s+(\d+)\s*회차\s*$/;
  const CALENDAR_TITLE_WITHOUT_INSTRUCTOR_PATTERN = /^([^\[\]]+?)\s+(\d+)\s*회차\s*$/;

  function assignedInstructorFromStudentDb(studentName) {
    const instructors = new Set();
    state.students.forEach((student) => {
      if ((student.name || "").trim() !== studentName) return;
      const assigned = (student.assignedInstructor || "").trim();
      if (assigned) instructors.add(assigned);
    });
    return instructors.size === 1 ? Array.from(instructors)[0] : "";
  }

  function parseCalendarEventTitle(summary, event) {
    const text = String(summary || "").trim();
    const match = CALENDAR_TITLE_PATTERN.exec(text);
    if (match) {
      const sessionNumber = Number(match[3]);
      if (!Number.isInteger(sessionNumber) || sessionNumber <= 0) return null;
      return { instructor: match[1].trim(), studentName: match[2].trim(), sessionNumber, instructorInferred: false };
    }

    const bareMatch = CALENDAR_TITLE_WITHOUT_INSTRUCTOR_PATTERN.exec(text);
    if (!bareMatch) return null;
    const sessionNumber = Number(bareMatch[2]);
    if (!Number.isInteger(sessionNumber) || sessionNumber <= 0) return null;
    const studentName = bareMatch[1].trim();
    const hint = String((event && event.instructorHint) || "").trim();
    const instructor = hint || assignedInstructorFromStudentDb(studentName);
    return { instructor, studentName, sessionNumber, instructorInferred: true };
  }

  function addCalendarSyncFailure(event, reason) {
    state.calendarSyncFailures.push({
      summary: String(event.summary || "(제목 없음)"),
      sessionDate: (event.start && (event.start.date || event.start.dateTime)) || "",
      reason,
    });
  }

  // 최신 state.students 위에 세션 하나를 병합·생성합니다. 이미 있는 회차면 필드만
  // 갱신하고, 없는 회차(캘린더에서 직접 만든 새 일정)면 새로 만듭니다.
  function mergeCalendarSessionOntoLatest(studentId, sessionNumber, fields) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) return null;
    const current = normalizeSessionRecords(student.sessionRecords);
    const map = new Map(current.map((item) => [item.sessionNumber, item]));
    const existing = map.get(sessionNumber) || {
      sessionNumber,
      sessionDate: "",
      startTime: "",
      endTime: "",
      isCompleted: false,
      calendarEventId: "",
      isCancelled: false,
      makeupDate: "",
    };
    map.set(sessionNumber, Object.assign({}, existing, fields));
    const payload = normalizeSessionRecords(Array.from(map.values()));
    student.sessionRecords = payload;
    student.lastClassDate = getLatestCompletedSessionDate(payload);
    return payload;
  }

  // 캘린더 → 사이트 방향 전용이라 다시 캘린더로 되쏘지 않습니다(syncSessionCalendarEvent
  // 를 부르지 않음). pullCalendarChanges 가 이벤트를 여러 개 순회하며 매번 네트워크
  // 왕복(await updateStudent)을 기다리는데, 그 사이 사용자가 saveStudentSessionRecord 로
  // 같은 학생의 다른 회차(또는 같은 회차)를 직접 저장할 수 있습니다. Firestore 에 실제로
  // 쓰기 직전 최신 상태 위에 다시 한 번 병합해야, 늦게 도착하는 이 배경 동기화 쓰기가
  // 사용자의 최신 저장을 통째로 덮어쓰지 않습니다.
  async function upsertSessionRecordFromCalendar(studentId, sessionNumber, fields) {
    if (!mergeCalendarSessionOntoLatest(studentId, sessionNumber, fields)) return;
    render();
    try {
      const payload = mergeCalendarSessionOntoLatest(studentId, sessionNumber, fields);
      if (!payload) return;
      const student = state.students.find((item) => item.id === studentId);
      await updateStudent(studentId, {
        sessionRecords: payload,
        lastClassDate: student ? student.lastClassDate : "",
      });
    } catch (err) {
      console.error("[calendar pull write-back]", err);
    }
  }

  function buildCalendarEventIndex() {
    const map = new Map();
    state.students.forEach((student) => {
      normalizeSessionRecords(student.sessionRecords).forEach((record) => {
        if (record.calendarEventId) {
          map.set(record.calendarEventId, { studentId: student.id, sessionNumber: record.sessionNumber });
        }
      });
    });
    return map;
  }

  // 이미 사이트에 연결된 이벤트(calendarEventId 일치)의 시간/취소 여부 변경을 반영합니다.
  async function applyCalendarEventToKnownSession(match, event) {
    const student = state.students.find((item) => item.id === match.studentId);
    if (!student) return;
    if (event.status === "cancelled") {
      await upsertSessionRecordFromCalendar(match.studentId, match.sessionNumber, {
        sessionDate: "",
        startTime: "",
        endTime: "",
        calendarEventId: "",
      });
      return;
    }
    const startInfo = parseGoogleEventDateTime(event.start);
    const endInfo = parseGoogleEventDateTime(event.end);
    if (!startInfo || !endInfo) return;
    const current = normalizeSessionRecords(student.sessionRecords).find(
      (item) => item.sessionNumber === match.sessionNumber
    );
    if (
      current &&
      current.sessionDate === startInfo.sessionDate &&
      current.startTime === startInfo.time &&
      current.endTime === endInfo.time
    ) {
      return; // 변경 없음
    }
    await upsertSessionRecordFromCalendar(match.studentId, match.sessionNumber, {
      sessionDate: startInfo.sessionDate,
      startTime: startInfo.time,
      endTime: endInfo.time,
    });
  }

  // 캘린더에서 직접 만든(사이트를 거치지 않은) 새 일정을 제목으로 학생·회차에 매칭합니다.
  // "[강사] 학생명 N회차"(또는 강사를 추정할 수 있는 "학생명 N회차") 형식을 따르고, 이름이
  // 일치하는 학생이 한 명뿐이며, N회차가 등록 회차 범위 안에 있고 다른 이벤트와 충돌하지
  // 않을 때만 반영합니다 — 애매하거나 형식이 어긋나면 추측하지 않고 실패 목록에 남깁니다.
  function tryImportCalendarEventAsNewSession(event) {
    const parsed = parseCalendarEventTitle(event.summary, event);
    if (!parsed) {
      addCalendarSyncFailure(event, '제목 형식이 올바르지 않습니다. 예: "[강사명] 학생명 3회차" 또는 "학생명 3회차"');
      return Promise.resolve();
    }

    let candidates = state.students.filter((item) => (item.name || "").trim() === parsed.studentName);
    // 제목에 강사가 없는 형식에서 강사를 추정했고 동명이인이 있으면, 그 강사가 맡은 학생으로 좁혀 봅니다.
    if (parsed.instructorInferred && parsed.instructor && candidates.length > 1) {
      const narrowed = candidates.filter(
        (item) => (item.assignedInstructor || "").trim() === parsed.instructor
      );
      if (narrowed.length === 1) candidates = narrowed;
    }
    if (candidates.length === 0) {
      addCalendarSyncFailure(event, `'${parsed.studentName}' 학생을 찾을 수 없습니다.`);
      return Promise.resolve();
    }
    if (candidates.length > 1) {
      addCalendarSyncFailure(event, `'${parsed.studentName}'과(와) 이름이 같은 학생이 ${candidates.length}명 있어 특정할 수 없습니다.`);
      return Promise.resolve();
    }
    const student = candidates[0];

    const totalSessions = Math.max(0, Number(student.registeredSessions) || 0);
    if (parsed.sessionNumber > totalSessions) {
      addCalendarSyncFailure(
        event,
        `등록 회차(${totalSessions}회차)를 초과하는 ${parsed.sessionNumber}회차입니다.`
      );
      return Promise.resolve();
    }

    const records = normalizeSessionRecords(student.sessionRecords);
    const existingRecord = records.find((item) => item.sessionNumber === parsed.sessionNumber);
    if (existingRecord && existingRecord.calendarEventId && existingRecord.calendarEventId !== event.id) {
      addCalendarSyncFailure(event, `${parsed.sessionNumber}회차는 이미 다른 캘린더 일정과 연결되어 있습니다.`);
      return Promise.resolve();
    }

    const startInfo = parseGoogleEventDateTime(event.start);
    const endInfo = parseGoogleEventDateTime(event.end);
    if (!startInfo || !endInfo || !startInfo.time || !endInfo.time) {
      addCalendarSyncFailure(event, "시작/종료 시간이 없는 일정입니다(하루 종일 일정은 지원하지 않음).");
      return Promise.resolve();
    }

    return upsertSessionRecordFromCalendar(student.id, parsed.sessionNumber, {
      sessionDate: startInfo.sessionDate,
      startTime: startInfo.time,
      endTime: endInfo.time,
      calendarEventId: event.id,
    });
  }

  // 사이트를 열 때(로그인 세션당 1회) 마지막으로 확인한 시점 이후 구글 캘린더에서
  // 바뀐 내용을 가져와 사이트에 반영합니다. 실패해도 사이트 사용에는 영향 없습니다.
  async function pullCalendarChanges() {
    if (!isDBReady()) return;
    let updatedMin = "";
    try {
      updatedMin = window.localStorage.getItem(CALENDAR_LAST_SYNC_STORAGE_KEY) || "";
    } catch (_) {
      updatedMin = "";
    }

    let data;
    try {
      const params = new URLSearchParams();
      if (updatedMin) params.set("updatedMin", updatedMin);
      const res = await fetch(`/api/calendar/list-changes?${params.toString()}`, {
        headers: await internalApiHeaders(),
      });
      if (!res.ok) throw new Error(`list-changes failed ${res.status}`);
      data = await res.json();
    } catch (err) {
      console.error("[calendar pull]", err);
      return;
    }
    if (!data || data.skipped) return;

    const events = Array.isArray(data.events) ? data.events : [];
    if (events.length) {
      state.calendarSyncFailures = [];
      state.calendarSyncFailuresExpanded = false;
      const index = buildCalendarEventIndex();
      for (const event of events) {
        if (String(event.summary || "").includes("차이홍")) continue; // 사이트 동기화 대상 아님
        const match = index.get(event.id);
        if (match) {
          await applyCalendarEventToKnownSession(match, event);
        } else if (event.status !== "cancelled") {
          await tryImportCalendarEventAsNewSession(event);
        }
      }
      if (state.calendarSyncFailures.length) render();
    }

    try {
      if (data.syncedAt) window.localStorage.setItem(CALENDAR_LAST_SYNC_STORAGE_KEY, data.syncedAt);
    } catch (_) {
      // localStorage 를 못 쓰는 환경이면 다음 접속 때 기본 조회 범위(최근 30일)로 다시 확인합니다.
    }
  }

  async function addStudentRenewalHistory(studentId, entry) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }

    const addedSessions = Math.max(0, Math.round(Number(entry && entry.addedSessions) || 0));
    const receivedAmount = sanitizeNonNegativeAmount(entry && entry.receivedAmount, 0);
    if (addedSessions <= 0) {
      showToast("추가할 회차를 1회 이상 입력해 주세요.");
      return;
    }

    const renewalEntry = {
      id: generateId(),
      renewalDate: String((entry && entry.renewalDate) || "").trim() || todayISO(),
      addedSessions,
      receivedAmount,
      note: String((entry && entry.note) || "").trim(),
    };
    const nextHistory = normalizeRenewalHistory([renewalEntry, ...(student.renewalHistory || [])]);
    const nextRegisteredSessions = Math.max(0, Number(student.registeredSessions) || 0) + addedSessions;
    const nextReceivedAmountTotal = getStudentReceivedAmountTotal(student) + receivedAmount;

    student.renewalHistory = nextHistory;
    student.registeredSessions = nextRegisteredSessions;
    student.receivedAmountTotal = nextReceivedAmountTotal;
    render();

    try {
      await updateStudent(studentId, {
        renewalHistory: nextHistory,
        registeredSessions: nextRegisteredSessions,
        receivedAmountTotal: nextReceivedAmountTotal,
      });
      showToast(`재등록 ${formatNumber(addedSessions)}회를 추가했습니다.`);
    } catch (err) {
      console.error("[addStudentRenewalHistory]", err);
      showToast("재등록 기록 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      render();
    }
  }

  function getEditingRenewalEntry(studentId, entries) {
    const editingId = state.editingRenewalEntryByStudent[studentId];
    if (!editingId) return null;
    return normalizeRenewalHistory(entries).find((item) => item.id === editingId) || null;
  }

  async function updateStudentRenewalHistory(studentId, entryId, patch) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }

    const history = normalizeRenewalHistory(student.renewalHistory);
    const target = history.find((item) => item.id === entryId);
    if (!target) {
      showToast("수정할 재등록 기록을 찾을 수 없습니다.");
      return;
    }

    const addedSessions = Math.max(0, Math.round(Number(patch && patch.addedSessions) || 0));
    const receivedAmount = sanitizeNonNegativeAmount(patch && patch.receivedAmount, 0);
    if (addedSessions <= 0) {
      showToast("추가할 회차를 1회 이상 입력해 주세요.");
      return;
    }

    const nextEntry = {
      id: target.id,
      renewalDate: String((patch && patch.renewalDate) || "").trim() || todayISO(),
      addedSessions,
      receivedAmount,
      note: String((patch && patch.note) || "").trim(),
    };
    const nextHistory = normalizeRenewalHistory(
      history.map((item) => (item.id === entryId ? nextEntry : item))
    );
    const nextRegisteredSessions = Math.max(
      0,
      (Number(student.registeredSessions) || 0) - Number(target.addedSessions || 0) + addedSessions
    );
    const nextReceivedAmountTotal = Math.max(
      0,
      getStudentReceivedAmountTotal(student) - sanitizeNonNegativeAmount(target.receivedAmount, 0) + receivedAmount
    );

    student.renewalHistory = nextHistory;
    student.registeredSessions = nextRegisteredSessions;
    student.receivedAmountTotal = nextReceivedAmountTotal;
    delete state.editingRenewalEntryByStudent[studentId];
    render();

    try {
      await updateStudent(studentId, {
        renewalHistory: nextHistory,
        registeredSessions: nextRegisteredSessions,
        receivedAmountTotal: nextReceivedAmountTotal,
      });
      showToast("재등록 기록이 수정되었습니다.");
    } catch (err) {
      console.error("[updateStudentRenewalHistory]", err);
      showToast("재등록 기록 수정에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      render();
    }
  }

  async function deleteStudentRenewalHistory(studentId, entryId) {
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }

    const history = normalizeRenewalHistory(student.renewalHistory);
    const target = history.find((item) => item.id === entryId);
    if (!target) {
      showToast("삭제할 재등록 기록을 찾을 수 없습니다.");
      return;
    }

    const nextHistory = normalizeRenewalHistory(history.filter((item) => item.id !== entryId));
    const nextRegisteredSessions = Math.max(
      0,
      (Number(student.registeredSessions) || 0) - Number(target.addedSessions || 0)
    );
    const nextReceivedAmountTotal = Math.max(
      0,
      getStudentReceivedAmountTotal(student) - sanitizeNonNegativeAmount(target.receivedAmount, 0)
    );

    student.renewalHistory = nextHistory;
    student.registeredSessions = nextRegisteredSessions;
    student.receivedAmountTotal = nextReceivedAmountTotal;
    if (state.editingRenewalEntryByStudent[studentId] === entryId) {
      delete state.editingRenewalEntryByStudent[studentId];
    }
    render();

    try {
      await updateStudent(studentId, {
        renewalHistory: nextHistory,
        registeredSessions: nextRegisteredSessions,
        receivedAmountTotal: nextReceivedAmountTotal,
      });
      showToast("재등록 기록이 삭제되었습니다.");
    } catch (err) {
      console.error("[deleteStudentRenewalHistory]", err);
      showToast("재등록 기록 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      render();
    }
  }

  function toggleSessionDetail(studentId, sessionNumber) {
    if (!studentId || !sessionNumber) return;
    const selection = getSessionNotifySelection(studentId);
    const idx = selection.indexOf(sessionNumber);
    if (idx >= 0) {
      selection.splice(idx, 1);
    } else {
      selection.push(sessionNumber);
    }
    if (selection.length > 0) {
      state.sessionNotifySelectionByStudent[studentId] = selection;
    } else {
      delete state.sessionNotifySelectionByStudent[studentId];
    }
    state.expandedSessionPanelByStudent[studentId] = sessionNumber;
    render();
  }

  function normalizeCounselingRecord(r) {
    if (!r || typeof r !== "object") return r;
    const legacyContent = String(r.content || "").trim();
    const specialRaw = String(r.specialNotes || "").trim();
    return Object.assign({}, r, {
      studentId: String(r.studentId || "").trim(),
      counselingDate: String(r.counselingDate || "").trim(),
      counselorName: String(r.counselorName || "").trim(),
      assignedInstructor: String(r.assignedInstructor || "").trim(),
      recordGender: normalizeGender(r.recordGender),
      recordName: String(r.recordName || "").trim(),
      recordContact: normalizeKoreanMobileContact(String(r.recordContact || "").trim()),
      recordRegion: String(r.recordRegion || "").trim(),
      classFormat: formatClassFormats(parseClassFormats(r.classFormat)),
      didRegister: !!r.didRegister,
      chBanner: !!r.chBanner,
      chInternet: !!r.chInternet,
      chReferral: !!r.chReferral,
      chReferralName: String(r.chReferralName || "").trim(),
      chOther: !!r.chOther,
      chOtherDetail: String(r.chOtherDetail || "").trim(),
      learningExperience: String(r.learningExperience || "").trim(),
      enrollmentPurpose: String(r.enrollmentPurpose || "").trim(),
      intConversation: !!r.intConversation,
      intCertification: !!r.intCertification,
      intEmployment: !!r.intEmployment,
      intTravel: !!r.intTravel,
      intRemind: !!r.intRemind,
      intMaintain: !!r.intMaintain,
      intOther: !!r.intOther,
      intOtherDetail: String(r.intOtherDetail || "").trim(),
      goalWithPeriod: String(r.goalWithPeriod || "").trim(),
      availableTimes: String(r.availableTimes || "").trim(),
      specialNotes: specialRaw || legacyContent,
      content: legacyContent || specialRaw,
    });
  }

  function counselingRecordToDraft(rec) {
    const d = emptyCounselingDraft();
    if (!rec) return d;
    const n = normalizeCounselingRecord(rec);
    return Object.assign(d, {
      id: n.id,
      studentId: n.studentId,
      date: n.counselingDate || todayISO(),
      counselorName: n.counselorName,
      assignedInstructor: n.assignedInstructor,
      recordGender: n.recordGender,
      recordName: n.recordName,
      recordContact: n.recordContact,
      recordRegion: n.recordRegion,
      classFormat: n.classFormat,
      didRegister: n.didRegister,
      chBanner: n.chBanner,
      chInternet: n.chInternet,
      chReferral: n.chReferral,
      chReferralName: n.chReferralName,
      chOther: n.chOther,
      chOtherDetail: n.chOtherDetail,
      learningExperience: n.learningExperience,
      enrollmentPurpose: n.enrollmentPurpose,
      intConversation: n.intConversation,
      intCertification: n.intCertification,
      intEmployment: n.intEmployment,
      intTravel: n.intTravel,
      intRemind: n.intRemind,
      intMaintain: n.intMaintain,
      intOther: n.intOther,
      intOtherDetail: n.intOtherDetail,
      goalWithPeriod: n.goalWithPeriod,
      availableTimes: n.availableTimes,
      specialNotes: n.specialNotes,
    });
  }

  function parseClassFormats(raw) {
    if (Array.isArray(raw)) {
      return raw.map((item) => String(item || "").trim()).filter(Boolean);
    }
    const str = String(raw || "").trim();
    if (!str) return [];
    return str
      .split(/[·,/|]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function formatClassFormats(values) {
    const list = Array.isArray(values) ? values.map((item) => String(item || "").trim()).filter(Boolean) : parseClassFormats(values);
    const ordered = COUNSELING_CLASS_FORMAT_OPTIONS.filter((item) => list.includes(item));
    const extras = list.filter((item) => !COUNSELING_CLASS_FORMAT_OPTIONS.includes(item));
    return [...ordered, ...extras].join(" · ");
  }

  function getCounselingRecordDisplayName(record) {
    const n = normalizeCounselingRecord(record);
    const linkedStudent = findStudentByContact(n.recordContact);
    return (
      n.recordName ||
      (linkedStudent && linkedStudent.name) ||
      getStudentNameById(n.studentId) ||
      ""
    );
  }

  function filterCounselingRecords(records, options) {
    const exceptGender = !!(options && options.exceptGender);
    let list = Array.isArray(records) ? records.slice() : [];
    if (state.counselingStatusFilter === "registered") {
      list = list.filter((record) => isCounselingRegistered(record));
    } else if (state.counselingStatusFilter === "unregistered") {
      list = list.filter((record) => !isCounselingRegistered(record));
    }
    if (!exceptGender && state.counselingGenderFilter && state.counselingGenderFilter !== "all") {
      list = list.filter(
        (record) => getCounselingRecordGender(record) === state.counselingGenderFilter
      );
    }
    if (state.counselingMonthFilter) {
      const monthKey = String(state.counselingMonthFilter).trim();
      list = list.filter((record) => {
        const date = normalizeCounselingRecord(record).counselingDate;
        return date && date.startsWith(monthKey);
      });
    }
    const kw = (state.counselingKeyword || "").trim().toLowerCase();
    if (kw) {
      list = list.filter((record) => {
        const n = normalizeCounselingRecord(record);
        const linkedStudent = findStudentByContact(n.recordContact);
        return [
          getCounselingRecordDisplayName(record),
          n.recordContact,
          n.recordRegion,
          n.counselorName,
          n.assignedInstructor,
          n.classFormat,
          n.enrollmentPurpose,
          n.specialNotes,
          linkedStudent && linkedStudent.name,
        ]
          .map((value) => String(value || "").toLowerCase())
          .some((value) => value.includes(kw));
      });
    }
    return list;
  }

  function sortCounselingRecords(list, sortKey) {
    const next = Array.isArray(list) ? [...list] : [];
    if (sortKey === "name-asc") {
      next.sort(
        (a, b) =>
          getCounselingRecordDisplayName(a).localeCompare(getCounselingRecordDisplayName(b), "ko") ||
          String(normalizeCounselingRecord(b).counselingDate || "").localeCompare(
            String(normalizeCounselingRecord(a).counselingDate || "")
          )
      );
      return next;
    }
    if (sortKey === "name-desc") {
      next.sort(
        (a, b) =>
          getCounselingRecordDisplayName(b).localeCompare(getCounselingRecordDisplayName(a), "ko") ||
          String(normalizeCounselingRecord(b).counselingDate || "").localeCompare(
            String(normalizeCounselingRecord(a).counselingDate || "")
          )
      );
      return next;
    }
    next.sort((a, b) =>
      String(normalizeCounselingRecord(b).counselingDate || "").localeCompare(
        String(normalizeCounselingRecord(a).counselingDate || "")
      )
    );
    return next;
  }

  function formatCounselingMonthLabel(monthKey) {
    const trimmed = String(monthKey || "").trim();
    if (!trimmed || !/^\d{4}-\d{2}$/.test(trimmed)) return "전체 기간";
    const [year, month] = trimmed.split("-");
    return `${year}년 ${Number(month)}월`;
  }

  function getCounselingListPreview(rec) {
    if (!rec) return "";
    const n = normalizeCounselingRecord(rec);
    const chunks = [
      n.enrollmentPurpose,
      n.learningExperience,
      n.goalWithPeriod,
      n.specialNotes,
    ]
      .map((s) => String(s || "").trim())
      .filter(Boolean);
    const text = chunks.join(" · ") || String(n.content || "").trim();
    return text.length > 140 ? `${text.slice(0, 140)}…` : text;
  }

  function isCounselingRegistered(record) {
    const n = normalizeCounselingRecord(record);
    return !!n.didRegister || !!findStudentByContact(n.recordContact);
  }

  function getLatestCounselingForStudent(student) {
    if (!student) return null;
    const digits = normalizeContactDigits(student.contact);
    if (!digits) return null;
    return (
      state.counselingRecords
        .map(normalizeCounselingRecord)
        .filter((record) => normalizeContactDigits(record.recordContact) === digits)
        .sort((a, b) => String(b.counselingDate || "").localeCompare(String(a.counselingDate || "")))[0] || null
    );
  }

  function getCounselingStats(records) {
    const total = Array.isArray(records) ? records.length : 0;
    const registered = (records || []).filter((record) => isCounselingRegistered(record)).length;
    const pending = Math.max(total - registered, 0);
    const rate = total > 0 ? (registered / total) * 100 : 0;
    return { total, registered, pending, rate };
  }

  function formatCounselingRequestChannels(record) {
    const n = normalizeCounselingRecord(record);
    const items = [];
    if (n.chBanner) items.push("현수막 / 전단지");
    if (n.chInternet) items.push("인터넷 서칭");
    if (n.chReferral) {
      items.push(n.chReferralName ? `지인 소개 (${n.chReferralName})` : "지인 소개");
    }
    if (n.chOther) {
      items.push(n.chOtherDetail ? `기타 (${n.chOtherDetail})` : "기타");
    }
    return items.length > 0 ? items.join(" · ") : "-";
  }

  function formatCounselingInterestAreas(record) {
    const n = normalizeCounselingRecord(record);
    const items = [];
    if (n.intConversation) items.push("회화");
    if (n.intCertification) items.push("자격증");
    if (n.intEmployment) items.push("취업");
    if (n.intTravel) items.push("여행");
    if (n.intRemind) items.push("리마인드");
    if (n.intMaintain) items.push("감각유지");
    if (n.intOther) items.push(n.intOtherDetail ? `기타 (${n.intOtherDetail})` : "기타");
    return items.length > 0 ? items.join(" · ") : "-";
  }

  function renderInstructorSelectOptions(value, placeholder) {
    const current = String(value || "").trim();
    const emptyLabel = placeholder || "배정 강사 선택 (선택)";
    const options = [`<option value="">${escapeHtml(emptyLabel)}</option>`];
    INSTRUCTORS.forEach((name) => {
      options.push(
        `<option value="${escapeHtml(name)}"${current === name ? " selected" : ""}>${escapeHtml(name)}</option>`
      );
    });
    if (current && !INSTRUCTORS.includes(current)) {
      options.push(
        `<option value="${escapeHtml(current)}" selected>${escapeHtml(current)} (기존)</option>`
      );
    }
    return options.join("");
  }

  function renderCounselorSelectOptions(value) {
    const current = String(value || "").trim();
    const options = ['<option value="" disabled>상담자를 선택하세요</option>'];
    INSTRUCTORS.forEach((name) => {
      options.push(
        `<option value="${escapeHtml(name)}"${current === name ? " selected" : ""}>${escapeHtml(name)}</option>`
      );
    });
    if (current && !INSTRUCTORS.includes(current)) {
      options.push(
        `<option value="${escapeHtml(current)}" selected>${escapeHtml(current)} (기존)</option>`
      );
    }
    if (!current) {
      options[0] = '<option value="" disabled selected>상담자를 선택하세요</option>';
    }
    return options.join("");
  }

  function getCounselingDetailSections(record) {
    const n = normalizeCounselingRecord(record);
    const linkedStudent = findStudentByContact(n.recordContact);
    return [
      {
        title: "상담 수강생 정보",
        items: [
          { label: "이름", value: n.recordName },
          { label: "연락처", value: n.recordContact },
          { label: "지역", value: n.recordRegion },
          { label: "희망 수업 방식", value: n.classFormat || "-" },
        ],
      },
      {
        title: "상담 경로 / 등록",
        items: [
          { label: "상담 요청 경로", value: formatCounselingRequestChannels(n), fullWidth: true, multiline: true },
          { label: "등록 여부", value: isCounselingRegistered(n) ? "등록 완료" : "미등록" },
          { label: "상담자", value: n.counselorName || "-" },
          { label: "배정 강사", value: n.assignedInstructor || "-" },
          { label: "성별", value: formatGenderLabel(getCounselingRecordGender(n)) },
          { label: "연계 학생", value: linkedStudent ? linkedStudent.name : "-" },
          { label: "학생 상태", value: linkedStudent ? getStudentStatusLabel(linkedStudent) : "-" },
        ],
      },
      {
        title: "상담 개요",
        items: [
          { label: "학습 경험", value: n.learningExperience, fullWidth: true, multiline: true },
          { label: "수강 목적", value: n.enrollmentPurpose, fullWidth: true, multiline: true },
          { label: "관심 분야", value: formatCounselingInterestAreas(n), fullWidth: true, multiline: true },
          { label: "수강 목표", value: n.goalWithPeriod, fullWidth: true, multiline: true },
          { label: "가능 수업 시간대", value: n.availableTimes, fullWidth: true, multiline: true },
        ],
      },
      {
        title: "기타 특이사항",
        items: [{ label: "메모", value: n.specialNotes, fullWidth: true, multiline: true }],
      },
    ];
  }

  function renderCounselingDetailModalContent(record) {
    const n = normalizeCounselingRecord(record);
    const linkedStudent = findStudentByContact(n.recordContact);
    const sections = getCounselingDetailSections(n);
    return `
      <div class="student-detail-summary">
        <div class="min-w-0">
          <p class="student-detail-name">${escapeHtml(n.recordName || "상담자 미입력")}</p>
          <p class="student-detail-meta">${escapeHtml(
            [formatDate(n.counselingDate), n.recordContact || "연락처 미입력"].join(" · ")
          )}</p>
        </div>
        <div class="student-detail-chip-row">
          <span class="student-detail-chip ${isCounselingRegistered(n) ? "is-active" : "is-inactive"}">
            ${escapeHtml(isCounselingRegistered(n) ? "등록 완료" : "미등록")}
          </span>
          <span class="student-detail-chip">${escapeHtml(`상담자 ${n.counselorName || "-"}`)}</span>
          ${
            n.assignedInstructor
              ? `<span class="student-detail-chip">${escapeHtml(`배정 ${n.assignedInstructor}`)}</span>`
              : ""
          }
          ${
            getCounselingRecordGender(n)
              ? `<span class="student-detail-chip">${escapeHtml(formatGenderLabel(getCounselingRecordGender(n)))}</span>`
              : ""
          }
          ${
            linkedStudent
              ? `<span class="student-detail-chip">${escapeHtml(`연계 학생 ${linkedStudent.name}`)}</span>`
              : ""
          }
        </div>
      </div>
      <div class="student-detail-sections">
        ${sections
          .map(
            (section) => `
          <section class="student-detail-section">
            <h3 class="student-detail-section-title">${escapeHtml(section.title)}</h3>
            <dl class="student-detail-grid">
              ${section.items
                .map((item) => {
                  const value = item.value ? String(item.value) : "-";
                  const valueClass = [
                    "student-detail-value",
                    item.multiline ? "is-multiline" : "",
                    value === "-" ? "is-empty" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return `
                    <div class="student-detail-field ${item.fullWidth ? "is-full" : ""}">
                      <dt class="student-detail-label">${escapeHtml(item.label)}</dt>
                      <dd class="${valueClass}">${escapeHtml(value)}</dd>
                    </div>
                  `;
                })
                .join("")}
            </dl>
          </section>
        `
          )
          .join("")}
      </div>
    `;
  }

  function fillCounselingDetailModal(record) {
    const titleEl = document.getElementById("counseling-detail-modal-title");
    const subtitleEl = document.getElementById("counseling-detail-modal-subtitle");
    const bodyEl = document.getElementById("counseling-detail-modal-body");
    const primaryBtn = document.getElementById("counseling-detail-primary-btn");
    const primaryLabel = document.getElementById("counseling-detail-primary-label");
    if (!titleEl || !subtitleEl || !bodyEl) return;

    const n = normalizeCounselingRecord(record);
    const linkedStudent = findStudentByContact(n.recordContact);
    titleEl.textContent = `${n.recordName || "상담 기록"} 상세`;
    subtitleEl.textContent = "상담 기록지에 입력된 내용을 읽기 전용으로 확인합니다.";
    bodyEl.innerHTML = renderCounselingDetailModalContent(n);
    bodyEl.scrollTop = 0;
    if (primaryBtn && primaryLabel) {
      primaryLabel.textContent = linkedStudent ? "연계 학생 상세 보기" : "이 기록으로 학생 등록";
      primaryBtn.title = linkedStudent
        ? `${linkedStudent.name} 학생 상세 열기`
        : "상담 기록을 바탕으로 학생 추가";
    }
  }

  function buildStudentNotesFromCounseling(record) {
    const n = normalizeCounselingRecord(record);
    const lines = [
      "[상담 기록 연계]",
      n.counselingDate ? `상담일: ${formatDate(n.counselingDate)}` : "",
      n.counselorName ? `상담자: ${n.counselorName}` : "",
      n.enrollmentPurpose ? `수강 목적: ${n.enrollmentPurpose}` : "",
      n.goalWithPeriod ? `수강 목표: ${n.goalWithPeriod}` : "",
      n.specialNotes ? `기타 특이사항: ${n.specialNotes}` : "",
    ].filter(Boolean);
    return lines.join("\n");
  }

  function openStudentModalFromCounseling(recordId) {
    const record = state.counselingRecords.find((item) => item.id === recordId);
    if (!record) {
      showToast("상담 기록을 찾을 수 없습니다.");
      return;
    }

    const n = normalizeCounselingRecord(record);
    const linkedStudent = findStudentByContact(n.recordContact);
    if (linkedStudent) {
      closeCounselingDetailModal();
      openStudentDetailModal(linkedStudent.id);
      return;
    }

    state.pendingCounselingLinkId = recordId;
    closeCounselingDetailModal();
    openStudentModal(null);

    const form = document.getElementById("student-form");
    const subtitleEl = document.getElementById("student-modal-subtitle");
    if (!form) return;

    form.elements.name.value = n.recordName || "";
    form.elements.contact.value = normalizeKoreanMobileContact(n.recordContact || "");
    form.elements.region.value = n.recordRegion || "";
    form.elements.inflowChannel.value = formatCounselingRequestChannels(n) === "-" ? "" : formatCounselingRequestChannels(n);
    form.elements.notes.value = buildStudentNotesFromCounseling(n);
    const instructorToAssign =
      INSTRUCTORS.includes(n.assignedInstructor)
        ? n.assignedInstructor
        : INSTRUCTORS.includes(n.counselorName)
          ? n.counselorName
          : "";
    if (instructorToAssign) {
      ensureInstructorOption(form, instructorToAssign);
      form.elements.assignedInstructor.value = instructorToAssign;
    }
    setGenderOnForm(form, n.recordGender);
    if (subtitleEl) {
      subtitleEl.textContent = `${n.recordName || "상담 기록"} 상담 내용을 바탕으로 학생 정보를 미리 채웠습니다. 확인 후 저장해 주세요.`;
    }
  }

  function handleCounselingDetailPrimaryAction() {
    if (!state.detailCounselingId) {
      showToast("상담 기록을 찾을 수 없습니다.");
      return;
    }
    openStudentModalFromCounseling(state.detailCounselingId);
  }

  function getStudentNameById(studentId) {
    const s = state.students.find((it) => it.id === studentId);
    return s && s.name ? String(s.name) : null;
  }

  function sortedStudentsByName() {
    return [...state.students].sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""), "ko")
    );
  }

  // Firestore 의 students 컬렉션을 실시간 구독합니다. 변경이 생기면 곧바로 화면이 갱신됩니다.
  function subscribeToStudents() {
    if (!isDBReady()) return;
    if (unsubscribeStudents) {
      unsubscribeStudents();
      unsubscribeStudents = null;
    }
    unsubscribeStudents = window.HaotingDB.subscribeStudents((items, err) => {
      if (err) {
        showToast("데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
        state.isStudentsLoading = false;
        render();
        return;
      }
      state.students = (items || []).map(normalizeStudent);
      state.isStudentsLoading = false;
      // 동기화 결과 더 이상 존재하지 않는 학생의 확장행 id 정리
      if (state.expandedRowIds.size > 0) {
        const valid = new Set(state.students.map((s) => s.id));
        state.expandedRowIds.forEach((id) => {
          if (!valid.has(id)) state.expandedRowIds.delete(id);
        });
        Object.keys(state.selectedPaymentGroupByStudent).forEach((id) => {
          if (!valid.has(id)) delete state.selectedPaymentGroupByStudent[id];
        });
        Object.keys(state.expandedSessionPanelByStudent).forEach((id) => {
          if (!valid.has(id)) delete state.expandedSessionPanelByStudent[id];
        });
        Object.keys(state.sessionNotifySelectionByStudent).forEach((id) => {
          if (!valid.has(id)) delete state.sessionNotifySelectionByStudent[id];
        });
        Object.keys(state.editingRenewalEntryByStudent).forEach((id) => {
          if (!valid.has(id)) delete state.editingRenewalEntryByStudent[id];
        });
      }
      render();
      if (!calendarPullRequested) {
        calendarPullRequested = true;
        pullCalendarChanges().catch((err) => console.error("[calendar pull]", err));
      }
    });
  }

  function subscribeToStudentTabs() {
    if (!isDBReady() || typeof window.HaotingDB.subscribeStudentTabs !== "function") {
      state.isStudentTabsLoading = false;
      state.studentTabs = [];
      return;
    }
    if (unsubscribeStudentTabs) {
      unsubscribeStudentTabs();
      unsubscribeStudentTabs = null;
    }
    state.isStudentTabsLoading = true;
    unsubscribeStudentTabs = window.HaotingDB.subscribeStudentTabs((items, err) => {
      if (err) {
        showToast("학생 탭을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
        state.isStudentTabsLoading = false;
        render();
        return;
      }
      state.studentTabs = (items || [])
        .map(normalizeStudentTab)
        .filter(Boolean)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      state.isStudentTabsLoading = false;
      if (
        state.selectedStudentTabId !== "all" &&
        !state.studentTabs.some((tab) => tab.id === state.selectedStudentTabId)
      ) {
        state.selectedStudentTabId = "all";
      }
      render();
    });
  }

  function subscribeToCounselingRecords() {
    if (!isDBReady() || typeof window.HaotingDB.subscribeCounselingRecords !== "function") {
      state.isCounselingLoading = false;
      return;
    }
    if (unsubscribeCounselingRecords) {
      unsubscribeCounselingRecords();
      unsubscribeCounselingRecords = null;
    }
    state.isCounselingLoading = true;
    unsubscribeCounselingRecords = window.HaotingDB.subscribeCounselingRecords((items, err) => {
      if (err) {
        showToast("상담 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
        state.isCounselingLoading = false;
        render();
        return;
      }
      state.counselingRecords = (items || []).map(normalizeCounselingRecord);
      state.isCounselingLoading = false;
      render();
    });
  }

  function clearDataSubscriptions() {
    if (unsubscribeStudents) {
      unsubscribeStudents();
      unsubscribeStudents = null;
    }
    if (unsubscribeStudentTabs) {
      unsubscribeStudentTabs();
      unsubscribeStudentTabs = null;
    }
    if (unsubscribeCounselingRecords) {
      unsubscribeCounselingRecords();
      unsubscribeCounselingRecords = null;
    }
  }

  async function createStudent(draft) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.createStudent(draft);
  }

  async function updateStudent(id, draft) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.updateStudent(id, draft);
  }

  async function deleteStudent(id) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.deleteStudent(id);
  }

  async function createStudentTab(draft) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.createStudentTab(draft);
  }

  async function deleteStudentTab(id) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.deleteStudentTab(id);
  }

  async function createCounselingRecord(draft) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.createCounselingRecord(draft);
  }

  async function updateCounselingRecord(id, draft) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.updateCounselingRecord(id, draft);
  }

  async function deleteCounselingRecord(id) {
    if (!isDBReady()) throw new Error("Firestore 가 준비되지 않았습니다.");
    return window.HaotingDB.deleteCounselingRecord(id);
  }

  /**
   * Firestore 가 비어 있을 때만 1회 시드합니다.
   *  - localStorage 에 이전 버전 데이터가 남아 있다면 그것을 끌어올립니다.
   *  - 아니면 코드에 정의된 더미 학생 3명을 넣어 줍니다.
   */
  async function seedFirestoreOnce() {
    if (!isDBReady()) return;

    let localFallback = [];
    try {
      const raw = localStorage.getItem(LEGACY_STUDENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          localFallback = parsed.map(normalizeStudent);
        }
      }
    } catch {
      /* 깨진 로컬 데이터는 무시 */
    }

    try {
      const result = await window.HaotingDB.seedIfEmpty({
        localFallback,
        dummies: DUMMY_STUDENTS,
      });
      if (result && result.seeded && result.source === "local") {
        // 마이그레이션 성공: 로컬 키는 안전을 위해 즉시 삭제하지 않고 보존합니다.
        showToast("이전 기기 데이터를 Firebase 로 옮겼습니다.");
      }
    } catch (err) {
      console.error("[seedFirestoreOnce]", err);
    }
  }

  function isDBReady() {
    return !!window.HaotingDB && window.HaotingDB.isReady();
  }

  /* ==========================================================
   * 4. 유틸
   * ========================================================== */
  function generateId() {
    return "stu-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCurrency(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "₩0";
    return new Intl.NumberFormat("ko-KR", {
      style: "currency",
      currency: "KRW",
      maximumFractionDigits: 0,
    }).format(n);
  }

  function formatNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "0";
    return new Intl.NumberFormat("ko-KR").format(n);
  }

  // ₩ 표기 + 한국식 단위(만/억) 압축. 차트 라벨 등 좁은 영역에서 사용.
  function formatCompactCurrency(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n === 0) return "-";
    if (n >= 100000000) {
      const v = n / 100000000;
      return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}억원`;
    }
    if (n >= 10000) {
      const v = n / 10000;
      return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}만원`;
    }
    return formatCurrency(n);
  }

  function formatDate(value) {
    if (!value) return "-";
    const trimmed = String(value).trim();
    if (!trimmed) return "-";
    const d = new Date(trimmed);
    if (Number.isNaN(d.getTime())) return trimmed;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd}`;
  }

  function dateObjectToISO(d) {
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatDateFromDateObject(d) {
    const iso = dateObjectToISO(d);
    return iso ? formatDate(iso) : "-";
  }

  function formatCountWithUnit(value, unit) {
    const n = Number(value);
    return Number.isFinite(n) ? `${formatNumber(n)}${unit}` : "-";
  }

  function formatCurrencyOrDash(value) {
    const n = Number(value);
    return Number.isFinite(n) ? formatCurrency(n) : "-";
  }

  function getStudentStatusLabel(student) {
    return student && student.isActive ? "현재 수강 중" : "휴원·퇴원";
  }

  function todayISO() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  /** 입력 중이거나 블러 시에도 010- 로 시작하면 하이픈을 끼워 넣습니다 (11자 완성 시 최종 형식). */
  function formatContactAsTyping(raw) {
    const d = String(raw || "").replace(/\D/g, "").slice(0, 11);
    if (!d.startsWith("010")) return d;
    if (d.length <= 3) return d;
    if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  }

  /** 010 휴대폰: 010-xxxx-xxxx 로 정규화 (미완성이면 진행 형태 유지). 그 외는 숫자만 정리합니다. */
  function normalizeKoreanMobileContact(raw) {
    const d = String(raw || "").replace(/\D/g, "");
    if (d.startsWith("010")) return formatContactAsTyping(d);
    return d || String(raw || "").trim();
  }

  function getTodayWeekdayKor() {
    return WEEKDAYS[new Date().getDay()];
  }

  // KPI 카드 등에 학생 이름을 짧게 표기. 0명이면 null 을 반환해 호출 측에서 fallback 처리.
  function formatStudentNames(students, maxShown = 2) {
    if (!Array.isArray(students) || students.length === 0) return null;
    const names = students.map((s) => s.name).filter(Boolean);
    if (names.length === 0) return null;
    if (names.length <= maxShown) return names.join(", ");
    return `${names.slice(0, maxShown).join(", ")} 외 ${names.length - maxShown}명`;
  }

  /** 스케줄 요일 중 "유동"을 제외한 주당 실제 수업 횟수. 요일 정보가 없으면 주 1회로 보수적으로 추정합니다. */
  function getStudentSessionsPerWeek(student) {
    const days = Array.isArray(student && student.scheduleDays)
      ? student.scheduleDays.filter((d) => String(d).trim() !== SCHEDULE_FLEXIBLE_DAY)
      : [];
    return days.length > 0 ? days.length : 1;
  }

  // 오늘 기준 남은 회차(등록 회차 - 완료 회차) / 주당 수업 횟수 ≒ 결제(갱신) 예정일.
  // 등록일 기준이 아니라 "남은 기간" 기준으로 계산해, 완료·취소된 회차 진행 속도를 반영합니다.
  // 데이터가 부족하면 null.
  function estimateClassEndDate(student) {
    if (!student) return null;
    const totalSessions = Math.max(0, Number(student.registeredSessions) || 0);
    if (totalSessions <= 0) return null;
    const completed = getStudentSessionCount(student);
    const remaining = totalSessions - completed;
    const today = new Date();
    if (remaining <= 0) return today;
    const perWeek = getStudentSessionsPerWeek(student);
    const weeks = remaining / perWeek;
    const end = new Date(today);
    end.setDate(end.getDate() + Math.ceil(weeks * 7));
    return end;
  }

  // 활동 중인 학생 중, 예상 종료일이 이번달 말까지(이미 지났더라도 포함)인 경우.
  function isRenewalDueThisMonth(student) {
    if (!student || !student.isActive) return false;
    const end = estimateClassEndDate(student);
    if (!end) return false;
    const today = new Date();
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);
    return end <= endOfMonth;
  }

  function filterStudentsByDashboard(list, dashboardFilter) {
    if (!dashboardFilter) return list;
    if (dashboardFilter === "today-class") {
      const todayWeekday = getTodayWeekdayKor();
      return list.filter((s) => {
        if (!s.isActive || !Array.isArray(s.scheduleDays) || s.scheduleDays.length === 0) return false;
        const onlyFlexible =
          s.scheduleDays.length === 1 && String(s.scheduleDays[0]).trim() === SCHEDULE_FLEXIBLE_DAY;
        if (onlyFlexible) return false;
        return s.scheduleDays.includes(todayWeekday);
      });
    }
    if (dashboardFilter === "renewal-due") {
      return list.filter((s) => isRenewalDueThisMonth(s));
    }
    return list;
  }

  function showToast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.classList.remove("show");
    }, 1800);
  }

  /* ==========================================================
   * 5. 라우팅 / 렌더링
   * ========================================================== */
  function navigate(route) {
    state.route = route;
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.route === route);
    });
    // Sheets has no realtime push like Firestore's onSnapshot, so fetch once per
    // route-entry here (not inside render(), which fires on nearly every input).
    if (route === "records") {
      if (!state.homeworkRecordsLoadedOnce && !state.homeworkRecordsLoading) loadHomeworkRecords();
      if (!state.studyRecordsLoadedOnce && !state.studyRecordsLoading) loadStudyRecords();
    }
    render();
  }

  function render() {
    const main = document.getElementById("main-view");
    if (!main) return;

    if (state.route === "students") {
      main.innerHTML = renderStudentsView();
      bindStudentsViewEvents();
    } else if (state.route === "calendar") {
      main.innerHTML = renderCalendarView();
      bindCalendarViewEvents();
    } else if (state.route === "sales") {
      main.innerHTML = renderSalesView();
      bindSalesViewEvents();
    } else if (state.route === "counseling") {
      main.innerHTML = renderCounselingView();
      bindCounselingViewEvents();
    } else if (state.route === "records") {
      main.innerHTML = renderRecordsView();
      bindRecordsViewEvents();
    }

    syncStudentDetailModal();
    syncStudentRecordsModal();
    syncCounselingDetailModal();
    syncRefundSheetModal();
  }

  function bindSalesViewEvents() {
    const toggleInput = document.getElementById("sales-active-only");
    if (toggleInput) {
      toggleInput.addEventListener("change", (e) => {
        state.salesFilter = e.target.checked ? "active" : "all";
        render();
      });
    }
    document.querySelectorAll("[data-chart-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.salesChartMode = btn.dataset.chartMode === "count" ? "count" : "revenue";
        render();
      });
    });
  }

  /* ----------------------------------------------------------
   * 5-3. 상담기록 (학생별 상담 내용 CRUD)
   * ---------------------------------------------------------- */
  function renderCounselingView() {
    const d = state.counselingDraft;
    const draftDate = d.date || todayISO();
    const isEditing = !!d.id;

    const listRecords = sortCounselingRecords(
      filterCounselingRecords(state.counselingRecords),
      state.counselingSort
    );
    const counselingSortOptionsHtml = COUNSELING_SORT_OPTIONS.map(
      (option) => `
        <option value="${option.value}"${state.counselingSort === option.value ? " selected" : ""}>
          ${option.label}
        </option>
      `
    ).join("");
    const selectedClassFormats = parseClassFormats(d.classFormat);
    const fmtClass = (v) => (selectedClassFormats.includes(v) ? " checked" : "");
    const ichk = (flag) => (d[flag] ? " checked" : "");
    const stats = getCounselingStats(state.counselingRecords);
    const statusOptionsHtml = [
      { value: "all", label: "전체 상담" },
      { value: "registered", label: "등록 완료만" },
      { value: "unregistered", label: "미등록만" },
    ]
      .map(
        (item) =>
          `<option value="${item.value}"${
            state.counselingStatusFilter === item.value ? " selected" : ""
          }>${item.label}</option>`
      )
      .join("");

    const rowsHtml =
      state.isCounselingLoading
        ? `<tr><td colspan="5" class="px-4 py-12 text-center text-sm text-slate-500">
            <i class="fa-solid fa-rotate fa-spin mr-2"></i>불러오는 중…
          </td></tr>`
        : listRecords.length === 0
          ? `<tr><td colspan="5" class="px-4 py-12 text-center text-sm text-slate-500">
              등록된 상담 기록이 없습니다. 아래에서 새로 추가해 보세요.
            </td></tr>`
          : listRecords
              .map((r) => {
                const n = normalizeCounselingRecord(r);
                const linkedStudent = findStudentByContact(n.recordContact);
                const name = getCounselingRecordDisplayName(r);
                const nameCell = name
                  ? escapeHtml(name)
                  : `<span class="text-amber-600">${escapeHtml(r.studentId || "-")}</span>
                     <span class="ml-1 text-[11px] text-slate-500">(학생 목록에 없음)</span>`;
                const preview = escapeHtml(getCounselingListPreview(n));
                const registered = isCounselingRegistered(n);
                const tip = escapeHtml(
                  [n.enrollmentPurpose, n.specialNotes].filter(Boolean).join("\n") || getCounselingListPreview(n)
                );
                return `
              <tr class="counseling-row" data-counseling-id="${escapeHtml(r.id)}">
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${formatDate(
                  n.counselingDate
                )}</td>
                <td class="px-4 py-3 text-sm font-medium text-slate-900 md:px-6">${nameCell}</td>
                <td class="max-w-md px-4 py-3 text-sm text-slate-700 md:px-6">
                  <p class="line-clamp-2 break-words" title="${tip}">${preview || "—"}</p>
                </td>
                <td class="whitespace-nowrap px-4 py-3 md:px-6">
                  <span class="inline-flex items-center gap-1 rounded-full ${
                    registered
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  } px-2.5 py-1 text-[11px] font-medium">
                    <i class="fa-solid ${registered ? "fa-user-check" : "fa-user-clock"} text-[10px]"></i>
                    ${registered ? "등록 완료" : "미등록"}
                  </span>
                </td>
                <td class="whitespace-nowrap px-4 py-3 text-right md:px-6">
                  <button type="button" class="counseling-edit inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-brand-600" data-id="${escapeHtml(r.id)}" title="수정" aria-label="수정">
                    <i class="fa-solid fa-pen-to-square"></i>
                  </button>
                  <button type="button" class="counseling-delete inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-600" data-id="${escapeHtml(r.id)}" title="삭제" aria-label="삭제">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </td>
              </tr>`;
              })
              .join("");

    return `
      <section class="mb-6 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">상담기록</h2>
          <p class="mt-1 text-sm text-slate-500">
            수강생 상담 기록지 양식으로 입력한 내용이 저장되며, 학생 등록 여부와 전환 상황도 함께 볼 수 있습니다.
          </p>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label class="sr-only" for="counseling-status-filter">상담 상태 필터</label>
          <select id="counseling-status-filter" class="form-input min-w-[200px] text-sm">
            ${statusOptionsHtml}
          </select>
        </div>
      </section>

      <section class="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p class="text-xs font-medium text-slate-500">전체 상담</p>
          <p class="mt-2 text-xl font-semibold text-slate-900">${formatNumber(stats.total)}건</p>
          <p class="mt-1 text-[11px] text-slate-500">누적 상담 기록</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p class="text-xs font-medium text-slate-500">등록 완료</p>
          <p class="mt-2 text-xl font-semibold text-emerald-700">${formatNumber(stats.registered)}건</p>
          <p class="mt-1 text-[11px] text-slate-500">연락처 연계 또는 수동 체크 기준</p>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p class="text-xs font-medium text-slate-500">전환율</p>
          <p class="mt-2 text-xl font-semibold text-slate-900">${stats.rate.toFixed(1)}%</p>
          <p class="mt-1 text-[11px] text-slate-500">미등록 ${formatNumber(stats.pending)}건</p>
        </div>
      </section>

      <section class="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
        <form id="counseling-form" class="counseling-form-wrap" novalidate>
          <div class="counseling-sheet">
            <header class="counseling-sheet-header">
              <div class="counseling-sheet-header-left">
                <p class="counseling-sheet-brand">하오팅 중국어</p>
                <p class="counseling-sheet-instructor-line">
                  <span class="counseling-sheet-instructor-label">상담자<span class="req">*</span></span>
                  <select
                    name="counselorName"
                    class="counseling-sheet-instructor-input"
                  >
                    ${renderCounselorSelectOptions(d.counselorName)}
                  </select>
                </p>
                <p class="counseling-sheet-instructor-line mt-1">
                  <span class="counseling-sheet-instructor-label">배정 강사</span>
                  <select
                    name="assignedInstructor"
                    class="counseling-sheet-instructor-input"
                  >
                    ${renderInstructorSelectOptions(d.assignedInstructor)}
                  </select>
                </p>
              </div>
              <div class="counseling-sheet-header-center">
                <h3 class="counseling-sheet-title">수강생 상담 기록지</h3>
              </div>
              <div class="counseling-sheet-header-right">
                <span class="counseling-sheet-logo-ring" aria-hidden="true">
                  <img
                    src="./assets/logo.jpg"
                    alt=""
                    class="counseling-sheet-logo-img"
                    style="filter: url(#logo-drop-black)"
                  />
                </span>
              </div>
            </header>

            <div class="counseling-sheet-date-bar">
              <label class="counseling-sheet-date-label" for="counseling-date">상담 날짜<span class="req">*</span></label>
              <input id="counseling-date" name="counselingDate" type="date" required class="counseling-sheet-date-input" value="${escapeHtml(draftDate)}" />
              <label class="counseling-inline ml-auto">
                <input type="checkbox" name="didRegister" value="1"${ichk("didRegister")} />
                상담 후 등록 완료
              </label>
            </div>
            <p class="counseling-sheet-hint">
              학생 관리의 연락처와 같으면 학생 상세에서 상담 목적·목표가 자동으로 연계됩니다.
            </p>

            <div class="counseling-section">
              <div class="counseling-section-bar">
                <span class="counseling-section-num">01</span>
                <span class="counseling-section-title">상담 수강생 정보</span>
              </div>
              <div class="counseling-s01-grid">
                <div class="counseling-field">
                  <label class="counseling-cell-label" for="cf-record-name">이름<span class="req">*</span></label>
                  <input id="cf-record-name" name="recordName" type="text" class="form-input" value="${escapeHtml(d.recordName)}" />
                </div>
                <div class="counseling-field">
                  <span class="counseling-cell-label">성별</span>
                  <div class="counseling-radio-row">
                    <label class="counseling-inline"><input type="radio" name="recordGender" value="male"${d.recordGender === "male" ? " checked" : ""} /> 남</label>
                    <label class="counseling-inline"><input type="radio" name="recordGender" value="female"${d.recordGender === "female" ? " checked" : ""} /> 여</label>
                  </div>
                </div>
                <div class="counseling-field">
                  <label class="counseling-cell-label" for="cf-record-contact">연락처<span class="req">*</span></label>
                  <input id="cf-record-contact" name="recordContact" type="text" class="form-input" value="${escapeHtml(
                    d.recordContact
                  )}" inputmode="tel" maxlength="13" placeholder="010-1234-5678" />
                </div>
                <div class="counseling-field counseling-field-span2">
                  <span class="counseling-cell-label">희망 수업 방식<span class="req">*</span></span>
                  <p class="mb-1 text-[11px] text-slate-500">복수 선택 가능합니다.</p>
                  <div class="counseling-ch-row counseling-ch-row-wrap">
                    ${COUNSELING_CLASS_FORMAT_OPTIONS.map(
                      (option) => `
                        <label class="counseling-inline">
                          <input type="checkbox" name="classFormat" value="${escapeHtml(option)}"${fmtClass(option)} />
                          ${escapeHtml(option)}
                        </label>
                      `
                    ).join("")}
                  </div>
                </div>
                <div class="counseling-field counseling-field-span2">
                  <label class="counseling-cell-label" for="cf-record-region">지역<span class="req">*</span></label>
                  <input id="cf-record-region" name="recordRegion" type="text" class="form-input" value="${escapeHtml(d.recordRegion)}" />
                </div>
              </div>
            </div>

            <div class="counseling-section">
              <div class="counseling-section-bar">
                <span class="counseling-section-num">02</span>
                <span class="counseling-section-title">상담 요청 경로</span>
              </div>
              <div class="counseling-ch-row counseling-ch-row-wrap">
                <label class="counseling-inline"><input type="checkbox" name="chBanner" value="1"${ichk("chBanner")} /> 현수막 / 전단지</label>
                <label class="counseling-inline"><input type="checkbox" name="chInternet" value="1"${ichk("chInternet")} /> 인터넷 서칭</label>
                <label class="counseling-inline counseling-ch-grow">
                  <input type="checkbox" name="chReferral" value="1"${ichk("chReferral")} /> 지인 소개
                  <input type="text" name="chReferralName" class="counseling-line-input" value="${escapeHtml(d.chReferralName)}" placeholder="소개자" />
                </label>
                <label class="counseling-inline counseling-ch-grow">
                  <input type="checkbox" name="chOther" value="1"${ichk("chOther")} /> 기타
                  <input type="text" name="chOtherDetail" class="counseling-line-input counseling-line-input-wide" value="${escapeHtml(d.chOtherDetail)}" placeholder="내용" />
                </label>
              </div>
            </div>

            <div class="counseling-section">
              <div class="counseling-section-bar">
                <span class="counseling-section-num">03</span>
                <span class="counseling-section-title">상담 개요</span>
              </div>
              <table class="counseling-overview-table" aria-label="상담 개요">
                <tbody>
                  <tr>
                    <th scope="row">학습 경험<br /><span class="counseling-th-sub">(현재 실력)</span></th>
                    <td><textarea name="learningExperience" class="form-input counseling-textarea" rows="3">${escapeHtml(d.learningExperience)}</textarea></td>
                  </tr>
                  <tr>
                    <th scope="row">수강 목적</th>
                    <td><textarea name="enrollmentPurpose" class="form-input counseling-textarea" rows="3">${escapeHtml(d.enrollmentPurpose)}</textarea></td>
                  </tr>
                  <tr>
                    <th scope="row">관심 분야</th>
                    <td>
                      <p class="counseling-interest-hint">회화 · 자격증 · 취업 · 여행 · 리마인드 · 감각유지 · 기타 중 해당 항목을 선택하세요.</p>
                      <div class="counseling-ch-row counseling-ch-row-wrap">
                        <label class="counseling-inline"><input type="checkbox" name="intConversation" value="1"${ichk("intConversation")} /> 회화</label>
                        <label class="counseling-inline"><input type="checkbox" name="intCertification" value="1"${ichk("intCertification")} /> 자격증</label>
                        <label class="counseling-inline"><input type="checkbox" name="intEmployment" value="1"${ichk("intEmployment")} /> 취업</label>
                        <label class="counseling-inline"><input type="checkbox" name="intTravel" value="1"${ichk("intTravel")} /> 여행</label>
                        <label class="counseling-inline"><input type="checkbox" name="intRemind" value="1"${ichk("intRemind")} /> 리마인드</label>
                        <label class="counseling-inline"><input type="checkbox" name="intMaintain" value="1"${ichk("intMaintain")} /> 감각유지</label>
                        <label class="counseling-inline counseling-ch-grow">
                          <input type="checkbox" name="intOther" value="1"${ichk("intOther")} /> 기타
                          <input type="text" name="intOtherDetail" class="counseling-line-input counseling-line-input-wide" value="${escapeHtml(d.intOtherDetail)}" placeholder="내용" />
                        </label>
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">수강 목표<br /><span class="counseling-th-sub">(목표 기간)</span></th>
                    <td><textarea name="goalWithPeriod" class="form-input counseling-textarea" rows="2">${escapeHtml(d.goalWithPeriod)}</textarea></td>
                  </tr>
                  <tr>
                    <th scope="row">가능 수업 시간대</th>
                    <td><textarea name="availableTimes" class="form-input counseling-textarea" rows="2">${escapeHtml(d.availableTimes)}</textarea></td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="counseling-section">
              <div class="counseling-section-bar">
                <span class="counseling-section-num">04</span>
                <span class="counseling-section-title">기타 특이사항</span>
              </div>
              <textarea name="specialNotes" class="form-input counseling-textarea counseling-textarea-tall" rows="4" placeholder="추가로 남길 내용을 입력하세요.">${escapeHtml(d.specialNotes)}</textarea>
            </div>

            <p class="counseling-sheet-footer">하오팅 중국어 상담일지</p>
          </div>

          <div class="counseling-form-actions">
            ${
              isEditing
                ? `<button type="button" id="counseling-cancel-edit" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
                    수정 취소
                  </button>`
                : ""
            }
            <button type="submit" id="counseling-submit" class="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700">
              <i class="fa-solid fa-floppy-disk"></i>
              <span id="counseling-submit-label">${isEditing ? "변경 저장" : "기록 저장"}</span>
            </button>
          </div>
        </form>
      </section>

      ${renderGenderFilterBar({
        filterKey: "counseling-gender-filter",
        activeValue: state.counselingGenderFilter,
        countFn: (key) =>
          countCounselingByGender(
            filterCounselingRecords(state.counselingRecords, { exceptGender: true }),
            key
          ),
        title: "성별",
        description: "",
        buttonClass: "counseling-gender-filter-btn",
      })}

      <section class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm md:px-6">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div class="min-w-0 flex-1">
            <label class="sr-only" for="counseling-search-input">이름 검색</label>
            <div class="relative">
              <i class="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"></i>
              <input
                id="counseling-search-input"
                type="search"
                value="${escapeHtml(state.counselingKeyword)}"
                placeholder="이름·연락처·상담자·지역 검색"
                class="form-input w-full pl-9"
              />
            </div>
          </div>
          <div class="flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
            <div class="w-full sm:w-44">
              <label class="sr-only" for="counseling-sort-select">정렬</label>
              <select id="counseling-sort-select" class="form-input w-full text-sm">
                ${counselingSortOptionsHtml}
              </select>
            </div>
            <div class="w-full sm:w-44">
              <label class="sr-only" for="counseling-month-filter">월별 보기</label>
              <input
                id="counseling-month-filter"
                type="month"
                class="form-input w-full text-sm"
                value="${escapeHtml(state.counselingMonthFilter)}"
              />
            </div>
            ${
              state.counselingMonthFilter
                ? `<button
                    type="button"
                    id="btn-clear-counseling-month"
                    class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <i class="fa-solid fa-xmark"></i>
                    전체 기간
                  </button>`
                : ""
            }
          </div>
        </div>
        ${
          state.counselingMonthFilter
            ? `<p class="mt-3 text-xs text-brand-700">
                <strong>${escapeHtml(formatCounselingMonthLabel(state.counselingMonthFilter))}</strong> 상담 기록만 표시 중
              </p>`
            : ""
        }
      </section>

      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="border-b border-slate-200 px-4 py-4 md:px-6">
          <h3 class="text-base font-semibold text-slate-900">상담 기록 목록</h3>
          <p class="mt-0.5 text-xs text-slate-500">
            ${escapeHtml(
              COUNSELING_SORT_OPTIONS.find((item) => item.value === state.counselingSort)?.label ||
                "상담일 최신순"
            )} · ${formatNumber(listRecords.length)}건 표시
          </p>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50">
              <tr class="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th class="whitespace-nowrap px-4 py-3 md:px-6">상담일</th>
                <th class="whitespace-nowrap px-4 py-3 md:px-6">이름</th>
                <th class="px-4 py-3 md:px-6">요약</th>
                <th class="whitespace-nowrap px-4 py-3 md:px-6">등록 여부</th>
                <th class="whitespace-nowrap px-4 py-3 text-right md:px-6"><span class="sr-only">작업</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function bindCounselingViewEvents() {
    const filterSel = document.getElementById("counseling-status-filter");
    if (filterSel) {
      filterSel.addEventListener("change", () => {
        state.counselingStatusFilter = String(filterSel.value || "all");
        render();
      });
    }

    document.querySelectorAll(".counseling-gender-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.counselingGenderFilter = String(btn.dataset.counselingGenderFilter || "all");
        render();
      });
    });

    const counselingSearchInput = document.getElementById("counseling-search-input");
    if (counselingSearchInput) {
      counselingSearchInput.addEventListener("compositionstart", () => {
        counselingSearchComposing = true;
      });
      counselingSearchInput.addEventListener("compositionend", (e) => {
        counselingSearchComposing = false;
        state.counselingKeyword = e.target.value;
        render();
      });
      counselingSearchInput.addEventListener("input", (e) => {
        state.counselingKeyword = e.target.value;
        if (counselingSearchComposing) return;
        const cursorPos = e.target.selectionStart;
        render();
        const next = document.getElementById("counseling-search-input");
        if (next) {
          next.focus();
          try {
            next.setSelectionRange(cursorPos, cursorPos);
          } catch (_) {}
        }
      });
    }

    const counselingSortSelect = document.getElementById("counseling-sort-select");
    if (counselingSortSelect) {
      counselingSortSelect.addEventListener("change", () => {
        state.counselingSort = String(counselingSortSelect.value || "default");
        render();
      });
    }

    const counselingMonthFilter = document.getElementById("counseling-month-filter");
    if (counselingMonthFilter) {
      counselingMonthFilter.addEventListener("change", () => {
        state.counselingMonthFilter = String(counselingMonthFilter.value || "").trim();
        render();
      });
    }

    const clearCounselingMonthBtn = document.getElementById("btn-clear-counseling-month");
    if (clearCounselingMonthBtn) {
      clearCounselingMonthBtn.addEventListener("click", () => {
        state.counselingMonthFilter = "";
        render();
      });
    }

    const contactInput = document.getElementById("cf-record-contact");
    if (contactInput) {
      contactInput.addEventListener("input", () => {
        contactInput.value = formatContactAsTyping(contactInput.value);
      });
      contactInput.addEventListener("blur", () => {
        contactInput.value = normalizeKoreanMobileContact(contactInput.value);
      });
    }

    const cancelBtn = document.getElementById("counseling-cancel-edit");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        state.counselingDraft = emptyCounselingDraft();
        render();
      });
    }

    document.querySelectorAll(".counseling-edit").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        const rec = state.counselingRecords.find((r) => r.id === id);
        if (!rec) return;
        state.counselingDraft = counselingRecordToDraft(rec);
        render();
        document.getElementById("cf-record-name")?.focus();
      });
    });

    document.querySelectorAll(".counseling-delete").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        const rec = state.counselingRecords.find((r) => r.id === id);
        const name = rec ? rec.recordName || getStudentNameById(rec.studentId) : "";
        openConfirm({
          title: "상담 기록을 삭제할까요?",
          message: name
            ? `${name} 님의 이 상담 기록을 삭제합니다.`
            : "이 상담 기록을 삭제합니다.",
          onConfirm: async () => {
            try {
              await deleteCounselingRecord(id);
              if (state.counselingDraft.id === id) {
                state.counselingDraft = emptyCounselingDraft();
              }
              showToast("상담 기록이 삭제되었습니다.");
              render();
            } catch (err) {
              console.error("[deleteCounselingRecord]", err);
              showToast("삭제에 실패했습니다. Firestore 규칙과 네트워크를 확인해 주세요.");
            }
          },
        });
      });
    });

    document.querySelectorAll(".counseling-row").forEach((row) => {
      row.addEventListener("click", () => {
        const id = row.dataset.counselingId;
        openCounselingDetailModal(id);
      });
    });

    const form = document.getElementById("counseling-form");
    if (form) {
      form.addEventListener("keydown", (e) => {
        const target = e.target;
        const tagName = target && target.tagName ? String(target.tagName).toUpperCase() : "";
        if (e.key === "Enter" && tagName !== "TEXTAREA") {
          e.preventDefault();
        }
      });
      form.addEventListener("submit", handleCounselingFormSubmit);
    }
  }

  function collectCounselingFieldsFromForm(form) {
    const val = (name) => String(form.elements[name]?.value ?? "").trim();
    const chk = (name) => !!form.elements[name]?.checked;
    const classFormat = formatClassFormats(
      Array.from(form.querySelectorAll('input[name="classFormat"]:checked')).map((input) =>
        String(input.value || "").trim()
      )
    );
    return {
      counselorName: val("counselorName"),
      assignedInstructor: val("assignedInstructor"),
      recordGender: normalizeGender(val("recordGender")),
      recordName: val("recordName"),
      recordContact: normalizeKoreanMobileContact(val("recordContact")),
      recordRegion: val("recordRegion"),
      classFormat,
      didRegister: chk("didRegister"),
      chBanner: chk("chBanner"),
      chInternet: chk("chInternet"),
      chReferral: chk("chReferral"),
      chReferralName: val("chReferralName"),
      chOther: chk("chOther"),
      chOtherDetail: val("chOtherDetail"),
      learningExperience: val("learningExperience"),
      enrollmentPurpose: val("enrollmentPurpose"),
      intConversation: chk("intConversation"),
      intCertification: chk("intCertification"),
      intEmployment: chk("intEmployment"),
      intTravel: chk("intTravel"),
      intRemind: chk("intRemind"),
      intMaintain: chk("intMaintain"),
      intOther: chk("intOther"),
      intOtherDetail: val("intOtherDetail"),
      goalWithPeriod: val("goalWithPeriod"),
      availableTimes: val("availableTimes"),
      specialNotes: val("specialNotes"),
    };
  }

  async function handleCounselingFormSubmit(e) {
    e.preventDefault();
    if (!isDBReady()) {
      showToast("Firebase 연결을 확인해 주세요.");
      return;
    }

    const form = e.currentTarget;
    const counselingDate = String(form.elements.counselingDate?.value || "").trim();
    const counselorName = String(form.elements.counselorName?.value || "").trim();
    const recordName = String(form.elements.recordName?.value || "").trim();
    const recordContact = String(form.elements.recordContact?.value || "").trim();
    const recordRegion = String(form.elements.recordRegion?.value || "").trim();
    const classFormat = formatClassFormats(
      Array.from(form.querySelectorAll('input[name="classFormat"]:checked')).map((input) =>
        String(input.value || "").trim()
      )
    );

    const missingLabels = [];
    if (!counselorName) missingLabels.push("상담자");
    if (!counselingDate) missingLabels.push("상담 날짜");
    if (!recordName) missingLabels.push("상담 수강생 이름");
    if (!recordContact) missingLabels.push("상담 수강생 연락처");
    if (!classFormat) missingLabels.push("희망 수업 방식");
    if (!recordRegion) missingLabels.push("상담 수강생 지역");

    if (missingLabels.length > 0) {
      showToast(`필수 항목을 입력해 주세요: ${missingLabels.join(", ")}`);
      if (!counselorName) {
        form.elements.counselorName?.focus();
      } else if (!counselingDate) {
        form.elements.counselingDate?.focus();
      } else if (!recordName) {
        form.elements.recordName?.focus();
      } else if (!recordContact) {
        form.elements.recordContact?.focus();
      } else if (!classFormat) {
        const firstCheckbox = form.querySelector('input[name="classFormat"]');
        firstCheckbox?.focus();
      } else if (!recordRegion) {
        form.elements.recordRegion?.focus();
      }
      return;
    }

    if (form.elements.recordContact) {
      form.elements.recordContact.value = normalizeKoreanMobileContact(form.elements.recordContact.value);
    }

    if (counselingFormSubmitting) {
      showToast("저장 처리 중입니다. 잠시만 기다려 주세요.");
      return;
    }
    counselingFormSubmitting = true;
    const submitBtn = document.getElementById("counseling-submit");
    if (submitBtn) submitBtn.disabled = true;

    const editingId = state.counselingDraft.id;
    const fields = collectCounselingFieldsFromForm(form);
    const payload = Object.assign(
      {
        studentId: state.counselingDraft.studentId || "",
        counselingDate,
      },
      fields
    );

    try {
      if (editingId) {
        await updateCounselingRecord(editingId, payload);
        showToast("상담 기록이 수정되었습니다.");
      } else {
        await createCounselingRecord(payload);
        showToast("상담 기록이 추가되었습니다.");
      }
      state.counselingDraft = emptyCounselingDraft();
      render();
    } catch (err) {
      console.error("[handleCounselingFormSubmit]", err);
      showToast("저장에 실패했습니다. Firestore 규칙과 네트워크를 확인해 주세요.");
    } finally {
      counselingFormSubmitting = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  /* ----------------------------------------------------------
   * 5-0. 숙제·학습 기록 화면 (구글 스프레드시트 연동 — 시트가 원본 데이터)
   * 두 선생님이 이미 쓰시던 시트의 "숙제 기록"/"학습 기록" 탭 구조를 그대로 따라가는
   * 독립된 두 화면으로 구성됩니다.
   * ---------------------------------------------------------- */
  const STUDY_CLASS_TYPES = ["일반 회화반", "자격증반"];
  // 숙제/학습 기록의 "등록 회차"는 선택 목록이 아니라 숫자를 직접 입력합니다.
  // 예전 기록에 "8회"처럼 저장된 값도 숫자만 남겨 보여줍니다.
  function normalizeRegisteredSessionsValue(value) {
    return String(value ?? "").replace(/회$/, "").trim();
  }

  function isValidRegisteredSessions(value) {
    const v = normalizeRegisteredSessionsValue(value);
    return v === "" || (/^\d+$/.test(v) && Number(v) > 0);
  }

  function renderRegisteredSessionsInput(fieldPrefix, value) {
    return `<input id="${fieldPrefix}-registered-sessions" name="registeredSessions" type="number" inputmode="numeric" min="1" step="1" class="form-input" placeholder="예: 8" value="${escapeHtml(
      normalizeRegisteredSessionsValue(value)
    )}" />`;
  }
  const STUDY_LEVEL_OPTIONS = ["좋음", "보통", "부족"];
  const STUDY_ATTENDANCE_OPTIONS = ["출석", "결석", "보강"];
  const HOMEWORK_SUBMITTED_OPTIONS = ["완료", "미제출"];
  const HOMEWORK_CHECKED_OPTIONS = ["확인 완료", "미확인", "재제출 필요"];
  const HOMEWORK_RECHECK_OPTIONS = ["필요", "불필요"];

  // Shared by both the homework and study views below (and by any future
  // sheet-backed record view) — kept name-neutral rather than tied to one feature.
  function renderStudentSelectOptions(currentId) {
    const sorted = state.students
      .slice()
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko"));
    const options = ['<option value="">학생 선택</option>'];
    sorted.forEach((s) => {
      options.push(
        `<option value="${escapeHtml(s.id)}"${currentId === s.id ? " selected" : ""}>${escapeHtml(
          s.name || "이름 없음"
        )}</option>`
      );
    });
    return options.join("");
  }

  function renderSelectField(id, name, options, currentValue, required) {
    const optionsHtml = options
      .map(
        (opt) =>
          `<option value="${escapeHtml(opt)}"${currentValue === opt ? " selected" : ""}>${escapeHtml(opt)}</option>`
      )
      .join("");
    return `
      <select id="${id}" name="${name}" class="form-input"${required ? " required" : ""}>
        <option value="">선택</option>
        ${optionsHtml}
      </select>
    `;
  }

  function findStudentByName(name) {
    return state.students.find((s) => s.name === name) || null;
  }

  function findStudentById(id) {
    return state.students.find((s) => s.id === id) || null;
  }

  function sortRecordsByDateDesc(records) {
    return records.slice().sort((a, b) => String(b.classDate || "").localeCompare(String(a.classDate || "")));
  }

  // Banner shown above both the homework and study tables — identical markup for
  // both, parameterized only by which sheet-sync state it's reporting on.
  function renderSheetSyncBanner({ skipped, error }) {
    if (skipped) {
      return `<div class="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <i class="fa-solid fa-triangle-exclamation mr-1.5"></i>
          구글 스프레드시트 연동이 아직 설정되지 않았습니다. README 의 "Google Calendar / Sheets 연동 설정" 안내를 참고해 환경변수를 등록해 주세요.
        </div>`;
    }
    if (error) {
      return `<div class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <i class="fa-solid fa-circle-exclamation mr-1.5"></i>${escapeHtml(error)}
          </div>`;
    }
    return `<div class="mb-4 text-xs text-slate-500">
            <i class="fa-solid fa-circle-info mr-1"></i>
            실시간 반영이 아니므로, 다른 화면/기기에서 변경한 내용은 새로고침 버튼을 눌러야 보입니다.
          </div>`;
  }

  // Thin per-feature fetch wrappers over the shared CRUD shape (list/create/update/
  // delete against one REST base path) — the network/error-handling logic used to be
  // hand-copied per feature; only the base path differs now.
  function createRecordApi(basePath) {
    async function throwOnError(res, verb) {
      if (res.ok) return res.json();
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `${verb} failed ${res.status}`);
    }
    return {
      list: async () => fetch(basePath, { headers: await internalApiHeaders() }),
      create: async (payload) =>
        fetch(basePath, { method: "POST", headers: await internalApiHeaders(), body: JSON.stringify(payload) }).then(
          (res) => throwOnError(res, "create")
        ),
      update: async (id, payload) =>
        fetch(`${basePath}/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: await internalApiHeaders(),
          body: JSON.stringify(payload),
        }).then((res) => throwOnError(res, "update")),
      remove: async (id) =>
        fetch(`${basePath}/${encodeURIComponent(id)}`, { method: "DELETE", headers: await internalApiHeaders() }).then(
          (res) => throwOnError(res, "delete")
        ),
    };
  }

  const homeworkApi = createRecordApi("/api/homework-records");
  const studyApi = createRecordApi("/api/study-records");

  /* ----------------------------------------------------------
   * 5-0a. 숙제 기록 화면
   * ---------------------------------------------------------- */

  async function loadHomeworkRecords() {
    state.homeworkRecordsLoading = true;
    state.homeworkRecordsError = null;
    render();
    try {
      const res = await homeworkApi.list();
      if (!res.ok) throw new Error(`load failed ${res.status}`);
      const data = await res.json();
      state.homeworkRecords = Array.isArray(data.records) ? data.records : [];
      state.homeworkRecordsSkipped = !!data.skipped;
      state.homeworkRecordsLoadedOnce = true;
    } catch (err) {
      console.error("[loadHomeworkRecords]", err);
      state.homeworkRecordsError = "숙제 기록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.";
    } finally {
      state.homeworkRecordsLoading = false;
      render();
    }
  }

  function createHomeworkRecord(payload) {
    return homeworkApi.create(payload);
  }

  function updateHomeworkRecord(id, payload) {
    return homeworkApi.update(id, payload);
  }

  function deleteHomeworkRecord(id) {
    return homeworkApi.remove(id);
  }

  function homeworkRecordToDraft(record) {
    const student = findStudentByName(record.studentName);
    return {
      id: record.id || "",
      studentId: student ? student.id : "",
      studentName: record.studentName || "",
      classDate: record.classDate || "",
      registeredSessions: record.registeredSessions || "",
      classType: record.classType || "",
      content: record.content || "",
      homeworkText: record.homeworkText || "",
      submitted: record.submitted || "미제출",
      checked: record.checked || "미확인",
      feedback: record.feedback || "",
      recheck: record.recheck || "",
      nextCheckDate: record.nextCheckDate || "",
      memo: record.memo || "",
    };
  }

  function filterHomeworkRecords(records) {
    const keyword = state.homeworkKeyword.trim().toLowerCase();
    return records.filter((r) => {
      if (state.homeworkStudentFilter !== "all" && r.studentName !== state.homeworkStudentFilter) return false;
      if (state.homeworkClassTypeFilter !== "all" && r.classType !== state.homeworkClassTypeFilter) return false;
      if (keyword) {
        const haystack = [r.studentName, r.content, r.homeworkText, r.feedback, r.memo].join(" ").toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
  }

  function renderHomeworkFormMarkup({ formId, fieldPrefix, submitId, cancelId, d, isEditing }) {
    return `
      <form id="${formId}" novalidate>
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-semibold text-slate-900">${isEditing ? "기록 수정" : "새 기록 추가"}</h3>
          ${isEditing ? `<button type="button" id="${cancelId}" class="text-xs text-slate-500 hover:text-slate-600">수정 취소</button>` : ""}
        </div>
        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-student">학생<span class="text-red-500">*</span></label>
            <select id="${fieldPrefix}-student" name="studentId" class="form-input" required>${renderStudentSelectOptions(d.studentId)}</select>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-class-date">수업 날짜<span class="text-red-500">*</span></label>
            <input id="${fieldPrefix}-class-date" name="classDate" type="date" class="form-input" value="${escapeHtml(d.classDate || todayISO())}" required />
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-registered-sessions">등록 회차</label>
            ${renderRegisteredSessionsInput(fieldPrefix, d.registeredSessions)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-class-type">반 구분</label>
            ${renderSelectField(`${fieldPrefix}-class-type`, "classType", STUDY_CLASS_TYPES, d.classType, false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-submitted">제출 상태</label>
            ${renderSelectField(`${fieldPrefix}-submitted`, "submitted", HOMEWORK_SUBMITTED_OPTIONS, d.submitted || "미제출", false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-checked">확인 상태</label>
            ${renderSelectField(`${fieldPrefix}-checked`, "checked", HOMEWORK_CHECKED_OPTIONS, d.checked || "미확인", false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-recheck">재확인</label>
            ${renderSelectField(`${fieldPrefix}-recheck`, "recheck", HOMEWORK_RECHECK_OPTIONS, d.recheck, false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-next-check-date">다음 확인일</label>
            <input id="${fieldPrefix}-next-check-date" name="nextCheckDate" type="date" class="form-input" value="${escapeHtml(d.nextCheckDate)}" />
          </div>
        </div>
        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-content">수업 내용</label>
            <textarea id="${fieldPrefix}-content" name="content" rows="3" class="form-input">${escapeHtml(d.content)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-homework-text">숙제 작성란</label>
            <textarea id="${fieldPrefix}-homework-text" name="homeworkText" rows="3" class="form-input">${escapeHtml(d.homeworkText)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-feedback">피드백</label>
            <textarea id="${fieldPrefix}-feedback" name="feedback" rows="3" class="form-input">${escapeHtml(d.feedback)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-memo">메모</label>
            <textarea id="${fieldPrefix}-memo" name="memo" rows="3" class="form-input">${escapeHtml(d.memo)}</textarea>
          </div>
        </div>
        <div class="mt-4 flex justify-end">
          <button type="submit" id="${submitId}" class="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700">
            ${isEditing ? "수정 저장" : "기록 추가"}
          </button>
        </div>
      </form>
    `;
  }

  function renderHomeworkView() {
    const d = state.homeworkDraft;
    const isEditing = !!d.id;
    const records = sortRecordsByDateDesc(filterHomeworkRecords(state.homeworkRecords));

    const studentFilterOptions = ['<option value="all">전체 학생</option>']
      .concat(
        state.students
          .slice()
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko"))
          .map(
            (s) =>
              `<option value="${escapeHtml(s.name || "")}"${
                state.homeworkStudentFilter === s.name ? " selected" : ""
              }>${escapeHtml(s.name || "이름 없음")}</option>`
          )
      )
      .join("");

    const classTypeFilterOptions = ['<option value="all">전체 반</option>']
      .concat(
        STUDY_CLASS_TYPES.map(
          (t) =>
            `<option value="${escapeHtml(t)}"${state.homeworkClassTypeFilter === t ? " selected" : ""}>${escapeHtml(t)}</option>`
        )
      )
      .join("");

    const banner = renderSheetSyncBanner({ skipped: state.homeworkRecordsSkipped, error: state.homeworkRecordsError });

    const rowsHtml = state.homeworkRecordsLoading
      ? `<tr><td colspan="7" class="px-4 py-12 text-center text-sm text-slate-500"><i class="fa-solid fa-rotate fa-spin mr-2"></i>불러오는 중…</td></tr>`
      : records.length === 0
        ? `<tr><td colspan="7" class="px-4 py-12 text-center text-sm text-slate-500">등록된 숙제 기록이 없습니다. 아래에서 새로 추가해 보세요.</td></tr>`
        : records
            .map((r) => {
              const submitted = r.submitted === "완료";
              const checked = r.checked === "확인 완료";
              return `
              <tr>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${formatDate(r.classDate)}</td>
                <td class="px-4 py-3 text-sm font-medium md:px-6">${
                  r.studentName
                    ? `<button type="button" class="records-row-student-name text-brand-700 hover:underline" data-student-name="${escapeHtml(r.studentName)}">${escapeHtml(r.studentName)}</button>`
                    : `<span class="text-slate-900">-</span>`
                }</td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${escapeHtml(r.classType || "-")}</td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${escapeHtml(
                  r.registeredSessions ? `${String(r.registeredSessions).replace(/회$/, "")}회` : "-"
                )}</td>
                <td class="whitespace-nowrap px-4 py-3 md:px-6">
                  <span class="inline-flex items-center gap-1 rounded-full ${
                    submitted ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                  } px-2.5 py-1 text-[11px] font-medium">${escapeHtml(r.submitted || "미제출")}</span>
                  <span class="ml-1 inline-flex items-center gap-1 rounded-full ${
                    checked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                  } px-2.5 py-1 text-[11px] font-medium">${escapeHtml(r.checked || "미확인")}</span>
                </td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${escapeHtml(r.recheck || "-")}</td>
                <td class="whitespace-nowrap px-4 py-3 text-right md:px-6">
                  <button type="button" class="homework-edit inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-brand-600" data-id="${escapeHtml(
                    r.id
                  )}" title="수정" aria-label="수정">
                    <i class="fa-solid fa-pen-to-square"></i>
                  </button>
                  <button type="button" class="homework-delete inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-600" data-id="${escapeHtml(
                    r.id
                  )}" title="삭제" aria-label="삭제">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </td>
              </tr>`;
            })
            .join("");

    return `
      <section class="mb-6 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">숙제 기록</h2>
          <p class="mt-1 text-sm text-slate-500">
            수업 회차별 숙제 제출·확인 현황을 기록합니다. 이 화면은 연결된 구글 스프레드시트를 직접 읽고 씁니다.
          </p>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="button" id="homework-refresh-btn" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50">
            <i class="fa-solid fa-rotate${state.homeworkRecordsLoading ? " fa-spin" : ""}"></i>새로고침
          </button>
        </div>
      </section>

      ${banner}

      <section class="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label class="sr-only" for="homework-student-filter">학생 필터</label>
        <select id="homework-student-filter" class="form-input min-w-[180px] text-sm">${studentFilterOptions}</select>
        <label class="sr-only" for="homework-class-type-filter">반 구분 필터</label>
        <select id="homework-class-type-filter" class="form-input min-w-[160px] text-sm">${classTypeFilterOptions}</select>
        <label class="sr-only" for="homework-search-input">검색</label>
        <input id="homework-search-input" type="text" class="form-input min-w-[220px] text-sm" placeholder="수업 내용·숙제·피드백·메모 검색" value="${escapeHtml(
          state.homeworkKeyword
        )}" />
      </section>

      <section class="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
        ${renderHomeworkFormMarkup({
          formId: "homework-form",
          fieldPrefix: "hf",
          submitId: "homework-submit",
          cancelId: "homework-cancel-edit",
          d,
          isEditing,
        })}
      </section>

      <section class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="min-w-full divide-y divide-slate-200">
          <thead class="bg-slate-50">
            <tr>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">수업 날짜</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">학생</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">반 구분</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">등록 회차</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">제출·확인</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">재확인</th>
              <th class="whitespace-nowrap px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rowsHtml}
          </tbody>
        </table>
      </section>
    `;
  }

  function collectHomeworkFieldsFromForm(form) {
    const val = (name) => String(form.elements[name]?.value ?? "").trim();
    return {
      studentId: val("studentId"),
      classDate: val("classDate"),
      registeredSessions: val("registeredSessions"),
      classType: val("classType"),
      content: val("content"),
      homeworkText: val("homeworkText"),
      submitted: val("submitted") || "미제출",
      checked: val("checked") || "미확인",
      feedback: val("feedback"),
      recheck: val("recheck"),
      nextCheckDate: val("nextCheckDate"),
      memo: val("memo"),
    };
  }

  async function handleHomeworkFormSubmit(e, ctx) {
    e.preventDefault();
    const { draftKey = "homeworkDraft", submitBtnId = "homework-submit" } = ctx || {};
    const form = e.currentTarget;
    const fields = collectHomeworkFieldsFromForm(form);

    if (!fields.studentId || !fields.classDate) {
      showToast("학생과 수업 날짜는 필수입니다.");
      if (!fields.studentId) form.elements.studentId?.focus();
      else form.elements.classDate?.focus();
      return;
    }

    if (!isValidRegisteredSessions(fields.registeredSessions)) {
      showToast("등록 회차는 1 이상의 숫자로 입력해 주세요.");
      form.elements.registeredSessions?.focus();
      return;
    }
    fields.registeredSessions = normalizeRegisteredSessionsValue(fields.registeredSessions);

    if (homeworkFormSubmitting) {
      showToast("저장 처리 중입니다. 잠시만 기다려 주세요.");
      return;
    }
    homeworkFormSubmitting = true;
    const submitBtn = document.getElementById(submitBtnId);
    if (submitBtn) submitBtn.disabled = true;

    const editingId = state[draftKey].id;
    const student = findStudentById(fields.studentId);
    const { studentId, ...rest } = fields;
    const payload = Object.assign({}, rest, { studentName: student ? student.name : "" });

    try {
      if (editingId) {
        await updateHomeworkRecord(editingId, payload);
        showToast("숙제 기록이 수정되었습니다.");
      } else {
        await createHomeworkRecord(payload);
        showToast("숙제 기록이 추가되었습니다.");
      }
      state[draftKey] = freshRecordDraft(draftKey, emptyHomeworkDraft);
      await loadHomeworkRecords();
    } catch (err) {
      console.error("[handleHomeworkFormSubmit]", err);
      showToast("저장에 실패했습니다. 구글 시트 연동 설정과 네트워크를 확인해 주세요.");
    } finally {
      homeworkFormSubmitting = false;
      if (submitBtn) submitBtn.disabled = false;
      render();
    }
  }

  function bindHomeworkViewEvents() {
    const refreshBtn = document.getElementById("homework-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => loadHomeworkRecords());
    }

    const studentFilter = document.getElementById("homework-student-filter");
    if (studentFilter) {
      studentFilter.addEventListener("change", () => {
        state.homeworkStudentFilter = String(studentFilter.value || "all");
        render();
      });
    }

    const classTypeFilter = document.getElementById("homework-class-type-filter");
    if (classTypeFilter) {
      classTypeFilter.addEventListener("change", () => {
        state.homeworkClassTypeFilter = String(classTypeFilter.value || "all");
        render();
      });
    }

    const searchInput = document.getElementById("homework-search-input");
    if (searchInput) {
      searchInput.addEventListener("compositionstart", () => {
        homeworkSearchComposing = true;
      });
      searchInput.addEventListener("compositionend", (e) => {
        homeworkSearchComposing = false;
        state.homeworkKeyword = e.target.value;
        render();
      });
      searchInput.addEventListener("input", (e) => {
        state.homeworkKeyword = e.target.value;
        if (homeworkSearchComposing) return;
        const cursorPos = e.target.selectionStart;
        render();
        const next = document.getElementById("homework-search-input");
        if (next) {
          next.focus();
          try {
            next.setSelectionRange(cursorPos, cursorPos);
          } catch (_) {}
        }
      });
    }

    bindHomeworkFormBehaviors({
      fieldPrefix: "hf",
      formId: "homework-form",
      submitId: "homework-submit",
      cancelId: "homework-cancel-edit",
      draftKey: "homeworkDraft",
      editClass: "homework-edit",
      deleteClass: "homework-delete",
    });
  }

  // 폼에 입력 중인 값을 바로 state 의 draft 에 반영합니다. 한 화면에 숙제·학습 폼이 함께 있거나
  // (기록 화면, 학생별 기록 모달) 비동기 로딩으로 render() 가 다시 돌아도 쓰던 내용이 사라지지 않게 합니다.
  // 저장·수정 취소·삭제 후 폼을 비울 때 쓰는 새 draft. 학생별 기록 창의 폼이면
  // 그 창의 학생을 다시 채워 둬서, 이어서 기록할 때 학생 칸이 비지 않게 합니다.
  function freshRecordDraft(draftKey, factory) {
    const draft = factory();
    const isModalDraft = draftKey === "recordsModalHomeworkDraft" || draftKey === "recordsModalStudyDraft";
    if (isModalDraft && state.recordsModalStudentId) draft.studentId = state.recordsModalStudentId;
    return draft;
  }

  function bindFormDraftSync(form, draftKey) {
    if (!form) return;
    const sync = (e) => {
      const el = e.target;
      if (!el || !el.name) return;
      if (e.isTrusted && el.dataset) delete el.dataset.autofilled; // 사용자가 직접 고친 값
      if (!state[draftKey] || !(el.name in state[draftKey])) return;
      state[draftKey] = Object.assign({}, state[draftKey], { [el.name]: el.value });
    };
    form.addEventListener("input", sync);
    form.addEventListener("change", sync);
  }

  function bindHomeworkFormBehaviors({ fieldPrefix, formId, submitId, cancelId, draftKey, editClass, deleteClass }) {
    const studentSelect = document.getElementById(`${fieldPrefix}-student`);
    if (studentSelect) {
      studentSelect.addEventListener("change", () => {
        const student = findStudentById(studentSelect.value);
        const registeredSessionsInput = document.getElementById(`${fieldPrefix}-registered-sessions`);
        // 비어 있거나 앞서 자동으로 채운 값이면 학생의 등록 횟수로 채워 줍니다.
        // 사용자가 직접 입력한 값은 덮어쓰지 않습니다.
        if (!student || !registeredSessionsInput || !(Number(student.registeredSessions) > 0)) return;
        if (registeredSessionsInput.value && registeredSessionsInput.dataset.autofilled !== "1") return;
        registeredSessionsInput.value = String(student.registeredSessions);
        registeredSessionsInput.dispatchEvent(new Event("input", { bubbles: true }));
        registeredSessionsInput.dataset.autofilled = "1";
      });
    }

    const cancelBtn = document.getElementById(cancelId);
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        state[draftKey] = freshRecordDraft(draftKey, emptyHomeworkDraft);
        render();
      });
    }

    document.querySelectorAll(`.${editClass}`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const rec = state.homeworkRecords.find((r) => r.id === id);
        if (!rec) return;
        state[draftKey] = homeworkRecordToDraft(rec);
        render();
        document.getElementById(`${fieldPrefix}-student`)?.focus();
      });
    });

    document.querySelectorAll(`.${deleteClass}`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const rec = state.homeworkRecords.find((r) => r.id === id);
        openConfirm({
          title: "숙제 기록을 삭제할까요?",
          message: rec && rec.studentName ? `${rec.studentName} 님의 이 기록을 삭제합니다.` : "이 기록을 삭제합니다.",
          onConfirm: async () => {
            try {
              await deleteHomeworkRecord(id);
              if (state[draftKey].id === id) state[draftKey] = freshRecordDraft(draftKey, emptyHomeworkDraft);
              showToast("숙제 기록이 삭제되었습니다.");
              await loadHomeworkRecords();
            } catch (err) {
              console.error("[deleteHomeworkRecord]", err);
              showToast("삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.");
            }
          },
        });
      });
    });

    const form = document.getElementById(formId);
    if (form) {
      form.addEventListener("keydown", (e) => {
        const target = e.target;
        const tagName = target && target.tagName ? String(target.tagName).toUpperCase() : "";
        if (e.key === "Enter" && tagName !== "TEXTAREA") {
          e.preventDefault();
        }
      });
      form.addEventListener("submit", (e) => handleHomeworkFormSubmit(e, { draftKey, submitBtnId: submitId }));
      bindFormDraftSync(form, draftKey);
    }
  }

  /* ----------------------------------------------------------
   * 5-0b. 학습 기록 화면
   * ---------------------------------------------------------- */

  async function loadStudyRecords() {
    state.studyRecordsLoading = true;
    state.studyRecordsError = null;
    render();
    try {
      const res = await studyApi.list();
      if (!res.ok) throw new Error(`load failed ${res.status}`);
      const data = await res.json();
      state.studyRecords = Array.isArray(data.records) ? data.records : [];
      state.studyRecordsSkipped = !!data.skipped;
      state.studyRecordsLoadedOnce = true;
    } catch (err) {
      console.error("[loadStudyRecords]", err);
      state.studyRecordsError = "학습 기록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.";
    } finally {
      state.studyRecordsLoading = false;
      render();
    }
  }

  function createStudyRecord(payload) {
    return studyApi.create(payload);
  }

  function updateStudyRecord(id, payload) {
    return studyApi.update(id, payload);
  }

  function deleteStudyRecord(id) {
    return studyApi.remove(id);
  }

  function studyRecordToDraft(record) {
    const student = findStudentByName(record.studentName);
    return {
      id: record.id || "",
      studentId: student ? student.id : "",
      studentName: record.studentName || "",
      classDate: record.classDate || "",
      registeredSessions: record.registeredSessions || "",
      classType: record.classType || "",
      attendance: record.attendance || "",
      topic: record.topic || "",
      goal: record.goal || "",
      content: record.content || "",
      comprehension: record.comprehension || "",
      participation: record.participation || "",
      strengths: record.strengths || "",
      improvement: record.improvement || "",
      nextPlan: record.nextPlan || "",
      teacherMemo: record.teacherMemo || "",
    };
  }

  function filterStudyRecords(records) {
    const keyword = state.studyKeyword.trim().toLowerCase();
    return records.filter((r) => {
      if (state.studyStudentFilter !== "all" && r.studentName !== state.studyStudentFilter) return false;
      if (state.studyClassTypeFilter !== "all" && r.classType !== state.studyClassTypeFilter) return false;
      if (keyword) {
        const haystack = [r.studentName, r.topic, r.goal, r.content, r.strengths, r.improvement, r.nextPlan, r.teacherMemo]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
  }

  function renderStudyFormMarkup({ formId, fieldPrefix, submitId, cancelId, d, isEditing }) {
    return `
      <form id="${formId}" novalidate>
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-semibold text-slate-900">${isEditing ? "기록 수정" : "새 기록 추가"}</h3>
          ${isEditing ? `<button type="button" id="${cancelId}" class="text-xs text-slate-500 hover:text-slate-600">수정 취소</button>` : ""}
        </div>
        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-student">학생<span class="text-red-500">*</span></label>
            <select id="${fieldPrefix}-student" name="studentId" class="form-input" required>${renderStudentSelectOptions(d.studentId)}</select>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-class-date">수업 날짜<span class="text-red-500">*</span></label>
            <input id="${fieldPrefix}-class-date" name="classDate" type="date" class="form-input" value="${escapeHtml(d.classDate || todayISO())}" required />
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-registered-sessions">등록 회차</label>
            ${renderRegisteredSessionsInput(fieldPrefix, d.registeredSessions)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-class-type">반 구분</label>
            ${renderSelectField(`${fieldPrefix}-class-type`, "classType", STUDY_CLASS_TYPES, d.classType, false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-attendance">출결</label>
            ${renderSelectField(`${fieldPrefix}-attendance`, "attendance", STUDY_ATTENDANCE_OPTIONS, d.attendance, false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-comprehension">이해도</label>
            ${renderSelectField(`${fieldPrefix}-comprehension`, "comprehension", STUDY_LEVEL_OPTIONS, d.comprehension, false)}
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-participation">참여도</label>
            ${renderSelectField(`${fieldPrefix}-participation`, "participation", STUDY_LEVEL_OPTIONS, d.participation, false)}
          </div>
        </div>
        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-topic">학습 주제</label>
            <textarea id="${fieldPrefix}-topic" name="topic" rows="2" class="form-input">${escapeHtml(d.topic)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-goal">학습 목표</label>
            <textarea id="${fieldPrefix}-goal" name="goal" rows="2" class="form-input">${escapeHtml(d.goal)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-content">배운 내용</label>
            <textarea id="${fieldPrefix}-content" name="content" rows="3" class="form-input">${escapeHtml(d.content)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-strengths">잘한 점</label>
            <textarea id="${fieldPrefix}-strengths" name="strengths" rows="3" class="form-input">${escapeHtml(d.strengths)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-improvement">보완할 점</label>
            <textarea id="${fieldPrefix}-improvement" name="improvement" rows="3" class="form-input">${escapeHtml(d.improvement)}</textarea>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-next-plan">다음 수업 계획</label>
            <textarea id="${fieldPrefix}-next-plan" name="nextPlan" rows="3" class="form-input">${escapeHtml(d.nextPlan)}</textarea>
          </div>
          <div class="sm:col-span-2">
            <label class="mb-1 block text-xs font-medium text-slate-600" for="${fieldPrefix}-teacher-memo">선생님 메모</label>
            <textarea id="${fieldPrefix}-teacher-memo" name="teacherMemo" rows="3" class="form-input">${escapeHtml(d.teacherMemo)}</textarea>
          </div>
        </div>
        <div class="mt-4 flex justify-end">
          <button type="submit" id="${submitId}" class="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700">
            ${isEditing ? "수정 저장" : "기록 추가"}
          </button>
        </div>
      </form>
    `;
  }

  function renderStudyView() {
    const d = state.studyDraft;
    const isEditing = !!d.id;
    const records = sortRecordsByDateDesc(filterStudyRecords(state.studyRecords));

    const studentFilterOptions = ['<option value="all">전체 학생</option>']
      .concat(
        state.students
          .slice()
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko"))
          .map(
            (s) =>
              `<option value="${escapeHtml(s.name || "")}"${
                state.studyStudentFilter === s.name ? " selected" : ""
              }>${escapeHtml(s.name || "이름 없음")}</option>`
          )
      )
      .join("");

    const classTypeFilterOptions = ['<option value="all">전체 반</option>']
      .concat(
        STUDY_CLASS_TYPES.map(
          (t) => `<option value="${escapeHtml(t)}"${state.studyClassTypeFilter === t ? " selected" : ""}>${escapeHtml(t)}</option>`
        )
      )
      .join("");

    const banner = renderSheetSyncBanner({ skipped: state.studyRecordsSkipped, error: state.studyRecordsError });

    const rowsHtml = state.studyRecordsLoading
      ? `<tr><td colspan="7" class="px-4 py-12 text-center text-sm text-slate-500"><i class="fa-solid fa-rotate fa-spin mr-2"></i>불러오는 중…</td></tr>`
      : records.length === 0
        ? `<tr><td colspan="7" class="px-4 py-12 text-center text-sm text-slate-500">등록된 학습 기록이 없습니다. 아래에서 새로 추가해 보세요.</td></tr>`
        : records
            .map((r) => {
              return `
              <tr>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${formatDate(r.classDate)}</td>
                <td class="px-4 py-3 text-sm font-medium md:px-6">${
                  r.studentName
                    ? `<button type="button" class="records-row-student-name text-brand-700 hover:underline" data-student-name="${escapeHtml(r.studentName)}">${escapeHtml(r.studentName)}</button>`
                    : `<span class="text-slate-900">-</span>`
                }</td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${escapeHtml(r.classType || "-")}</td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${escapeHtml(
                  r.registeredSessions ? `${String(r.registeredSessions).replace(/회$/, "")}회` : "-"
                )}</td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">${escapeHtml(r.attendance || "-")}</td>
                <td class="whitespace-nowrap px-4 py-3 text-sm text-slate-600 md:px-6">이해 ${escapeHtml(
                  r.comprehension || "-"
                )} · 참여 ${escapeHtml(r.participation || "-")}</td>
                <td class="whitespace-nowrap px-4 py-3 text-right md:px-6">
                  <button type="button" class="study-edit inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-brand-600" data-id="${escapeHtml(
                    r.id
                  )}" title="수정" aria-label="수정">
                    <i class="fa-solid fa-pen-to-square"></i>
                  </button>
                  <button type="button" class="study-delete inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-600" data-id="${escapeHtml(
                    r.id
                  )}" title="삭제" aria-label="삭제">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </td>
              </tr>`;
            })
            .join("");

    return `
      <section class="mb-6 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">학습 기록</h2>
          <p class="mt-1 text-sm text-slate-500">
            수업 날짜별 출결·학습 내용·이해도·참여도를 기록합니다. 이 화면은 연결된 구글 스프레드시트를 직접 읽고 씁니다.
          </p>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="button" id="study-refresh-btn" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50">
            <i class="fa-solid fa-rotate${state.studyRecordsLoading ? " fa-spin" : ""}"></i>새로고침
          </button>
        </div>
      </section>

      ${banner}

      <section class="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label class="sr-only" for="study-student-filter">학생 필터</label>
        <select id="study-student-filter" class="form-input min-w-[180px] text-sm">${studentFilterOptions}</select>
        <label class="sr-only" for="study-class-type-filter">반 구분 필터</label>
        <select id="study-class-type-filter" class="form-input min-w-[160px] text-sm">${classTypeFilterOptions}</select>
        <label class="sr-only" for="study-search-input">검색</label>
        <input id="study-search-input" type="text" class="form-input min-w-[220px] text-sm" placeholder="학습 주제·목표·내용·메모 검색" value="${escapeHtml(
          state.studyKeyword
        )}" />
      </section>

      <section class="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
        ${renderStudyFormMarkup({
          formId: "study-form",
          fieldPrefix: "sf",
          submitId: "study-submit",
          cancelId: "study-cancel-edit",
          d,
          isEditing,
        })}
      </section>

      <section class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="min-w-full divide-y divide-slate-200">
          <thead class="bg-slate-50">
            <tr>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">수업 날짜</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">학생</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">반 구분</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">등록 회차</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">출결</th>
              <th class="whitespace-nowrap px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">이해도·참여도</th>
              <th class="whitespace-nowrap px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-500 md:px-6">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${rowsHtml}
          </tbody>
        </table>
      </section>
    `;
  }

  function collectStudyFieldsFromForm(form) {
    const val = (name) => String(form.elements[name]?.value ?? "").trim();
    return {
      studentId: val("studentId"),
      classDate: val("classDate"),
      registeredSessions: val("registeredSessions"),
      classType: val("classType"),
      attendance: val("attendance"),
      topic: val("topic"),
      goal: val("goal"),
      content: val("content"),
      comprehension: val("comprehension"),
      participation: val("participation"),
      strengths: val("strengths"),
      improvement: val("improvement"),
      nextPlan: val("nextPlan"),
      teacherMemo: val("teacherMemo"),
    };
  }

  async function handleStudyFormSubmit(e, ctx) {
    e.preventDefault();
    const { draftKey = "studyDraft", submitBtnId = "study-submit" } = ctx || {};
    const form = e.currentTarget;
    const fields = collectStudyFieldsFromForm(form);

    if (!fields.studentId || !fields.classDate) {
      showToast("학생과 수업 날짜는 필수입니다.");
      if (!fields.studentId) form.elements.studentId?.focus();
      else form.elements.classDate?.focus();
      return;
    }

    if (!isValidRegisteredSessions(fields.registeredSessions)) {
      showToast("등록 회차는 1 이상의 숫자로 입력해 주세요.");
      form.elements.registeredSessions?.focus();
      return;
    }
    fields.registeredSessions = normalizeRegisteredSessionsValue(fields.registeredSessions);

    if (studyFormSubmitting) {
      showToast("저장 처리 중입니다. 잠시만 기다려 주세요.");
      return;
    }
    studyFormSubmitting = true;
    const submitBtn = document.getElementById(submitBtnId);
    if (submitBtn) submitBtn.disabled = true;

    const editingId = state[draftKey].id;
    const student = findStudentById(fields.studentId);
    const { studentId, ...rest } = fields;
    const payload = Object.assign({}, rest, { studentName: student ? student.name : "" });

    try {
      if (editingId) {
        await updateStudyRecord(editingId, payload);
        showToast("학습 기록이 수정되었습니다.");
      } else {
        await createStudyRecord(payload);
        showToast("학습 기록이 추가되었습니다.");
      }
      state[draftKey] = freshRecordDraft(draftKey, emptyStudyDraft);
      await loadStudyRecords();
    } catch (err) {
      console.error("[handleStudyFormSubmit]", err);
      showToast("저장에 실패했습니다. 구글 시트 연동 설정과 네트워크를 확인해 주세요.");
    } finally {
      studyFormSubmitting = false;
      if (submitBtn) submitBtn.disabled = false;
      render();
    }
  }

  function bindStudyViewEvents() {
    const refreshBtn = document.getElementById("study-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => loadStudyRecords());
    }

    const studentFilter = document.getElementById("study-student-filter");
    if (studentFilter) {
      studentFilter.addEventListener("change", () => {
        state.studyStudentFilter = String(studentFilter.value || "all");
        render();
      });
    }

    const classTypeFilter = document.getElementById("study-class-type-filter");
    if (classTypeFilter) {
      classTypeFilter.addEventListener("change", () => {
        state.studyClassTypeFilter = String(classTypeFilter.value || "all");
        render();
      });
    }

    const searchInput = document.getElementById("study-search-input");
    if (searchInput) {
      searchInput.addEventListener("compositionstart", () => {
        studySearchComposing = true;
      });
      searchInput.addEventListener("compositionend", (e) => {
        studySearchComposing = false;
        state.studyKeyword = e.target.value;
        render();
      });
      searchInput.addEventListener("input", (e) => {
        state.studyKeyword = e.target.value;
        if (studySearchComposing) return;
        const cursorPos = e.target.selectionStart;
        render();
        const next = document.getElementById("study-search-input");
        if (next) {
          next.focus();
          try {
            next.setSelectionRange(cursorPos, cursorPos);
          } catch (_) {}
        }
      });
    }

    bindStudyFormBehaviors({
      fieldPrefix: "sf",
      formId: "study-form",
      submitId: "study-submit",
      cancelId: "study-cancel-edit",
      draftKey: "studyDraft",
      editClass: "study-edit",
      deleteClass: "study-delete",
    });
  }

  function bindStudyFormBehaviors({ fieldPrefix, formId, submitId, cancelId, draftKey, editClass, deleteClass }) {
    const studentSelect = document.getElementById(`${fieldPrefix}-student`);
    if (studentSelect) {
      studentSelect.addEventListener("change", () => {
        const student = findStudentById(studentSelect.value);
        const registeredSessionsInput = document.getElementById(`${fieldPrefix}-registered-sessions`);
        // 비어 있거나 앞서 자동으로 채운 값이면 학생의 등록 횟수로 채워 줍니다.
        // 사용자가 직접 입력한 값은 덮어쓰지 않습니다.
        if (!student || !registeredSessionsInput || !(Number(student.registeredSessions) > 0)) return;
        if (registeredSessionsInput.value && registeredSessionsInput.dataset.autofilled !== "1") return;
        registeredSessionsInput.value = String(student.registeredSessions);
        registeredSessionsInput.dispatchEvent(new Event("input", { bubbles: true }));
        registeredSessionsInput.dataset.autofilled = "1";
      });
    }

    const cancelBtn = document.getElementById(cancelId);
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        state[draftKey] = freshRecordDraft(draftKey, emptyStudyDraft);
        render();
      });
    }

    document.querySelectorAll(`.${editClass}`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const rec = state.studyRecords.find((r) => r.id === id);
        if (!rec) return;
        state[draftKey] = studyRecordToDraft(rec);
        render();
        document.getElementById(`${fieldPrefix}-student`)?.focus();
      });
    });

    document.querySelectorAll(`.${deleteClass}`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const rec = state.studyRecords.find((r) => r.id === id);
        openConfirm({
          title: "학습 기록을 삭제할까요?",
          message: rec && rec.studentName ? `${rec.studentName} 님의 이 기록을 삭제합니다.` : "이 기록을 삭제합니다.",
          onConfirm: async () => {
            try {
              await deleteStudyRecord(id);
              if (state[draftKey].id === id) state[draftKey] = freshRecordDraft(draftKey, emptyStudyDraft);
              showToast("학습 기록이 삭제되었습니다.");
              await loadStudyRecords();
            } catch (err) {
              console.error("[deleteStudyRecord]", err);
              showToast("삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.");
            }
          },
        });
      });
    });

    const form = document.getElementById(formId);
    if (form) {
      form.addEventListener("keydown", (e) => {
        const target = e.target;
        const tagName = target && target.tagName ? String(target.tagName).toUpperCase() : "";
        if (e.key === "Enter" && tagName !== "TEXTAREA") {
          e.preventDefault();
        }
      });
      form.addEventListener("submit", (e) => handleStudyFormSubmit(e, { draftKey, submitBtnId: submitId }));
      bindFormDraftSync(form, draftKey);
    }
  }

  /* ----------------------------------------------------------
   * 5-0b2. 날짜별 진도 — 같은 날 같은 학생의 학습·숙제 기록을 한 줄로 묶어 보여줍니다.
   * ---------------------------------------------------------- */
  // 수업 날짜 + 학생 이름이 같은 숙제/학습 기록을 한 묶음으로 모읍니다(최신 날짜 → 이름 순).
  function buildDailyRecordRows(homeworkRecords, studyRecords) {
    const map = new Map();
    const bucket = (r) => {
      const classDate = String(r.classDate || "").slice(0, 10);
      const studentName = r.studentName || "";
      const key = `${classDate}\u0000${studentName}`;
      if (!map.has(key)) map.set(key, { classDate, studentName, homework: [], study: [] });
      return map.get(key);
    };
    (homeworkRecords || []).forEach((r) => bucket(r).homework.push(r));
    (studyRecords || []).forEach((r) => bucket(r).study.push(r));
    return Array.from(map.values()).sort(
      (a, b) =>
        b.classDate.localeCompare(a.classDate) || a.studentName.localeCompare(b.studentName, "ko")
    );
  }

  function renderDailyStudyCell(list) {
    if (!list.length) return `<span class="text-xs text-slate-400">학습 기록 없음</span>`;
    return list
      .map((r) => {
        const levels =
          r.comprehension || r.participation
            ? `이해 ${escapeHtml(r.comprehension || "-")} · 참여 ${escapeHtml(r.participation || "-")}`
            : "";
        const meta = [r.attendance ? escapeHtml(r.attendance) : "", levels].filter(Boolean).join(" · ");
        return `
          <div class="daily-record-entry">
            ${r.topic ? `<p class="font-semibold text-slate-900">${escapeHtml(r.topic)}</p>` : ""}
            ${r.content ? `<p class="whitespace-pre-line text-slate-700">${escapeHtml(r.content)}</p>` : ""}
            ${meta ? `<p class="mt-0.5 text-[11px] text-slate-500">${meta}</p>` : ""}
            ${!r.topic && !r.content && !meta ? `<span class="text-xs text-slate-400">내용 미입력</span>` : ""}
          </div>`;
      })
      .join("");
  }

  function renderDailyHomeworkCell(list) {
    if (!list.length) return `<span class="text-xs text-slate-400">숙제 기록 없음</span>`;
    return list
      .map((r) => {
        const submitted = r.submitted === "완료";
        const checked = r.checked === "확인 완료";
        return `
          <div class="daily-record-entry">
            ${r.homeworkText ? `<p class="whitespace-pre-line text-slate-700">${escapeHtml(r.homeworkText)}</p>` : `<span class="text-xs text-slate-400">숙제 내용 미입력</span>`}
            <div class="mt-1 flex flex-wrap gap-1">
              <span class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${submitted ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}">${escapeHtml(r.submitted || "미제출")}</span>
              <span class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${checked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}">${escapeHtml(r.checked || "미확인")}</span>
            </div>
          </div>`;
      })
      .join("");
  }

  function renderDailyNextPlanCell(list) {
    const plans = list.map((r) => r.nextPlan).filter(Boolean);
    if (!plans.length) return `<span class="text-xs text-slate-400">-</span>`;
    return plans.map((p) => `<p class="whitespace-pre-line text-slate-700">${escapeHtml(p)}</p>`).join("");
  }

  // showStudent=false 는 학생 한 명만 보는 곳(학생별 기록 창)에서 학생 칸을 뺄 때 씁니다.
  function renderDailyRecordsTable(rows, { showStudent = true, emptyText = "표시할 기록이 없습니다." } = {}) {
    const loadingFirst =
      (state.homeworkRecordsLoading && !state.homeworkRecordsLoadedOnce) ||
      (state.studyRecordsLoading && !state.studyRecordsLoadedOnce);
    const errors = [state.homeworkRecordsError, state.studyRecordsError].filter(Boolean);
    const colCount = showStudent ? 5 : 4;
    let bodyHtml;
    if (loadingFirst) {
      bodyHtml = `<tr><td colspan="${colCount}" class="px-4 py-10 text-center text-sm text-slate-500"><i class="fa-solid fa-rotate fa-spin mr-2"></i>불러오는 중…</td></tr>`;
    } else if (!rows.length) {
      bodyHtml = `<tr><td colspan="${colCount}" class="px-4 py-10 text-center text-sm text-slate-500">${escapeHtml(errors.length ? "기록을 불러오지 못했습니다. 새로고침해 주세요." : emptyText)}</td></tr>`;
    } else {
      bodyHtml = rows
        .map(
          (row) => `
        <tr class="daily-record-row align-top">
          <td class="whitespace-nowrap px-4 py-3 text-sm font-medium text-slate-700">${escapeHtml(formatDate(row.classDate))}</td>
          ${
            showStudent
              ? `<td class="whitespace-nowrap px-4 py-3 text-sm font-medium">${
                  row.studentName
                    ? `<button type="button" class="records-row-student-name text-brand-700 hover:underline" data-student-name="${escapeHtml(row.studentName)}">${escapeHtml(row.studentName)}</button>`
                    : "-"
                }</td>`
              : ""
          }
          <td class="daily-study-cell min-w-[220px] px-4 py-3 text-sm">${renderDailyStudyCell(row.study)}</td>
          <td class="daily-homework-cell min-w-[200px] px-4 py-3 text-sm">${renderDailyHomeworkCell(row.homework)}</td>
          <td class="min-w-[160px] px-4 py-3 text-sm">${renderDailyNextPlanCell(row.study)}</td>
        </tr>`
        )
        .join("");
    }
    return `
      ${errors.length ? `<p class="mb-2 text-xs text-rose-600">${errors.map(escapeHtml).join(" ")}</p>` : ""}
      <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="daily-records-table min-w-full divide-y divide-slate-200">
          <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-500">
            <tr>
              <th class="whitespace-nowrap px-4 py-3">수업 날짜</th>
              ${showStudent ? `<th class="whitespace-nowrap px-4 py-3">학생</th>` : ""}
              <th class="whitespace-nowrap px-4 py-3">학습 (어디까지 배웠나)</th>
              <th class="whitespace-nowrap px-4 py-3">숙제</th>
              <th class="whitespace-nowrap px-4 py-3">다음 수업 계획</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">${bodyHtml}</tbody>
        </table>
      </div>
    `;
  }

  function renderDailyRecordsSection() {
    const names = Array.from(
      new Set(
        state.students
          .map((s) => s.name)
          .concat(state.homeworkRecords.map((r) => r.studentName), state.studyRecords.map((r) => r.studentName))
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, "ko"));
    const filter = state.dailyStudentFilter;
    const byStudent = (r) => filter === "all" || r.studentName === filter;
    const rows = buildDailyRecordRows(state.homeworkRecords.filter(byStudent), state.studyRecords.filter(byStudent));
    const options = ['<option value="all">전체 학생</option>']
      .concat(
        names.map(
          (n) => `<option value="${escapeHtml(n)}"${filter === n ? " selected" : ""}>${escapeHtml(n)}</option>`
        )
      )
      .join("");
    return `
      <section class="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">날짜별 진도 한눈에 보기</h2>
          <p class="mt-1 text-sm text-slate-500">같은 날 같은 학생의 학습 기록과 숙제 기록을 한 줄로 묶어 보여줍니다.</p>
        </div>
        <div>
          <label class="sr-only" for="daily-student-filter">학생 필터</label>
          <select id="daily-student-filter" class="form-input min-w-[180px] text-sm">${options}</select>
        </div>
      </section>
      ${renderDailyRecordsTable(rows)}
    `;
  }

  /* ----------------------------------------------------------
   * 5-0c. 학습/숙제 기록 화면 (탭 없이 한 페이지에 숙제 → 학습 순서로 함께 표시)
   * ---------------------------------------------------------- */
  function renderRecordsView() {
    return `
      <nav class="records-jump-bar mb-6 flex flex-wrap gap-2" aria-label="기록 바로가기">
        <button type="button" class="records-jump-btn" data-records-jump="records-daily-section">
          <i class="fa-solid fa-calendar-day"></i>날짜별 진도
        </button>
        <button type="button" class="records-jump-btn" data-records-jump="records-homework-section">
          <i class="fa-solid fa-pen-to-square"></i>숙제 기록
        </button>
        <button type="button" class="records-jump-btn" data-records-jump="records-study-section">
          <i class="fa-solid fa-book"></i>학습 기록
        </button>
      </nav>
      <div id="records-daily-section" class="scroll-mt-20">
        ${renderDailyRecordsSection()}
      </div>
      <div id="records-homework-section" class="mt-10 scroll-mt-20 border-t border-slate-200 pt-8">
        ${renderHomeworkView()}
      </div>
      <div id="records-study-section" class="mt-10 scroll-mt-20 border-t border-slate-200 pt-8">
        ${renderStudyView()}
      </div>
    `;
  }

  function bindRecordsViewEvents() {
    document.querySelectorAll(".records-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.recordsJump)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    document.querySelectorAll(".records-row-student-name").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.dataset.studentName;
        const matches = state.students.filter((s) => s.name === name);
        if (matches.length === 0) {
          showToast("학생 정보를 찾을 수 없습니다.");
          return;
        }
        if (matches.length > 1) {
          // 기록(구글 시트)에는 학생 이름만 저장돼 있어 동명이인을 구분할 수 없습니다.
          showToast(`'${name}' 학생이 ${matches.length}명이라 구분할 수 없습니다. 학생관리에서 해당 학생의 기록 버튼으로 열어 주세요.`);
          return;
        }
        openStudentRecordsModal(matches[0].id);
      });
    });
    const dailyFilter = document.getElementById("daily-student-filter");
    if (dailyFilter) {
      dailyFilter.addEventListener("change", () => {
        state.dailyStudentFilter = String(dailyFilter.value || "all");
        render();
      });
    }
    bindHomeworkViewEvents();
    bindStudyViewEvents();
  }

  /* ----------------------------------------------------------
   * 5-1. 학생 관리 화면
   * ---------------------------------------------------------- */
  function renderStudentsView() {
    const total = state.students.length;
    const activeCount = state.students.filter((s) => s.isActive).length;

    // 오늘 수업 일정: 활동 중인 학생 중 수업 요일에 오늘이 포함된 학생들
    const todayWeekday = getTodayWeekdayKor();
    const todayClasses = state.students.filter((s) => {
      if (!s.isActive || !Array.isArray(s.scheduleDays) || s.scheduleDays.length === 0) return false;
      const onlyFlexible =
        s.scheduleDays.length === 1 &&
        String(s.scheduleDays[0]).trim() === SCHEDULE_FLEXIBLE_DAY;
      if (onlyFlexible) return false;
      return s.scheduleDays.includes(todayWeekday);
    });

    // 이번달 재등록이 필요한 학생: 활동 중이며, 등록 회차의 예상 소진일이 이번달 말까지인 학생.
    // (이미 예상 종료일이 지났더라도 활동 중이면 더 시급하므로 포함)
    const renewalDueStudents = state.students.filter((s) => isRenewalDueThisMonth(s));

    const today = new Date();
    const todaySubLabel = `${today.getMonth() + 1}월 ${today.getDate()}일 ${todayWeekday}요일`;

    const stats = [
      {
        label: "전체 학생",
        value: formatNumber(total) + "명",
        sub: "등록 누적",
        icon: "fa-users",
        accent: "bg-slate-100 text-slate-600",
        dashboardFilter: "",
      },
      {
        label: "수강 중",
        value: formatNumber(activeCount) + "명",
        sub: "활동 중인 학생",
        icon: "fa-user-check",
        accent: "bg-emerald-100 text-emerald-600",
        dashboardFilter: "",
      },
      {
        label: "오늘 수업 일정",
        value: formatStudentNames(todayClasses) || "예정 없음",
        sub: `${todaySubLabel} · 클릭 시 목록 필터`,
        icon: "fa-calendar-day",
        accent: "bg-sky-100 text-sky-600",
        dashboardFilter: "today-class",
      },
      {
        label: "이번달 재등록 필요",
        value: formatStudentNames(renewalDueStudents) || "예정 없음",
        sub: "예상 종료일 기준 · 클릭 시 목록 필터",
        icon: "fa-rotate-right",
        accent: "bg-amber-100 text-amber-600",
        dashboardFilter: "renewal-due",
      },
    ];

    const baseFilteredStudents = applyFilters(
      state.students,
      state.filter,
      state.keyword,
      state.selectedStudentTabId,
      "all",
      "all",
      "all"
    );
    const filteredStudents = filterStudentsByDashboard(
      applyFilters(
        state.students,
        state.filter,
        state.keyword,
        state.selectedStudentTabId,
        state.courseTrackFilter,
        state.instructorFilter,
        state.studentGenderFilter
      ),
      state.studentDashboardFilter
    );
    const sortedFilteredStudents = sortStudents(filteredStudents, state.studentSort);
    const dashboardFilterLabels = {
      "today-class": "오늘 수업 일정",
      "renewal-due": "이번달 재등록 필요",
    };
    const activeDashboardFilterLabel =
      dashboardFilterLabels[state.studentDashboardFilter] || "";
    const sortOptionsHtml = STUDENT_SORT_OPTIONS.map(
      (option) => `
        <option value="${option.value}"${state.studentSort === option.value ? " selected" : ""}>
          ${option.label}
        </option>
      `
    ).join("");

    return `
      <section class="mb-6 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">학생 관리</h2>
          <p class="mt-1 text-sm text-slate-500">
            등록된 학생을 한눈에 확인하고, 진도·숙제·수강 상태를 관리하세요.
          </p>
        </div>
        <button
          type="button"
          id="btn-add-student"
          class="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
        >
          <i class="fa-solid fa-plus"></i>
          학생 추가
        </button>
      </section>

      ${
        state.calendarSyncFailures.length
          ? `
        <section class="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4" role="alert">
          <div class="flex items-start justify-between gap-3">
            <button
              type="button"
              id="btn-toggle-calendar-sync-failures"
              class="flex flex-1 items-start gap-3 text-left"
              aria-expanded="${state.calendarSyncFailuresExpanded ? "true" : "false"}"
            >
              <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <i class="fa-solid fa-calendar-xmark"></i>
              </span>
              <div class="flex-1">
                <p class="flex items-center gap-2 text-sm font-semibold text-amber-900">
                  캘린더 일정 ${formatNumber(state.calendarSyncFailures.length)}건을 사이트에 반영하지 못했습니다
                  <i class="fa-solid fa-chevron-${state.calendarSyncFailuresExpanded ? "up" : "down"} text-xs text-amber-500"></i>
                </p>
                ${
                  state.calendarSyncFailuresExpanded
                    ? `
                <p class="mt-1 text-xs text-amber-700">
                  제목 형식(예: "[강사명] 학생명 3회차" 또는 "학생명 3회차")을 확인하거나, 사이트에서 직접 회차를 입력해 주세요.
                </p>
                <ul class="mt-2 space-y-1 text-xs text-amber-800">
                  ${state.calendarSyncFailures
                    .map(
                      (failure) => `
                    <li>
                      · <span class="font-medium">${escapeHtml(failure.summary)}</span>${
                        failure.sessionDate ? ` (${escapeHtml(String(failure.sessionDate).slice(0, 10))})` : ""
                      } — ${escapeHtml(failure.reason)}
                    </li>
                  `
                    )
                    .join("")}
                </ul>
                `
                    : `
                <p class="mt-1 text-xs text-amber-700">눌러서 자세히 보기</p>
                `
                }
              </div>
            </button>
            <button
              type="button"
              id="btn-dismiss-calendar-sync-failures"
              class="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100"
            >
              닫기
            </button>
          </div>
        </section>
      `
          : ""
      }

      ${
        activeDashboardFilterLabel
          ? `<section class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800">
              <span><strong>${escapeHtml(activeDashboardFilterLabel)}</strong> 학생만 표시 중 (${formatNumber(
                sortedFilteredStudents.length
              )}명)</span>
              <button
                type="button"
                id="btn-clear-dashboard-filter"
                class="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-white px-2.5 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-100"
              >
                <i class="fa-solid fa-xmark"></i>
                필터 해제
              </button>
            </section>`
          : ""
      }

      <section class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        ${stats
          .map(
            (s) => `
          <div
            class="student-stat-card rounded-xl border bg-white p-4 shadow-sm ${
              s.dashboardFilter
                ? "cursor-pointer transition hover:border-slate-300"
                : "border-slate-200"
            } ${
              s.dashboardFilter && state.studentDashboardFilter === s.dashboardFilter
                ? "border-brand-400 ring-2 ring-brand-200"
                : "border-slate-200"
            }"
            ${s.dashboardFilter ? `data-dashboard-filter="${escapeHtml(s.dashboardFilter)}" role="button" tabindex="0"` : ""}
          >
            <div class="flex items-center justify-between">
              <p class="text-xs font-medium text-slate-500">${escapeHtml(s.label)}</p>
              <span class="flex h-8 w-8 items-center justify-center rounded-lg ${s.accent}">
                <i class="fa-solid ${s.icon} text-sm"></i>
              </span>
            </div>
            <p
              class="mt-3 truncate text-lg font-semibold text-slate-900 sm:text-xl"
              title="${escapeHtml(s.value)}"
            >
              ${escapeHtml(s.value)}
            </p>
            ${
              s.sub
                ? `<p class="mt-1 truncate text-[11px] text-slate-500" title="${escapeHtml(s.sub)}">${escapeHtml(s.sub)}</p>`
                : ""
            }
          </div>
        `
          )
          .join("")}
      </section>

      ${renderStudentInstructorFilterBar(baseFilteredStudents)}

      ${renderGenderFilterBar({
        filterKey: "student-gender-filter",
        activeValue: state.studentGenderFilter,
        countFn: (key) => countStudentsByGender(baseFilteredStudents, key),
        title: "성별",
        description: "",
        buttonClass: "student-gender-filter-btn",
      })}

      ${renderStudentTrackFilterBar(baseFilteredStudents)}

      ${renderStudentTabsBar()}

      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
          <div class="flex items-center gap-2">
            <label
              id="active-toggle"
              class="toggle ${state.filter === "active" ? "is-on" : ""}"
              for="active-only-input"
              role="switch"
              aria-checked="${state.filter === "active" ? "true" : "false"}"
            >
              <input
                id="active-only-input"
                type="checkbox"
                ${state.filter === "active" ? "checked" : ""}
              />
              <span class="knob"></span>
            </label>
            <label for="active-only-input" class="cursor-pointer text-sm font-medium text-slate-700">
              현재 수강 중인 학생만 보기
            </label>
            <span class="hidden text-xs text-slate-500 sm:inline">
              · 표시 ${formatNumber(sortedFilteredStudents.length)}명 / 전체 ${formatNumber(total)}명
            </span>
          </div>

          <div class="flex w-full flex-col gap-3 md:w-auto md:flex-row md:items-center">
            <div class="w-full md:w-52">
              <label class="sr-only" for="student-sort-select">학생 정렬</label>
              <select id="student-sort-select" class="form-input w-full text-sm">
                ${sortOptionsHtml}
              </select>
            </div>
            <div class="relative w-full md:w-72">
              <i class="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"></i>
              <input
                id="search-input"
                type="search"
                value="${escapeHtml(state.keyword)}"
                placeholder="이름·강사·연락처·커리큘럼 검색"
                class="form-input w-full"
              />
            </div>
          </div>
        </div>

        <div class="relative">
          <div class="overflow-x-auto">
            ${
              state.isStudentsLoading
                ? renderTableLoading()
                : sortedFilteredStudents.length === 0
                  ? renderEmpty()
                  : renderStudentTable(sortedFilteredStudents)
            }
          </div>
          <div
            class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent md:hidden"
            aria-hidden="true"
          ></div>
        </div>
      </section>
    `;
  }

  function getCurriculumTrack(curriculum) {
    const value = String(curriculum || "").trim().toLowerCase();
    if (!value) return "other";
    if (value.includes("hsk") || value.includes("자격증")) return "certification";
    if (value.includes("회화")) return "conversation";
    if (
      value.includes("유아") ||
      value.includes("초") ||
      value.includes("어린이") ||
      value.includes("기초") ||
      value.includes("step")
    ) {
      return "basic";
    }
    return "other";
  }

  function countStudentsByTrack(students, trackKey) {
    if (trackKey === "all") return Array.isArray(students) ? students.length : 0;
    return (Array.isArray(students) ? students : []).filter(
      (student) => getCurriculumTrack(student.curriculum) === trackKey
    ).length;
  }

  function countStudentsByInstructor(students, instructorKey) {
    if (instructorKey === "all") return Array.isArray(students) ? students.length : 0;
    return (Array.isArray(students) ? students : []).filter(
      (student) => String(student.assignedInstructor || "").trim() === instructorKey
    ).length;
  }

  function countStudentsByGender(students, genderKey) {
    if (genderKey === "all") return Array.isArray(students) ? students.length : 0;
    return (Array.isArray(students) ? students : []).filter(
      (student) => normalizeGender(student.gender) === genderKey
    ).length;
  }

  function renderStudentInstructorFilterBar(students) {
    const options = [{ key: "all", label: "전체" }, ...INSTRUCTORS.map((name) => ({ key: name, label: name }))];
    return `
      <section class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm md:px-6">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p class="text-sm font-semibold text-slate-900">담당 강사</p>
            <p class="mt-1 text-xs text-slate-500">박환희·김정화 선생님별로 학생 목록을 나눠 볼 수 있습니다.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            ${options
              .map((item) => {
                const isActive = state.instructorFilter === item.key;
                return `
                  <button
                    type="button"
                    class="student-instructor-filter-btn inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }"
                    data-instructor-filter="${escapeHtml(item.key)}"
                  >
                    <span>${escapeHtml(item.label)}</span>
                    <span class="inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                      ${formatNumber(countStudentsByInstructor(students, item.key))}
                    </span>
                  </button>
                `;
              })
              .join("")}
          </div>
        </div>
      </section>
    `;
  }

  function renderGenderFilterBar(options) {
    const { filterKey, activeValue, countFn, title, description, buttonClass } = options;
    const items = [
      { key: "all", label: "전체" },
      { key: "male", label: "남" },
      { key: "female", label: "여" },
    ];
    return `
      <section class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm md:px-6">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-slate-900">${escapeHtml(title)}</p>
            ${
              description
                ? `<p class="mt-0.5 text-xs text-slate-500">${escapeHtml(description)}</p>`
                : ""
            }
          </div>
          <div class="flex flex-wrap gap-2">
            ${items
              .map((item) => {
                const isActive = activeValue === item.key;
                return `
                  <button
                    type="button"
                    class="${buttonClass} inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                      isActive
                        ? "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }"
                    data-${filterKey}="${item.key}"
                  >
                    <span>${item.label}</span>
                    <span class="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                      ${formatNumber(countFn(item.key))}
                    </span>
                  </button>
                `;
              })
              .join("")}
          </div>
        </div>
      </section>
    `;
  }

  function getCounselingRecordGender(record) {
    const n = normalizeCounselingRecord(record);
    if (n.recordGender) return n.recordGender;
    const linkedStudent = findStudentByContact(n.recordContact);
    return linkedStudent ? normalizeGender(linkedStudent.gender) : "";
  }

  function countCounselingByGender(records, genderKey) {
    const list = Array.isArray(records) ? records : [];
    if (genderKey === "all") return list.length;
    return list.filter((record) => getCounselingRecordGender(record) === genderKey).length;
  }

  function calculateRefundFromRegularPrice(regularPrice, totalSessions, completedCount) {
    const regular = Math.max(0, Number(regularPrice) || 0);
    const sessions = Math.max(0, Number(totalSessions) || 0);
    const completed = Math.max(0, Number(completedCount) || 0);
    if (sessions <= 0) return { perSessionPrice: 0, refundAmount: regular };
    const perSessionPrice = Math.round(regular / sessions);
    const refundAmount = Math.max(regular - perSessionPrice * completed, 0);
    return { perSessionPrice, refundAmount };
  }

  function renderStudentTrackFilterBar(students) {
    const options = [
      { key: "all", label: "전체" },
      { key: "basic", label: "기초" },
      { key: "conversation", label: "회화" },
      { key: "certification", label: "자격증" },
    ];
    return `
      <section class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm md:px-6">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p class="text-sm font-semibold text-slate-900">수강 분류 필터</p>
            <p class="mt-1 text-xs text-slate-500">기초, 회화, 자격증 기준으로 학생 목록만 빠르게 골라 볼 수 있습니다.</p>
          </div>
          <div class="flex flex-wrap gap-2">
          ${options
            .map((item) => {
              const isActive = state.courseTrackFilter === item.key;
              return `
                <button
                  type="button"
                  class="student-track-filter-btn inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }"
                  data-track-filter="${item.key}"
                >
                  <span>${item.label}</span>
                  <span class="inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                    ${formatNumber(countStudentsByTrack(students, item.key))}
                  </span>
                </button>
              `;
            })
            .join("")}
          </div>
        </div>
      </section>
    `;
  }

  function renderTableLoading() {
    const skeletonRow = () => `
      <div class="flex items-center gap-4 border-b border-slate-100 px-4 py-3.5 last:border-b-0 md:px-6">
        <div class="min-w-0 flex-1 space-y-2">
          <div class="h-3.5 w-1/3 max-w-[160px] rounded bg-slate-200"></div>
          <div class="hidden h-3 w-1/4 max-w-[110px] rounded bg-slate-100 md:block"></div>
        </div>
        <div class="hidden h-3 w-16 shrink-0 rounded bg-slate-200 md:block"></div>
        <div class="hidden h-3 w-20 shrink-0 rounded bg-slate-200 lg:block"></div>
        <div class="h-3 w-14 shrink-0 rounded bg-slate-200"></div>
      </div>
    `;
    return `
      <div
        class="animate-pulse overflow-hidden rounded-xl border border-slate-200 bg-white"
        role="status"
        aria-label="학생 목록을 불러오는 중"
      >
        ${Array.from({ length: 6 }, skeletonRow).join("")}
        <span class="sr-only">Firebase 와 동기화하며 데이터를 불러오는 중입니다.</span>
      </div>
    `;
  }

  function renderStudentTable(students) {
    return `
      <table class="min-w-full divide-y divide-slate-200 text-sm">
        <thead class="bg-slate-50">
          <tr class="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
            <th class="whitespace-nowrap px-4 py-3 md:px-6">학생</th>
            <th class="whitespace-nowrap px-4 py-3 md:px-6">담당 강사</th>
            <th class="hidden whitespace-nowrap px-4 py-3 md:table-cell md:px-6">연락처</th>
            <th class="hidden whitespace-nowrap px-4 py-3 md:table-cell md:px-6">커리큘럼</th>
            <th class="whitespace-nowrap px-4 py-3 text-right md:px-6">등록 횟수</th>
            <th class="hidden whitespace-nowrap px-4 py-3 md:table-cell md:px-6">진도</th>
            <th class="whitespace-nowrap px-4 py-3 md:px-6">수강 여부</th>
            <th class="whitespace-nowrap px-2 py-3 text-center md:px-3">회차 관리</th>
            <th class="whitespace-nowrap px-2 py-3 text-center md:px-3">기록</th>
            <th class="whitespace-nowrap px-2 py-3 text-center md:px-3">수정</th>
            <th class="whitespace-nowrap px-2 py-3 text-center md:px-3">
              <span class="sr-only">삭제</span>
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 bg-white">
          ${students.map((s, idx) => renderStudentRow(s, idx)).join("")}
        </tbody>
      </table>
    `;
  }

  function renderStudentRow(s, rowIndex) {
    const num = Number(rowIndex) + 1;
    const isExpanded = state.expandedRowIds.has(s.id);
    const completedSessions = getStudentSessionCount(s);
    const renewalCount = getStudentRenewalCount(s);
    const unitPrice = getStudentUnitPrice(s);
    const receivedAmountTotal = getStudentReceivedAmountTotal(s);
    const statusBadge = s.isActive
      ? '<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 md:px-2.5 md:text-xs"><i class="fa-solid fa-circle text-[6px]"></i>수강 중</span>'
      : '<span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 md:px-2.5 md:text-xs"><i class="fa-solid fa-circle text-[6px]"></i>휴원·퇴원</span>';

    return `
      <tr
        class="student-row"
        data-id="${escapeHtml(s.id)}"
        tabindex="0"
        role="button"
        aria-label="${escapeHtml(s.name || "학생")} 상세 정보 열기"
      >
        <td class="whitespace-nowrap px-4 py-3.5 md:px-6">
          <div class="flex items-center gap-3">
            <span class="w-7 shrink-0 text-center text-xs font-semibold tabular-nums text-slate-500 md:w-8 md:text-sm" aria-hidden="true">${formatNumber(num)}</span>
            <div class="min-w-0 leading-tight">
              <div class="flex items-center gap-1.5">
                <p class="truncate font-medium text-slate-900">${escapeHtml(s.name)}</p>
                <i class="fa-solid fa-chevron-down text-[10px] text-slate-500 transition-transform md:hidden ${
                  isExpanded ? "rotate-180" : ""
                }"></i>
              </div>
            </div>
          </div>
        </td>
        <td class="whitespace-nowrap px-4 py-3.5 text-slate-700 md:px-6">${escapeHtml(s.assignedInstructor || "-")}</td>
        <td class="hidden whitespace-nowrap px-4 py-3.5 text-slate-700 md:table-cell md:px-6">${escapeHtml(s.contact || "-")}</td>
        <td class="hidden whitespace-nowrap px-4 py-3.5 text-slate-700 md:table-cell md:px-6">${escapeHtml(s.curriculum || "-")}</td>
        <td class="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-slate-700 md:px-6">
          <div class="flex flex-col items-end">
            <span>${formatNumber(s.registeredSessions || 0)}회</span>
            <span class="mt-0.5 text-[11px] text-slate-500">1회당 ${escapeHtml(
              formatCurrencyOrDash(unitPrice)
            )} · 총액 ${escapeHtml(formatCurrencyOrDash(receivedAmountTotal))}</span>
            <span class="mt-0.5 text-[11px] text-slate-500">${formatNumber(completedSessions)}회 진행 · 재등록 ${formatNumber(renewalCount)}회</span>
          </div>
        </td>
        <td class="hidden px-4 py-3.5 text-slate-600 md:table-cell md:px-6">
          <span class="line-clamp-1 max-w-[260px]">${escapeHtml(s.progress || "-")}</span>
        </td>
        <td class="whitespace-nowrap px-4 py-3.5 md:px-6">${statusBadge}</td>
        <td class="whitespace-nowrap px-2 py-3.5 text-center md:px-3">
          <button
            type="button"
            class="action-sessions inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-brand-50 hover:text-brand-600"
            data-id="${escapeHtml(s.id)}"
            title="회차 관리"
            aria-label="회차 관리"
          >
            <i class="fa-solid fa-list-check"></i>
          </button>
        </td>
        <td class="whitespace-nowrap px-2 py-3.5 text-center md:px-3">
          <button
            type="button"
            class="action-records inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-brand-50 hover:text-brand-600"
            data-id="${escapeHtml(s.id)}"
            title="숙제/학습 기록 보기"
            aria-label="${escapeHtml(s.name || "학생")} 숙제/학습 기록 보기"
          >
            <i class="fa-solid fa-book-open"></i>
          </button>
        </td>
        <td class="whitespace-nowrap px-2 py-3.5 text-center md:px-3">
          <button
            type="button"
            class="action-edit inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-brand-600"
            data-id="${escapeHtml(s.id)}"
            title="수정"
            aria-label="수정"
          >
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
        </td>
        <td class="whitespace-nowrap px-2 py-3.5 text-center md:px-3">
          <button
            type="button"
            class="action-delete inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-600"
            data-id="${escapeHtml(s.id)}"
            title="삭제"
            aria-label="삭제"
          >
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
      ${isExpanded ? renderStudentExpandedRow(s) : ""}
    `;
  }

  function getStudentDetailSections(student) {
    const linkedCounseling = getLatestCounselingForStudent(student);
    const renewalCount = getStudentRenewalCount(student);
    return [
      {
        title: "기본 정보",
        items: [
          { label: "학생 이름", value: student.name },
          { label: "생년월일", value: formatDate(student.birthDate) },
          { label: "담당 강사", value: student.assignedInstructor },
          { label: "학생 탭", value: getStudentTabNames(student).join(", ") || "-" },
          { label: "연락처", value: student.contact },
          { label: "지역", value: student.region },
          { label: "수업장소", value: student.location },
          { label: "유입 경로", value: student.inflowChannel },
        ],
      },
      {
        title: "수업 정보",
        items: [
          { label: "커리큘럼", value: student.curriculum },
          { label: "등록 횟수", value: formatCountWithUnit(student.registeredSessions, "회") },
          { label: "수업 시간", value: formatCountWithUnit(student.durationMinutes, "분") },
          { label: "수업료", value: formatCurrencyOrDash(student.tuitionFee) },
          { label: "받은 금액 총액", value: formatCurrencyOrDash(getStudentReceivedAmountTotal(student)) },
          { label: "1회차 수업 비용", value: formatCurrencyOrDash(getStudentUnitPrice(student)) },
          { label: "등록일", value: formatDate(student.registrationDate) },
          { label: "마지막 수강일", value: formatDate(student.lastClassDate) },
          {
            label: "결제 예정일",
            value: student.isActive ? formatDateFromDateObject(estimateClassEndDate(student)) : "-",
          },
          {
            label: "수업 요일",
            value:
              Array.isArray(student.scheduleDays) && student.scheduleDays.length > 0
                ? formatScheduleDaysWithTimes(student.scheduleDays, student.scheduleDayTimes)
                : "-",
            fullWidth: true,
          },
          { label: "일정 메모", value: student.scheduleMemo, fullWidth: true, multiline: true },
        ],
      },
      {
        title: "학습 관리",
        items: [
          { label: "진도", value: student.progress, fullWidth: true, multiline: true },
          { label: "숙제 관리", value: student.homework, fullWidth: true, multiline: true },
        ],
      },
      {
        title: "상태 / 비고",
        items: [
          { label: "상태", value: getStudentStatusLabel(student) },
          { label: "퇴원 사유", value: student.leaveReason },
          { label: "비고", value: student.notes, fullWidth: true, multiline: true },
        ],
      },
      {
        title: "재등록 / 상담 연계",
        items: [
          { label: "재등록 횟수", value: formatCountWithUnit(renewalCount, "회") },
          {
            label: "재등록 기록",
            value: formatRenewalHistoryForDisplay(student.renewalHistory),
            fullWidth: true,
            multiline: true,
          },
          { label: "연계 상담일", value: linkedCounseling ? formatDate(linkedCounseling.counselingDate) : "-" },
          {
            label: "등록 여부",
            value: linkedCounseling ? (isCounselingRegistered(linkedCounseling) ? "등록 완료" : "미등록") : "-",
          },
          { label: "상담자", value: linkedCounseling ? linkedCounseling.counselorName : "-" },
          {
            label: "상담 목적",
            value: linkedCounseling ? linkedCounseling.enrollmentPurpose : "-",
            fullWidth: true,
            multiline: true,
          },
          {
            label: "상담 목표",
            value: linkedCounseling ? linkedCounseling.goalWithPeriod : "-",
            fullWidth: true,
            multiline: true,
          },
        ],
      },
    ];
  }

  function getStudentHomeworkRecords(student) {
    return sortRecordsByDateDesc(state.homeworkRecords.filter((r) => r.studentName === student.name));
  }

  function getStudentStudyRecords(student) {
    return sortRecordsByDateDesc(state.studyRecords.filter((r) => r.studentName === student.name));
  }

  function renderStudentDetailRecordItem(headChips, bodyLines) {
    return `
      <li class="student-detail-record-item">
        <div class="student-detail-record-item-head">
          ${headChips
            .filter(Boolean)
            .map((chip) => `<span>${escapeHtml(chip)}</span>`)
            .join("")}
        </div>
        ${bodyLines
          .filter((line) => line && line.value)
          .map(
            (line) =>
              `<p class="student-detail-record-item-body">${escapeHtml(line.label)}: ${escapeHtml(line.value)}</p>`
          )
          .join("")}
      </li>
    `;
  }

  function renderStudentDetailRecordsGroup(title, records, isLoading, isLoadedOnce, emptyText, renderItem) {
    let body;
    if (isLoading && !isLoadedOnce) {
      body = `<p class="student-detail-empty-note">불러오는 중…</p>`;
    } else if (records.length === 0) {
      body = `<p class="student-detail-empty-note">${escapeHtml(emptyText)}</p>`;
    } else {
      body = `<ul class="student-detail-record-list">${records.map(renderItem).join("")}</ul>`;
    }
    return `
      <section class="student-detail-section">
        <h3 class="student-detail-section-title">${escapeHtml(title)}</h3>
        ${body}
      </section>
    `;
  }

  function renderStudentDetailHomeworkAndStudySections(student) {
    const homeworkGroup = renderStudentDetailRecordsGroup(
      "숙제 기록",
      getStudentHomeworkRecords(student),
      state.homeworkRecordsLoading,
      state.homeworkRecordsLoadedOnce,
      "등록된 숙제 기록이 없습니다.",
      (r) =>
        renderStudentDetailRecordItem(
          [formatDate(r.classDate), r.classType, r.submitted || "미제출", r.checked || "미확인"],
          [
            { label: "숙제", value: r.homeworkText },
            { label: "피드백", value: r.feedback },
          ]
        )
    );

    const studyGroup = renderStudentDetailRecordsGroup(
      "학습 기록",
      getStudentStudyRecords(student),
      state.studyRecordsLoading,
      state.studyRecordsLoadedOnce,
      "등록된 학습 기록이 없습니다.",
      (r) =>
        renderStudentDetailRecordItem(
          [
            formatDate(r.classDate),
            r.classType,
            r.attendance,
            r.comprehension || r.participation
              ? `이해 ${r.comprehension || "-"} · 참여 ${r.participation || "-"}`
              : "",
          ],
          [
            { label: "주제", value: r.topic },
            { label: "내용", value: r.content },
          ]
        )
    );

    return homeworkGroup + studyGroup;
  }

  function renderStudentDetailModalContent(student) {
    const sections = getStudentDetailSections(student);
    const latestClassLabel =
      student.lastClassDate && String(student.lastClassDate).trim()
        ? `마지막 수강 ${formatDate(student.lastClassDate)}`
        : "마지막 수강일 미입력";
    const renewalCount = getStudentRenewalCount(student);

    return `
      <div class="student-detail-summary">
        <div class="min-w-0">
          <p class="student-detail-name">${escapeHtml(student.name || "학생명 미입력")}</p>
          <p class="student-detail-meta">${escapeHtml(
            [student.assignedInstructor || "담당 강사 미입력", student.contact || "연락처 미입력"].join(" · ")
          )}</p>
        </div>
        <div class="student-detail-chip-row">
          <span class="student-detail-chip ${student.isActive ? "is-active" : "is-inactive"}">
            ${escapeHtml(getStudentStatusLabel(student))}
          </span>
          <span class="student-detail-chip">${escapeHtml(formatCountWithUnit(student.registeredSessions, "회 등록"))}</span>
          <span class="student-detail-chip">${escapeHtml(`재등록 ${formatNumber(renewalCount)}회`)}</span>
          <span class="student-detail-chip">${escapeHtml(latestClassLabel)}</span>
        </div>
      </div>
      <div class="student-detail-sections">
        ${sections
          .map(
            (section) => `
          <section class="student-detail-section">
            <h3 class="student-detail-section-title">${escapeHtml(section.title)}</h3>
            <dl class="student-detail-grid">
              ${section.items
                .map((item) => {
                  const value = item.value ? String(item.value) : "-";
                  const valueClass = [
                    "student-detail-value",
                    item.multiline ? "is-multiline" : "",
                    value === "-" ? "is-empty" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return `
                    <div class="student-detail-field ${item.fullWidth ? "is-full" : ""}">
                      <dt class="student-detail-label">${escapeHtml(item.label)}</dt>
                      <dd class="${valueClass}">${escapeHtml(value)}</dd>
                    </div>
                  `;
                })
                .join("")}
            </dl>
          </section>
        `
          )
          .join("")}
        ${renderStudentDetailHomeworkAndStudySections(student)}
      </div>
    `;
  }

  function renderStudentTabsBar() {
    const tabs = [{ id: "all", name: "전체" }, ...state.studentTabs];
    const isLoading = state.isStudentTabsLoading;
    return `
      <section class="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm md:px-6">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-slate-900">추가 탭</p>
            <p class="mt-1 text-xs text-slate-500">담당 강사 필터와 별도로, 반·그룹 등 자유 탭을 만들어 학생을 묶을 수 있습니다.</p>
          </div>
          <form id="student-tab-create-form" class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <input
              id="student-tab-name-input"
              type="text"
              maxlength="20"
              class="form-input w-full sm:w-56"
              placeholder="새 탭 이름"
            />
            <button
              type="submit"
              class="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              <i class="fa-solid fa-plus"></i>
              탭 추가
            </button>
          </form>
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          ${
            isLoading
              ? `<span class="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">탭을 불러오는 중...</span>`
              : tabs
                  .map((tab) => {
                    const isActive = state.selectedStudentTabId === tab.id;
                    const count = getStudentTabCount(tab.id);
                    return `
                      <div class="student-management-tab-wrap ${isActive ? "is-active" : ""}">
                        <button
                          type="button"
                          class="student-management-tab"
                          data-tab-id="${escapeHtml(tab.id)}"
                        >
                          <span>${escapeHtml(tab.name)}</span>
                          <span class="student-management-tab-count">${formatNumber(count)}</span>
                        </button>
                        ${
                          tab.id !== "all"
                            ? `<button
                                type="button"
                                class="student-management-tab-delete"
                                data-tab-id="${escapeHtml(tab.id)}"
                                title="${escapeHtml(tab.name)} 탭 삭제"
                                aria-label="${escapeHtml(tab.name)} 탭 삭제"
                              >
                                <i class="fa-solid fa-xmark"></i>
                              </button>`
                            : ""
                        }
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </section>
    `;
  }

  function renderStudentTabSelectionOptions(selectedIds) {
    const selected = new Set(normalizeStringArray(selectedIds));
    if (state.studentTabs.length === 0) {
      return `
        <div class="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
          아직 만든 학생 탭이 없습니다. 학생 관리 화면 상단에서 탭을 먼저 추가해 주세요.
        </div>
      `;
    }
    return `
      <div class="student-form-tab-grid">
        ${state.studentTabs
          .map(
            (tab) => `
          <label class="student-form-tab-option">
            <input
              type="checkbox"
              name="studentTabIds"
              value="${escapeHtml(tab.id)}"
              class="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              ${selected.has(tab.id) ? "checked" : ""}
            />
            <span>${escapeHtml(tab.name)}</span>
          </label>
        `
          )
          .join("")}
      </div>
    `;
  }

  function renderStudentTabSelectionInForm(form, selectedIds) {
    const wrap = document.getElementById("f-student-tabs-wrap");
    if (!form || !wrap) return;
    wrap.innerHTML = renderStudentTabSelectionOptions(selectedIds);
  }

  function fillStudentDetailModal(student) {
    const titleEl = document.getElementById("student-detail-modal-title");
    const subtitleEl = document.getElementById("student-detail-modal-subtitle");
    const bodyEl = document.getElementById("student-detail-modal-body");
    if (!titleEl || !subtitleEl || !bodyEl) return;

    titleEl.textContent = `${student.name || "학생"} 상세 정보`;
    subtitleEl.textContent = "학생 관리에 입력된 정보를 읽기 전용으로 확인합니다. 수정은 목록의 수정 버튼에서 가능합니다.";
    bodyEl.innerHTML = renderStudentDetailModalContent(student);
    const refundBtn = document.getElementById("student-detail-refund-btn");
    if (refundBtn) {
      refundBtn.dataset.studentId = student.id || "";
    }
    const recordsBtn = document.getElementById("student-detail-records-btn");
    if (recordsBtn) {
      recordsBtn.dataset.studentId = student.id || "";
    }
    bodyEl.scrollTop = 0;
  }

  // 회차 관리 버튼을 누르면 보이는 확장 행
  function renderStudentExpandedRow(s) {
    const sessionSlots = getStudentSessionSlots(s);
    const completedCount = sessionSlots.filter((item) => item.isCompleted).length;
    const remainingCount = Math.max(sessionSlots.length - completedCount, 0);
    const renewalHistory = normalizeRenewalHistory(s.renewalHistory);
    const renewalCount = renewalHistory.length;
    const editingRenewal = getEditingRenewalEntry(s.id, renewalHistory);
    const paymentGroups = getStudentPaymentGroups(s);
    const selectedPaymentGroupId = getSelectedPaymentGroupId(s, paymentGroups);
    const currentPaymentGroup =
      paymentGroups.find((group) => group.id === selectedPaymentGroupId) || paymentGroups[0] || null;
    const visibleSessionSlots = currentPaymentGroup ? currentPaymentGroup.slots : sessionSlots;
    const activeSessionNumber = state.expandedSessionPanelByStudent[s.id] || null;
    const notifySelection = getSessionNotifySelection(s.id);
    const activeSlot =
      visibleSessionSlots.find((item) => item.sessionNumber === activeSessionNumber) || null;
    const notifySlots = visibleSessionSlots.filter((item) =>
      notifySelection.includes(item.sessionNumber)
    );
    const items = [
      { label: "생년월일", value: formatDate(s.birthDate) },
      { label: "지역", value: s.region },
      { label: "수업장소", value: s.location },
      { label: "연락처", value: s.contact },
      { label: "커리큘럼", value: s.curriculum },
      { label: "받은 금액 총액", value: formatCurrencyOrDash(getStudentReceivedAmountTotal(s)) },
      { label: "1회차 수업 비용", value: formatCurrencyOrDash(getStudentUnitPrice(s)) },
      {
        label: "수업 요일",
        value:
          Array.isArray(s.scheduleDays) && s.scheduleDays.length > 0
            ? formatScheduleDaysWithTimes(s.scheduleDays, s.scheduleDayTimes)
            : "-",
      },
      { label: "진도", value: s.progress },
      { label: "숙제", value: s.homework },
    ];

    return `
      <tr class="student-row-detail bg-slate-50/60" data-id="${escapeHtml(s.id)}">
        <td colspan="11" class="px-4 py-4 md:px-6">
          <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <section class="student-inline-detail-panel rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div class="student-inline-detail-header mb-4 flex items-start justify-between gap-3">
                <div>
                  <p class="text-sm font-semibold text-slate-900">학생 상세</p>
                  <p class="mt-1 text-xs text-slate-500">기본 정보와 수업 상태를 함께 확인하세요.</p>
                </div>
                <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                  총 ${formatNumber(Number(s.registeredSessions) || 0)}회
                </span>
              </div>
              <dl class="student-inline-detail-grid grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                ${items
                  .map(
                    (it) => `
                  <div class="student-inline-detail-item flex items-start gap-3 text-sm">
                    <dt class="student-inline-detail-label w-20 shrink-0 text-xs font-medium text-slate-500">${escapeHtml(it.label)}</dt>
                    <dd class="student-inline-detail-value min-w-0 flex-1 break-words text-slate-800">${escapeHtml(
                      it.value || "-"
                    )}</dd>
                  </div>
                `
                  )
                  .join("")}
              </dl>
            </section>

            <section class="session-manager-panel rounded-xl border border-brand-100 bg-white p-4 shadow-sm">
              <div class="session-manager-toolbar mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p class="text-sm font-semibold text-slate-900">회차 관리</p>
                  <p class="mt-1 text-xs text-slate-500">결제일 버튼으로 회차 묶음을 나눠 보고, 선택한 묶음 안에서 회차를 관리하세요.</p>
                </div>
                <div class="flex flex-wrap items-center justify-end gap-2.5 text-[11px]">
                  <span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                    완료 ${formatNumber(completedCount)}회
                  </span>
                  <span class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">
                    남음 ${formatNumber(remainingCount)}회
                  </span>
                  <span class="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 font-medium text-sky-700">
                    재등록 ${formatNumber(renewalCount)}회
                  </span>
                  <button
                    type="button"
                    class="action-schedule-next-round inline-flex items-center gap-2 rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                    data-id="${escapeHtml(s.id)}"
                  >
                    <i class="fa-solid fa-calendar-plus"></i>
                    다음 회차 예약
                  </button>
                  <button
                    type="button"
                    class="action-refund-sheet inline-flex items-center gap-2 rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                    data-id="${escapeHtml(s.id)}"
                  >
                    <i class="fa-solid fa-file-invoice"></i>
                    환불 내역서
                  </button>
                </div>
              </div>
              <div class="renewal-manager-card mb-4 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
                <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <p class="text-sm font-semibold text-slate-900">재등록 기록</p>
                    <p class="mt-1 text-xs text-slate-500">재등록할 때 추가 회차와 결제 금액을 기록하면 남은 회차, 총액, 가격 변경 이력이 함께 관리됩니다.</p>
                  </div>
                  <form class="renewal-form grid gap-2 sm:grid-cols-[120px_120px_140px_minmax(0,1fr)_auto]" data-student-id="${escapeHtml(
                    s.id
                  )}">
                    <input type="hidden" name="renewalEntryId" value="${escapeHtml(
                      editingRenewal ? editingRenewal.id : ""
                    )}" />
                    <input
                      type="date"
                      name="renewalDate"
                      class="form-input text-sm"
                      value="${escapeHtml(
                        editingRenewal
                          ? editingRenewal.renewalDate
                          : dateObjectToISO(estimateClassEndDate(s)) || todayISO()
                      )}"
                    />
                    <input
                      type="number"
                      name="addedSessions"
                      min="1"
                      class="form-input text-sm"
                      placeholder="추가 회차"
                      value="${escapeHtml(editingRenewal ? String(editingRenewal.addedSessions || "") : "")}"
                    />
                    <input
                      type="number"
                      name="receivedAmount"
                      min="0"
                      step="100"
                      class="form-input text-sm"
                      placeholder="결제 금액"
                      value="${escapeHtml(editingRenewal ? String(editingRenewal.receivedAmount || "") : "")}"
                    />
                    <input
                      type="text"
                      name="note"
                      class="form-input text-sm"
                      placeholder="메모 (선택)"
                      value="${escapeHtml(editingRenewal ? editingRenewal.note : "")}"
                    />
                    <div class="flex items-center gap-2">
                      <button type="submit" class="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-brand-700">
                        <i class="fa-solid ${editingRenewal ? "fa-check" : "fa-plus"}"></i>
                        ${editingRenewal ? "수정 저장" : "추가"}
                      </button>
                      ${
                        editingRenewal
                          ? `<button
                              type="button"
                              class="renewal-cancel inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                              data-student-id="${escapeHtml(s.id)}"
                            >
                              <i class="fa-solid fa-xmark"></i>
                              취소
                            </button>`
                          : ""
                      }
                    </div>
                  </form>
                </div>
                <div class="mt-3 space-y-2">
                  ${
                    renewalHistory.length === 0
                      ? `<div class="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                          아직 재등록 기록이 없습니다.
                        </div>`
                      : renewalHistory
                          .map(
                            (entry) => `
                        <div class="renewal-history-item flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
                          <div class="min-w-0">
                            <p class="font-medium text-slate-800">${escapeHtml(
                              formatDate(entry.renewalDate)
                            )} · ${escapeHtml(formatCountWithUnit(entry.addedSessions, "회 추가"))}${
                              entry.receivedAmount > 0
                                ? ` · ${escapeHtml(formatCurrency(entry.receivedAmount))}`
                                : ""
                            }</p>
                            ${
                              entry.note
                                ? `<p class="mt-1 text-xs text-slate-500">${escapeHtml(entry.note)}</p>`
                                : ""
                            }
                          </div>
                          <div class="flex flex-wrap items-center gap-2">
                            ${
                              editingRenewal && editingRenewal.id === entry.id
                                ? `<span class="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700">
                                    편집 중
                                  </span>`
                                : ""
                            }
                            <button
                              type="button"
                              class="renewal-edit inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
                              data-student-id="${escapeHtml(s.id)}"
                              data-entry-id="${escapeHtml(entry.id)}"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              class="renewal-delete inline-flex min-h-11 items-center rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                              data-student-id="${escapeHtml(s.id)}"
                              data-entry-id="${escapeHtml(entry.id)}"
                            >
                              삭제
                            </button>
                          </div>
                        </div>`
                          )
                          .join("")
                  }
                </div>
              </div>
              ${
                sessionSlots.length === 0
                  ? `<div class="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                      등록 횟수를 먼저 입력하면 회차 체크가 활성화됩니다.
                    </div>`
                  : `
                    ${
                      paymentGroups.length > 0
                        ? `<div class="payment-group-wrap mb-4 rounded-xl border border-slate-200 bg-white/80 p-3">
                            <div class="payment-group-header flex flex-wrap items-center justify-between gap-3">
                              <div class="payment-group-copy">
                                <p class="payment-group-title text-xs font-semibold uppercase tracking-wider text-slate-500">결제일별 회차</p>
                                <p class="payment-group-desc mt-1 text-xs text-slate-500">선택한 결제 묶음 안에서 회차가 1회차부터 다시 시작됩니다.</p>
                              </div>
                              ${
                                currentPaymentGroup
                                  ? `<div class="payment-group-summary text-right text-xs text-slate-500">
                                      <p>선택 결제일: <span class="font-semibold text-slate-700">${escapeHtml(
                                        formatDate(currentPaymentGroup.paymentDate) || "날짜 미입력"
                                      )}</span></p>
                                      <p class="mt-1">${escapeHtml(
                                        formatCountWithUnit(currentPaymentGroup.totalSessions, "회")
                                      )} · 완료 ${formatNumber(currentPaymentGroup.completedCount)}회</p>
                                      <p class="mt-1">결제 금액: <span class="font-semibold text-slate-700">${escapeHtml(
                                        formatCurrencyOrDash(currentPaymentGroup.receivedAmount)
                                      )}</span></p>
                                    </div>`
                                  : ""
                              }
                            </div>
                            <div class="mt-3 flex flex-wrap gap-2">
                              ${paymentGroups
                                .map((group) => {
                                  const isActiveGroup = currentPaymentGroup && currentPaymentGroup.id === group.id;
                                  return `
                                    <button
                                      type="button"
                                      class="payment-group-button inline-flex min-h-[2.4rem] min-w-[2.75rem] items-center justify-center rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
                                        isActiveGroup
                                          ? "border-brand-500 bg-brand-600 text-white shadow-sm"
                                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                      }"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-group-id="${escapeHtml(group.id)}"
                                      title="${escapeHtml(
                                        `결제 ${group.order} · ${formatDate(group.paymentDate) || "날짜 미입력"}`
                                      )}"
                                      aria-label="${escapeHtml(
                                        `결제 ${group.order} 선택`
                                      )}"
                                    >
                                      ${formatNumber(group.order)}
                                    </button>
                                  `;
                                })
                                .join("")}
                            </div>
                          </div>`
                        : ""
                    }
                    <p class="mb-2 text-[11px] text-slate-500">회차 버튼을 여러 개 선택하면 안내 문자에 함께 포함됩니다.</p>
                    <div class="session-tabs-wrap mb-4 flex flex-wrap gap-2.5">
                      ${visibleSessionSlots
                        .map((slot) => {
                          const isActive = activeSessionNumber === slot.sessionNumber;
                          const isNotifySelected = notifySelection.includes(slot.sessionNumber);
                          const tabStateClass = isActive
                            ? slot.isCompleted
                              ? "is-active is-complete"
                              : "is-active border-brand-500 bg-brand-50 text-brand-700"
                            : isNotifySelected
                              ? "border-brand-300 bg-brand-50/60 text-brand-700"
                              : slot.isCancelled
                                ? "border-rose-200 bg-rose-50 text-rose-600 line-through decoration-rose-300"
                              : slot.isCompleted
                                ? "is-complete"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
                          return `
                            <button
                              type="button"
                              class="session-tab-button inline-flex items-center justify-center rounded-full border px-3 py-1.5 text-xs font-medium transition ${tabStateClass}"
                              data-student-id="${escapeHtml(s.id)}"
                              data-session-number="${slot.sessionNumber}"
                            >
                              <span>${formatNumber(slot.localSessionNumber || slot.sessionNumber)}회차</span>
                            </button>
                          `;
                        })
                        .join("")}
                    </div>
                    ${
                      activeSlot
                        ? (() => {
                            const messageSlots =
                              notifySlots.length > 0 ? notifySlots : activeSlot ? [activeSlot] : [];
                            const messageText = buildSessionNotificationMessage(s, messageSlots);
                            const hasMessage =
                              messageSlots.some((slot) => !slot.isCompleted) && !!messageText;
                            const scheduledSummary =
                              activeSlot.sessionDate || activeSlot.startTime || activeSlot.endTime
                                ? `${formatScheduledDateForMessage(activeSlot.sessionDate) || "날짜 미입력"}${
                                    buildScheduledTimeRangeText(activeSlot.startTime, activeSlot.endTime)
                                      ? ` ${buildScheduledTimeRangeText(activeSlot.startTime, activeSlot.endTime)}`
                                      : ""
                                  }`
                                : "";
                            return `<div class="session-progress-item session-detail-card rounded-lg border ${
                              activeSlot.isCompleted
                                ? "border-emerald-200 bg-emerald-50/60"
                                : "border-slate-200 bg-slate-50/70"
                            } p-4" data-student-id="${escapeHtml(s.id)}" data-session-number="${activeSlot.sessionNumber}">
                              <div class="min-w-0">
                                <div class="flex flex-wrap items-center gap-2">
                                  <span class="text-sm font-semibold text-slate-900">${formatNumber(
                                    activeSlot.localSessionNumber || activeSlot.sessionNumber
                                  )}회차</span>
                                  ${
                                    currentPaymentGroup
                                      ? `<span class="inline-flex items-center rounded-full bg-white px-2 py-1 text-[11px] font-medium text-slate-500">
                                          결제 ${formatNumber(currentPaymentGroup.order)} · 전체 ${formatNumber(
                                            activeSlot.sessionNumber
                                          )}회차
                                        </span>`
                                      : ""
                                  }
                                  <label class="session-complete-toggle inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700">
                                    <input
                                      type="checkbox"
                                      class="session-progress-check h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-session-number="${activeSlot.sessionNumber}"
                                      ${activeSlot.isCompleted ? "checked" : ""}
                                    />
                                    완료
                                  </label>
                                  <label class="session-cancel-toggle inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-600">
                                    <input
                                      type="checkbox"
                                      class="session-cancel-check h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-session-number="${activeSlot.sessionNumber}"
                                      ${activeSlot.isCancelled ? "checked" : ""}
                                    />
                                    휴강/취소
                                  </label>
                                </div>
                                ${
                                  activeSlot.isCancelled
                                    ? `<div class="mt-2">
                                        <label class="mb-1.5 block text-[11px] font-medium text-slate-500">변경(보강) 일자</label>
                                        <input
                                          type="date"
                                          class="session-makeup-date form-input text-sm max-w-[200px]"
                                          data-student-id="${escapeHtml(s.id)}"
                                          data-session-number="${activeSlot.sessionNumber}"
                                          value="${escapeHtml(activeSlot.makeupDate)}"
                                        />
                                      </div>`
                                    : ""
                                }
                                ${
                                  scheduledSummary
                                    ? `<p class="mt-2 text-[11px] leading-5 text-slate-500">${escapeHtml(
                                        scheduledSummary
                                      )}</p>`
                                    : ""
                                }
                                </div>

                                <div class="session-detail-fields mt-4 grid gap-3 sm:grid-cols-3">
                                  <div>
                                    <label class="mb-1.5 block text-[11px] font-medium text-slate-500">진행일</label>
                                    <input
                                      type="date"
                                      class="session-date form-input text-sm"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-session-number="${activeSlot.sessionNumber}"
                                      value="${escapeHtml(activeSlot.sessionDate)}"
                                    />
                                  </div>
                                  <div>
                                    <label class="mb-1.5 block text-[11px] font-medium text-slate-500">시작 시간</label>
                                    <input
                                      type="time"
                                      class="session-start-time form-input text-sm"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-session-number="${activeSlot.sessionNumber}"
                                      value="${escapeHtml(activeSlot.startTime)}"
                                    />
                                  </div>
                                  <div>
                                    <label class="mb-1.5 block text-[11px] font-medium text-slate-500">종료 시간</label>
                                    <input
                                      type="time"
                                      class="session-end-time form-input text-sm"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-session-number="${activeSlot.sessionNumber}"
                                      value="${escapeHtml(activeSlot.endTime)}"
                                    />
                                  </div>
                                </div>

                                ${
                                  !activeSlot.isCancelled &&
                                  activeSlot.sessionDate &&
                                  (!activeSlot.startTime || !activeSlot.endTime)
                                    ? `<p class="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-600">
                                        <i class="fa-solid fa-triangle-exclamation"></i>
                                        시작·종료 시간을 모두 입력해야 구글 캘린더에 반영됩니다.
                                      </p>`
                                    : ""
                                }

                                <div class="session-message-box mt-4 rounded-lg border border-slate-200 bg-white/80 p-4">
                                  <div class="flex items-center justify-between gap-2">
                                    <p class="text-[11px] font-semibold text-slate-700">안내 문자</p>
                                    <button
                                      type="button"
                                      class="session-copy-message inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                      data-student-id="${escapeHtml(s.id)}"
                                      data-session-number="${activeSlot.sessionNumber}"
                                      ${hasMessage ? "" : "disabled"}
                                    >
                                      <i class="fa-regular fa-copy"></i>
                                      복사
                                    </button>
                                  </div>
                                  ${
                                    hasMessage
                                      ? `<textarea
                                          class="session-message-preview mt-2 min-h-[170px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700"
                                          readonly
                                        >${escapeHtml(messageText)}</textarea>`
                                      : `<p class="mt-2 text-[11px] leading-5 text-slate-500">
                                          진행일과 시작/종료 시간을 입력하면 회차 안내 문구가 자동으로 완성됩니다.
                                        </p>`
                                  }
                                </div>
                              </div>
                            </div>`;
                          })()
                        : `<div class="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                            위 회차 버튼을 누르면 해당 회차의 관리 영역이 열립니다.
                          </div>`
                    }
                  `
              }
            </section>
          </div>
        </td>
      </tr>
    `;
  }

  function renderEmpty() {
    return `
      <div class="flex flex-col items-center justify-center px-6 py-16 text-center">
        <span class="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <i class="fa-solid fa-user-slash text-xl"></i>
        </span>
        <p class="mt-4 text-sm font-medium text-slate-700">표시할 학생이 없습니다.</p>
        <p class="mt-1 text-xs text-slate-500">필터를 해제하거나, 새로운 학생을 추가해 보세요.</p>
        <button
          type="button"
          class="mt-5 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          onclick="document.getElementById('btn-add-student')?.click()"
        >
          <i class="fa-solid fa-plus"></i>
          학생 추가
        </button>
      </div>
    `;
  }

  /* ----------------------------------------------------------
   * 5-2. 매출 관리
   *      - 등록된 수업료(tuitionFee)를 매출의 기준으로 사용합니다.
   *      - 추이는 학생의 등록일(registrationDate) 기준 월별 합산입니다.
   * ---------------------------------------------------------- */
  function renderSalesView() {
    const source =
      state.salesFilter === "active"
        ? state.students.filter((s) => s.isActive)
        : state.students;

    const totalRevenue = source.reduce(
      (sum, s) => sum + (Number(s.tuitionFee) || 0),
      0
    );
    const activeRevenue = state.students
      .filter((s) => s.isActive)
      .reduce((sum, s) => sum + (Number(s.tuitionFee) || 0), 0);
    const avgPerStudent =
      source.length === 0 ? 0 : Math.round(totalRevenue / source.length);
    const totalSessions = source.reduce(
      (sum, s) => sum + (Number(s.registeredSessions) || 0),
      0
    );
    const avgPerSession =
      totalSessions === 0 ? 0 : Math.round(totalRevenue / totalSessions);

    const monthly = aggregateMonthlyRevenue(source);
    const chartMode = state.salesChartMode === "count" ? "count" : "revenue";
    const monthlyMax = Math.max(1, ...monthly.map((m) => (chartMode === "count" ? m.count : m.total)));
    const monthlySum = monthly.reduce((s, m) => s + m.total, 0);
    const monthlyRegistrationSum = monthly.reduce((s, m) => s + m.count, 0);

    const instructorStats = aggregateInstructorRevenue(source);
    const instructorMax = Math.max(
      1,
      ...instructorStats.map((i) => i.totalRevenue)
    );

    const stats = [
      {
        label: "총 매출",
        value: formatCurrency(totalRevenue),
        sub: `${formatNumber(source.length)}명 기준`,
        icon: "fa-coins",
        accent: "bg-brand-100 text-brand-600",
      },
      {
        label: "수강 중 매출",
        value: formatCurrency(activeRevenue),
        sub: `현재 진행 중인 학생 합계`,
        icon: "fa-circle-dollar-to-slot",
        accent: "bg-emerald-100 text-emerald-600",
      },
      {
        label: "학생 1인당 평균",
        value: formatCurrency(avgPerStudent),
        sub: `(총 매출 / 학생 수)`,
        icon: "fa-user-tag",
        accent: "bg-sky-100 text-sky-600",
      },
      {
        label: "1회당 평균 단가",
        value: formatCurrency(avgPerSession),
        sub: `(총 매출 / 누적 회차)`,
        icon: "fa-receipt",
        accent: "bg-amber-100 text-amber-600",
      },
    ];

    return `
      <section class="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">매출 관리</h2>
          <p class="mt-1 text-sm text-slate-500">
            학생별 등록 수업료를 기반으로 총 매출 · 강사별 매출 · 매출 추이를 한눈에 확인하세요.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <label
            class="toggle ${state.salesFilter === "active" ? "is-on" : ""}"
            for="sales-active-only"
            role="switch"
            aria-checked="${state.salesFilter === "active" ? "true" : "false"}"
          >
            <input
              id="sales-active-only"
              type="checkbox"
              ${state.salesFilter === "active" ? "checked" : ""}
            />
            <span class="knob"></span>
          </label>
          <label for="sales-active-only" class="cursor-pointer text-sm font-medium text-slate-700">
            수강 중인 학생만 집계
          </label>
        </div>
      </section>

      <section class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        ${stats
          .map(
            (s) => `
          <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div class="flex items-center justify-between">
              <p class="text-xs font-medium text-slate-500">${escapeHtml(s.label)}</p>
              <span class="flex h-8 w-8 items-center justify-center rounded-lg ${s.accent}">
                <i class="fa-solid ${s.icon} text-sm"></i>
              </span>
            </div>
            <p class="mt-3 text-xl font-semibold text-slate-900">${escapeHtml(s.value)}</p>
            <p class="mt-1 text-[11px] text-slate-500">${escapeHtml(s.sub)}</p>
          </div>
        `
          )
          .join("")}
      </section>

      <section class="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div class="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 class="text-base font-semibold text-slate-900">매출 추이</h3>
              <p class="text-xs text-slate-500">학생 등록일 기준 월별 집계 · 막대에 마우스를 올리면 상세 표시</p>
            </div>
            <div class="flex items-center gap-3">
              <div class="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs font-medium" role="group" aria-label="매출 추이 표시 기준">
                <button
                  type="button"
                  id="sales-chart-mode-revenue"
                  data-chart-mode="revenue"
                  aria-pressed="${chartMode === "revenue" ? "true" : "false"}"
                  class="rounded-md px-2.5 py-1 ${chartMode === "revenue" ? "bg-brand-600 text-white" : "text-slate-500 hover:text-slate-700"}"
                >매출</button>
                <button
                  type="button"
                  id="sales-chart-mode-count"
                  data-chart-mode="count"
                  aria-pressed="${chartMode === "count" ? "true" : "false"}"
                  class="rounded-md px-2.5 py-1 ${chartMode === "count" ? "bg-brand-600 text-white" : "text-slate-500 hover:text-slate-700"}"
                >신규 등록</button>
              </div>
              <div class="text-right">
                <p class="text-[11px] text-slate-500">표시 기간 합계</p>
                <p class="text-sm font-semibold text-slate-900">
                  ${chartMode === "count" ? `${formatNumber(monthlyRegistrationSum)}명` : formatCurrency(monthlySum)}
                </p>
              </div>
            </div>
          </div>
          ${renderMonthlyChart(monthly, monthlyMax, chartMode)}
        </div>

        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div class="mb-4">
            <h3 class="text-base font-semibold text-slate-900">강사별 매출</h3>
            <p class="text-xs text-slate-500">매출이 높은 강사 순으로 정렬됩니다.</p>
          </div>
          ${renderInstructorBars(instructorStats, instructorMax)}
        </div>
      </section>

      <section>
        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-200 px-5 py-4">
            <h3 class="text-base font-semibold text-slate-900">강사별 상세</h3>
            <p class="text-xs text-slate-500">담당 학생 수와 매출 비중을 확인하세요.</p>
          </div>
          ${renderInstructorTable(instructorStats, totalRevenue)}
        </div>
      </section>
    `;
  }

  /* ----- 매출 집계 헬퍼들 ----- */

  // 학생 등록일 기준으로 월별 매출을 합산. 가장 오래된 등록월부터 현재월까지를 표시하되,
  // 최소 6개월/최대 12개월 범위를 유지합니다.
  function aggregateMonthlyRevenue(students) {
    const now = new Date();
    let oldest = null;
    students.forEach((s) => {
      if (!s.registrationDate) return;
      const d = new Date(s.registrationDate);
      if (Number.isNaN(d.getTime())) return;
      if (!oldest || d < oldest) oldest = d;
    });
    if (!oldest) {
      oldest = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    }

    const span =
      (now.getFullYear() - oldest.getFullYear()) * 12 +
      (now.getMonth() - oldest.getMonth()) +
      1;
    const monthsToShow = Math.min(Math.max(span, 6), 12);

    const months = [];
    for (let i = monthsToShow - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        total: 0,
        count: 0,
      });
    }

    students.forEach((s) => {
      if (!s.registrationDate) return;
      const d = new Date(s.registrationDate);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = months.find((m) => m.key === key);
      if (bucket) {
        bucket.total += Number(s.tuitionFee) || 0;
        bucket.count += 1;
      }
    });

    return months;
  }

  function aggregateInstructorRevenue(students) {
    const map = new Map();
    students.forEach((s) => {
      const name = (s.assignedInstructor || "").trim() || "미지정";
      if (!map.has(name)) {
        map.set(name, {
          instructor: name,
          totalRevenue: 0,
          studentCount: 0,
          activeCount: 0,
        });
      }
      const item = map.get(name);
      item.totalRevenue += Number(s.tuitionFee) || 0;
      item.studentCount += 1;
      if (s.isActive) item.activeCount += 1;
    });
    return Array.from(map.values()).sort(
      (a, b) => b.totalRevenue - a.totalRevenue
    );
  }

  /* ----- 매출 차트/테이블 렌더러들 ----- */

  function renderMonthlyChart(monthly, max, mode = "revenue") {
    if (monthly.length === 0 || max <= 1) {
      return `
        <div class="flex h-56 flex-col items-center justify-center text-center text-sm text-slate-500">
          <i class="fa-regular fa-chart-bar mb-2 text-2xl"></i>
          집계할 등록 데이터가 없습니다.
        </div>
      `;
    }

    const valueOf = (m) => (mode === "count" ? m.count : m.total);

    return `
      <div class="relative h-56">
        <div class="flex h-full items-end gap-2 sm:gap-3">
          ${monthly
            .map((m) => {
              const value = valueOf(m);
              const heightPct = (value / max) * 100;
              const visibleHeight = value > 0 ? Math.max(heightPct, 4) : 0;
              return `
                <div class="group flex h-full flex-1 flex-col items-center justify-end">
                  <div
                    class="relative w-full max-w-[44px] rounded-t-md bg-brand-500 transition-colors duration-150 group-hover:bg-brand-700"
                    style="height: ${visibleHeight}%"
                  >
                    <div class="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-lg group-hover:block">
                      ${formatCurrency(m.total)} · 신규 ${formatNumber(m.count)}명
                    </div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
      <div class="mt-3 flex gap-2 sm:gap-3">
        ${monthly
          .map(
            (m) => `
          <div class="flex flex-1 flex-col items-center text-center">
            <span class="text-xs font-medium text-slate-600">${m.month}월</span>
            <span class="text-[10px] text-slate-500">${
              mode === "count" ? `${formatNumber(m.count)}명` : formatCompactCurrency(m.total)
            }</span>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }

  function renderInstructorBars(stats, max) {
    if (stats.length === 0) {
      return `<div class="py-8 text-center text-sm text-slate-500">데이터가 없습니다.</div>`;
    }

    const palette = ["bg-brand-600", "bg-brand-500", "bg-brand-400", "bg-brand-300"];

    return `
      <div class="space-y-4">
        ${stats
          .map((s, i) => {
            const widthPct = max > 0 ? (s.totalRevenue / max) * 100 : 0;
            return `
              <div>
                <div class="flex items-center justify-between text-sm">
                  <div class="flex items-center gap-2">
                    <span class="font-medium text-slate-900">${escapeHtml(s.instructor)}</span>
                    <span class="text-xs text-slate-500">
                      ${formatNumber(s.studentCount)}명 · 수강 중 ${formatNumber(s.activeCount)}명
                    </span>
                  </div>
                  <span class="tabular-nums font-semibold text-slate-700">
                    ${formatCurrency(s.totalRevenue)}
                  </span>
                </div>
                <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    class="h-full rounded-full ${palette[i % palette.length]}"
                    style="width: ${Math.max(widthPct, 4)}%"
                  ></div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderInstructorTable(stats, totalRevenue) {
    if (stats.length === 0) {
      return `<div class="px-5 py-12 text-center text-sm text-slate-500">강사 데이터가 없습니다.</div>`;
    }

    return `
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-sm">
          <thead class="bg-slate-50">
            <tr class="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <th class="whitespace-nowrap px-5 py-3">강사</th>
              <th class="whitespace-nowrap px-5 py-3 text-right">담당 학생</th>
              <th class="whitespace-nowrap px-5 py-3 text-right">수강 중</th>
              <th class="whitespace-nowrap px-5 py-3 text-right">총 매출</th>
              <th class="whitespace-nowrap px-5 py-3 text-right">매출 비중</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 bg-white">
            ${stats
              .map((s) => {
                const share =
                  totalRevenue > 0 ? (s.totalRevenue / totalRevenue) * 100 : 0;
                return `
                <tr>
                  <td class="px-5 py-3.5">
                    <div class="flex items-center gap-3">
                      <span class="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
                        ${escapeHtml((s.instructor || "?").trim().slice(0, 1))}
                      </span>
                      <span class="font-medium text-slate-900">${escapeHtml(s.instructor)}</span>
                    </div>
                  </td>
                  <td class="px-5 py-3.5 text-right tabular-nums text-slate-700">
                    ${formatNumber(s.studentCount)}명
                  </td>
                  <td class="px-5 py-3.5 text-right">
                    <span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                      ${formatNumber(s.activeCount)}명
                    </span>
                  </td>
                  <td class="px-5 py-3.5 text-right tabular-nums font-semibold text-slate-900">
                    ${formatCurrency(s.totalRevenue)}
                  </td>
                  <td class="px-5 py-3.5 text-right tabular-nums text-slate-600">
                    ${share.toFixed(1)}%
                  </td>
                </tr>
              `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function sortStudents(list, sortKey) {
    const next = Array.isArray(list) ? [...list] : [];
    if (sortKey === "name-asc") {
      next.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko"));
      return next;
    }
    if (sortKey === "name-desc") {
      next.sort((a, b) => String(b.name || "").localeCompare(String(a.name || ""), "ko"));
      return next;
    }
    if (sortKey === "session-price-desc") {
      next.sort(
        (a, b) =>
          getStudentUnitPrice(b) - getStudentUnitPrice(a) ||
          String(a.name || "").localeCompare(String(b.name || ""), "ko")
      );
      return next;
    }
    if (sortKey === "session-price-asc") {
      next.sort(
        (a, b) =>
          getStudentUnitPrice(a) - getStudentUnitPrice(b) ||
          String(a.name || "").localeCompare(String(b.name || ""), "ko")
      );
      return next;
    }
    return next;
  }


  /* ----------------------------------------------------------
   * 5-4. 캘린더 보기 (구글 캘린더와 연동된 학생 수업 일정을 달력 형식으로 확인)
   * ---------------------------------------------------------- */
  function getCalendarMonthCursor() {
    return state.calendarMonthCursor || todayISO().slice(0, 7);
  }

  function shiftCalendarMonth(monthCursor, delta) {
    const [year, month] = monthCursor.split("-").map(Number);
    const d = new Date(year, month - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  // 달력에 표시할 주 단위 그리드. 해당 월의 1일이 포함된 주의 일요일부터, 말일이 포함된
  // 주의 토요일까지 (즉, 앞/뒤로 다른 달의 날짜도 일부 채워 항상 7의 배수가 되게) 반환합니다.
  function buildCalendarMonthWeeks(monthCursor) {
    const [year, month] = monthCursor.split("-").map(Number);
    const gridStart = new Date(year, month - 1, 1);
    gridStart.setDate(gridStart.getDate() - gridStart.getDay());
    const lastOfMonth = new Date(year, month, 0);
    const gridEnd = new Date(lastOfMonth);
    gridEnd.setDate(gridEnd.getDate() + (6 - gridEnd.getDay()));

    const days = [];
    for (const d = new Date(gridStart); d <= gridEnd; d.setDate(d.getDate() + 1)) {
      days.push(dateObjectToISO(d));
    }
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
    return weeks;
  }

  // 모든 학생의 회차(sessionRecords)를 날짜별 수업 이벤트로 펼칩니다. 회차 자체는
  // 구글 캘린더와 양방향 동기화되어 있으므로(api/calendar/sync-session, list-changes),
  // 이 목록이 곧 구글 캘린더에 반영된 수업 일정과 같습니다. 휴강 회차에 보강일이
  // 지정되어 있으면 보강일에도 별도 이벤트로 표시합니다.
  function collectCalendarSessionEvents(instructorFilter) {
    const events = [];
    (state.students || []).forEach((student) => {
      const instructor = student.assignedInstructor || "미배정";
      if (instructorFilter && instructorFilter !== "all" && instructor !== instructorFilter) return;
      (student.sessionRecords || []).forEach((record) => {
        const baseEvent = {
          studentId: student.id,
          studentName: student.name || "이름 미입력",
          instructor,
          location: student.location || "",
          sessionNumber: record.sessionNumber,
          startTime: record.startTime,
          endTime: record.endTime,
        };
        const sessionDate = String(record.sessionDate || "").slice(0, 10);
        if (sessionDate) {
          events.push(
            Object.assign({}, baseEvent, {
              date: sessionDate,
              isCompleted: record.isCompleted,
              kind: record.isCancelled ? "cancelled" : "class",
            })
          );
        }
        const makeupDate = String(record.makeupDate || "").slice(0, 10);
        if (record.isCancelled && makeupDate) {
          events.push(
            Object.assign({}, baseEvent, {
              date: makeupDate,
              isCompleted: false,
              kind: "makeup",
            })
          );
        }
      });
    });
    return events;
  }

  function groupCalendarEventsByDate(events) {
    const map = new Map();
    events.forEach((event) => {
      if (!map.has(event.date)) map.set(event.date, []);
      map.get(event.date).push(event);
    });
    map.forEach((list) => list.sort((a, b) => (a.startTime || "").localeCompare(b.startTime || "")));
    return map;
  }

  function countCalendarSessionsByInstructor(monthCursor, instructorKey) {
    const monthEvents = collectCalendarSessionEvents("all").filter((e) => e.date.slice(0, 7) === monthCursor);
    if (instructorKey === "all") return monthEvents.length;
    return monthEvents.filter((e) => e.instructor === instructorKey).length;
  }

  function renderCalendarInstructorFilterBar(monthCursor) {
    const options = [{ key: "all", label: "전체" }, ...INSTRUCTORS.map((name) => ({ key: name, label: name }))];
    return `
      <section class="mb-4 flex flex-wrap gap-2">
        ${options
          .map((item) => {
            const isActive = state.calendarInstructorFilter === item.key;
            return `
              <button
                type="button"
                class="calendar-instructor-filter-btn inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "border-brand-500 bg-brand-50 text-brand-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }"
                data-calendar-instructor-filter="${escapeHtml(item.key)}"
              >
                <span>${escapeHtml(item.label)}</span>
                <span class="inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                  ${formatNumber(countCalendarSessionsByInstructor(monthCursor, item.key))}
                </span>
              </button>
            `;
          })
          .join("")}
      </section>
    `;
  }

  function renderCalendarEventChip(event) {
    let classes = "border-slate-200 bg-slate-50 text-slate-700";
    let statusLabel = "";
    if (event.kind === "cancelled") {
      classes = "border-rose-200 bg-rose-50 text-rose-500 line-through decoration-rose-300";
      statusLabel = "휴강";
    } else if (event.kind === "makeup") {
      classes = "border-amber-200 bg-amber-50 text-amber-700";
      statusLabel = "보강";
    } else if (event.isCompleted) {
      classes = "border-emerald-200 bg-emerald-50 text-emerald-700";
    }
    const timeLabel = event.startTime || "";
    const titleText = `${event.studentName} · ${buildScheduledTimeRangeText(event.startTime, event.endTime) || "시간 미정"}${
      statusLabel ? ` (${statusLabel})` : ""
    }`;
    return `
      <button
        type="button"
        class="calendar-event-chip block w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[11px] font-medium transition hover:opacity-80 ${classes}"
        data-calendar-date="${escapeHtml(event.date)}"
        title="${escapeHtml(titleText)}"
      >${timeLabel ? `<span class="mr-1 tabular-nums">${escapeHtml(timeLabel)}</span>` : ""}${escapeHtml(
      event.studentName
    )}</button>
    `;
  }

  function renderCalendarDayCell(dateIso, monthCursor, eventsForDate) {
    const inMonth = dateIso.slice(0, 7) === monthCursor;
    const isToday = dateIso === todayISO();
    const isSelected = state.calendarSelectedDate === dateIso;
    const maxShown = 3;
    const shown = eventsForDate.slice(0, maxShown);
    const remaining = eventsForDate.length - shown.length;
    const dayNumber = Number(dateIso.slice(8, 10));

    return `
      <div
        class="calendar-day-cell flex min-h-[92px] flex-col gap-1 rounded-lg border p-1.5 text-left transition sm:min-h-[112px] sm:p-2 ${
          inMonth ? "bg-white" : "bg-slate-50/60"
        } ${isSelected ? "border-brand-400 ring-2 ring-brand-200" : "border-slate-200 hover:border-slate-300"}"
        data-calendar-date="${escapeHtml(dateIso)}"
        role="button"
        tabindex="0"
      >
        <div class="flex items-center justify-between">
          <span class="flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
            isToday ? "bg-brand-600 text-white" : inMonth ? "text-slate-700" : "text-slate-400"
          }">
            ${dayNumber}
          </span>
          ${
            eventsForDate.length
              ? `<span class="text-[10px] font-medium text-slate-400">${eventsForDate.length}건</span>`
              : ""
          }
        </div>
        <div class="flex flex-1 flex-col gap-1 overflow-hidden">
          ${shown.map((event) => renderCalendarEventChip(event)).join("")}
          ${
            remaining > 0
              ? `<span class="px-1 text-[11px] font-medium text-slate-400">+${remaining}개 더보기</span>`
              : ""
          }
        </div>
      </div>
    `;
  }

  function renderCalendarDayDetailPanel(eventsByDate) {
    const selectedDate = state.calendarSelectedDate;
    if (!selectedDate) return "";
    const events = eventsByDate.get(selectedDate) || [];
    const d = new Date(selectedDate);
    const weekdayLabel = Number.isNaN(d.getTime()) ? "" : WEEKDAYS[d.getDay()];

    return `
      <div
        id="calendar-day-detail-modal"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-day-detail-title"
      >
        <section class="app-modal-panel flex max-h-[85vh] min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white p-4 shadow-2xl md:p-6">
        <div class="mb-3 flex items-center justify-between">
          <div>
            <p id="calendar-day-detail-title" class="text-sm font-semibold text-slate-900">
              ${formatDate(selectedDate)}${weekdayLabel ? ` (${weekdayLabel})` : ""} 수업 일정
            </p>
            <p class="mt-0.5 text-xs text-slate-500">
              ${events.length ? `총 ${formatNumber(events.length)}건` : "예정된 수업이 없습니다."}
            </p>
          </div>
          <button
            type="button"
            id="btn-close-calendar-day-detail"
            class="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="닫기"
          >
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
        ${
          events.length
            ? `<ul class="space-y-2">
                ${events
                  .map(
                    (event) => `
                  <li class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-semibold text-slate-900">${escapeHtml(event.studentName)}</span>
                        <span class="text-xs text-slate-500">${formatNumber(event.sessionNumber)}회차</span>
                        ${
                          event.kind === "cancelled"
                            ? `<span class="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">휴강/취소</span>`
                            : ""
                        }
                        ${
                          event.kind === "makeup"
                            ? `<span class="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">보강</span>`
                            : ""
                        }
                        ${
                          event.kind === "class" && event.isCompleted
                            ? `<span class="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">완료</span>`
                            : ""
                        }
                      </div>
                      <p class="mt-0.5 truncate text-xs text-slate-500">
                        ${escapeHtml(event.instructor)} 선생님${
                      buildScheduledTimeRangeText(event.startTime, event.endTime)
                        ? ` · ${escapeHtml(buildScheduledTimeRangeText(event.startTime, event.endTime))}`
                        : ""
                    }${event.location ? ` · ${escapeHtml(event.location)}` : ""}
                      </p>
                    </div>
                    <div class="flex shrink-0 items-center gap-1.5">
                    ${
                      event.kind === "class" || event.kind === "cancelled"
                        ? `<button
                            type="button"
                            class="calendar-toggle-cancel shrink-0 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                              event.kind === "cancelled"
                                ? "border-slate-200 text-slate-600 hover:bg-slate-50"
                                : "border-rose-200 text-rose-600 hover:bg-rose-50"
                            }"
                            data-student-id="${escapeHtml(event.studentId)}"
                            data-session-number="${event.sessionNumber}"
                            data-cancelled="${event.kind === "cancelled" ? "1" : "0"}"
                          >
                            ${event.kind === "cancelled" ? "휴강 해제" : "휴강/취소"}
                          </button>`
                        : ""
                    }
                    <button
                      type="button"
                      class="calendar-open-student-detail shrink-0 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      data-student-id="${escapeHtml(event.studentId)}"
                    >
                      학생 상세
                    </button>
                    </div>
                  </li>
                `
                  )
                  .join("")}
              </ul>`
            : `<p class="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-400">이 날짜에 등록된 수업이 없습니다.</p>`
        }
        </div>
        <div class="mt-3 border-t border-slate-100 pt-3">
          <button
            type="button"
            id="btn-open-calendar-add-session-for-date"
            data-calendar-date="${escapeHtml(selectedDate)}"
            class="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <i class="fa-solid fa-plus"></i>
            이 날짜에 일정 등록
          </button>
        </div>
        </section>
      </div>
    `;
  }

  // 이름만으로 학생을 찾을 때, 동명이인이 있으면 이름만으로는 특정할 수 없으므로
  // "이름 (담당 강사)" 형태로 구분 라벨을 만듭니다. 동명이인이 없으면 그냥 이름.
  function getCalendarStudentLabel(student) {
    const name = (student.name || "이름 없음").trim();
    const duplicates = state.students.filter((s) => (s.name || "").trim() === name);
    if (duplicates.length <= 1) return name;
    return `${name} (${student.assignedInstructor || "강사 미배정"})`;
  }

  // 입력값을 구분 라벨("이름 (강사)")로 먼저 매칭하고, 못 찾으면 이름만으로 매칭합니다.
  // 이름이 유일하면 그대로 매칭, 동명이인이면 특정할 수 없으므로 ambiguous 로 표시합니다.
  function findCalendarStudentMatch(nameInput) {
    const trimmed = (nameInput || "").trim();
    if (!trimmed) return { student: null, ambiguous: false };
    const byLabel = state.students.find((s) => getCalendarStudentLabel(s) === trimmed);
    if (byLabel) return { student: byLabel, ambiguous: false };
    const byName = state.students.filter((s) => (s.name || "").trim() === trimmed);
    if (byName.length === 1) return { student: byName[0], ambiguous: false };
    if (byName.length > 1) return { student: null, ambiguous: true };
    return { student: null, ambiguous: false };
  }

  // 아직 진행하지 않은(완료 체크가 안 된) 회차만 등록 대상으로 보여줍니다 —
  // 이미 진행 완료된 회차를 캘린더 탭에서 실수로 덮어쓰는 걸 막기 위함입니다.
  function getCalendarRegistrableSessionSlots(student) {
    return getStudentSessionSlots(student).filter((slot) => !slot.isCompleted);
  }

  function buildCalendarSessionNumberOptionsHtml(student, selectedSessionNumber) {
    if (!student) return `<option value="">학생을 먼저 선택하세요</option>`;
    const slots = getCalendarRegistrableSessionSlots(student);
    if (slots.length === 0) return `<option value="">진행 전 회차가 없습니다</option>`;
    return [`<option value="">회차 선택</option>`]
      .concat(
        slots.map(
          (slot) => `
        <option value="${slot.sessionNumber}"${
            Number(selectedSessionNumber) === slot.sessionNumber ? " selected" : ""
          }>
          ${formatNumber(slot.sessionNumber)}회차${
            slot.sessionDate ? ` (기존: ${escapeHtml(formatDate(slot.sessionDate))} — 덮어쓰기)` : " (미정)"
          }
        </option>
      `
        )
      )
      .join("");
  }

  function buildCalendarStudentMatchStatusHtml(draft) {
    const typed = (draft.studentNameInput || "").trim();
    if (!typed) return { text: "학생 이름을 입력하세요.", tone: "text-slate-400" };
    if (draft.studentId) {
      const student = state.students.find((s) => s.id === draft.studentId);
      return {
        text: `✓ ${escapeHtml((student && student.name) || "")}${
          student && student.assignedInstructor ? ` · ${escapeHtml(student.assignedInstructor)} 선생님` : ""
        }`,
        tone: "text-emerald-600",
      };
    }
    const { ambiguous } = findCalendarStudentMatch(typed);
    if (ambiguous) {
      return { text: "동명이인이 있습니다. 목록에서 정확한 학생을 선택해 주세요.", tone: "text-amber-600" };
    }
    return { text: "일치하는 학생을 찾을 수 없습니다.", tone: "text-rose-600" };
  }

  // "회차 등록"이라는 별도 개념은 없고, 학생의 등록 회차 슬롯(getStudentSessionSlots) 중
  // 하나에 날짜/시간을 채워 넣는 것이 곧 등록입니다 — 회차 관리 패널과 같은 저장 경로
  // (saveStudentSessionRecord)를 그대로 재사용합니다.
  function renderCalendarAddSessionModal() {
    const draft = state.calendarAddSessionDraft;
    if (!draft) return "";

    const student = draft.studentId ? state.students.find((s) => s.id === draft.studentId) : null;
    const matchStatus = buildCalendarStudentMatchStatusHtml(draft);
    const sortedStudents = state.students
      .slice()
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ko"));

    return `
      <div
        id="calendar-add-session-modal"
        class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-add-session-title"
      >
        <section class="app-modal-panel w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl md:p-6">
          <div class="mb-4 flex items-center justify-between">
            <p id="calendar-add-session-title" class="text-sm font-semibold text-slate-900">새 수업 일정 등록</p>
            <button
              type="button"
              id="btn-close-calendar-add-session"
              class="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="닫기"
            >
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>

          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-600" for="cas-student">학생</label>
              <input
                type="text"
                id="cas-student"
                list="cas-student-datalist"
                autocomplete="off"
                placeholder="학생 이름 입력"
                value="${escapeHtml(draft.studentNameInput || "")}"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
              <datalist id="cas-student-datalist">
                ${sortedStudents.map((s) => `<option value="${escapeHtml(getCalendarStudentLabel(s))}"></option>`).join("")}
              </datalist>
              <p id="cas-student-match-status" class="mt-1 text-xs ${matchStatus.tone}">${matchStatus.text}</p>
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-600" for="cas-session-number">회차</label>
              <select
                id="cas-session-number"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                ${!student || getCalendarRegistrableSessionSlots(student).length === 0 ? "disabled" : ""}
              >
                ${buildCalendarSessionNumberOptionsHtml(student, draft.sessionNumber)}
              </select>
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-600" for="cas-date">진행일</label>
              <input
                type="date"
                id="cas-date"
                value="${escapeHtml(draft.sessionDate || "")}"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600" for="cas-start-time">시작 시간</label>
                <input
                  type="time"
                  id="cas-start-time"
                  value="${escapeHtml(draft.startTime || "")}"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-600" for="cas-end-time">종료 시간</label>
                <input
                  type="time"
                  id="cas-end-time"
                  value="${escapeHtml(draft.endTime || "")}"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                />
              </div>
            </div>
          </div>

          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              id="btn-cancel-calendar-add-session"
              class="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="button"
              id="btn-save-calendar-add-session"
              class="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              저장
            </button>
          </div>
        </section>
      </div>
    `;
  }

  function renderCalendarView() {
    const monthCursor = getCalendarMonthCursor();
    const [year, month] = monthCursor.split("-").map(Number);
    const weeks = buildCalendarMonthWeeks(monthCursor);
    const events = collectCalendarSessionEvents(state.calendarInstructorFilter);
    const eventsByDate = groupCalendarEventsByDate(events);
    const monthEventCount = events.filter((e) => e.date.slice(0, 7) === monthCursor).length;

    return `
      <section class="mb-6 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-slate-900 md:text-2xl">수업 일정</h2>
          <p class="mt-1 text-sm text-slate-500">
            구글 캘린더와 연동된 학생 수업 일정을 달력 형식으로 확인하세요.
          </p>
        </div>
        <button
          type="button"
          id="btn-open-calendar-add-session"
          class="inline-flex items-center justify-center gap-2 self-start rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
        >
          <i class="fa-solid fa-plus"></i>
          일정 등록
        </button>
      </section>

      ${renderCalendarInstructorFilterBar(monthCursor)}

      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1">
            <button
              type="button"
              id="btn-calendar-prev-month"
              class="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
              aria-label="이전 달"
            >
              <i class="fa-solid fa-chevron-left"></i>
            </button>
            <button
              type="button"
              id="btn-calendar-next-month"
              class="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
              aria-label="다음 달"
            >
              <i class="fa-solid fa-chevron-right"></i>
            </button>
            <h3 class="ml-2 text-base font-semibold text-slate-900">${year}년 ${month}월</h3>
          </div>
          <div class="flex items-center gap-2">
            <span class="hidden text-xs text-slate-500 sm:inline">이번 달 수업 ${formatNumber(monthEventCount)}건</span>
            <button
              type="button"
              id="btn-calendar-today"
              class="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              오늘
            </button>
          </div>
        </div>

        <div class="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500 sm:gap-2">
          ${WEEKDAYS.map((w) => `<div class="py-1">${w}</div>`).join("")}
        </div>
        <div class="mt-1 grid grid-cols-7 gap-1 sm:gap-2">
          ${weeks
            .flat()
            .map((dateIso) => renderCalendarDayCell(dateIso, monthCursor, eventsByDate.get(dateIso) || []))
            .join("")}
        </div>
      </section>

      ${renderCalendarDayDetailPanel(eventsByDate)}
      ${renderCalendarAddSessionModal()}
    `;
  }

  function bindCalendarViewEvents() {
    document.getElementById("btn-calendar-prev-month")?.addEventListener("click", () => {
      state.calendarMonthCursor = shiftCalendarMonth(getCalendarMonthCursor(), -1);
      render();
    });
    document.getElementById("btn-calendar-next-month")?.addEventListener("click", () => {
      state.calendarMonthCursor = shiftCalendarMonth(getCalendarMonthCursor(), 1);
      render();
    });
    document.getElementById("btn-calendar-today")?.addEventListener("click", () => {
      state.calendarMonthCursor = "";
      render();
    });
    document.getElementById("btn-close-calendar-day-detail")?.addEventListener("click", () => {
      state.calendarSelectedDate = null;
      render();
    });
    document.getElementById("calendar-day-detail-modal")?.addEventListener("click", (e) => {
      if (e.target.id !== "calendar-day-detail-modal") return; // 배경 클릭 시에만 닫기
      state.calendarSelectedDate = null;
      render();
    });
    document.querySelectorAll("[data-calendar-instructor-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.calendarInstructorFilter = btn.dataset.calendarInstructorFilter;
        render();
      });
    });
    document.querySelectorAll(".calendar-day-cell").forEach((cell) => {
      const selectDate = () => {
        const date = cell.dataset.calendarDate;
        state.calendarSelectedDate = state.calendarSelectedDate === date ? null : date;
        render();
      };
      cell.addEventListener("click", (e) => {
        if (e.target.closest(".calendar-event-chip")) return; // chip 은 자체 핸들러가 처리
        selectDate();
      });
      cell.addEventListener("keydown", (e) => {
        if (e.target !== cell) return;
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        selectDate();
      });
    });
    document.querySelectorAll(".calendar-event-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.calendarSelectedDate = chip.dataset.calendarDate;
        render();
      });
    });
    document.querySelectorAll(".calendar-toggle-cancel").forEach((btn) => {
      btn.addEventListener("click", () => {
        saveStudentSessionRecord(btn.dataset.studentId, Number(btn.dataset.sessionNumber), {
          isCancelled: btn.dataset.cancelled !== "1",
        });
      });
    });

    document.querySelectorAll(".calendar-open-student-detail").forEach((btn) => {
      btn.addEventListener("click", () => {
        openStudentDetailModal(btn.dataset.studentId);
      });
    });

    // ---- 새 일정 등록 모달 ----
    document.getElementById("btn-open-calendar-add-session")?.addEventListener("click", () => {
      state.calendarAddSessionDraft = {
        studentId: "",
        studentNameInput: "",
        sessionNumber: "",
        sessionDate: state.calendarSelectedDate || "",
        startTime: "",
        endTime: "",
      };
      render();
    });
    document.getElementById("btn-open-calendar-add-session-for-date")?.addEventListener("click", (e) => {
      const date = e.currentTarget.dataset.calendarDate || "";
      state.calendarAddSessionDraft = {
        studentId: "",
        studentNameInput: "",
        sessionNumber: "",
        sessionDate: date,
        startTime: "",
        endTime: "",
      };
      render();
    });
    const closeCalendarAddSessionModal = () => {
      state.calendarAddSessionDraft = null;
      render();
    };
    document.getElementById("btn-close-calendar-add-session")?.addEventListener("click", closeCalendarAddSessionModal);
    document.getElementById("btn-cancel-calendar-add-session")?.addEventListener("click", closeCalendarAddSessionModal);
    document.getElementById("calendar-add-session-modal")?.addEventListener("click", (e) => {
      if (e.target.id !== "calendar-add-session-modal") return; // 배경 클릭 시에만 닫기
      closeCalendarAddSessionModal();
    });
    document.getElementById("cas-student")?.addEventListener("input", (e) => {
      const draft = state.calendarAddSessionDraft;
      if (!draft) return;
      draft.studentNameInput = e.target.value;
      const previousStudentId = draft.studentId;
      const { student: matched } = findCalendarStudentMatch(e.target.value);
      draft.studentId = matched ? matched.id : "";
      if (draft.studentId !== previousStudentId) {
        draft.sessionNumber = ""; // 매칭된 학생이 바뀌면 회차 목록도 바뀌므로 초기화
      }
      // 텍스트 입력 중 커서 위치가 튀지 않도록 전체 re-render 대신 회차 select와
      // 매칭 상태 문구만 직접 갱신합니다.
      const sessionSelect = document.getElementById("cas-session-number");
      if (sessionSelect) {
        sessionSelect.innerHTML = buildCalendarSessionNumberOptionsHtml(matched, draft.sessionNumber);
        sessionSelect.disabled = !matched || getCalendarRegistrableSessionSlots(matched).length === 0;
      }
      const statusEl = document.getElementById("cas-student-match-status");
      if (statusEl) {
        const status = buildCalendarStudentMatchStatusHtml(draft);
        statusEl.textContent = status.text;
        statusEl.className = `mt-1 text-xs ${status.tone}`;
      }
    });
    document.getElementById("cas-session-number")?.addEventListener("change", (e) => {
      if (!state.calendarAddSessionDraft) return;
      state.calendarAddSessionDraft.sessionNumber = e.target.value;
    });
    document.getElementById("cas-date")?.addEventListener("change", (e) => {
      if (!state.calendarAddSessionDraft) return;
      state.calendarAddSessionDraft.sessionDate = e.target.value;
    });
    document.getElementById("cas-start-time")?.addEventListener("change", (e) => {
      if (!state.calendarAddSessionDraft) return;
      state.calendarAddSessionDraft.startTime = e.target.value;
    });
    document.getElementById("cas-end-time")?.addEventListener("change", (e) => {
      if (!state.calendarAddSessionDraft) return;
      state.calendarAddSessionDraft.endTime = e.target.value;
    });
    document.getElementById("btn-save-calendar-add-session")?.addEventListener("click", () => {
      const draft = state.calendarAddSessionDraft;
      if (!draft) return;
      if (!draft.studentId) {
        showToast("일치하는 학생을 찾을 수 없습니다. 이름을 정확히 입력하거나 목록에서 선택해 주세요.");
        return;
      }
      const sessionNumber = Number(draft.sessionNumber);
      if (!sessionNumber || sessionNumber < 1) {
        showToast("회차를 선택해 주세요.");
        return;
      }
      if (!draft.sessionDate || !draft.startTime || !draft.endTime) {
        showToast("진행일과 시작/종료 시간을 모두 입력해 주세요.");
        return;
      }
      const studentId = draft.studentId;
      state.calendarAddSessionDraft = null;
      saveStudentSessionRecord(studentId, sessionNumber, {
        sessionDate: draft.sessionDate,
        startTime: draft.startTime,
        endTime: draft.endTime,
      });
    });
  }

  /* ==========================================================
   * 6. 필터 / 검색
   * ========================================================== */
  function applyFilters(list, filter, keyword, selectedTabId, courseTrackFilter, instructorFilter, genderFilter) {
    let next = list;
    if (filter === "active") {
      next = next.filter((s) => s.isActive);
    }
    if (selectedTabId && selectedTabId !== "all") {
      next = next.filter((s) => normalizeStringArray(s.studentTabIds).includes(selectedTabId));
    }
    if (instructorFilter && instructorFilter !== "all") {
      next = next.filter((s) => String(s.assignedInstructor || "").trim() === instructorFilter);
    }
    if (genderFilter && genderFilter !== "all") {
      next = next.filter((s) => normalizeGender(s.gender) === genderFilter);
    }
    if (courseTrackFilter && courseTrackFilter !== "all") {
      next = next.filter((s) => getCurriculumTrack(s.curriculum) === courseTrackFilter);
    }
    const kw = (keyword || "").trim().toLowerCase();
    if (kw) {
      next = next.filter((s) => {
        return [
          s.name,
          s.birthDate,
          s.assignedInstructor,
          s.contact,
          s.curriculum,
          s.region,
          s.location,
        ]
          .map((v) => (v || "").toLowerCase())
          .some((v) => v.includes(kw));
      });
    }
    return next;
  }

  /* ==========================================================
   * 7. 학생 관리 뷰 이벤트 바인딩
   * ========================================================== */
  function bindStudentsViewEvents() {
    const addBtn = document.getElementById("btn-add-student");
    if (addBtn) {
      addBtn.addEventListener("click", () => openStudentModal(null));
    }

    const studentTabCreateForm = document.getElementById("student-tab-create-form");
    if (studentTabCreateForm) {
      studentTabCreateForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("student-tab-name-input");
        const name = String(input?.value || "").trim();
        if (!name) {
          showToast("새 탭 이름을 입력해 주세요.");
          input?.focus();
          return;
        }
        const hasDuplicate = state.studentTabs.some(
          (tab) => String(tab.name || "").trim().toLowerCase() === name.toLowerCase()
        );
        if (hasDuplicate) {
          showToast("같은 이름의 학생 탭이 이미 있습니다.");
          input?.focus();
          return;
        }
        try {
          const sortOrder =
            state.studentTabs.length > 0
              ? Math.max(...state.studentTabs.map((tab) => Number(tab.sortOrder) || 0)) + 1
              : Date.now();
          const createdId = await createStudentTab({ name, sortOrder });
          if (createdId) state.selectedStudentTabId = createdId;
          if (input) input.value = "";
          showToast(`학생 탭 '${name}'을 추가했습니다.`);
        } catch (err) {
          console.error("[createStudentTab]", err);
          showToast("학생 탭 추가에 실패했습니다. 잠시 후 다시 시도해 주세요.");
        }
      });
    }

    document.querySelectorAll(".student-management-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tabId = String(btn.dataset.tabId || "all").trim() || "all";
        state.selectedStudentTabId = tabId;
        render();
      });
    });

    document.querySelectorAll(".student-management-tab-delete").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tabId = String(btn.dataset.tabId || "").trim();
        const tab = state.studentTabs.find((item) => item.id === tabId);
        if (!tabId || !tab) {
          showToast("삭제할 학생 탭을 찾을 수 없습니다.");
          return;
        }
        openConfirm({
          title: "학생 탭을 삭제하시겠습니까?",
          message: `'${tab.name}' 탭이 삭제되며, 소속 학생은 유지되고 이 탭 연결만 제거됩니다.`,
          onConfirm: async () => {
            try {
              await deleteStudentTab(tabId);
              showToast(`학생 탭 '${tab.name}'을 삭제했습니다.`);
            } catch (err) {
              console.error("[deleteStudentTab]", err);
              showToast("학생 탭 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.");
            }
          },
        });
      });
    });

    const toggleInput = document.getElementById("active-only-input");
    if (toggleInput) {
      toggleInput.addEventListener("change", (e) => {
        state.filter = e.target.checked ? "active" : "all";
        render();
      });
    }

    document.querySelectorAll(".student-instructor-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.instructorFilter = String(btn.dataset.instructorFilter || "all");
        render();
      });
    });

    document.querySelectorAll(".student-gender-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.studentGenderFilter = String(btn.dataset.studentGenderFilter || "all");
        render();
      });
    });

    document.querySelectorAll(".student-track-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.courseTrackFilter = String(btn.dataset.trackFilter || "all");
        render();
      });
    });

    const sortSelect = document.getElementById("student-sort-select");
    if (sortSelect) {
      sortSelect.addEventListener("change", () => {
        state.studentSort = String(sortSelect.value || "default");
        render();
      });
    }

    document.querySelectorAll(".student-stat-card[data-dashboard-filter]").forEach((card) => {
      const applyFilter = () => {
        const next = String(card.dataset.dashboardFilter || "").trim();
        if (!next) return;
        state.studentDashboardFilter = state.studentDashboardFilter === next ? null : next;
        render();
      };
      card.addEventListener("click", applyFilter);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          applyFilter();
        }
      });
    });

    const dismissCalendarSyncFailuresBtn = document.getElementById("btn-dismiss-calendar-sync-failures");
    if (dismissCalendarSyncFailuresBtn) {
      dismissCalendarSyncFailuresBtn.addEventListener("click", () => {
        state.calendarSyncFailures = [];
        state.calendarSyncFailuresExpanded = false;
        render();
      });
    }

    const toggleCalendarSyncFailuresBtn = document.getElementById("btn-toggle-calendar-sync-failures");
    if (toggleCalendarSyncFailuresBtn) {
      toggleCalendarSyncFailuresBtn.addEventListener("click", () => {
        state.calendarSyncFailuresExpanded = !state.calendarSyncFailuresExpanded;
        render();
      });
    }

    const clearDashboardFilterBtn = document.getElementById("btn-clear-dashboard-filter");
    if (clearDashboardFilterBtn) {
      clearDashboardFilterBtn.addEventListener("click", () => {
        state.studentDashboardFilter = null;
        render();
      });
    }

    wireTemporalInputAutoFormat(document);

    const searchInput = document.getElementById("search-input");
    if (searchInput) {
      searchInput.addEventListener("compositionstart", () => {
        studentSearchComposing = true;
      });
      searchInput.addEventListener("compositionend", (e) => {
        studentSearchComposing = false;
        state.keyword = e.target.value;
        render();
      });
      searchInput.addEventListener("input", (e) => {
        state.keyword = e.target.value;
        if (studentSearchComposing) return;
        const cursorPos = e.target.selectionStart;
        render();
        const next = document.getElementById("search-input");
        if (next) {
          next.focus();
          try {
            next.setSelectionRange(cursorPos, cursorPos);
          } catch (_) {}
        }
      });
    }

    document.querySelectorAll(".action-edit").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.id;
        openStudentModal(id);
      });
    });

    document.querySelectorAll(".action-delete").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.id;
        const target = state.students.find((s) => s.id === id);
        openConfirm({
          title: "학생을 삭제하시겠습니까?",
          message: `${target ? target.name : ""} 학생의 모든 정보가 삭제되며, 되돌릴 수 없습니다.`,
          onConfirm: async () => {
            try {
              await deleteStudent(id);
              showToast("학생이 삭제되었습니다.");
              // 화면 갱신은 onSnapshot 에 위임
            } catch (err) {
              console.error("[deleteStudent]", err);
              showToast("삭제에 실패했습니다. 네트워크와 Firebase 설정을 확인해 주세요.");
            }
          },
        });
      });
    });

    document.querySelectorAll(".action-records").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openStudentRecordsModal(btn.dataset.id);
      });
    });

    document.querySelectorAll(".action-sessions").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleExpandedRow(btn.dataset.id);
      });
    });

    document.querySelectorAll(".action-refund-sheet").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openRefundSheetModal(btn.dataset.id);
      });
    });

    // "다음 회차 예약": 재등록 폼으로 스크롤 + 회차 입력에 포커스해, 결제 전이라도
    // 다음 묶음의 예상 시작일(예상 결제 예정일이 자동 채워짐)을 미리 잡아둘 수 있게 돕습니다.
    document.querySelectorAll(".action-schedule-next-round").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const form = document.querySelector(`.renewal-form[data-student-id="${btn.dataset.id}"]`);
        if (!form) return;
        form.scrollIntoView({ behavior: "smooth", block: "center" });
        form.elements.addedSessions?.focus();
      });
    });

    document.querySelectorAll(".renewal-form").forEach((formEl) => {
      formEl.addEventListener("submit", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const studentId = formEl.dataset.studentId;
        const addedSessions = Number(formEl.elements.addedSessions?.value || 0);
        const receivedAmount = Number(formEl.elements.receivedAmount?.value || 0);
        const renewalDate =
          normalizeDateInputValue(String(formEl.elements.renewalDate?.value || "").trim()) || todayISO();
        const note = String(formEl.elements.note?.value || "").trim();
        const renewalEntryId = String(formEl.elements.renewalEntryId?.value || "").trim();
        if (renewalEntryId) {
          await updateStudentRenewalHistory(studentId, renewalEntryId, {
            renewalDate,
            addedSessions,
            receivedAmount,
            note,
          });
          return;
        }
        await addStudentRenewalHistory(studentId, { renewalDate, addedSessions, receivedAmount, note });
      });
    });

    document.querySelectorAll(".renewal-edit").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const studentId = btn.dataset.studentId;
        const entryId = btn.dataset.entryId;
        if (!studentId || !entryId) return;
        state.editingRenewalEntryByStudent[studentId] = entryId;
        render();
      });
    });

    document.querySelectorAll(".renewal-cancel").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const studentId = btn.dataset.studentId;
        if (!studentId) return;
        delete state.editingRenewalEntryByStudent[studentId];
        render();
      });
    });

    document.querySelectorAll(".renewal-delete").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const studentId = btn.dataset.studentId;
        const entryId = btn.dataset.entryId;
        const student = state.students.find((item) => item.id === studentId);
        const target = normalizeRenewalHistory(student && student.renewalHistory).find(
          (item) => item.id === entryId
        );
        if (!studentId || !entryId || !target) {
          showToast("삭제할 재등록 기록을 찾을 수 없습니다.");
          return;
        }
        openConfirm({
          title: "재등록 기록을 삭제하시겠습니까?",
          message: `${student ? student.name : "학생"} 학생의 ${formatDate(target.renewalDate)} 재등록 기록이 삭제됩니다.`,
          onConfirm: async () => {
            await deleteStudentRenewalHistory(studentId, entryId);
          },
        });
      });
    });

    document.querySelectorAll(".session-tab-button").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleSessionDetail(btn.dataset.studentId, Number(btn.dataset.sessionNumber));
      });
    });

    document.querySelectorAll(".payment-group-button").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectStudentPaymentGroup(btn.dataset.studentId, btn.dataset.groupId);
      });
    });

    document.querySelectorAll(".session-date, .session-start-time, .session-end-time").forEach((input) => {
      input.addEventListener("change", () => {
        const sessionItem = input.closest(".session-progress-item");
        if (!sessionItem) return;
        const dateInput = sessionItem.querySelector(".session-date");
        const startTimeInput = sessionItem.querySelector(".session-start-time");
        const endTimeInput = sessionItem.querySelector(".session-end-time");
        saveStudentSessionRecord(input.dataset.studentId, Number(input.dataset.sessionNumber), {
          sessionDate: dateInput
            ? normalizeDateInputValue(String(dateInput.value || "").trim())
            : "",
          startTime: startTimeInput
            ? normalizeTimeInputValue(String(startTimeInput.value || "").trim())
            : "",
          endTime: endTimeInput
            ? normalizeTimeInputValue(String(endTimeInput.value || "").trim())
            : "",
        });
      });
    });

    document.querySelectorAll(".session-progress-check").forEach((input) => {
      input.addEventListener("change", () => {
        const sessionItem = input.closest(".session-progress-item");
        const dateInput = sessionItem?.querySelector(".session-date");
        if (!dateInput) return;

        if (input.checked) {
          if (!dateInput.value) dateInput.value = todayISO();
        }

        saveStudentSessionRecord(
          input.dataset.studentId,
          Number(input.dataset.sessionNumber),
          {
            sessionDate: String(dateInput.value || "").trim(),
            isCompleted: !!input.checked,
          }
        );
      });
    });

    document.querySelectorAll(".session-cancel-check").forEach((input) => {
      input.addEventListener("change", () => {
        saveStudentSessionRecord(
          input.dataset.studentId,
          Number(input.dataset.sessionNumber),
          { isCancelled: !!input.checked }
        );
      });
    });

    document.querySelectorAll(".session-makeup-date").forEach((input) => {
      input.addEventListener("change", () => {
        saveStudentSessionRecord(
          input.dataset.studentId,
          Number(input.dataset.sessionNumber),
          { makeupDate: normalizeDateInputValue(String(input.value || "").trim()) }
        );
      });
    });

    document.querySelectorAll(".session-copy-message").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const student = state.students.find((item) => item.id === btn.dataset.studentId);
        if (!student) {
          showToast("학생 정보를 찾을 수 없습니다.");
          return;
        }
        const paymentGroups = getStudentPaymentGroups(student);
        const selectedPaymentGroupId = getSelectedPaymentGroupId(student, paymentGroups);
        const currentPaymentGroup =
          paymentGroups.find((group) => group.id === selectedPaymentGroupId) || paymentGroups[0] || null;
        const visibleSessionSlots = currentPaymentGroup
          ? currentPaymentGroup.slots
          : getStudentSessionSlots(student);
        const notifySelection = getSessionNotifySelection(student.id);
        const notifySlots = visibleSessionSlots.filter((item) =>
          notifySelection.includes(item.sessionNumber)
        );
        const activeSessionNumber = state.expandedSessionPanelByStudent[student.id] || null;
        const activeSlot =
          visibleSessionSlots.find((item) => item.sessionNumber === activeSessionNumber) || null;
        const messageSlots = notifySlots.length > 0 ? notifySlots : activeSlot ? [activeSlot] : [];
        const message = buildSessionNotificationMessage(student, messageSlots);
        if (!message) {
          showToast("예정일과 시작/종료 시간을 먼저 입력해 주세요.");
          return;
        }
        try {
          await navigator.clipboard.writeText(message);
          showToast(`${student.name} 학생의 안내 문구를 복사했습니다.`);
        } catch (err) {
          console.error("[session-copy-message]", err);
          showToast("문구 복사에 실패했습니다. 다시 시도해 주세요.");
        }
      });
    });

    document.querySelectorAll(".student-row").forEach((row) => {
      row.addEventListener("click", () => {
        const id = row.dataset.id;
        openStudentDetailModal(id);
      });
      row.addEventListener("keydown", (e) => {
        if (e.target !== row) return;
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        openStudentDetailModal(row.dataset.id);
      });
    });
  }

  function toggleExpandedRow(id) {
    if (!id) return;
    if (state.expandedRowIds.has(id)) {
      state.expandedRowIds.delete(id);
      delete state.selectedPaymentGroupByStudent[id];
      delete state.expandedSessionPanelByStudent[id];
      delete state.sessionNotifySelectionByStudent[id];
      delete state.editingRenewalEntryByStudent[id];
    } else {
      state.expandedRowIds.add(id);
    }
    render();
  }

  /* ==========================================================
   * 8. 학생 추가/수정 모달
   * ========================================================== */
  // 모달이 열려 있는 동안 Tab 이 배경 요소로 빠져나가지 않도록 포커스를 모달 내부로 가둡니다.
  // 닫힐 때는 모달을 열기 전 포커스였던 요소로 되돌립니다.
  const modalFocusTraps = new Map();

  function getFocusableElements(container) {
    if (!container) return [];
    const selector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll(selector)).filter(
      (el) => el.tabIndex !== -1 && el.offsetParent !== null
    );
  }

  function trapModalFocus(modalEl) {
    if (!modalEl || modalFocusTraps.has(modalEl)) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const handleKeydown = (e) => {
      if (e.key !== "Tab") return;
      const focusable = getFocusableElements(modalEl);
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !modalEl.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !modalEl.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    modalEl.addEventListener("keydown", handleKeydown);
    modalFocusTraps.set(modalEl, { previouslyFocused, handleKeydown });
  }

  function releaseModalFocus(modalEl) {
    const entry = modalFocusTraps.get(modalEl);
    if (!entry) return;
    modalEl.removeEventListener("keydown", entry.handleKeydown);
    modalFocusTraps.delete(modalEl);
    if (
      entry.previouslyFocused &&
      document.contains(entry.previouslyFocused) &&
      typeof entry.previouslyFocused.focus === "function"
    ) {
      entry.previouslyFocused.focus();
    }
  }

  function openStudentModal(id) {
    const modal = document.getElementById("student-modal");
    const form = document.getElementById("student-form");
    if (!modal || !form) return;

    state.editingId = id || null;

    const titleEl = document.getElementById("student-modal-title");
    const subtitleEl = document.getElementById("student-modal-subtitle");
    const submitLabel = document.getElementById("student-form-submit-label");

    if (id) {
      const s = state.students.find((it) => it.id === id);
      if (!s) {
        showToast("학생 정보를 찾을 수 없습니다.");
        return;
      }
      titleEl.textContent = "학생 정보 수정";
      subtitleEl.textContent = `${s.name} 학생의 정보를 수정합니다.`;
      submitLabel.textContent = "수정 저장";
      fillFormFromStudent(form, s);
    } else {
      titleEl.textContent = "학생 추가";
      subtitleEl.textContent = "이름·담당 강사·연락처(*)는 필수입니다. 입력 후 저장을 눌러 주세요.";
      submitLabel.textContent = "저장";
      resetForm(form);
    }

    modal.removeAttribute("hidden");
    modal.style.removeProperty("display");
    modal.classList.remove("hidden");
    modal.classList.add("modal-open");
    document.body.style.overflow = "hidden";
    trapModalFocus(modal);
    wireTemporalInputAutoFormat(form);
    setTimeout(() => {
      const focusable = form.querySelector("input[name='name']");
      if (focusable) focusable.focus();
    }, 30);
  }

  function closeStudentModal() {
    const modal = document.getElementById("student-modal");
    if (!modal) return;
    modal.classList.remove("modal-open");
    modal.classList.add("hidden");
    modal.setAttribute("hidden", "");
    modal.style.setProperty("display", "none", "important");
    document.body.style.overflow = "";
    state.editingId = null;
    state.pendingCounselingLinkId = null;
    releaseModalFocus(modal);
  }

  function openStudentDetailModal(id) {
    const modal = document.getElementById("student-detail-modal");
    if (!modal) return;

    const student = state.students.find((it) => it.id === id);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }

    state.detailStudentId = id;
    fillStudentDetailModal(student);
    if (!state.homeworkRecordsLoadedOnce && !state.homeworkRecordsLoading) loadHomeworkRecords();
    if (!state.studyRecordsLoadedOnce && !state.studyRecordsLoading) loadStudyRecords();
    modal.removeAttribute("hidden");
    modal.style.removeProperty("display");
    modal.classList.remove("hidden");
    modal.classList.add("modal-open");
    document.body.style.overflow = "hidden";
    trapModalFocus(modal);
  }

  function closeStudentDetailModal() {
    const modal = document.getElementById("student-detail-modal");
    if (!modal) return;
    modal.classList.remove("modal-open");
    modal.classList.add("hidden");
    modal.setAttribute("hidden", "");
    modal.style.setProperty("display", "none", "important");
    document.body.style.overflow = "";
    state.detailStudentId = null;
    releaseModalFocus(modal);
  }

  function syncStudentDetailModal() {
    const modal = document.getElementById("student-detail-modal");
    if (!modal || !modal.classList.contains("modal-open") || !state.detailStudentId) return;

    const student = state.students.find((it) => it.id === state.detailStudentId);
    if (!student) {
      closeStudentDetailModal();
      return;
    }

    fillStudentDetailModal(student);
  }

  function renderRecordsModalHomeworkItem(r) {
    const submitted = r.submitted === "완료";
    const checked = r.checked === "확인 완료";
    return `
      <li class="student-detail-record-item">
        <div class="student-detail-record-item-head">
          <span>${escapeHtml(formatDate(r.classDate))}</span>
          ${r.classType ? `<span>${escapeHtml(r.classType)}</span>` : ""}
          <span class="student-detail-chip ${submitted ? "is-active" : "is-inactive"}">${escapeHtml(r.submitted || "미제출")}</span>
          <span class="student-detail-chip ${checked ? "is-active" : "is-inactive"}">${escapeHtml(r.checked || "미확인")}</span>
          <span class="ml-auto flex items-center gap-1">
            <button type="button" class="mhf-edit inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-brand-600" data-id="${escapeHtml(r.id)}" title="수정" aria-label="수정"><i class="fa-solid fa-pen-to-square"></i></button>
            <button type="button" class="mhf-delete inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-600" data-id="${escapeHtml(r.id)}" title="삭제" aria-label="삭제"><i class="fa-solid fa-trash"></i></button>
          </span>
        </div>
        ${r.homeworkText ? `<p class="student-detail-record-item-body">숙제: ${escapeHtml(r.homeworkText)}</p>` : ""}
        ${r.feedback ? `<p class="student-detail-record-item-body">피드백: ${escapeHtml(r.feedback)}</p>` : ""}
      </li>
    `;
  }

  function renderRecordsModalStudyItem(r) {
    return `
      <li class="student-detail-record-item">
        <div class="student-detail-record-item-head">
          <span>${escapeHtml(formatDate(r.classDate))}</span>
          ${r.classType ? `<span>${escapeHtml(r.classType)}</span>` : ""}
          ${r.attendance ? `<span>${escapeHtml(r.attendance)}</span>` : ""}
          <span class="ml-auto flex items-center gap-1">
            <button type="button" class="msf-edit inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-brand-600" data-id="${escapeHtml(r.id)}" title="수정" aria-label="수정"><i class="fa-solid fa-pen-to-square"></i></button>
            <button type="button" class="msf-delete inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-red-50 hover:text-red-600" data-id="${escapeHtml(r.id)}" title="삭제" aria-label="삭제"><i class="fa-solid fa-trash"></i></button>
          </span>
        </div>
        ${r.topic ? `<p class="student-detail-record-item-body">주제: ${escapeHtml(r.topic)}</p>` : ""}
        ${r.content ? `<p class="student-detail-record-item-body">내용: ${escapeHtml(r.content)}</p>` : ""}
      </li>
    `;
  }

  function renderRecordsModalHomeworkSection(student) {
    const records = getStudentHomeworkRecords(student);
    const d = state.recordsModalHomeworkDraft;
    const isEditing = !!d.id;
    const listHtml =
      state.homeworkRecordsLoading && !state.homeworkRecordsLoadedOnce
        ? `<p class="student-detail-empty-note">불러오는 중…</p>`
        : records.length === 0
          ? `<p class="student-detail-empty-note">등록된 숙제 기록이 없습니다.</p>`
          : `<ul class="student-detail-record-list">${records.map(renderRecordsModalHomeworkItem).join("")}</ul>`;

    return `
      <section class="student-detail-section">
        <h3 class="student-detail-section-title">숙제 기록</h3>
        ${listHtml}
        <div class="mt-4 border-t border-slate-200 pt-4">
          ${renderHomeworkFormMarkup({
            formId: "mhf-form",
            fieldPrefix: "mhf",
            submitId: "mhf-submit",
            cancelId: "mhf-cancel-edit",
            d,
            isEditing,
          })}
        </div>
      </section>
    `;
  }

  function renderRecordsModalStudySection(student) {
    const records = getStudentStudyRecords(student);
    const d = state.recordsModalStudyDraft;
    const isEditing = !!d.id;
    const listHtml =
      state.studyRecordsLoading && !state.studyRecordsLoadedOnce
        ? `<p class="student-detail-empty-note">불러오는 중…</p>`
        : records.length === 0
          ? `<p class="student-detail-empty-note">등록된 학습 기록이 없습니다.</p>`
          : `<ul class="student-detail-record-list">${records.map(renderRecordsModalStudyItem).join("")}</ul>`;

    return `
      <section class="student-detail-section">
        <h3 class="student-detail-section-title">학습 기록</h3>
        ${listHtml}
        <div class="mt-4 border-t border-slate-200 pt-4">
          ${renderStudyFormMarkup({
            formId: "msf-form",
            fieldPrefix: "msf",
            submitId: "msf-submit",
            cancelId: "msf-cancel-edit",
            d,
            isEditing,
          })}
        </div>
      </section>
    `;
  }

  function renderStudentRecordsModalContent(student) {
    return `
      <div class="student-detail-summary">
        <div class="min-w-0">
          <p class="student-detail-name">${escapeHtml(student.name || "학생명 미입력")}</p>
          <p class="student-detail-meta">${escapeHtml(
            [student.assignedInstructor || "담당 강사 미입력", student.contact || "연락처 미입력"].join(" · ")
          )}</p>
        </div>
      </div>
      ${
        state.students.filter((s) => s.name === student.name).length > 1
          ? `<p class="student-records-duplicate-warning mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <i class="fa-solid fa-triangle-exclamation mr-1"></i>
              이름이 같은 학생이 있습니다. 기록은 이름으로만 저장되어 있어, 같은 이름 학생의 기록이 함께 보일 수 있습니다.
            </p>`
          : ""
      }
      <div class="student-detail-sections">
        <section class="student-detail-section">
          <h3 class="student-detail-section-title">날짜별 진도 (학습 + 숙제)</h3>
          ${renderDailyRecordsTable(
            buildDailyRecordRows(getStudentHomeworkRecords(student), getStudentStudyRecords(student)),
            { showStudent: false, emptyText: "이 학생의 기록이 아직 없습니다." }
          )}
        </section>
        ${renderRecordsModalHomeworkSection(student)}
        ${renderRecordsModalStudySection(student)}
      </div>
    `;
  }

  function fillStudentRecordsModal(student) {
    const titleEl = document.getElementById("student-records-modal-title");
    const bodyEl = document.getElementById("student-records-modal-body");
    if (!titleEl || !bodyEl) return;

    titleEl.textContent = `${student.name || "학생"} 숙제/학습 기록`;
    // 로딩 완료·스냅샷 등으로 다시 그릴 때 보던 위치를 유지합니다(처음 열 때는 open 쪽에서 맨 위로).
    const prevScrollTop = bodyEl.scrollTop;
    bodyEl.innerHTML = renderStudentRecordsModalContent(student);
    bodyEl.scrollTop = prevScrollTop;

    bindHomeworkFormBehaviors({
      fieldPrefix: "mhf",
      formId: "mhf-form",
      submitId: "mhf-submit",
      cancelId: "mhf-cancel-edit",
      draftKey: "recordsModalHomeworkDraft",
      editClass: "mhf-edit",
      deleteClass: "mhf-delete",
    });
    bindStudyFormBehaviors({
      fieldPrefix: "msf",
      formId: "msf-form",
      submitId: "msf-submit",
      cancelId: "msf-cancel-edit",
      draftKey: "recordsModalStudyDraft",
      editClass: "msf-edit",
      deleteClass: "msf-delete",
    });
  }

  function openStudentRecordsModal(studentId) {
    const modal = document.getElementById("student-records-modal");
    if (!modal) return;

    const student = state.students.find((it) => it.id === studentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }

    state.recordsModalStudentId = studentId;
    state.recordsModalHomeworkDraft = Object.assign(emptyHomeworkDraft(), { studentId });
    state.recordsModalStudyDraft = Object.assign(emptyStudyDraft(), { studentId });
    if (!state.homeworkRecordsLoadedOnce && !state.homeworkRecordsLoading) loadHomeworkRecords();
    if (!state.studyRecordsLoadedOnce && !state.studyRecordsLoading) loadStudyRecords();
    fillStudentRecordsModal(student);
    const recordsBody = document.getElementById("student-records-modal-body");
    if (recordsBody) recordsBody.scrollTop = 0;
    modal.removeAttribute("hidden");
    modal.style.removeProperty("display");
    modal.classList.remove("hidden");
    modal.classList.add("modal-open");
    document.body.style.overflow = "hidden";
    trapModalFocus(modal);
  }

  function closeStudentRecordsModal() {
    const modal = document.getElementById("student-records-modal");
    if (!modal) return;
    modal.classList.remove("modal-open");
    modal.classList.add("hidden");
    modal.setAttribute("hidden", "");
    modal.style.setProperty("display", "none", "important");
    document.body.style.overflow = "";
    state.recordsModalStudentId = null;
    state.recordsModalHomeworkDraft = emptyHomeworkDraft();
    state.recordsModalStudyDraft = emptyStudyDraft();
    releaseModalFocus(modal);
  }

  function syncStudentRecordsModal() {
    const modal = document.getElementById("student-records-modal");
    if (!modal || !modal.classList.contains("modal-open") || !state.recordsModalStudentId) return;

    const student = state.students.find((it) => it.id === state.recordsModalStudentId);
    if (!student) {
      closeStudentRecordsModal();
      return;
    }

    fillStudentRecordsModal(student);
  }

  // 학생 한 명의 숙제/학습 기록을 프린트용 독립 HTML 문서로 만듭니다(오래된 기록 → 최신 순).
  // includeMemo 가 false 면 학부모 전달용으로 내부 메모(숙제 메모·선생님 메모)를 뺍니다.
  function buildStudentRecordsPrintHtml(student, { includeMemo = false } = {}) {
    const byDateAsc = (list) => sortRecordsByDateDesc(list).reverse();
    const homework = byDateAsc(state.homeworkRecords.filter((r) => r.studentName === student.name));
    const study = byDateAsc(state.studyRecords.filter((r) => r.studentName === student.name));

    const row = (label, value) =>
      value ? `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(String(value))}</td></tr>` : "";
    const sessionsText = (v) => (v ? `${String(v).replace(/회$/, "")}회` : "");

    const homeworkHtml = homework.length
      ? homework
          .map(
            (r) => `
        <article class="rec">
          <h3>${escapeHtml(formatDate(r.classDate))}${r.classType ? ` · ${escapeHtml(r.classType)}` : ""}</h3>
          <table>
            ${row("등록 회차", sessionsText(r.registeredSessions))}
            ${row("제출 상태", r.submitted || "미제출")}
            ${row("확인 상태", r.checked || "미확인")}
            ${row("재확인", r.recheck)}
            ${row("다음 확인일", r.nextCheckDate ? formatDate(r.nextCheckDate) : "")}
            ${row("수업 내용", r.content)}
            ${row("숙제", r.homeworkText)}
            ${row("피드백", r.feedback)}
            ${includeMemo ? row("메모", r.memo) : ""}
          </table>
        </article>`
          )
          .join("")
      : `<p class="empty">등록된 숙제 기록이 없습니다.</p>`;

    const studyHtml = study.length
      ? study
          .map(
            (r) => `
        <article class="rec">
          <h3>${escapeHtml(formatDate(r.classDate))}${r.classType ? ` · ${escapeHtml(r.classType)}` : ""}</h3>
          <table>
            ${row("등록 회차", sessionsText(r.registeredSessions))}
            ${row("출결", r.attendance)}
            ${row("이해도", r.comprehension)}
            ${row("참여도", r.participation)}
            ${row("학습 주제", r.topic)}
            ${row("학습 목표", r.goal)}
            ${row("배운 내용", r.content)}
            ${row("잘한 점", r.strengths)}
            ${row("보완할 점", r.improvement)}
            ${row("다음 수업 계획", r.nextPlan)}
            ${includeMemo ? row("선생님 메모", r.teacherMemo) : ""}
          </table>
        </article>`
          )
          .join("")
      : `<p class="empty">등록된 학습 기록이 없습니다.</p>`;

    const name = student.name || "학생";
    const meta = [student.assignedInstructor ? `담당 ${student.assignedInstructor}` : "", student.curriculum || ""]
      .filter(Boolean)
      .join(" · ");

    return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8" />
<title>${escapeHtml(name)} 숙제·학습 기록</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; color: #0f172a; margin: 24px; font-size: 12px; line-height: 1.55; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0; }
  .meta { color: #475569; margin-top: 4px; }
  h2 { font-size: 15px; margin: 20px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #cbd5e1; }
  .rec { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; break-inside: avoid; page-break-inside: avoid; }
  .rec h3 { font-size: 13px; margin: 0 0 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { width: 88px; text-align: left; vertical-align: top; color: #475569; font-weight: 600; padding: 2px 8px 2px 0; }
  td { white-space: pre-wrap; word-break: break-word; padding: 2px 0; }
  .empty { color: #64748b; }
  @page { size: A4; margin: 14mm; }
  @media print { body { margin: 0; } }
</style></head>
<body>
  <header>
    <h1>${escapeHtml(name)} 숙제·학습 기록</h1>
    <div class="meta">${escapeHtml([meta, `출력일 ${formatDate(todayISO())}`].filter(Boolean).join(" · "))}</div>
  </header>
  <h2>숙제 기록 (${homework.length}건)</h2>
  ${homeworkHtml}
  <h2>학습 기록 (${study.length}건)</h2>
  ${studyHtml}
</body></html>`;
  }

  function printStudentRecords() {
    const student = state.students.find((it) => it.id === state.recordsModalStudentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }
    if (state.homeworkRecordsLoading || state.studyRecordsLoading) {
      showToast("기록을 불러오는 중입니다. 잠시 후 다시 눌러 주세요.");
      return;
    }
    // 불러오기에 실패했거나 아직 한 번도 못 불러왔으면, "기록 없음" 문서가 학부모에게
    // 잘못 전달되지 않도록 프린트를 막습니다.
    if (
      state.homeworkRecordsError ||
      state.studyRecordsError ||
      !state.homeworkRecordsLoadedOnce ||
      !state.studyRecordsLoadedOnce
    ) {
      showToast("기록을 불러오지 못해 프린트할 수 없습니다. 기록 화면에서 새로고침한 뒤 다시 시도해 주세요.");
      return;
    }
    const includeMemo = !!document.getElementById("student-records-print-include-memo")?.checked;
    const html = buildStudentRecordsPrintHtml(student, { includeMemo });
    const win = window.open("", "_blank");
    if (!win) {
      showToast("팝업이 차단되었습니다. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    // 문서가 그려진 다음 인쇄 창을 띄웁니다.
    setTimeout(() => win.print(), 250);
  }

  function openCounselingDetailModal(id) {
    const modal = document.getElementById("counseling-detail-modal");
    if (!modal) return;

    const record = state.counselingRecords.find((item) => item.id === id);
    if (!record) {
      showToast("상담 기록을 찾을 수 없습니다.");
      return;
    }

    state.detailCounselingId = id;
    fillCounselingDetailModal(record);
    modal.removeAttribute("hidden");
    modal.style.removeProperty("display");
    modal.classList.remove("hidden");
    modal.classList.add("modal-open");
    document.body.style.overflow = "hidden";
    trapModalFocus(modal);
  }

  function closeCounselingDetailModal() {
    const modal = document.getElementById("counseling-detail-modal");
    if (!modal) return;
    modal.classList.remove("modal-open");
    modal.classList.add("hidden");
    modal.setAttribute("hidden", "");
    modal.style.setProperty("display", "none", "important");
    document.body.style.overflow = "";
    state.detailCounselingId = null;
    releaseModalFocus(modal);
  }

  function syncCounselingDetailModal() {
    const modal = document.getElementById("counseling-detail-modal");
    if (!modal || !modal.classList.contains("modal-open") || !state.detailCounselingId) return;

    const record = state.counselingRecords.find((item) => item.id === state.detailCounselingId);
    if (!record) {
      closeCounselingDetailModal();
      return;
    }

    fillCounselingDetailModal(record);
  }

  function formatKoreanDocumentDate(value) {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "-";
    const d = new Date(trimmed);
    if (Number.isNaN(d.getTime())) return trimmed;
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
  }

  function buildRefundDraftFromStudent(student, seedDraft, forceCalculatedFields) {
    const seed = normalizeRefundDraft(seedDraft);
    const groups = getStudentPaymentGroups(student);
    const resolvedGroupId =
      seed && groups.some((group) => group.id === seed.paymentGroupId)
        ? seed.paymentGroupId
        : groups[0]?.id || "";
    const targetGroup = groups.find((group) => group.id === resolvedGroupId) || groups[0] || null;
    const defaultRegularPrice = Math.max(0, Number(student.tuitionFee) || 0);
    const defaultEventPrice =
      targetGroup && sanitizeNonNegativeAmount(targetGroup.receivedAmount, 0) > 0
        ? sanitizeNonNegativeAmount(targetGroup.receivedAmount, 0)
        : defaultRegularPrice;
    const refundCalc = calculateRefundFromRegularPrice(
      defaultRegularPrice,
      targetGroup ? targetGroup.totalSessions : 0,
      targetGroup ? targetGroup.completedCount : 0
    );
    const defaultPerSessionPrice = refundCalc.perSessionPrice;
    const defaultRefundAmount = refundCalc.refundAmount;
    const defaultLessonDescription = targetGroup
      ? `${student.curriculum || "수업"} (${formatNumber(targetGroup.totalSessions)}회차)`
      : student.curriculum || "";
    const useSeedForCalculatedFields = !!seed && !forceCalculatedFields;

    return {
      paymentGroupId: resolvedGroupId,
      lessonDescription:
        useSeedForCalculatedFields && seed.lessonDescription
          ? seed.lessonDescription
          : defaultLessonDescription,
      regularPrice: useSeedForCalculatedFields ? seed.regularPrice : defaultRegularPrice,
      eventPrice: useSeedForCalculatedFields ? seed.eventPrice : defaultEventPrice,
      perSessionPrice: useSeedForCalculatedFields ? seed.perSessionPrice : defaultPerSessionPrice,
      refundAmount: useSeedForCalculatedFields ? seed.refundAmount : defaultRefundAmount,
      cardCancelAmount: useSeedForCalculatedFields ? seed.cardCancelAmount : 0,
      repaymentAmount: useSeedForCalculatedFields ? seed.repaymentAmount : 0,
      bankName: seed ? seed.bankName : "",
      accountNumber: seed ? seed.accountNumber : "",
      accountHolder: seed ? seed.accountHolder : "",
      issueDate: seed && seed.issueDate ? seed.issueDate : todayISO(),
      signerName: seed && seed.signerName ? seed.signerName : String(student.name || "").trim(),
    };
  }

  function renderRefundLessonRows(student, paymentGroupId) {
    const entries = buildRefundLessonEntries(student, paymentGroupId);
    if (entries.length === 0) {
      return `
        <tr>
          <th>수강 내역 없음</th>
          <td>-</td>
          <th></th>
          <td></td>
        </tr>
      `;
    }
    const rows = [];
    for (let i = 0; i < entries.length; i += 2) {
      const left = entries[i] || null;
      const right = entries[i + 1] || null;
      rows.push(`
        <tr>
          <th>${escapeHtml(left ? left.label : "")}</th>
          <td>${escapeHtml(left ? formatDate(left.sessionDate) : "")}</td>
          <th>${escapeHtml(right ? right.label : "")}</th>
          <td>${escapeHtml(right ? formatDate(right.sessionDate) : "")}</td>
        </tr>
      `);
    }
    return rows.join("");
  }

  function renderRefundSheetPreview(student, draft) {
    const safeDraft = buildRefundDraftFromStudent(student, draft, false);
    const paymentGroup = getStudentPaymentGroupById(student, safeDraft.paymentGroupId);
    return `
      <div class="refund-sheet-paper">
        <div class="refund-sheet-accent top"></div>
        <header class="refund-sheet-header">
          <div>
            <p class="refund-sheet-title">환불 내역서</p>
            <p class="refund-sheet-subtitle">HAOTING CHINESE</p>
          </div>
        </header>

        <section class="refund-sheet-block">
          <h3 class="refund-sheet-section-title">대상</h3>
          <table class="refund-sheet-table is-compact">
            <tbody>
              <tr>
                <th>성함</th>
                <td>${escapeHtml(student.name || "-")}</td>
                <th>생년월일</th>
                <td>${escapeHtml(formatDate(student.birthDate))}</td>
              </tr>
              <tr>
                <th>결제일</th>
                <td>${escapeHtml(paymentGroup ? formatDate(paymentGroup.paymentDate) : "-")}</td>
                <th>수업 내용 (회차)</th>
                <td>${escapeHtml(safeDraft.lessonDescription || "-")}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="refund-sheet-block">
          <h3 class="refund-sheet-section-title">수강 내역</h3>
          <table class="refund-sheet-table">
            <tbody>
              ${renderRefundLessonRows(student, safeDraft.paymentGroupId)}
            </tbody>
          </table>
        </section>

        <section class="refund-sheet-block">
          <h3 class="refund-sheet-section-title">환불 내역</h3>
          <table class="refund-sheet-table is-compact">
            <tbody>
              <tr>
                <th>정가</th>
                <td>${escapeHtml(formatNumber(safeDraft.regularPrice || 0))}</td>
                <th>이벤트가(결제액)</th>
                <td>${escapeHtml(formatNumber(safeDraft.eventPrice || 0))}</td>
              </tr>
              <tr>
                <th>회당 가격 (정가 기준)</th>
                <td>${escapeHtml(formatNumber(safeDraft.perSessionPrice || 0))}</td>
                <th>환불액 (정가 기준)</th>
                <td>${escapeHtml(formatNumber(safeDraft.refundAmount || 0))}</td>
              </tr>
              ${
                safeDraft.cardCancelAmount > 0 || safeDraft.repaymentAmount > 0
                  ? `<tr>
                      <th>카드 취소</th>
                      <td>${escapeHtml(formatNumber(safeDraft.cardCancelAmount || 0))}</td>
                      <th>재결제</th>
                      <td>${escapeHtml(formatNumber(safeDraft.repaymentAmount || 0))}</td>
                    </tr>`
                  : ""
              }
            </tbody>
          </table>
          <div class="refund-sheet-note">
            <p>환불 금액은 정가 기준으로 산정됩니다. (이벤트가가 아닌 정가에서 수강 회차만큼 차감)</p>
            <p>환불 요청으로 인해 발생되는 모든 법적인 책임은 본인에게 있습니다.</p>
          </div>
        </section>

        <section class="refund-sheet-block">
          <h3 class="refund-sheet-section-title">환불 받을 계좌</h3>
          <table class="refund-sheet-table is-account">
            <tbody>
              <tr>
                <th>은행명</th>
                <td>${escapeHtml(safeDraft.bankName || "-")}</td>
              </tr>
              <tr>
                <th>계좌번호</th>
                <td>${escapeHtml(safeDraft.accountNumber || "-")}</td>
              </tr>
              <tr>
                <th>예금주</th>
                <td>${escapeHtml(safeDraft.accountHolder || "-")}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <footer class="refund-sheet-footer">
          <span>${escapeHtml(formatKoreanDocumentDate(safeDraft.issueDate))}</span>
          <span>이름: ${escapeHtml(safeDraft.signerName || student.name || "-")}</span>
          <span>(서명)</span>
        </footer>
        <div class="refund-sheet-accent bottom"></div>
      </div>
    `;
  }

  function syncRefundSheetForm() {
    const form = document.getElementById("refund-sheet-form");
    if (!form || !state.refundStudentId) return;
    const student = state.students.find((item) => item.id === state.refundStudentId);
    if (!student) return;
    const draft = buildRefundDraftFromStudent(student, state.refundDraft, false);
    state.refundDraft = draft;
    const groups = getStudentPaymentGroups(student);
    const paymentGroupSelect = form.elements.paymentGroupId;
    if (paymentGroupSelect) {
      paymentGroupSelect.innerHTML = groups
        .map(
          (group) => `
            <option value="${escapeHtml(group.id)}">
              ${escapeHtml(`결제 ${group.order} · ${formatDate(group.paymentDate) || "날짜 미입력"} · ${formatNumber(group.totalSessions)}회`)}
            </option>
          `
        )
        .join("");
      paymentGroupSelect.value = draft.paymentGroupId || groups[0]?.id || "";
    }
    form.elements.lessonDescription.value = draft.lessonDescription || "";
    form.elements.regularPrice.value = draft.regularPrice || 0;
    form.elements.eventPrice.value = draft.eventPrice || 0;
    form.elements.perSessionPrice.value = draft.perSessionPrice || 0;
    form.elements.refundAmount.value = draft.refundAmount || 0;
    if (form.elements.cardCancelAmount) form.elements.cardCancelAmount.value = draft.cardCancelAmount || 0;
    if (form.elements.repaymentAmount) form.elements.repaymentAmount.value = draft.repaymentAmount || 0;
    form.elements.bankName.value = draft.bankName || "";
    form.elements.accountNumber.value = draft.accountNumber || "";
    form.elements.accountHolder.value = draft.accountHolder || "";
    form.elements.issueDate.value = draft.issueDate || todayISO();
    form.elements.signerName.value = draft.signerName || "";
    const studentNameEl = document.getElementById("refund-sheet-student-name");
    const studentMetaEl = document.getElementById("refund-sheet-student-meta");
    if (studentNameEl) studentNameEl.textContent = `${student.name || "학생"} 환불 내역서`;
    if (studentMetaEl) {
      studentMetaEl.textContent = [student.curriculum || "커리큘럼 미입력", student.contact || "연락처 미입력"].join(" · ");
    }
    const previewEl = document.getElementById("refund-sheet-preview");
    if (previewEl) previewEl.innerHTML = renderRefundSheetPreview(student, draft);
  }

  function openRefundSheetModal(studentId) {
    const modal = document.getElementById("refund-sheet-modal");
    if (!modal) return;
    const student = state.students.find((item) => item.id === studentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }
    state.refundStudentId = studentId;
    state.refundDraft = buildRefundDraftFromStudent(student, student.refundDraft, false);
    syncRefundSheetForm();
    modal.removeAttribute("hidden");
    modal.style.removeProperty("display");
    modal.classList.remove("hidden");
    modal.classList.add("modal-open");
    document.body.style.overflow = "hidden";
    trapModalFocus(modal);
  }

  function closeRefundSheetModal() {
    const modal = document.getElementById("refund-sheet-modal");
    if (!modal) return;
    modal.classList.remove("modal-open");
    modal.classList.add("hidden");
    modal.setAttribute("hidden", "");
    modal.style.setProperty("display", "none", "important");
    document.body.style.overflow = "";
    document.body.classList.remove("printing-refund-sheet");
    state.refundStudentId = null;
    state.refundDraft = null;
    releaseModalFocus(modal);
  }

  function syncRefundSheetModal() {
    const modal = document.getElementById("refund-sheet-modal");
    if (!modal || !modal.classList.contains("modal-open") || !state.refundStudentId) return;
    const student = state.students.find((item) => item.id === state.refundStudentId);
    if (!student) {
      closeRefundSheetModal();
      return;
    }
    syncRefundSheetForm();
  }

  function readRefundDraftFromForm(form) {
    if (!form) return null;
    return normalizeRefundDraft({
      paymentGroupId: form.elements.paymentGroupId?.value,
      lessonDescription: form.elements.lessonDescription?.value,
      regularPrice: form.elements.regularPrice?.value,
      eventPrice: form.elements.eventPrice?.value,
      perSessionPrice: form.elements.perSessionPrice?.value,
      refundAmount: form.elements.refundAmount?.value,
      cardCancelAmount: form.elements.cardCancelAmount?.value,
      repaymentAmount: form.elements.repaymentAmount?.value,
      bankName: form.elements.bankName?.value,
      accountNumber: form.elements.accountNumber?.value,
      accountHolder: form.elements.accountHolder?.value,
      issueDate: form.elements.issueDate?.value,
      signerName: form.elements.signerName?.value,
    });
  }

  function sanitizeFilenamePart(value, fallback) {
    const cleaned = String(value || "")
      .trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, "_");
    return cleaned || fallback;
  }

  function cleanupRefundPdfArtifacts() {
    document
      .querySelectorAll(".html2pdf__overlay, .html2pdf__container, .html2canvas-container")
      .forEach((node) => node.remove());
  }

  function ensureRefundPdfLibrary() {
    if (typeof window.html2pdf === "function") {
      return Promise.resolve(window.html2pdf);
    }
    if (refundPdfLibraryPromise) {
      return refundPdfLibraryPromise;
    }
    refundPdfLibraryPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-refund-pdf-lib="true"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(window.html2pdf), { once: true });
        existing.addEventListener("error", () => reject(new Error("PDF 라이브러리 로드 실패")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
      script.async = true;
      script.dataset.refundPdfLib = "true";
      script.addEventListener("load", () => {
        if (typeof window.html2pdf === "function") {
          resolve(window.html2pdf);
        } else {
          reject(new Error("html2pdf is unavailable"));
        }
      });
      script.addEventListener("error", () => reject(new Error("PDF 라이브러리 로드 실패")));
      document.head.appendChild(script);
    }).catch((err) => {
      refundPdfLibraryPromise = null;
      throw err;
    });
    return refundPdfLibraryPromise;
  }

  async function handleRefundSheetSave() {
    const form = document.getElementById("refund-sheet-form");
    if (!form || !state.refundStudentId) return;
    const student = state.students.find((item) => item.id === state.refundStudentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }
    const draft = readRefundDraftFromForm(form);
    if (!draft) return;
    state.refundDraft = draft;
    try {
      await updateStudent(state.refundStudentId, {
        refundDraft: draft,
      });
      student.refundDraft = normalizeRefundDraft(draft);
      syncRefundSheetForm();
      showToast("환불 내역서를 저장했습니다.");
    } catch (err) {
      console.error("[handleRefundSheetSave]", err);
      showToast("환불 내역서 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    }
  }

  function handleRefundSheetPrint() {
    const form = document.getElementById("refund-sheet-form");
    if (!form || !state.refundStudentId) return;
    state.refundDraft = readRefundDraftFromForm(form);
    syncRefundSheetForm();
    document.body.classList.add("printing-refund-sheet");
    window.print();
  }

  async function handleRefundSheetDownload() {
    const form = document.getElementById("refund-sheet-form");
    const downloadBtn = document.getElementById("refund-sheet-download-btn");
    if (!form || !state.refundStudentId) return;
    const student = state.students.find((item) => item.id === state.refundStudentId);
    if (!student) {
      showToast("학생 정보를 찾을 수 없습니다.");
      return;
    }

    state.refundDraft = readRefundDraftFromForm(form);
    syncRefundSheetForm();

    const previewPaper = document.querySelector("#refund-sheet-preview .refund-sheet-paper");
    if (!previewPaper) {
      showToast("PDF로 저장할 환불 내역서를 찾을 수 없습니다.");
      return;
    }

    if (downloadBtn) downloadBtn.disabled = true;
    const filename = `환불내역서_${sanitizeFilenamePart(student.name, "학생")}_${sanitizeFilenamePart(
      state.refundDraft?.issueDate || todayISO(),
      todayISO()
    )}.pdf`;

    cleanupRefundPdfArtifacts();
    const sandbox = document.createElement("div");
    // No `position: fixed`/`absolute` + off-screen offset here on purpose: those take the
    // node out of (or shift it oddly within) normal document flow, and html2canvas measures
    // its capture area from the document's flow height — that previously made it capture
    // only a partial page and leave the rest blank. Keeping this in normal static flow at
    // the end of <body> and hiding it with `opacity: 0` (not visually offset) guarantees the
    // document's height genuinely includes the whole export node, so html2canvas's own
    // default full-height capture works with no manual height guessing.
    sandbox.style.width = "210mm";
    sandbox.style.padding = "0";
    sandbox.style.margin = "0";
    sandbox.style.background = "#ffffff";
    sandbox.style.opacity = "0";
    sandbox.style.pointerEvents = "none";

    const exportNode = previewPaper.cloneNode(true);
    exportNode.style.width = "190mm";
    exportNode.style.margin = "0 auto";
    exportNode.style.border = "none";
    exportNode.style.borderRadius = "0";
    exportNode.style.boxShadow = "none";

    sandbox.appendChild(exportNode);
    document.body.appendChild(sandbox);

    try {
      const html2pdf = await ensureRefundPdfLibrary();
      await html2pdf()
        .set({
          filename,
          margin: [5, 5, 5, 5],
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: "#ffffff",
            // Without this, html2canvas computes the capture region using the *page's*
            // current scroll position (e.g. the student list scrolled down before opening
            // this modal) instead of the export node's own position, silently cropping the
            // image to a scroll-offset slice of the page — most of the sheet renders blank.
            scrollX: 0,
            scrollY: 0,
          },
          jsPDF: {
            unit: "mm",
            format: "a4",
            orientation: "portrait",
          },
          pagebreak: { mode: ["css", "legacy"] },
        })
        .from(exportNode)
        .save();
      showToast("환불 내역서를 PDF로 다운로드했습니다.");
    } catch (err) {
      console.error("[handleRefundSheetDownload]", err);
      showToast("PDF 다운로드에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      cleanupRefundPdfArtifacts();
      sandbox.remove();
      if (downloadBtn) downloadBtn.disabled = false;
    }
  }

  function resetForm(form) {
    form.reset();
    form.elements.id.value = "";
    form.elements.birthDate.value = "";
    form.elements.receivedAmountTotal.value = "";
    form.elements.registrationDate.value = todayISO();
    form.elements.lastClassDate.value = todayISO();
    form.elements.isActive.checked = true;
    setScheduleDaysOnForm(form, []);
    refreshScheduleDayTimeRows(form, {});
    cleanInstructorLegacyOption(form);
    cleanCurriculumLegacyOption(form);
    // form.reset() 후에는 disabled placeholder 가 다시 selected 가 되어 value 가 "" 으로 돌아갑니다.
    form.elements.assignedInstructor.value = "";
    form.elements.curriculum.value = "";
    setGenderOnForm(form, "");
    renderStudentTabSelectionInForm(
      form,
      state.selectedStudentTabId && state.selectedStudentTabId !== "all" ? [state.selectedStudentTabId] : []
    );
  }

  function fillFormFromStudent(form, s) {
    form.elements.id.value = s.id || "";
    form.elements.name.value = s.name || "";
    form.elements.birthDate.value = s.birthDate || "";
    setGenderOnForm(form, s.gender);
    ensureInstructorOption(form, s.assignedInstructor);
    form.elements.assignedInstructor.value = s.assignedInstructor || "";
    form.elements.contact.value = s.contact || "";
    form.elements.region.value = s.region || "";
    form.elements.location.value = s.location || "";
    form.elements.inflowChannel.value = s.inflowChannel || "";
    ensureCurriculumOption(form, s.curriculum);
    form.elements.curriculum.value = s.curriculum || "";
    form.elements.registeredSessions.value = s.registeredSessions ?? "";
    form.elements.durationMinutes.value = s.durationMinutes ?? "";
    form.elements.tuitionFee.value = s.tuitionFee ?? "";
    form.elements.receivedAmountTotal.value = s.receivedAmountTotal ?? "";
    form.elements.registrationDate.value = s.registrationDate || "";
    form.elements.lastClassDate.value = s.lastClassDate || "";
    form.elements.progress.value = s.progress || "";
    form.elements.homework.value = s.homework || "";
    form.elements.isActive.checked = !!s.isActive;
    form.elements.leaveReason.value = s.leaveReason || "";
    form.elements.notes.value = s.notes || "";
    setScheduleDaysOnForm(form, Array.isArray(s.scheduleDays) ? s.scheduleDays : []);
    refreshScheduleDayTimeRows(form, normalizeScheduleDayTimesMap(s.scheduleDayTimes));
    if (form.elements.scheduleMemo) form.elements.scheduleMemo.value = s.scheduleMemo || "";
    renderStudentTabSelectionInForm(form, s.studentTabIds);
  }

  /** 학생 폼의 필수(*) 항목: 이름, 담당 강사, 연락처 */
  function validateStudentFormRequired(form, draft) {
    const missingLabels = [];
    if (!draft.name) missingLabels.push("학생 이름");
    if (!draft.assignedInstructor) missingLabels.push("담당 강사");
    if (!draft.contact) missingLabels.push("연락처");
    if (missingLabels.length === 0) return true;

    showToast(`필수 항목을 입력해 주세요: ${missingLabels.join(", ")}`);
    if (!draft.name) {
      form.elements.name?.focus();
    } else if (!draft.assignedInstructor) {
      form.elements.assignedInstructor?.focus();
    } else {
      form.elements.contact?.focus();
    }
    return false;
  }

  function readDraftFromForm(form) {
    const fd = new FormData(form);
    const toNumber = (key) => {
      const raw = fd.get(key);
      if (raw === null || raw === "") return 0;
      const n = Number(raw);
      return Number.isFinite(n) ? n : 0;
    };
    const tuitionFee = toNumber("tuitionFee");
    const receivedAmountTotalRaw = fd.get("receivedAmountTotal");
    const checkedDays = fd.getAll("scheduleDays").map(String);
    const orderedDays = checkedDays.includes(SCHEDULE_FLEXIBLE_DAY)
      ? [SCHEDULE_FLEXIBLE_DAY]
      : SCHEDULE_DAY_DISPLAY_ORDER.filter((d) => checkedDays.includes(d));
    return {
      name: String(fd.get("name") || "").trim(),
      birthDate: String(fd.get("birthDate") || "").trim(),
      gender: readGenderFromForm(form),
      assignedInstructor: String(fd.get("assignedInstructor") || "").trim(),
      studentTabIds: normalizeStringArray(fd.getAll("studentTabIds").map(String)),
      registeredSessions: toNumber("registeredSessions"),
      registrationDate: String(fd.get("registrationDate") || "").trim(),
      lastClassDate: String(fd.get("lastClassDate") || "").trim(),
      notes: String(fd.get("notes") || "").trim(),
      location: String(fd.get("location") || "").trim(),
      durationMinutes: toNumber("durationMinutes"),
      tuitionFee,
      receivedAmountTotal:
        receivedAmountTotalRaw === null || receivedAmountTotalRaw === ""
          ? tuitionFee
          : sanitizeNonNegativeAmount(receivedAmountTotalRaw, tuitionFee),
      contact: String(fd.get("contact") || "").trim(),
      inflowChannel: String(fd.get("inflowChannel") || "").trim(),
      region: String(fd.get("region") || "").trim(),
      curriculum: String(fd.get("curriculum") || "").trim(),
      leaveReason: String(fd.get("leaveReason") || "").trim(),
      isActive: form.elements.isActive.checked,
      progress: String(fd.get("progress") || "").trim(),
      homework: String(fd.get("homework") || "").trim(),
      scheduleDays: orderedDays,
      scheduleDayTimes: (() => {
        const map = {};
        if (orderedDays.length === 1 && orderedDays[0] === SCHEDULE_FLEXIBLE_DAY) {
          return {};
        }
        form.querySelectorAll(".schedule-day-time-input").forEach((inp) => {
          const day = inp.dataset.day;
          const v = String(inp.value || "").trim();
          if (day && v) map[day] = v;
        });
        return normalizeScheduleDayTimesMap(map);
      })(),
      scheduleMemo: String(fd.get("scheduleMemo") || "").trim(),
      renewalHistory: [],
      refundDraft: null,
    };
  }

  function getCheckedScheduleDayValuesFromForm(form) {
    return Array.from(form.querySelectorAll('input[name="scheduleDays"]:checked')).map((cb) => String(cb.value));
  }

  function readScheduleDayTimesFromRows(form) {
    const preserve = {};
    form.querySelectorAll("#f-schedule-day-times-rows .schedule-day-time-input").forEach((inp) => {
      const d = inp.dataset.day;
      if (d) preserve[d] = inp.value == null ? "" : String(inp.value);
    });
    return preserve;
  }

  /**
   * 선택된 요일에 맞춰 시간 입력 행을 갱신합니다.
   * @param {HTMLFormElement} form
   * @param {Record<string,string>|undefined} seedTimes  학생 데이터로 채울 때 전달. 체크박스 변경 시에는 생략(undefined).
   */
  function refreshScheduleDayTimeRows(form, seedTimes) {
    const wrap = document.getElementById("f-schedule-day-times-wrap");
    const rowsContainer = document.getElementById("f-schedule-day-times-rows");
    if (!form || !wrap || !rowsContainer) return;

    const preserve = seedTimes === undefined ? readScheduleDayTimesFromRows(form) : {};
    const checked = getCheckedScheduleDayValuesFromForm(form);
    const flexOnly =
      checked.length === 1 && String(checked[0]).trim() === SCHEDULE_FLEXIBLE_DAY;

    if (flexOnly || checked.length === 0) {
      wrap.classList.add("hidden");
      rowsContainer.innerHTML = "";
      return;
    }

    const weekdaysSelected = SCHEDULE_DAY_DISPLAY_ORDER.filter((d) => checked.includes(d));
    if (weekdaysSelected.length === 0) {
      wrap.classList.add("hidden");
      rowsContainer.innerHTML = "";
      return;
    }

    wrap.classList.remove("hidden");
    const useSeed = seedTimes !== undefined;
    const merged = {};
    weekdaysSelected.forEach((d) => {
      if (Object.prototype.hasOwnProperty.call(preserve, d)) {
        merged[d] = preserve[d];
      } else {
        merged[d] = useSeed ? String((seedTimes && seedTimes[d]) || "") : "";
      }
    });

    rowsContainer.innerHTML = weekdaysSelected
      .map((d) => {
        const val = merged[d] != null ? escapeHtml(String(merged[d])) : "";
        return `
          <div class="schedule-time-row" role="group" aria-label="${escapeHtml(d)}요일 수업 시간">
            <span class="schedule-time-day-pill">${escapeHtml(d)}</span>
            <div class="schedule-time-input-wrap">
              <i class="fa-solid fa-clock schedule-time-input-icon" aria-hidden="true"></i>
              <input
                type="time"
                step="300"
                class="schedule-time-input schedule-day-time-input"
                data-day="${escapeHtml(d)}"
                value="${val}"
              />
            </div>
          </div>`;
      })
      .join("");
    wireTemporalInputAutoFormat(rowsContainer);
  }

  // 요일·유동 칩을 학생 모달 폼 안에 초기화합니다 (한 번만).
  function wireScheduleFlexibleExclusive(container) {
    if (!container || container.dataset.exclusionWired === "true") return;
    container.dataset.exclusionWired = "true";

    container.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.name !== "scheduleDays") return;
      const checkboxes = Array.from(container.querySelectorAll('input[type="checkbox"][name="scheduleDays"]'));
      if (target.value === SCHEDULE_FLEXIBLE_DAY && target.checked) {
        checkboxes.forEach((cb) => {
          if (cb !== target) cb.checked = false;
        });
      } else if (target.value !== SCHEDULE_FLEXIBLE_DAY && target.checked) {
        const flex = checkboxes.find((cb) => cb.value === SCHEDULE_FLEXIBLE_DAY);
        if (flex) flex.checked = false;
      }
      const form = container.closest("form");
      if (form) refreshScheduleDayTimeRows(form);
    });
  }

  function ensureScheduleDayChips() {
    const container = document.getElementById("f-schedule-days");
    if (!container || container.dataset.initialized === "true") return;
    container.dataset.initialized = "true";

    const weekdayHtml = SCHEDULE_DAY_DISPLAY_ORDER.map(
      (d) => `
          <label
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <input
              type="checkbox"
              name="scheduleDays"
              value="${d}"
              class="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span>${d}</span>
          </label>
        `
    ).join("");
    const flexChip = `
          <label
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900 transition hover:bg-amber-100"
          >
            <input
              type="checkbox"
              name="scheduleDays"
              value="${SCHEDULE_FLEXIBLE_DAY}"
              class="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
            />
            <span>${SCHEDULE_FLEXIBLE_DAY}</span>
          </label>
        `;
    container.innerHTML = weekdayHtml + flexChip;

    wireScheduleFlexibleExclusive(container);
  }

  function setScheduleDaysOnForm(form, days) {
    const set = new Set(days || []);
    Array.from(form.elements)
      .filter((el) => el.name === "scheduleDays" && el.type === "checkbox")
      .forEach((el) => {
        el.checked = set.has(el.value);
      });
  }

  // 학생의 담당 강사가 현재 INSTRUCTORS 옵션에 없는 경우(예: 이전 데이터)
  // "(기존)" 임시 옵션을 추가해서 폼이 깨지지 않도록 합니다.
  function ensureInstructorOption(form, value) {
    const select = form.elements.assignedInstructor;
    if (!select || !value) return;
    if (INSTRUCTORS.includes(value)) return;
    const exists = Array.from(select.options).some((o) => o.value === value);
    if (exists) return;
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = `${value} (기존)`;
    opt.dataset.legacy = "true";
    select.appendChild(opt);
  }

  function cleanInstructorLegacyOption(form) {
    const select = form.elements.assignedInstructor;
    if (!select) return;
    Array.from(select.options).forEach((opt) => {
      if (opt.dataset && opt.dataset.legacy === "true") opt.remove();
    });
  }

  // 커리큘럼이 현재 옵션에 없는 과거 문자열 값이더라도 편집 시 선택 가능하도록 임시 옵션을 붙입니다.
  function ensureCurriculumOption(form, value) {
    const select = form.elements.curriculum;
    if (!select || !value) return;
    if (CURRICULUM_OPTIONS.includes(value)) return;
    const exists = Array.from(select.options).some((o) => o.value === value);
    if (exists) return;
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = `${value} (기존)`;
    opt.dataset.legacy = "true";
    select.appendChild(opt);
  }

  function cleanCurriculumLegacyOption(form) {
    const select = form.elements.curriculum;
    if (!select) return;
    Array.from(select.options).forEach((opt) => {
      if (opt.dataset && opt.dataset.legacy === "true") opt.remove();
    });
  }

  async function handleStudentFormSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    console.log("1. 폼 전송 이벤트 정상 시작됨!");
  
    if (!isDBReady()) {
      console.log("2. 실패: DB가 아직 준비되지 않음");
      const detail =
        window.HaotingDB && typeof window.HaotingDB.configError === "function"
          ? window.HaotingDB.configError()
          : "Firebase Firestore 에 연결할 수 없습니다.";
      showToast(detail || "저장 환경을 확인해 주세요.");
      return;
    }

    const contactInput = form.elements.contact;
    if (contactInput) contactInput.value = normalizeKoreanMobileContact(contactInput.value);

    const draft = readDraftFromForm(form);
    const editingIdBeforeSave = state.editingId;
    const pendingCounselingLinkId = state.pendingCounselingLinkId;
    const existingStudent = editingIdBeforeSave
      ? state.students.find((item) => item.id === editingIdBeforeSave) || null
      : null;
    draft.renewalHistory = existingStudent
      ? normalizeRenewalHistory(existingStudent.renewalHistory)
      : [];
    draft.refundDraft = existingStudent
      ? normalizeRefundDraft(existingStudent.refundDraft)
      : null;

    if (!validateStudentFormRequired(form, draft)) {
      return;
    }
    const contactDigits = draft.contact.replace(/\D/g, "");
    if (contactDigits.length === 11 && contactDigits.startsWith("010")) {
      draft.contact = normalizeKoreanMobileContact(draft.contact);
    }

    if (studentFormSubmitting) {
      showToast("저장 처리 중입니다. 잠시만 기다려 주세요.");
      return;
    }
    studentFormSubmitting = true;

    const submitBtn = document.getElementById("student-form-submit");
    if (submitBtn) submitBtn.disabled = true;

    let successToast = editingIdBeforeSave
      ? "학생 정보가 수정되었습니다."
      : "새 학생이 추가되었습니다.";

    const releaseSubmitUi = () => {
      studentFormSubmitting = false;
      if (submitBtn) submitBtn.disabled = false;
    };

    try {
      console.log("3. Firebase로 데이터 전송 시도 중...");
      let savedStudentId = editingIdBeforeSave;
      if (editingIdBeforeSave) {
        await updateStudent(editingIdBeforeSave, draft);
      } else {
        savedStudentId = await createStudent(draft);
      }

      if (pendingCounselingLinkId && savedStudentId) {
        try {
          await updateCounselingRecord(pendingCounselingLinkId, {
            studentId: savedStudentId,
            didRegister: true,
            recordName: draft.name,
            recordContact: draft.contact,
            recordRegion: draft.region,
          });
          successToast = "새 학생이 추가되고 상담 기록과 연결되었습니다.";
        } catch (linkErr) {
          console.error("[linkCounselingAfterStudentCreate]", linkErr);
          successToast = "학생은 추가되었지만 상담 기록 연결은 실패했습니다.";
        }
      }
      console.log("4. 데이터 저장 성공! 이제 창을 닫습니다."); 
  
      setTimeout(() => {
        closeStudentModal();
        navigate("students");
        showToast(successToast);
        releaseSubmitUi();
      }, 0);
    } catch (err) {
      console.error("5. 데이터 저장 중 에러 발생:", err);
      showToast("저장에 실패했습니다. 네트워크와 Firebase 설정을 확인해 주세요.");
      releaseSubmitUi();
    }
  }

  /* ==========================================================
   * 9. 확인(삭제) 모달
   * ========================================================== */
  function openConfirm({ title, message, onConfirm }) {
    const modal = document.getElementById("confirm-modal");
    if (!modal) return;
    document.getElementById("confirm-title").textContent = title || "정말 진행할까요?";
    document.getElementById("confirm-message").textContent = message || "";

    const okBtn = document.getElementById("confirm-ok");
    const cancelBtn = document.getElementById("confirm-cancel");

    const cleanup = () => {
      modal.classList.remove("modal-open");
      okBtn.removeEventListener("click", handleOk);
      cancelBtn.removeEventListener("click", handleCancel);
      modal.removeEventListener("click", handleBackdrop);
      releaseModalFocus(modal);
    };
    const handleOk = () => {
      cleanup();
      if (typeof onConfirm === "function") onConfirm();
    };
    const handleCancel = () => cleanup();
    const handleBackdrop = (e) => {
      if (e.target === modal) cleanup();
    };

    okBtn.addEventListener("click", handleOk);
    cancelBtn.addEventListener("click", handleCancel);
    modal.addEventListener("click", handleBackdrop);

    modal.classList.add("modal-open");
    trapModalFocus(modal);
  }

  /* ==========================================================
   * 10-pre. 모바일 사이드바 열기 / 닫기
   * ========================================================== */
  function isMobileViewport() {
    return window.matchMedia("(max-width: 767px)").matches;
  }

  function isMobileMenuOpen() {
    return !!document
      .getElementById("sidebar")
      ?.classList.contains("mobile-open");
  }

  function openMobileMenu() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("mobile-backdrop");
    if (!sidebar) return;
    sidebar.classList.add("mobile-open");
    backdrop?.classList.add("show");
    document.body.style.overflow = "hidden";

    // 햄버거 아이콘을 X 로 잠깐 바꿔도 좋지만, 사이드바 안에 별도 닫기 버튼이 있으므로 유지.
  }

  function closeMobileMenu() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("mobile-backdrop");
    sidebar?.classList.remove("mobile-open");
    backdrop?.classList.remove("show");
    document.body.style.overflow = "";
  }

  function toggleMobileMenu() {
    if (isMobileMenuOpen()) {
      closeMobileMenu();
    } else {
      openMobileMenu();
    }
  }

  /* ==========================================================
   * 10. 인증 (로그인 / 로그아웃 / 화면 전환)
   * ========================================================== */
  function wireFirebaseAuthListener() {
    if (authListenerWired || !isDBReady() || typeof window.HaotingDB.subscribeAuthState !== "function") {
      return;
    }
    authListenerWired = true;
    unsubscribeAuth = window.HaotingDB.subscribeAuthState((fbUser) => {
      state.currentUser = fbUser ? mapFirebaseUser(fbUser) : null;
      if (state.currentUser) {
        state.isStudentsLoading = true;
        state.isStudentTabsLoading = true;
        state.isCounselingLoading = true;
        applyUserToShell();
        showApp();
        initData();
        navigate("students");
      } else {
        clearDataSubscriptions();
        state.students = [];
        state.studentTabs = [];
        state.counselingRecords = [];
        state.isStudentsLoading = false;
        state.isStudentTabsLoading = false;
        state.isCounselingLoading = false;
        calendarPullRequested = false;
        showLogin();
      }
    });
  }

  function showLogin() {
    const loginScreen = document.getElementById("login-screen");
    const appShell = document.getElementById("app-shell");
    if (loginScreen) {
      loginScreen.classList.remove("hidden");
      loginScreen.classList.add("flex");
    }
    if (appShell) {
      appShell.classList.add("hidden");
      appShell.classList.remove("flex");
    }
    const emailInput = document.getElementById("login-email");
    if (emailInput) {
      setTimeout(() => emailInput.focus(), 30);
    }
  }

  function showApp() {
    const loginScreen = document.getElementById("login-screen");
    const appShell = document.getElementById("app-shell");
    if (loginScreen) {
      loginScreen.classList.add("hidden");
      loginScreen.classList.remove("flex");
    }
    if (appShell) {
      appShell.classList.remove("hidden");
      appShell.classList.add("flex");
    }
  }

  function applyUserToShell() {
    const user = state.currentUser;
    if (!user) return;

    const initial = (user.displayName || "?").trim().slice(0, 1);

    // 사이드바
    const sideName = document.getElementById("sidebar-user-name");
    const sideEmail = document.getElementById("sidebar-user-email");
    const sideAvatar = document.getElementById("sidebar-user-avatar");
    if (sideName) sideName.textContent = user.displayName;
    if (sideEmail) sideEmail.textContent = user.email;
    if (sideAvatar) sideAvatar.textContent = initial;

    // 헤더
    const headerChip = document.getElementById("header-user-chip");
    const headerName = document.getElementById("header-user-name");
    const headerAvatar = document.getElementById("header-user-avatar");
    if (headerChip) {
      headerChip.classList.remove("hidden");
      headerChip.classList.add("inline-flex");
    }
    if (headerName) headerName.textContent = user.displayName;
    if (headerAvatar) headerAvatar.textContent = initial;
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const email = String(form.elements.email.value || "").trim();
    const password = String(form.elements.password.value || "");
    const errorEl = document.getElementById("login-error");

    if (!isDBReady()) {
      const detail =
        window.HaotingDB && typeof window.HaotingDB.configError === "function"
          ? window.HaotingDB.configError()
          : "Firebase 에 연결할 수 없습니다.";
      if (errorEl) {
        errorEl.textContent = detail || "Firebase 설정을 확인해 주세요.";
        errorEl.classList.remove("hidden");
      }
      return;
    }

    if (!email) {
      if (errorEl) {
        errorEl.textContent = "이메일을 입력해 주세요.";
        errorEl.classList.remove("hidden");
      }
      form.elements.email.focus();
      return;
    }
    if (!password) {
      if (errorEl) {
        errorEl.textContent = "비밀번호를 입력해 주세요.";
        errorEl.classList.remove("hidden");
      }
      form.elements.password.focus();
      return;
    }

    try {
      const cred = await window.HaotingDB.signInWithEmailPassword(email, password);
      if (errorEl) errorEl.classList.add("hidden");
      const u = mapFirebaseUser(cred.user);
      showToast(`${u.displayName} 님, 환영합니다!`);
      form.reset();
    } catch (err) {
      console.error("[handleLoginSubmit]", err);
      if (errorEl) {
        errorEl.textContent = firebaseAuthErrorMessage(err);
        errorEl.classList.remove("hidden");
      }
      form.elements.password.value = "";
      form.elements.password.focus();
    }
  }

  async function handleLogout() {
    try {
      if (window.HaotingDB && typeof window.HaotingDB.signOutUser === "function") {
        await window.HaotingDB.signOutUser();
      }
    } catch (err) {
      console.error("[handleLogout]", err);
    }
    state.currentUser = null;

    // 학생 관리 화면 상태도 깔끔하게 초기화
    state.route = "students";
    state.studentTabs = [];
    state.isStudentTabsLoading = true;
    state.selectedStudentTabId = "all";
    state.filter = "active";
    state.keyword = "";
    state.courseTrackFilter = "all";
    state.instructorFilter = "all";
    state.studentGenderFilter = "all";
    state.counselingGenderFilter = "all";
    state.studentDashboardFilter = null;
    state.studentSort = "default";
    state.salesFilter = "all";
    state.salesChartMode = "revenue";
    state.counselingStatusFilter = "all";
    state.counselingKeyword = "";
    state.counselingSort = "default";
    state.counselingMonthFilter = "";
    state.counselingGenderFilter = "all";
    state.counselingDraft = emptyCounselingDraft();
    state.selectedPaymentGroupByStudent = {};
    state.refundStudentId = null;
    state.refundDraft = null;

    closeRefundSheetModal();
    closeMobileMenu();
    showLogin();
    showToast("로그아웃되었습니다.");
  }

  function bindLoginEvents() {
    const form = document.getElementById("login-form");
    if (form) {
      form.addEventListener("submit", handleLoginSubmit);
    }

    // 비밀번호 표시 토글
    const toggleBtn = document.getElementById("login-password-toggle");
    const passwordInput = document.getElementById("login-password");
    if (toggleBtn && passwordInput) {
      toggleBtn.addEventListener("click", () => {
        const isPwd = passwordInput.type === "password";
        passwordInput.type = isPwd ? "text" : "password";
        const icon = toggleBtn.querySelector("i");
        if (icon) {
          icon.classList.toggle("fa-eye", !isPwd);
          icon.classList.toggle("fa-eye-slash", isPwd);
        }
      });
    }

    // 로그아웃 버튼들 (헤더 / 사이드바)
    document
      .getElementById("header-logout-btn")
      ?.addEventListener("click", handleLogout);
    document
      .getElementById("sidebar-logout-btn")
      ?.addEventListener("click", handleLogout);
  }

  /* ==========================================================
   * 11. 전역 이벤트 / 초기화
   * ========================================================== */
  function bindGlobalEvents() {
    // 사이드바 네비게이션
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate(btn.dataset.route);
        // 모바일에서 메뉴 클릭 시 사이드바 자동 닫기
        if (isMobileViewport()) closeMobileMenu();
      });
    });

    // 모바일 메뉴 토글 (햄버거 / 닫기 / 백드롭)
    document
      .getElementById("mobile-menu-toggle")
      ?.addEventListener("click", toggleMobileMenu);
    document
      .getElementById("mobile-menu-close")
      ?.addEventListener("click", closeMobileMenu);
    document
      .getElementById("mobile-backdrop")
      ?.addEventListener("click", closeMobileMenu);

    // 데스크탑으로 리사이즈되면 모바일 오픈 상태를 정리
    window.addEventListener("resize", () => {
      if (!isMobileViewport()) closeMobileMenu();
    });

    // 학생 모달 닫기 버튼들
    document.querySelectorAll("#student-modal .modal-close").forEach((btn) => {
      btn.addEventListener("click", closeStudentModal);
    });

    document.querySelectorAll("#student-detail-modal .student-detail-close").forEach((btn) => {
      btn.addEventListener("click", closeStudentDetailModal);
    });

    document.querySelectorAll("#student-records-modal .student-records-modal-close").forEach((btn) => {
      btn.addEventListener("click", closeStudentRecordsModal);
    });
    document.getElementById("student-records-print-btn")?.addEventListener("click", printStudentRecords);
    document.getElementById("student-detail-records-btn")?.addEventListener("click", () => {
      const studentId = document.getElementById("student-detail-records-btn")?.dataset.studentId;
      if (!studentId) return;
      closeStudentDetailModal();
      openStudentRecordsModal(studentId);
    });
    document
      .getElementById("student-detail-refund-btn")
      ?.addEventListener("click", () => {
        const btn = document.getElementById("student-detail-refund-btn");
        const studentId = btn?.dataset.studentId;
        if (!studentId) {
          showToast("학생 정보를 찾을 수 없습니다.");
          return;
        }
        closeStudentDetailModal();
        openRefundSheetModal(studentId);
      });

    document.querySelectorAll("#counseling-detail-modal .counseling-detail-close").forEach((btn) => {
      btn.addEventListener("click", closeCounselingDetailModal);
    });
    document
      .getElementById("counseling-detail-primary-btn")
      ?.addEventListener("click", handleCounselingDetailPrimaryAction);

    // 학생 모달 백드롭 클릭으로 닫기
    const studentModal = document.getElementById("student-modal");
    if (studentModal) {
      studentModal.addEventListener("click", (e) => {
        if (e.target === studentModal) closeStudentModal();
      });
    }

    const studentDetailModal = document.getElementById("student-detail-modal");
    if (studentDetailModal) {
      studentDetailModal.addEventListener("click", (e) => {
        if (e.target === studentDetailModal) closeStudentDetailModal();
      });
    }

    const counselingDetailModal = document.getElementById("counseling-detail-modal");
    if (counselingDetailModal) {
      counselingDetailModal.addEventListener("click", (e) => {
        if (e.target === counselingDetailModal) closeCounselingDetailModal();
      });
    }

    document.querySelectorAll("#refund-sheet-modal .refund-sheet-close").forEach((btn) => {
      btn.addEventListener("click", closeRefundSheetModal);
    });
    document
      .getElementById("refund-sheet-download-btn")
      ?.addEventListener("click", handleRefundSheetDownload);
    document
      .getElementById("refund-sheet-save-btn")
      ?.addEventListener("click", handleRefundSheetSave);
    document
      .getElementById("refund-sheet-print-btn")
      ?.addEventListener("click", handleRefundSheetPrint);
    const refundSheetModal = document.getElementById("refund-sheet-modal");
    if (refundSheetModal) {
      refundSheetModal.addEventListener("click", (e) => {
        if (e.target === refundSheetModal) closeRefundSheetModal();
      });
    }
    const refundSheetForm = document.getElementById("refund-sheet-form");
    if (refundSheetForm) {
      refundSheetForm.addEventListener("input", (e) => {
        if (!state.refundStudentId) return;
        const student = state.students.find((item) => item.id === state.refundStudentId);
        if (!student) return;
        const target = e.target;
        state.refundDraft = readRefundDraftFromForm(refundSheetForm);
        if (target && target.name === "regularPrice") {
          const group = getStudentPaymentGroupById(student, state.refundDraft.paymentGroupId);
          const calc = calculateRefundFromRegularPrice(
            state.refundDraft.regularPrice,
            group ? group.totalSessions : 0,
            group ? group.completedCount : 0
          );
          if (refundSheetForm.elements.perSessionPrice) {
            refundSheetForm.elements.perSessionPrice.value = calc.perSessionPrice;
          }
          if (refundSheetForm.elements.refundAmount) {
            refundSheetForm.elements.refundAmount.value = calc.refundAmount;
          }
          state.refundDraft = readRefundDraftFromForm(refundSheetForm);
        }
        const previewEl = document.getElementById("refund-sheet-preview");
        if (previewEl) previewEl.innerHTML = renderRefundSheetPreview(student, state.refundDraft);
      });
      refundSheetForm.addEventListener("change", (e) => {
        if (!state.refundStudentId) return;
        const student = state.students.find((item) => item.id === state.refundStudentId);
        if (!student) return;
        const target = e.target;
        state.refundDraft = readRefundDraftFromForm(refundSheetForm);
        if (target && target.name === "paymentGroupId") {
          state.refundDraft = buildRefundDraftFromStudent(student, state.refundDraft, true);
          syncRefundSheetForm();
          return;
        }
        const previewEl = document.getElementById("refund-sheet-preview");
        if (previewEl) previewEl.innerHTML = renderRefundSheetPreview(student, state.refundDraft);
      });
    }
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("printing-refund-sheet");
    });

    // ESC 키로 모달 닫기
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      // 우선순위: 확인 모달 → 환불서 모달 → 상담 상세 모달 → 학생 상세 모달 → 학생 수정 모달 → 모바일 사이드바
      // 확인 모달은 다른 모달 위에 겹쳐 뜰 수 있어 항상 가장 먼저 닫습니다.
      if (document.getElementById("confirm-modal")?.classList.contains("modal-open")) {
        document.getElementById("confirm-cancel")?.click();
        return;
      }
      if (document.getElementById("calendar-add-session-modal")) {
        state.calendarAddSessionDraft = null;
        render();
        return;
      }
      if (document.getElementById("calendar-day-detail-modal")) {
        state.calendarSelectedDate = null;
        render();
        return;
      }
      if (document.getElementById("refund-sheet-modal")?.classList.contains("modal-open")) {
        closeRefundSheetModal();
        return;
      }
      if (document.getElementById("counseling-detail-modal")?.classList.contains("modal-open")) {
        closeCounselingDetailModal();
        return;
      }
      if (document.getElementById("student-records-modal")?.classList.contains("modal-open")) {
        closeStudentRecordsModal();
        return;
      }
      if (document.getElementById("student-detail-modal")?.classList.contains("modal-open")) {
        closeStudentDetailModal();
        return;
      }
      if (document.getElementById("student-modal")?.classList.contains("modal-open")) {
        closeStudentModal();
        return;
      }
      if (document.getElementById("sidebar")?.classList.contains("mobile-open")) {
        closeMobileMenu();
      }
    });

    // 학생 폼 제출
    const studentForm = document.getElementById("student-form");
    if (studentForm) {
      studentForm.addEventListener("submit", handleStudentFormSubmit);
    }

    const contactInput = document.getElementById("f-contact");
    if (contactInput) {
      contactInput.addEventListener("input", () => {
        contactInput.value = contactInput.value.replace(/\D/g, "").slice(0, 11);
      });
      contactInput.addEventListener("blur", () => {
        contactInput.value = normalizeKoreanMobileContact(contactInput.value);
      });
    }

    // 헤더 우측 날짜
    const dateEl = document.getElementById("header-date");
    if (dateEl) {
      const now = new Date();
      const formatter = new Intl.DateTimeFormat("ko-KR", {
        year: "numeric",
        month: "long",
        day: "numeric",
        weekday: "short",
      });
      dateEl.textContent = formatter.format(now);
    }
  }

  // 로고 JPEG 의 검정 배경을 흰색으로 칠해 PNG 데이터 URL 로 만든 뒤 favicon 으로 교체합니다.
  // (브라우저는 favicon 에 CSS 필터를 적용하지 못하므로 별도로 픽셀 가공이 필요합니다.)
  function buildAndApplyFavicon() {
    const link = document.getElementById("app-favicon");
    if (!link) return;

    const img = new Image();
    img.onload = function () {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);

        const padding = 4;
        ctx.drawImage(img, padding, padding, size - padding * 2, size - padding * 2);

        const imageData = ctx.getImageData(0, 0, size, size);
        const data = imageData.data;
        const threshold = 70; // JPEG 경계 노이즈를 흡수하기 위해 약간 넉넉히
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] < threshold && data[i + 1] < threshold && data[i + 2] < threshold) {
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
          }
        }
        ctx.putImageData(imageData, 0, 0);

        link.type = "image/png";
        link.href = canvas.toDataURL("image/png");
      } catch (err) {
        // file:// 에서 canvas tainted 등으로 실패할 수 있음 → 원본 favicon 유지.
        console.warn("[buildAndApplyFavicon]", err);
      }
    };
    img.onerror = function () {
      /* 원본 favicon 유지 */
    };
    img.src = "./assets/logo.jpg";
  }

  function init() {
    state.currentUser = null;

    ensureScheduleDayChips();
    bindGlobalEvents();
    bindLoginEvents();
    // 파비콘 픽셀 가공은 첫 페인트 이후로 미루어 초기 로딩을 덜 막습니다.
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => buildAndApplyFavicon(), { timeout: 4000 });
    } else {
      setTimeout(buildAndApplyFavicon, 1);
    }

    // Firestore + Auth 는 firebase.js 모듈 로딩 후에만 사용 가능합니다.
    whenDBReady(() => {
      if (!isDBReady()) {
        initData();
        return;
      }
      wireFirebaseAuthListener();
    });

    showLogin();
  }

  // Firebase SDK 모듈(firebase.js) 이 window.HaotingDB 를 노출할 때까지 대기.
  // 느린 네트워크에서는 모듈이 타임아웃 이후에 도착할 수 있으므로, haoting:db-ready 이벤트에서는
  // 항상 다시 initData 를 시도합니다(이미 구독 중이면 subscribeToStudents 가 정리 후 재구독).
  function whenDBReady(callback) {
    if (window.HaotingDB) {
      callback();
      return;
    }
    const onModule = () => {
      if (!window.HaotingDB) return;
      callback();
    };
    window.addEventListener("haoting:db-ready", onModule, { once: true });
    setTimeout(() => {
      if (window.HaotingDB) return;
      callback();
    }, 3000);
  }

  async function initData() {
    if (!isDBReady()) {
      // 설정값이 아직 비어 있는 등 Firestore 를 사용할 수 없는 상태
      state.isStudentsLoading = false;
      state.isStudentTabsLoading = false;
      state.isCounselingLoading = false;
      render();
      showFirebaseConfigBanner();
      return;
    }
    // 시드(seed)가 끝날 때까지 기다린 뒤 구독하면 첫 화면이 늦어집니다.
    // onSnapshot 을 먼저 걸어 첫 스냅샷으로 UI를 바로 풀고, 시드는 병렬로 진행합니다.
    hideFirebaseConfigBanner();
    subscribeToStudents();
    subscribeToStudentTabs();
    subscribeToCounselingRecords();
    seedFirestoreOnce().catch((err) => {
      console.error("[seedFirestoreOnce]", err);
    });
  }

  function showFirebaseConfigBanner() {
    const banner = document.getElementById("firebase-config-banner");
    if (!banner) return;

    const msgEl = document.getElementById("firebase-config-banner-message");
    const detail =
      window.HaotingDB && typeof window.HaotingDB.configError === "function"
        ? window.HaotingDB.configError()
        : null;
    if (msgEl && detail) {
      msgEl.textContent = detail;
    }

    banner.classList.remove("hidden");
    banner.classList.add("flex");
  }

  function hideFirebaseConfigBanner() {
    const banner = document.getElementById("firebase-config-banner");
    if (!banner) return;
    banner.classList.add("hidden");
    banner.classList.remove("flex");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
