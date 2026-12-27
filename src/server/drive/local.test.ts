import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { localDriveSource } from "./local";
import type { DriveSource } from "./source";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "vcc-local-"));
  await mkdir(path.join(dir, "root/2027/_nháp"), { recursive: true });
  await writeFile(path.join(dir, "root/2027/Ảnh.png"), "0123456789");
  await writeFile(path.join(dir, "root/2027/_nháp/x.png"), "x");
  await writeFile(path.join(dir, "root/.ẩn"), "x");
  await writeFile(path.join(dir, "bimat.txt"), "x");
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const text = async (c: Awaited<ReturnType<DriveSource["open"]>>) => new Response(c && c !== "restricted" ? c.body : null).text();

it("liệt kê, đọc từng đoạn, không ra ngoài thư mục gốc", async () => {
  const source = localDriveSource(path.join(dir, "root"));
  const files = await source.list();
  expect(files.map((f) => [f.folderPath, f.name, f.mimeType, f.sizeBytes])).toEqual([["2027", "Ảnh.png", "image/png", 10]]);
  const { id } = files[0];
  expect(await text(await source.open(id, null))).toBe("0123456789");
  const middle = await source.open(id, "bytes=2-4");
  expect(middle).toMatchObject({ status: 206, contentRange: "bytes 2-4/10", contentLength: "3" });
  expect(await text(middle)).toBe("234");
  expect(await text(await source.open(id, "bytes=-3"))).toBe("789");
  expect(await source.open(id, "bytes=50-")).toMatchObject({ status: 416, contentRange: "bytes */10" });
  const outside = `local-${Buffer.from("../bimat.txt").toString("base64url")}`;
  expect(await source.open(outside, null)).toBeNull();
  await expect(localDriveSource(path.join(dir, "khong-co")).list()).rejects.toThrow();
});
