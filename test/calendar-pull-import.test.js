// 캘린더 → 사이트 역방향 동기화(pullCalendarChanges)에서 "학생명 N회차" 제목도
// instructorHint / 학생 DB의 assignedInstructor 로 강사를 맞춰 반영되는지 검증합니다.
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

async function waitFor(assertion, timeoutMs = 1500) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeoutMs) {
    try {
      return assertion();
    } catch (err) {
      lastError = err;
    }
    await sleep(25);
  }
  throw lastError;
}

let dom;

function defaultStudents() {
  return [
    {
      id: "stu1",
      name: "홍길동",
      isActive: true,
      registeredSessions: 8,
      assignedInstructor: "박환희",
      sessionRecords: [{ sessionNumber: 1, sessionDate: "2026-12-01", startTime: "10:00", endTime: "11:00" }],
    },
    {
      id: "stu2",
      name: "김민서",
      isActive: true,
      registeredSessions: 8,
      assignedInstructor: "김정화",
      sessionRecords: [],
    },
    {
      id: "stu3",
      name: "김민서",
      isActive: true,
      registeredSessions: 8,
      assignedInstructor: "박환희",
      sessionRecords: [],
    },
  ];
}

async function bootApp({ students = defaultStudents(), calendarEvents = [] } = {}) {
  dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  const updates = [];
  let current = students;
  let studentsCb = null;
  let calendarResponse = { events: calendarEvents, syncedAt: "2026-12-28T09:00:00.000Z" };

  w.fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.includes("/api/calendar/list-changes")) return { ok: true, json: async () => calendarResponse };
    if (u.includes("/api/homework-records")) return { ok: true, json: async () => ({ records: [] }) };
    if (u.includes("/api/study-records")) return { ok: true, json: async () => ({ records: [] }) };
    return { ok: true, json: async () => ({ skipped: true }) };
  });
  w.HaotingDB = {
    isReady: () => true,
    configError: () => null,
    getIdToken: async () => "token",
    subscribeAuthState(cb) {
      setTimeout(() => cb({ uid: "u1", email: "a@b.c" }), 0);
      return () => {};
    },
    subscribeStudents(cb) {
      studentsCb = cb;
      setTimeout(() => cb(current), 0);
      return () => {};
    },
    subscribeStudentTabs(cb) {
      setTimeout(() => cb([]), 0);
      return () => {};
    },
    subscribeCounselingRecords(cb) {
      setTimeout(() => cb([]), 0);
      return () => {};
    },
    seedIfEmpty: async () => {},
    updateStudent: async (id, patch) => {
      updates.push({ id, patch });
      current = current.map((s) => (s.id === id ? Object.assign({}, s, patch) : s));
      setTimeout(() => studentsCb && studentsCb(current), 0);
    },
  };
  w.eval(appJs);
  return { w, d: w.document, updates };
}

afterEach(async () => {
  // 테스트가 끝난 뒤에 도착하는 가짜 DB 콜백(setTimeout 0)이 닫힌 window 를 건드리지 않게 잠깐 흘려보냅니다.
  await sleep(80);
  if (dom) dom.window.close();
  dom = null;
});

function recordFor(updates, studentId, sessionNumber) {
  const patches = updates.filter((u) => u.id === studentId);
  for (let i = patches.length - 1; i >= 0; i -= 1) {
    const found = (patches[i].patch.sessionRecords || []).find((r) => r.sessionNumber === sessionNumber);
    if (found) return found;
  }
  return null;
}

