// CSV: hàm thuần, không chạm DB (module db chỉ kết nối khi có truy vấn).
import { describe, expect, it } from "vitest";
import { buildWeekReport } from "../domain/metrics";
import type { ChannelView, ReportPostRow } from "../domain/types";
import { fromVn } from "../domain/week";
import { csvCell, weekReportCsv } from "./reports";

const channel: ChannelView = {
  id: "fb",
  name: "Facebook, fanpage",
  kind: "facebook",
  language: "vi",
  product: "singapore",
  url: null,
  targetMin: 3,
  targetMax: 4,
  targetPeriod: "week",
  active: true,
  note: null,
};

const lan = { id: "m1", name: "Lan", email: "lan@x.vn", role: "editor" as const, active: true };

const basePost: ReportPostRow = {
  id: "p1",
  title: "Chi phí mở công ty Singapore",
  channelId: "fb",
  channelName: channel.name,
  assigneeName: "Lan",
  status: "published",
  dueState: "on_time",
  scheduledAt: fromVn("2027-01-04", "09:00").toISOString(),
  publishedAt: fromVn("2027-01-04", "10:15").toISOString(),
  publishedUrl: "https://facebook.com/p/1?a=1,2",
  publishedByName: "@Sếp",
  carriedOver: false,
};

describe("csvCell", () => {
  it("ngoặc kép, dấu phẩy, xuống dòng", () => {
    expect(csvCell("abc")).toBe("abc");
    expect(csvCell('nói "xin chào"')).toBe('"nói ""xin chào"""');
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("dòng 1\ndòng 2")).toBe('"dòng 1\ndòng 2"');
    expect(csvCell("a\r\nb")).toBe('"a\r\nb"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
  it("chặn chèn công thức", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell("=1,2")).toBe("\"'=1,2\"");
    expect(csvCell("a=b")).toBe("a=b");
  });
  it("số giữ nguyên", () => {
    expect(csvCell(0)).toBe("0");
    expect(csvCell(12)).toBe("12");
    expect(csvCell(-1)).toBe("-1");
    expect(csvCell(Number.NaN)).toBe("");
  });
});

describe("weekReportCsv", () => {
  const report = buildWeekReport({
    weekStart: "2027-01-04",
    now: fromVn("2027-01-08", "12:00"),
    channels: [channel],
    members: [lan],
    posts: [
      {
        id: "p1",
        channelId: "fb",
        assigneeId: "m1",
        pillar: "guide",
        status: "published",
        scheduledAt: new Date(basePost.scheduledAt),
        publishedAt: new Date(basePost.publishedAt!),
      },
    ],
  });
  const evil: ReportPostRow = { ...basePost, id: "p2", title: "=cmd|' /C calc'!A0", assigneeName: null, publishedUrl: null, publishedAt: null, publishedByName: null, status: "approved", dueState: "overdue" };
  const carried: ReportPostRow = { ...basePost, id: "p3", scheduledAt: fromVn("2026-12-30", "09:00").toISOString(), dueState: "late", carriedOver: true };
  const csv = weekReportCsv(report, [carried, basePost, evil]);

  it("UTF-8 BOM, CRLF, tiếng Việt giữ nguyên", () => {
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.replace(/\r\n/g, "").includes("\n")).toBe(false); // không có LF lẻ
    expect(Buffer.from(csv, "utf8").subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(csv).toContain("Chi phí mở công ty Singapore");
  });

  it("dòng kênh, dòng bài, chặn công thức", () => {
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toContain('"Facebook, fanpage",1,1,1,0,0,0,0,1,1/3-4,Theo tuần');
    expect(lines.some((l) => l.startsWith("2027-01-04,09:00,\"Facebook, fanpage\",Chi phí mở công ty Singapore,"))).toBe(true);
    expect(lines).toContain(
      '2027-01-04,09:00,"Facebook, fanpage",Chi phí mở công ty Singapore,Đã đăng,Đăng đúng hạn,Lan,2027-01-04 10:15,"https://facebook.com/p/1?a=1,2",\'@Sếp,',
    );
    expect(lines.some((l) => l.startsWith("2026-12-30,09:00,") && l.endsWith(",Bài hẹn tuần khác"))).toBe(true);
    expect(lines.some((l) => l.includes(",Chưa giao,"))).toBe(true);
    expect(csv).toContain("'=cmd|' /C calc'!A0");
    expect(csv).not.toMatch(/(^|,)=cmd/m);
    expect(lines).toContain("Tỷ lệ đúng hạn,100%");
  });
});
