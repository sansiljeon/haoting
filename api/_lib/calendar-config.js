// 강사별 구글 캘린더 설정을 읽는 공용 도우미.
// - GOOGLE_CALENDAR_ID: 기존부터 쓰던 기본(공유) 캘린더 ID. 매핑이 없으면 이 값을 그대로 씁니다.
// - INSTRUCTOR_CALENDAR_MAP: {"강사명":"캘린더 ID"} JSON. 강사별 전용 캘린더.
// - INSTRUCTOR_ATTENDEE_MAP: {"강사명":"이메일"} JSON. 기본(공유) 캘린더에 일정을 만들 때 초대할 이메일.
//   따로 두지 않으면 INSTRUCTOR_CALENDAR_MAP 값을 그대로 초대 이메일로 씁니다(개인 캘린더 ID = Gmail 주소).
// 잘못된 JSON 이 들어와도 서버가 죽지 않도록 경고만 남기고 빈 매핑으로 취급합니다.

export function parseJsonMapEnv(raw) {
  const text = String(raw == null ? "" : raw).trim();
  if (!text) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    console.warn("[calendar-config] ignoring invalid JSON map:", err?.message || err);
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.warn("[calendar-config] ignoring non-object JSON map");
    return {};
  }
  const out = {};
  Object.entries(parsed).forEach(([key, value]) => {
    const name = String(key || "").trim();
    const mapped = typeof value === "string" ? value.trim() : "";
    if (name && mapped) out[name] = mapped;
  });
  return out;
}

export function defaultCalendarId() {
  return String(process.env.GOOGLE_CALENDAR_ID || "").trim();
}

export function instructorCalendarMap() {
  return parseJsonMapEnv(process.env.INSTRUCTOR_CALENDAR_MAP);
}

export function instructorAttendeeMap() {
  return parseJsonMapEnv(process.env.INSTRUCTOR_ATTENDEE_MAP);
}

// 강사에게 배정할 캘린더: 강사 전용 매핑이 있으면 그 캘린더, 없으면 기본(공유) 캘린더.
export function resolveCalendarIdForInstructor(instructor) {
  const name = String(instructor || "").trim();
  const map = instructorCalendarMap();
  if (name && map[name]) return map[name];
  return defaultCalendarId();
}

// 기본(공유) 캘린더에 초대할 강사 이메일. INSTRUCTOR_ATTENDEE_MAP 우선, 없으면 INSTRUCTOR_CALENDAR_MAP 값.
export function resolveAttendeeEmailForInstructor(instructor) {
  const name = String(instructor || "").trim();
  if (!name) return "";
  const attendeeMap = instructorAttendeeMap();
  if (attendeeMap[name]) return attendeeMap[name];
  const calendarMap = instructorCalendarMap();
  return calendarMap[name] || "";
}

export function isDefaultCalendarId(calendarId) {
  const shared = defaultCalendarId();
  return Boolean(shared) && calendarId === shared;
}

// 조회해야 할 고유 캘린더 목록(기본 캘린더 먼저, 그다음 매핑된 강사 캘린더 순서).
// 같은 캘린더 ID 를 여러 강사가 가리키면 한 번만 넣고, 가능한 강사 힌트를 붙입니다.
export function listConfiguredCalendars() {
  const entries = [];
  const byId = new Map();
  const add = (calendarId, instructorHint) => {
    const existing = byId.get(calendarId);
    if (existing) {
      if (!existing.instructorHint && instructorHint) existing.instructorHint = instructorHint;
      return;
    }
    const entry = { calendarId, instructorHint: instructorHint || "" };
    byId.set(calendarId, entry);
    entries.push(entry);
  };

  const shared = defaultCalendarId();
  if (shared) add(shared, "");
  const map = instructorCalendarMap();
  Object.entries(map).forEach(([instructor, calendarId]) => add(calendarId, instructor));
  return entries;
}

// creator 이메일로 강사를 찾기 위한 소문자 이메일 → 강사명 색인.
// INSTRUCTOR_ATTENDEE_MAP 을 먼저 보고, 없으면 INSTRUCTOR_CALENDAR_MAP 으로 찾습니다.
export function buildEmailToInstructorMap() {
  const index = {};
  [instructorAttendeeMap(), instructorCalendarMap()].forEach((map) => {
    Object.entries(map).forEach(([instructor, value]) => {
      const key = value.trim().toLowerCase();
      if (key && !index[key]) index[key] = instructor;
    });
  });
  return index;
}
