import { googleFetch, isGoogleConfigured, requireInternalToken } from "../_lib/google-auth.js";
import { requireFirebaseAuth } from "../_lib/firebase-auth.js";
import {
  defaultCalendarId,
  listConfiguredCalendars,
  buildEmailToInstructorMap,
} from "../_lib/calendar-config.js";

const MAX_PAGES = 5; // guards against a runaway loop; a small tutoring calendar never needs this many

// How far back to look on a client's very first pull (no `updatedMin` checkpoint yet), and what
// to fall back to when a checkpoint is rejected. Google enforces an *undocumented,
// calendar-specific* retention window on how far back `updatedMin` may reach (410
// updatedMinTooLongAgo beyond it) — it isn't a fixed number we can hardcode, so instead of
// guessing one value we fall back through progressively shorter windows until one is accepted.
const FALLBACK_LOOKBACKS_MS = [
  30 * 24 * 60 * 60 * 1000, // 30 days
  3 * 24 * 60 * 60 * 1000, // 3 days
  24 * 60 * 60 * 1000, // 1 day
  60 * 60 * 1000, // 1 hour
];

function eventsBaseUrl(calendarId) {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
}

async function fetchAllEventsWithFallback(entry, candidates, hintByEmail) {
  let lastErr;
  for (const candidate of candidates) {
    try {
      return await fetchAllEvents(entry, candidate, hintByEmail);
    } catch (err) {
      // A stale/too-old `updatedMin` (410 updatedMinTooLongAgo) is the one failure mode worth
      // retrying with a narrower window — anything else (auth, network, quota) won't be fixed
      // by shrinking the range, so surface it immediately instead of burning through candidates.
      if (err?.status !== 410) throw err;
      lastErr = err;
    }
  }
  throw lastErr;
}

export default async function handler(req, res) {
  if (!(await requireFirebaseAuth(req, res))) return;
  if (!requireInternalToken(req, res)) return;
  if (req.method !== "GET") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }

  const calendars = listConfiguredCalendars();
  if (!isGoogleConfigured() || calendars.length === 0) {
    res.status(200).json({ skipped: true, reason: "calendar sync not configured" });
    return;
  }

  const updatedMinParam = String(req.query?.updatedMin || "").trim();
  const clientUpdatedMin =
    updatedMinParam && !Number.isNaN(Date.parse(updatedMinParam)) ? updatedMinParam : null;
  const candidates = [
    ...(clientUpdatedMin ? [clientUpdatedMin] : []),
    ...FALLBACK_LOOKBACKS_MS.map((ms) => new Date(Date.now() - ms).toISOString()),
  ];

  // Read is captured before the request so events edited while we're paginating
  // are still safely covered by the next poll instead of silently skipped.
  const syncedAt = new Date().toISOString();
  const sharedCalendarId = defaultCalendarId();
  const hintByEmail = buildEmailToInstructorMap();

  try {
    const events = [];
    // 같은 이벤트 ID 가 여러 캘린더 결과에 겹쳐 오면 먼저 들어온 것(기본 캘린더 우선)만 남깁니다.
    const seenIds = new Set();
    let firstExtraError = null;
    let succeededCalendars = 0;

    for (const entry of calendars) {
      const isPrimary = Boolean(sharedCalendarId) && entry.calendarId === sharedCalendarId;
      try {
        const calendarEvents = await fetchAllEventsWithFallback(entry, candidates, hintByEmail);
        succeededCalendars += 1;
        calendarEvents.forEach((event) => {
          if (seenIds.has(event.id)) return;
          events.push(event);
        });
        calendarEvents.forEach((event) => seenIds.add(event.id));
      } catch (err) {
        // 기본 캘린더 오류는 기존처럼 전체 실패로 올립니다. 추가한 강사 캘린더 하나가
        // 권한/공유 문제로 실패해도 나머지 캘린더 동기화는 계속되도록 경고만 남깁니다.
        if (isPrimary) throw err;
        if (!firstExtraError) firstExtraError = err;
        console.warn("[api/calendar/list-changes] skipping calendar", entry.calendarId, err?.message || err);
      }
    }

    // GOOGLE_CALENDAR_ID 없이 강사 캘린더만 설정한 경우처럼 모두 실패하면 에러로 알립니다.
    if (succeededCalendars === 0 && firstExtraError) throw firstExtraError;

    res.status(200).json({ events, syncedAt });
  } catch (err) {
    console.error("[api/calendar/list-changes]", err);
    res.status(502).json({ error: "calendar list failed" });
  }
}

function toEventItem(item, entry, hintByEmail) {
  const creatorEmail = item.creator?.email || "";
  const instructorHint =
    entry.instructorHint || hintByEmail[String(creatorEmail).trim().toLowerCase()] || "";
  return {
    id: item.id,
    status: item.status,
    summary: item.summary || "",
    start: item.start || null,
    end: item.end || null,
    calendarId: entry.calendarId,
    creatorEmail,
    instructorHint,
  };
}

async function fetchAllEvents(entry, updatedMin, hintByEmail) {
  const events = [];
  let pageToken;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      updatedMin,
      showDeleted: "true",
      singleEvents: "true",
      maxResults: "250",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const data = await googleFetch(`${eventsBaseUrl(entry.calendarId)}?${params.toString()}`, { method: "GET" });
    (data?.items || []).forEach((item) => {
      events.push(toEventItem(item, entry, hintByEmail));
    });
    pageToken = data?.nextPageToken;
    if (!pageToken) break;
  }
  return events;
}
