import { describe, expect, it } from "vitest";
import { yearPlanSchema, type YearPlan } from "./year-plan";

const plan = (): YearPlan => ({
  year: 2027,
  channels: [{ id: "a", role: "r", rhythm: "n" }, { id: "b", role: "r", rhythm: "n" }],
  quarters: [1, 2, 3, 4].map((quarter) => ({
    quarter, theme: "t", goal: "g", topics: { a: ["x"], b: ["y"] }, milestones: [{ when: "04/01", what: "w" }],
  })),
  months: Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, theme: "t", goal: "g",
    topics: { a: [{ title: "x", angle: "y", pillar: "guide" as const }], b: [{ title: "x", angle: "y", pillar: "proof" as const }] },
  })),
  weeks: [{ start: "2026-12-28", theme: "t" }, { start: "2027-01-04", theme: "t" }],
});
const ok = (change: (p: YearPlan) => void) => {
  const p = plan();
  change(p);
  return yearPlanSchema.safeParse(p).success;
};

describe("yearPlanSchema", () => {
  it("nhận kế hoạch đủ 4 quý, 12 tháng", () => expect(ok(() => {})).toBe(true));
  it("từ chối khi thiếu hoặc lặp quý, tháng", () => {
    expect(ok((p) => { p.quarters.pop(); })).toBe(false);
    expect(ok((p) => { p.months[3].month = 3; })).toBe(false);
  });
  it("từ chối khi một tháng thiếu kênh hoặc có kênh lạ", () => {
    expect(ok((p) => { delete p.months[0].topics.b; })).toBe(false);
    expect(ok((p) => { p.quarters[0].topics.c = ["z"]; })).toBe(false);
  });
  it("từ chối tuần không bắt đầu từ thứ Hai hoặc sai thứ tự", () => {
    expect(ok((p) => { p.weeks[1].start = "2027-01-05"; })).toBe(false);
    expect(ok((p) => { p.weeks.reverse(); })).toBe(false);
  });
});
