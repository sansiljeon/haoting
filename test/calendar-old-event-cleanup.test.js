// 담당 강사의 캘린더가 바뀌어 회차 일정이 새로 만들어질 때, 옛 캘린더의 일정이
// 중복으로 남지 않고 지워지는지 실제 입력 흐름으로 검증합니다.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, "..", "public");
const html = readFileSync(join(publicDir, "index.html"), "utf-8").replace(
  /<script[^>]*src=[^>]*><\/script>/g,
  ""
);
const appJs = readFileSync(join(publicDir, "app.js"), "utf-8");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dom;

// events: 가짜 구글 캘린더. personal 에 없는 id 를 수정하면 서버처럼 personal 에 새로 만듭니다.
async function bootApp({ eventId = "old", personal = [], deleteFails = false, writeBackFails = false, postDelay = 0 } = {}) {
  dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  const log = [];
  const events = new Set([eventId, ...personal].filter(Boolean));
  const personalIds = new Set(personal);
  let created = 0;
  let studentsCb = null;
  let current = [
    {
      id: "stu1",
      name: "홍길동",
      isActive: true,
      registeredSessions: 4,
      assignedInstructor: "김정화",
      sessionRecords: [
        { sessionNumber: 1, sessionDate: "2026-12-01", startTime: "10:00", endTime: "11:00", calendarEventId: eventId },
      ],
    },
  ];

  w.fetch = vi.fn(async (url, opt = {}) => {
    const u = String(url);
    if (u.includes("/api/calendar/sync-session")) {
      const body = JSON.parse(opt.body);
      log.push({ type: opt.method, id: body.calendarEventId, instructor: body.instructor });
      if (opt.method === "DELETE") {
        if (deleteFails) return { ok: false, status: 502, json: async () => ({}) };
        events.delete(body.calendarEventId);
        return { ok: true, json: async () => ({ deleted: true }) };
      }
      await sleep(postDelay);
      if (personalIds.has(body.calendarEventId)) return { ok: true, json: async () => ({ eventId: body.calendarEventId }) };
      created += 1;
      const id = `new${created}`;
      personalIds.add(id);
      events.add(id);
      return { ok: true, json: async () => ({ eventId: id }) };
    }
    if (u.includes("/api/calendar/list-changes")) {
      return { ok: true, json: async () => ({ events: [], syncedAt: "2026-12-28T09:00:00.000Z" }) };
    }
    return { ok: true, json: async () => ({ records: [] }) };
  });
  const later = (cb, value) => {
    setTimeout(() => cb(value), 0);
    return () => {};
  };
  w.HaotingDB = {
    isReady: () => true,
    configError: () => null,
    getIdToken: async () => "token",
    subscribeAuthState: (cb) => later(cb, { uid: "u1", email: "a@b.c" }),
    subscribeStudents(cb) {
      studentsCb = cb;
      return later(cb, current);
    },
    subscribeStudentTabs: (cb) => later(cb, []),
    subscribeCounselingRecords: (cb) => later(cb, []),
    seedIfEmpty: async () => {},
    updateStudent: async (id, patch) => {
      const savedId = patch.sessionRecords?.[0]?.calendarEventId || "";
      if (writeBackFails && savedId.startsWith("new")) throw new Error("write failed");
      log.push({ type: "SAVE", id: savedId });
      current = current.map((s) => (s.id === id ? Object.assign({}, s, patch) : s));
      setTimeout(() => studentsCb(current), 0);
    },
  };
  w.eval(appJs);
  const d = w.document;
  await vi.waitFor(() => expect(d.querySelector('.action-sessions[data-id="stu1"]')).not.toBeNull());
  d.querySelector('.action-sessions[data-id="stu1"]').click();
  await sleep(20);
  d.querySelector('.session-tab-button[data-session-number="1"]').click();
  await sleep(20);
  const setField = (cls, value) => {
    const el = d.querySelector(`${cls}[data-session-number="1"]`);
    el.value = value;
    el.dispatchEvent(new w.Event("change", { bubbles: true }));
  };
  return { d, log, events, setField, record: () => current[0].sessionRecords[0] };
}

