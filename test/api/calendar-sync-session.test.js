// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/_lib/google-auth.js");
vi.mock("../../api/_lib/firebase-auth.js");

import { googleFetch, isGoogleConfigured, requireInternalToken } from "../../api/_lib/google-auth.js";
import { requireFirebaseAuth } from "../../api/_lib/firebase-auth.js";
import handler from "../../api/calendar/sync-session.js";

function makeRes() {
  const res = { statusCode: null, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

const ORIGINAL_ENV = { ...process.env };

describe("api/calendar/sync-session", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV, GOOGLE_CALENDAR_ID: "shared-calendar@group.calendar.google.com" };
    delete process.env.INSTRUCTOR_CALENDAR_MAP;
    delete process.env.INSTRUCTOR_ATTENDEE_MAP;
    vi.mocked(googleFetch).mockReset();
    vi.mocked(isGoogleConfigured).mockReset().mockReturnValue(true);
    vi.mocked(requireFirebaseAuth).mockReset().mockResolvedValue(true);
    vi.mocked(requireInternalToken).mockReset().mockReturnValue(true);
  });

  it("returns 401 without calling downstream logic when the Firebase ID token check fails", async () => {
    vi.mocked(requireFirebaseAuth).mockImplementation(async (req, res) => {
      res.status(401).json({ error: "unauthorized" });
      return false;
    });
    const res = makeRes();
    await handler({ method: "POST", headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(401);
    expect(requireInternalToken).not.toHaveBeenCalled();
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("returns 401 without calling downstream logic when the internal token check fails", async () => {
    vi.mocked(requireInternalToken).mockImplementation((req, res) => {
      res.status(401).json({ error: "unauthorized" });
      return false;
    });
    const res = makeRes();
    await handler({ method: "POST", headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(401);
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("skips (200) instead of erroring when Google isn't configured yet", async () => {
    vi.mocked(isGoogleConfigured).mockReturnValue(false);
    const res = makeRes();
    await handler({ method: "POST", headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ skipped: true, reason: "calendar sync not configured" });
  });

  it("skips when GOOGLE_CALENDAR_ID is missing even if the service account is configured", async () => {
    delete process.env.GOOGLE_CALENDAR_ID;
    const res = makeRes();
    await handler({ method: "POST", headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.skipped).toBe(true);
  });

  it("creates a new event via POST when no calendarEventId is provided", async () => {
    vi.mocked(googleFetch).mockResolvedValue({ id: "new-event-id" });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: {
          studentName: "홍길동",
          instructor: "박환희",
          sessionNumber: 3,
          sessionDate: "2026-09-10",
          startTime: "19:00",
          endTime: "20:00",
        },
      },
      res
    );
    expect(googleFetch).toHaveBeenCalledWith(
      expect.stringContaining("/events"),
      expect.objectContaining({ method: "POST" })
    );
    expect(res.body).toEqual({ eventId: "new-event-id" });
  });

  it("titles the event '[강사] 학생명 N회차' so a directly-typed Calendar title round-trips", async () => {
    vi.mocked(googleFetch).mockResolvedValue({ id: "new-event-id" });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: {
          studentName: "홍길동",
          instructor: "박환희",
          sessionNumber: 3,
          sessionDate: "2026-09-10",
          startTime: "19:00",
          endTime: "20:00",
        },
      },
      res
    );
    const [, options] = vi.mocked(googleFetch).mock.calls[0];
    expect(JSON.parse(options.body).summary).toBe("[박환희] 홍길동 3회차");
  });

  it("falls back to '미배정' in the title when no instructor is assigned", async () => {
    vi.mocked(googleFetch).mockResolvedValue({ id: "new-event-id" });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: {
          studentName: "홍길동",
          sessionNumber: 1,
          sessionDate: "2026-09-10",
          startTime: "19:00",
          endTime: "20:00",
        },
      },
      res
    );
    const [, options] = vi.mocked(googleFetch).mock.calls[0];
    expect(JSON.parse(options.body).summary).toBe("[미배정] 홍길동 1회차");
  });

  it("updates the existing event via PATCH when calendarEventId is provided", async () => {
    vi.mocked(googleFetch).mockResolvedValue({ id: "existing-event-id" });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: {
          calendarEventId: "existing-event-id",
          studentName: "홍길동",
          instructor: "박환희",
          sessionNumber: 3,
          sessionDate: "2026-09-10",
          startTime: "19:00",
          endTime: "20:00",
        },
      },
      res
    );
    expect(googleFetch).toHaveBeenCalledWith(
      expect.stringContaining("/events/existing-event-id"),
      expect.objectContaining({ method: "PATCH" })
    );
    expect(res.body).toEqual({ eventId: "existing-event-id" });
  });

  it("falls back to creating a new event when a PATCH target returns 404", async () => {
    const notFound = Object.assign(new Error("gone"), { status: 404 });
    vi.mocked(googleFetch).mockRejectedValueOnce(notFound).mockResolvedValueOnce({ id: "recreated-id" });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: {
          calendarEventId: "stale-id",
          studentName: "홍길동",
          sessionNumber: 1,
          sessionDate: "2026-09-10",
          startTime: "19:00",
          endTime: "20:00",
        },
      },
      res
    );
    expect(googleFetch).toHaveBeenCalledTimes(2);
    expect(googleFetch).toHaveBeenNthCalledWith(2, expect.stringContaining("/events"), expect.objectContaining({ method: "POST" }));
    expect(res.body).toEqual({ eventId: "recreated-id" });
  });

  it("responds 400 when DELETE is called without a calendarEventId", async () => {
    const res = makeRes();
    await handler({ method: "DELETE", headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(400);
  });

  it("deletes the event and treats a 404/410 response as already-gone success", async () => {
    const gone = Object.assign(new Error("gone"), { status: 410 });
    vi.mocked(googleFetch).mockRejectedValue(gone);
    const res = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { calendarEventId: "some-id" } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ deleted: true });
  });

  it("responds 502 when the Calendar API call fails for a reason other than not-found", async () => {
    vi.mocked(googleFetch).mockRejectedValue(Object.assign(new Error("boom"), { status: 500 }));
    const res = makeRes();
    await handler({ method: "DELETE", headers: {}, body: { calendarEventId: "some-id" } }, res);
    expect(res.statusCode).toBe(502);
  });

  it("responds 405 for unsupported methods", async () => {
    const res = makeRes();
    await handler({ method: "GET", headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(405);
  });

  describe("instructor calendar mapping", () => {
    const SHARED = "shared-calendar@group.calendar.google.com";
    const KIM_CALENDAR = "k9j6h82@gmail.com";
    const baseBody = {
      studentName: "홍길동",
      instructor: "김정화",
      sessionNumber: 3,
      sessionDate: "2026-12-29",
      startTime: "19:00",
      endTime: "20:00",
    };

    function setCalendarMap(map) {
      process.env.INSTRUCTOR_CALENDAR_MAP = JSON.stringify(map);
    }

    it("writes an instructor-mapped event directly to that instructor's own calendar without inviting them", async () => {
      setCalendarMap({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "kim-event-id" });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: baseBody }, res);

      const [url, options] = vi.mocked(googleFetch).mock.calls[0];
      expect(url).toContain(`/calendars/${encodeURIComponent(KIM_CALENDAR)}/events`);
      expect(url).not.toContain("sendUpdates");
      expect(options.method).toBe("POST");
      const body = JSON.parse(options.body);
      expect(body.summary).toBe("[김정화] 홍길동 3회차");
      expect(body.attendees).toBeUndefined();
      expect(res.body).toEqual({ eventId: "kim-event-id" });
    });

    it("does not invite a mapped instructor even when an attendee email is also configured (own calendar)", async () => {
      setCalendarMap({ 김정화: KIM_CALENDAR });
      process.env.INSTRUCTOR_ATTENDEE_MAP = JSON.stringify({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "kim-event-id" });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: baseBody }, res);

      const [url, options] = vi.mocked(googleFetch).mock.calls[0];
      expect(url).toContain(encodeURIComponent(KIM_CALENDAR));
      expect(url).not.toContain("sendUpdates");
      expect(JSON.parse(options.body).attendees).toBeUndefined();
    });

    it("falls back to GOOGLE_CALENDAR_ID for an instructor who has no mapped calendar", async () => {
      setCalendarMap({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "shared-event-id" });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: { ...baseBody, instructor: "박환희" } }, res);

      const [url, options] = vi.mocked(googleFetch).mock.calls[0];
      expect(url).toContain(`/calendars/${encodeURIComponent(SHARED)}/events`);
      expect(url).not.toContain("sendUpdates");
      expect(JSON.parse(options.body).attendees).toBeUndefined();
    });

    it("invites the instructor and asks Google to send updates when the event lands on the shared calendar", async () => {
      process.env.INSTRUCTOR_ATTENDEE_MAP = JSON.stringify({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "shared-event-id" });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: baseBody }, res);

      const [url, options] = vi.mocked(googleFetch).mock.calls[0];
      expect(url).toContain(`/calendars/${encodeURIComponent(SHARED)}/events`);
      expect(url).toContain("sendUpdates=all");
      const body = JSON.parse(options.body);
      expect(body.attendees).toEqual([{ email: KIM_CALENDAR }]);
      expect(res.body).toEqual({ eventId: "shared-event-id" });
    });

    it("uses INSTRUCTOR_CALENDAR_MAP as the attendee email map when INSTRUCTOR_ATTENDEE_MAP is not set", async () => {
      // 공유 캘린더 ID 가 곧 강사 개인 캘린더인 구성(매핑 값 = GOOGLE_CALENDAR_ID)일 때의 fallback.
      process.env.GOOGLE_CALENDAR_ID = KIM_CALENDAR;
      setCalendarMap({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "shared-event-id" });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: baseBody }, res);

      const [url, options] = vi.mocked(googleFetch).mock.calls[0];
      expect(url).toContain("sendUpdates=all");
      expect(JSON.parse(options.body).attendees).toEqual([{ email: KIM_CALENDAR }]);
    });

    it("keeps attendees and sendUpdates=all on PATCH updates to the shared calendar", async () => {
      process.env.INSTRUCTOR_ATTENDEE_MAP = JSON.stringify({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "existing-event-id" });
      const res = makeRes();
      await handler(
        { method: "POST", headers: {}, body: { ...baseBody, calendarEventId: "existing-event-id" } },
        res
      );

      const [url, options] = vi.mocked(googleFetch).mock.calls[0];
      expect(url).toContain(`/calendars/${encodeURIComponent(SHARED)}/events/existing-event-id`);
      expect(url).toContain("sendUpdates=all");
      expect(options.method).toBe("PATCH");
      expect(JSON.parse(options.body).attendees).toEqual([{ email: KIM_CALENDAR }]);
    });

    it("works with only INSTRUCTOR_CALENDAR_MAP and no GOOGLE_CALENDAR_ID", async () => {
      delete process.env.GOOGLE_CALENDAR_ID;
      setCalendarMap({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue({ id: "kim-event-id" });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: baseBody }, res);
      expect(res.statusCode).toBe(200);
      expect(vi.mocked(googleFetch).mock.calls[0][0]).toContain(encodeURIComponent(KIM_CALENDAR));
    });

    it("skips with a reason when the instructor has no calendar and no shared calendar is configured", async () => {
      delete process.env.GOOGLE_CALENDAR_ID;
      setCalendarMap({ 김정화: KIM_CALENDAR });
      const res = makeRes();
      await handler({ method: "POST", headers: {}, body: { ...baseBody, instructor: "박환희" } }, res);
      expect(res.statusCode).toBe(200);
      expect(res.body.skipped).toBe(true);
      expect(googleFetch).not.toHaveBeenCalled();
    });

    it("ignores malformed INSTRUCTOR_CALENDAR_MAP JSON and falls back to GOOGLE_CALENDAR_ID", async () => {
      process.env.INSTRUCTOR_CALENDAR_MAP = "{not json";
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        vi.mocked(googleFetch).mockResolvedValue({ id: "shared-event-id" });
        const res = makeRes();
        await handler({ method: "POST", headers: {}, body: baseBody }, res);
        expect(res.statusCode).toBe(200);
        expect(vi.mocked(googleFetch).mock.calls[0][0]).toContain(`/calendars/${encodeURIComponent(SHARED)}/events`);
        expect(warn).toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    });

    it("deletes from the instructor's mapped calendar first when DELETE includes the instructor", async () => {
      setCalendarMap({ 김정화: KIM_CALENDAR });
      vi.mocked(googleFetch).mockResolvedValue(null);
      const res = makeRes();
      await handler(
        { method: "DELETE", headers: {}, body: { calendarEventId: "evt-kim", instructor: "김정화" } },
        res
      );
      expect(res.statusCode).toBe(200);
      expect(vi.mocked(googleFetch)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(googleFetch).mock.calls[0][0]).toContain(`/calendars/${encodeURIComponent(KIM_CALENDAR)}/events/evt-kim`);
    });

    it("falls through to other configured calendars when DELETE gets 404 from the first calendar", async () => {
      setCalendarMap({ 김정화: KIM_CALENDAR });
      const notFound = Object.assign(new Error("not found"), { status: 404 });
      vi.mocked(googleFetch).mockRejectedValueOnce(notFound).mockResolvedValueOnce(null);
      const res = makeRes();
      await handler(
        { method: "DELETE", headers: {}, body: { calendarEventId: "evt-shared", instructor: "김정화" } },
        res
      );
      expect(res.statusCode).toBe(200);
      expect(vi.mocked(googleFetch)).toHaveBeenCalledTimes(2);
      expect(vi.mocked(googleFetch).mock.calls[0][0]).toContain(encodeURIComponent(KIM_CALENDAR));
      expect(vi.mocked(googleFetch).mock.calls[1][0]).toContain(encodeURIComponent(SHARED));
    });
  });
});
