import { describe, expect, it } from "vitest";
import {
  addDays,
  endOfVnDay,
  isSupportedInstant,
  fromVn,
  isHhmm,
  isWeekStart,
  isYmd,
  monthRange,
  normalizeWeek,
  quarterRange,
  vnDate,
  vnTime,
  weekRange,
  weekStartOf,
} from "./week";

const iso = (d: Date) => d.toISOString();

describe("week (giờ VN, không phụ thuộc múi giờ máy)", () => {
  it("ghi lại múi giờ của tiến trình để chạy lại với TZ=UTC", () => {
    // Chạy bộ này cả với TZ mặc định và TZ=UTC; kết quả phải giống nhau.
    expect(typeof Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("string");
  });

  it("Chủ nhật 23:59 VN vẫn thuộc tuần cũ, thứ Hai 00:00 VN sang tuần mới", () => {
    const sun2359 = new Date("2027-01-10T16:59:00Z"); // CN 10/01/2027 23:59 VN
    const mon0000 = new Date("2027-01-10T17:00:00Z"); // T2 11/01/2027 00:00 VN
    expect(vnDate(sun2359)).toBe("2027-01-10");
    expect(vnTime(sun2359)).toBe("23:59");
    expect(weekStartOf(sun2359)).toBe("2027-01-04");
    expect(vnDate(mon0000)).toBe("2027-01-11");
    expect(vnTime(mon0000)).toBe("00:00");
    expect(weekStartOf(mon0000)).toBe("2027-01-11");
    expect(weekStartOf(new Date(mon0000.getTime() - 1))).toBe("2027-01-04");
  });

  it("tuần qua năm mới: 2026-12-28 đến 2027-01-03", () => {
    expect(weekStartOf(fromVn("2027-01-01", "12:00"))).toBe("2026-12-28");
    expect(weekStartOf(fromVn("2027-01-03", "23:59"))).toBe("2026-12-28");
    expect(weekStartOf(fromVn("2026-12-28", "00:00"))).toBe("2026-12-28");
    expect(weekStartOf(fromVn("2027-01-04", "00:00"))).toBe("2027-01-04");
    const r = weekRange("2026-12-28");
    expect(iso(r.from)).toBe("2026-12-27T17:00:00.000Z");
    expect(iso(r.to)).toBe("2027-01-03T17:00:00.000Z");
    // ngày giữa tuần cũng cho cùng tuần
    expect(weekRange("2027-01-01")).toEqual(r);
    expect(isWeekStart("2026-12-28")).toBe(true);
  });

  it("UTC đã sang ngày mới nhưng VN chưa, và ngược lại", () => {
    // 2026-12-27T17:00Z là 00:00 thứ Hai 28/12 ở VN (UTC vẫn là Chủ nhật 27)
    expect(vnDate(new Date("2026-12-27T17:00:00Z"))).toBe("2026-12-28");
    // 2026-12-28T16:59Z là 23:59 thứ Hai ở VN
    expect(vnDate(new Date("2026-12-28T16:59:00Z"))).toBe("2026-12-28");
  });

  it("fromVn / vnDate / vnTime đi vòng", () => {
    for (const [d, t] of [
      ["2027-01-01", "00:00"],
      ["2027-02-28", "23:59"],
      ["2028-02-29", "07:00"],
      ["2026-12-31", "16:59"],
      ["2026-12-31", "17:00"],
    ] as const) {
      const x = fromVn(d, t);
      expect(vnDate(x)).toBe(d);
      expect(vnTime(x)).toBe(t);
    }
    expect(iso(fromVn("2027-01-04", "09:30"))).toBe("2027-01-04T02:30:00.000Z");
    expect(iso(fromVn("2027-01-04"))).toBe("2027-01-03T17:00:00.000Z");
  });

  it("addDays qua tháng, năm, năm nhuận, số âm", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2026-12-28", 6)).toBe("2027-01-03");
    expect(addDays("2026-12-28", 0)).toBe("2026-12-28");
  });

  it("kiểm tra định dạng", () => {
    expect(isYmd("2027-02-29")).toBe(false);
    expect(isYmd("2028-02-29")).toBe(true);
    expect(isYmd("2027-1-1")).toBe(false);
    expect(isYmd(undefined)).toBe(false);
    expect(isWeekStart("2026-12-29")).toBe(false);
    expect(isWeekStart("2026-13-01")).toBe(false);
    expect(isWeekStart("abc")).toBe(false);
    expect(isHhmm("23:59")).toBe(true);
    expect(isHhmm("24:00")).toBe(false);
    expect(isHhmm("9:00")).toBe(false);
    expect(() => fromVn("2027-02-30")).toThrow();
    expect(() => fromVn("2027-02-01", "25:00")).toThrow();
  });

  it("tháng và quý theo giờ VN", () => {
    const m = monthRange("2026-12-28");
    expect(iso(m.from)).toBe("2026-11-30T17:00:00.000Z");
    expect(iso(m.to)).toBe("2026-12-31T17:00:00.000Z");
    const q = quarterRange("2027-03-29");
    expect(iso(q.from)).toBe("2026-12-31T17:00:00.000Z");
    expect(iso(q.to)).toBe("2027-03-31T17:00:00.000Z");
    const q4 = quarterRange("2027-11-15");
    expect(iso(q4.to)).toBe("2027-12-31T17:00:00.000Z");
  });

  it("hết ngày hẹn và chuẩn hoá tham số tuần", () => {
    expect(iso(endOfVnDay(new Date("2027-01-04T16:59:59Z")))).toBe("2027-01-04T17:00:00.000Z");
    expect(iso(endOfVnDay(new Date("2027-01-04T17:00:00Z")))).toBe("2027-01-05T17:00:00.000Z");
    const now = new Date("2027-01-03T17:00:00Z"); // T2 04/01/2027 00:00 VN
    expect(normalizeWeek(undefined, now)).toBe("2027-01-04");
    expect(normalizeWeek("rác", now)).toBe("2027-01-04");
    expect(normalizeWeek("2027-01-07", now)).toBe("2027-01-04");
    expect(normalizeWeek("2026-12-28", now)).toBe("2026-12-28");
  });

  it("khoảng năm hỗ trợ 2020-2100 và ngày không có thật", () => {
    expect(isYmd("2020-01-01")).toBe(true);
    expect(isYmd("2100-12-31")).toBe(true);
    expect(isYmd("2019-12-31")).toBe(false);
    expect(isYmd("2101-01-01")).toBe(false);
    expect(isYmd("9999-10-11")).toBe(false);
    expect(isYmd("2026-02-30")).toBe(false);
    expect(isWeekStart("9999-10-11")).toBe(false);
    expect(isSupportedInstant(fromVn("2020-01-01", "00:00"))).toBe(true);
    expect(isSupportedInstant(new Date("2019-12-31T16:59:59Z"))).toBe(false); // 23:59 VN 31/12/2019
    expect(isSupportedInstant(new Date("2100-12-31T16:59:59Z"))).toBe(true);
    expect(isSupportedInstant(new Date("2100-12-31T17:00:00Z"))).toBe(false); // 00:00 VN 01/01/2101
    expect(isSupportedInstant(new Date(Number.NaN))).toBe(false);
    const now = new Date("2027-01-03T17:00:00Z");
    expect(normalizeWeek("9999-10-11", now)).toBe("2027-01-04");
    // tuần cuối năm 2100 vẫn tính được tháng/quý (tràn sang 2101)
    expect(weekRange("2100-12-27").to.toISOString()).toBe("2101-01-02T17:00:00.000Z");
  });

  it("endOfVnDay không ném lỗi với dữ liệu cũ ngoài khoảng năm", () => {
    expect(() => endOfVnDay(new Date("9999-12-31T02:00:00Z"))).not.toThrow();
    expect(endOfVnDay(new Date("9999-12-31T02:00:00Z")).toISOString()).toBe("9999-12-31T17:00:00.000Z");
  });
});
