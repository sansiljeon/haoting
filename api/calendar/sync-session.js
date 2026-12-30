import { googleFetch, isGoogleConfigured, requireInternalToken } from "../_lib/google-auth.js";
import { requireFirebaseAuth } from "../_lib/firebase-auth.js";
import {
  resolveCalendarIdForInstructor,
  resolveAttendeeEmailForInstructor,
  isDefaultCalendarId,
  listConfiguredCalendars,
} from "../_lib/calendar-config.js";

const TIMEZONE = "Asia/Seoul";

function eventsBaseUrl(calendarId) {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
}

function buildEventBody({ studentName, instructor, location, curriculum, sessionNumber, sessionDate, startTime, endTime, attendeeEmail }) {
  const body = {
    // "[강사] 학생명 N회차" 형식을 고정합니다 — 캘린더에서 직접 만든 일정도 같은 형식이면
    // 회차 번호로 역매칭되므로(public/app.js parseCalendarEventTitle), 이 형식이 두 방향
    // 동기화의 계약입니다.
    summary: `[${instructor || "미배정"}] ${studentName} ${sessionNumber}회차`,
    location: location || undefined,
    description: [curriculum ? `커리큘럼: ${curriculum}` : null, `${sessionNumber}회차`].filter(Boolean).join("\n"),
    start: { dateTime: `${sessionDate}T${startTime}:00`, timeZone: TIMEZONE },
    end: { dateTime: `${sessionDate}T${endTime}:00`, timeZone: TIMEZONE },
  };
  // 기본(공유) 캘린더에 만들 때만 강사를 참석자로 초대합니다. 강사 본인 캘린더에 직접
  // 쓰는 경우에는 이미 그 사람 캘린더이므로 중복 초대하지 않습니다.
  if (attendeeEmail) body.attendees = [{ email: attendeeEmail }];
  return body;
}

async function upsertEvent(calendarId, calendarEventId, body, { notifyAttendees = false } = {}) {
  const json = JSON.stringify(body);
  // 초대 대상이 있을 때만 참석자에게 초대/변경 알림 메일을 보냅니다(Google 기본값은 none).
  const notifySuffix = notifyAttendees ? "?sendUpdates=all" : "";
  const createUrl = `${eventsBaseUrl(calendarId)}${notifySuffix}`;
  try {
    if (calendarEventId) {
      return await googleFetch(`${eventsBaseUrl(calendarId)}/${calendarEventId}${notifySuffix}`, { method: "PATCH", body: json });
    }
    return await googleFetch(createUrl, { method: "POST", body: json });
  } catch (err) {
    // The event may have been deleted/edited away directly in Calendar since we last
    // stored its id — fall back to creating a fresh one instead of staying stuck.
    if (calendarEventId && (err.status === 404 || err.status === 410)) {
      return googleFetch(createUrl, { method: "POST", body: json });
    }
    throw err;
  }
}

// 이벤트가 어느 캘린더에 있는지 저장하지 않으므로(기존 회차 기록과 호환), 우선 담당 강사의
// 캘린더부터 지워 보고 404/410(그 캘린더에 없음)이면 설정된 다른 캘린더도 차례로 확인합니다.
async function deleteEvent(calendarIds, calendarEventId) {
  for (const calendarId of calendarIds) {
    try {
      await googleFetch(`${eventsBaseUrl(calendarId)}/${calendarEventId}`, { method: "DELETE" });
      return;
    } catch (err) {
      if (err.status !== 404 && err.status !== 410) throw err; // already gone in this calendar → try the next one
    }
  }
}

export default async function handler(req, res) {
  if (!(await requireFirebaseAuth(req, res))) return;
  if (!requireInternalToken(req, res)) return;

  const configuredCalendars = listConfiguredCalendars();
  if (!isGoogleConfigured() || configuredCalendars.length === 0) {
    res.status(200).json({ skipped: true, reason: "calendar sync not configured" });
    return;
  }

  try {
    if (req.method === "POST") {
      const { calendarEventId, ...fields } = req.body || {};
      const instructor = String(fields.instructor || "").trim();
      const calendarId = resolveCalendarIdForInstructor(instructor);
      if (!calendarId) {
        res.status(200).json({ skipped: true, reason: "calendar sync not configured for instructor" });
        return;
      }
      const attendeeEmail = isDefaultCalendarId(calendarId) ? resolveAttendeeEmailForInstructor(instructor) : "";
      const result = await upsertEvent(
        calendarId,
        calendarEventId,
        buildEventBody({ ...fields, instructor, attendeeEmail }),
        { notifyAttendees: Boolean(attendeeEmail) }
      );
      res.status(200).json({ eventId: result.id });
      return;
    }
    if (req.method === "DELETE") {
      const { calendarEventId } = req.body || {};
      if (!calendarEventId) {
        res.status(400).json({ error: "calendarEventId required" });
        return;
      }
      const instructor = String(req.body?.instructor || "").trim();
      const targetCalendars = [];
      const resolved = resolveCalendarIdForInstructor(instructor);
      if (resolved) targetCalendars.push(resolved);
      configuredCalendars.forEach(({ calendarId }) => {
        if (!targetCalendars.includes(calendarId)) targetCalendars.push(calendarId);
      });
      await deleteEvent(targetCalendars, calendarEventId);
      res.status(200).json({ deleted: true });
      return;
    }
    res.status(405).json({ error: "method not allowed" });
  } catch (err) {
    console.error("[api/calendar/sync-session]", err);
    res.status(502).json({ error: "calendar sync failed" });
  }
}