describe("구글 캘린더 → 사이트 회차 가져오기 (강사 추정)", () => {
  it('"학생명 N회차" 제목도 instructorHint 또는 학생 DB 담당 강사로 매칭해 반영한다', async () => {
    const events = [
      {
        id: "evt-loose-db",
        status: "confirmed",
        summary: "홍길동 3회차",
        start: { dateTime: "2026-12-29T10:00:00+09:00" },
        end: { dateTime: "2026-12-29T11:00:00+09:00" },
        calendarId: "shared",
        creatorEmail: "",
        instructorHint: "",
      },
      {
        id: "evt-loose-hint",
        status: "confirmed",
        summary: "김민서 2회차",
        start: { dateTime: "2026-12-29T12:00:00+09:00" },
        end: { dateTime: "2026-12-29T13:00:00+09:00" },
        calendarId: "kim@example.com",
        creatorEmail: "kim@example.com",
        instructorHint: "김정화",
      },
      {
        id: "evt-strict",
        status: "confirmed",
        summary: "[박환희] 홍길동 4회차",
        start: { dateTime: "2026-12-30T10:00:00+09:00" },
        end: { dateTime: "2026-12-30T11:00:00+09:00" },
        calendarId: "shared",
        creatorEmail: "",
        instructorHint: "",
      },
    ];
    const { w, d, updates } = await bootApp({ calendarEvents: events });

    await waitFor(() => {
      expect(recordFor(updates, "stu1", 3)).not.toBeNull();
      expect(recordFor(updates, "stu2", 2)).not.toBeNull();
      expect(recordFor(updates, "stu1", 4)).not.toBeNull();
    });

    // 1) 강사 힌트 없음 → 학생 DB의 assignedInstructor(박환희)로 매칭된 유일한 홍길동
    expect(recordFor(updates, "stu1", 3)).toMatchObject({
      sessionNumber: 3,
      sessionDate: "2026-12-29",
      startTime: "10:00",
      endTime: "11:00",
      calendarEventId: "evt-loose-db",
    });
    // 2) 동명이인 김민서 2명 → instructorHint(김정화)가 일치하는 stu2로 좁혀 반영
    expect(updates.some((u) => u.id === "stu3")).toBe(false);
    expect(recordFor(updates, "stu2", 2)).toMatchObject({
      sessionDate: "2026-12-29",
      startTime: "12:00",
      endTime: "13:00",
      calendarEventId: "evt-loose-hint",
    });
    // 3) 기존 "[강사] 학생명 N회차" 엄격 형식도 그대로 동작
    expect(recordFor(updates, "stu1", 4)).toMatchObject({
      sessionDate: "2026-12-30",
      startTime: "10:00",
      calendarEventId: "evt-strict",
    });

    // 실패 목록은 없고 마지막 동기화 시각을 저장한다
    expect(d.body.textContent).not.toContain("반영하지 못했습니다");
    expect(w.localStorage.getItem("haoting_calendar_last_sync_v1")).toBe("2026-12-28T09:00:00.000Z");
  });

  it("형식이 맞지 않거나 학생을 특정할 수 없는 일정은 반영하지 않고 실패 목록에 남긴다", async () => {
    const events = [
      {
        id: "evt-unknown",
        status: "confirmed",
        summary: "없는학생 1회차",
        start: { dateTime: "2026-12-29T10:00:00+09:00" },
        end: { dateTime: "2026-12-29T11:00:00+09:00" },
        instructorHint: "",
      },
      {
        id: "evt-bad-format",
        status: "confirmed",
        summary: "그냥 제목",
        start: { dateTime: "2026-12-29T10:00:00+09:00" },
        end: { dateTime: "2026-12-29T11:00:00+09:00" },
        instructorHint: "",
      },
      {
        id: "evt-zero-session",
        status: "confirmed",
        summary: "홍길동 0회차",
        start: { dateTime: "2026-12-29T10:00:00+09:00" },
        end: { dateTime: "2026-12-29T11:00:00+09:00" },
        instructorHint: "",
      },
      {
        id: "evt-ambiguous",
        status: "confirmed",
        summary: "김민서 5회차",
        start: { dateTime: "2026-12-29T10:00:00+09:00" },
        end: { dateTime: "2026-12-29T11:00:00+09:00" },
        instructorHint: "",
      },
    ];
    const { d, updates } = await bootApp({ calendarEvents: events });

    await waitFor(() => {
      expect(d.body.textContent).toContain("캘린더 일정 4건을 사이트에 반영하지 못했습니다");
    });
    expect(updates).toHaveLength(0);

    d.getElementById("btn-toggle-calendar-sync-failures").click();
    const text = d.body.textContent;
    expect(text).toContain("없는학생");
    expect(text).toContain("'없는학생' 학생을 찾을 수 없습니다.");
    expect(text).toContain("그냥 제목");
    expect(text).toContain("제목 형식이 올바르지 않습니다");
    expect(text).toContain("홍길동 0회차");
    expect(text).toContain("'김민서'과(와) 이름이 같은 학생이 2명 있어 특정할 수 없습니다.");
  });

  it('강사 힌트로도 동명이인을 가릴 수 없으면 "[강사] 학생명 N회차" 처럼 추측하지 않고 실패로 남긴다', async () => {
    const events = [
      {
        id: "evt-ambiguous-hint",
        status: "confirmed",
        summary: "김민서 6회차",
        start: { dateTime: "2026-12-29T10:00:00+09:00" },
        end: { dateTime: "2026-12-29T11:00:00+09:00" },
        instructorHint: "왕선생",
      },
    ];
    const { d, updates } = await bootApp({ calendarEvents: events });
    await waitFor(() => {
      expect(d.body.textContent).toContain("캘린더 일정 1건을 사이트에 반영하지 못했습니다");
    });
    expect(updates).toHaveLength(0);
  });
});