const deletes = (log) => log.filter((x) => x.type === "DELETE");

afterEach(async () => {
  await sleep(80);
  if (dom) dom.window.close();
  dom = null;
  vi.restoreAllMocks();
});

describe("강사 캘린더 이전 시 옛 일정 정리", () => {
  it("새 일정 id 를 저장한 뒤에 옛 일정을 지운다", async () => {
    const { log, events, setField, record } = await bootApp();
    setField(".session-start-time", "09:00");
    await vi.waitFor(() => expect(deletes(log)).toHaveLength(1));
    expect(deletes(log)[0]).toEqual({ type: "DELETE", id: "old", instructor: "김정화" });
    const savedAt = log.findIndex((x) => x.type === "SAVE" && x.id === "new1");
    expect(savedAt).toBeGreaterThan(-1);
    expect(savedAt).toBeLessThan(log.findIndex((x) => x.type === "DELETE"));
    expect([...events]).toEqual(["new1"]);
    expect(record()).toMatchObject({ startTime: "09:00", calendarEventId: "new1" });
  });

  it("같은 캘린더의 일정을 수정한 것뿐이면 아무것도 지우지 않는다", async () => {
    const { log, events, setField } = await bootApp({ personal: ["old"] });
    setField(".session-start-time", "09:00");
    await vi.waitFor(() => expect(log.some((x) => x.type === "POST")).toBe(true));
    await sleep(50);
    expect(deletes(log)).toHaveLength(0);
    expect([...events]).toEqual(["old"]);
  });

  it("처음 만드는 일정이면 지울 것이 없다", async () => {
    const { log, setField, record } = await bootApp({ eventId: "" });
    setField(".session-start-time", "09:00");
    await vi.waitFor(() => expect(record().calendarEventId).toBe("new1"));
    await sleep(50);
    expect(deletes(log)).toHaveLength(0);
  });

  it("시작·종료 시간을 연달아 고쳐도 일정이 하나만 남는다", async () => {
    const { log, events, setField, record } = await bootApp({ postDelay: 60 });
    setField(".session-start-time", "09:00");
    await sleep(20);
    setField(".session-end-time", "10:00");
    await vi.waitFor(() => expect(log.filter((x) => x.type === "POST")).toHaveLength(2));
    await sleep(120);
    expect([...events]).toEqual(["new1"]);
    expect(record()).toMatchObject({ startTime: "09:00", endTime: "10:00", calendarEventId: "new1" });
  });

  it("교체 도중 시간을 비우면 새 일정과 옛 일정이 모두 지워진다", async () => {
    const { events, log, setField } = await bootApp({ postDelay: 60 });
    setField(".session-start-time", "09:00");
    await sleep(20);
    setField(".session-start-time", "");
    await vi.waitFor(() => expect(deletes(log).length).toBeGreaterThanOrEqual(2));
    await sleep(50);
    expect([...events]).toEqual([]);
  });

  it("새 id 저장에 실패하면 옛 일정을 지우지 않는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { log, setField } = await bootApp({ writeBackFails: true });
    setField(".session-start-time", "09:00");
    await vi.waitFor(() => expect(log.some((x) => x.type === "POST")).toBe(true));
    await sleep(80);
    expect(deletes(log)).toHaveLength(0);
  });

  it("옛 일정 삭제에 실패하면 안내하고, 새 일정 연결은 유지한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { d, setField, record } = await bootApp({ deleteFails: true });
    setField(".session-start-time", "09:00");
    await vi.waitFor(() =>
      expect(d.getElementById("toast").textContent).toContain("이전 캘린더 일정을 지우지 못했습니다")
    );
    expect(record().calendarEventId).toBe("new1");
  });
});
