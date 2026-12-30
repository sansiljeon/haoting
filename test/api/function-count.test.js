// Vercel 무료(Hobby) 요금제는 배포 하나에 서버 함수를 12개까지만 허용합니다. api/ 아래의
// 파일은 "_" 로 시작하는 경로만 빼고 모두 함수로 세므로, 공용 코드는 api/_lib 에 둡니다.
import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const apiDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "api");

function functionFiles(dir, prefix = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (/^[._]/.test(entry.name)) return [];
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) return functionFiles(join(dir, entry.name), `${path}/`);
    return entry.name.endsWith(".js") ? [path] : [];
  });
}

describe("Vercel 서버 함수 개수", () => {
  it("실제 API 경로만 함수로 배포된다", () => {
    expect(functionFiles(apiDir).sort()).toEqual([
      "calendar/list-changes.js",
      "calendar/sync-session.js",
      "homework-records/[id].js",
      "homework-records/index.js",
      "study-records/[id].js",
      "study-records/index.js",
    ]);
  });

  it("무료 요금제 한도(12개)를 넘지 않는다", () => {
    expect(functionFiles(apiDir).length).toBeLessThanOrEqual(12);
  });
});
