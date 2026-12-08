import { describe, expect, it } from "vitest";
import { CALENDAR_PRESETS } from "@/lib/roster/calendar";
import { generateRoster } from "@/lib/roster/generate";
import { monthDays } from "@/lib/roster/dates";
import { validateRoster } from "@/lib/roster/validate";
import type { AppData, Assignment, Employee, Process } from "@/lib/roster/types";
import { FUZZ_MONTH, bruteForceGaps, randomCompany } from "./helpers";

const MONTH = FUZZ_MONTH;

describe("randomised companies", () => {
  for (let seed = 1; seed <= (Number(process.env.FUZZ_N) || 60); seed++) {
    it(`seed ${seed}: validator agrees with brute force, and weekly offs never cause a coverage gap`, () => {
      const data = randomCompany(seed);
      const { roster, unplaced } = generateRoster(data, MONTH);
      const v = validateRoster(data, roster);

      // 1. the validator's coverage verdict matches an independent count
      const gaps = v.issues.filter((i) => i.code === "NO_COVERAGE" || i.code === "UNDERSTAFFED").map((i) => `${i.processId}@${i.date}`).sort();
      expect(gaps).toEqual(bruteForceGaps(data, roster));

      // 2. the generator never produces internally inconsistent cells
      const bad = v.issues.filter((i) => ["AVAILABILITY_CONFLICT", "COVER_NOT_WORKING", "COVER_OVERLOAD", "BROKEN_REFERENCE"].includes(i.code));
      expect(bad).toEqual([]);

      // 3. every weekly off the generator could place is there
      if (unplaced.length === 0) expect(v.issues.filter((i) => i.code === "WEEKLY_OFF_SHORTFALL")).toEqual([]);

      // 4. coverage beats weekly offs: gaps exist only where they would exist with no weekly offs at all
      const noOffs: AppData = { ...data, employees: data.employees.map((x) => ({ ...x, weeklyOffsPerWeek: 0 })) };
      const floor = new Set(bruteForceGaps(noOffs, generateRoster(noOffs, MONTH).roster));
      for (const g of gaps) expect(floor.has(g), `${g} appeared only because of a weekly off`).toBe(true);

      // 5. deterministic
      expect(generateRoster(data, MONTH).roster.cells).toEqual(roster.cells);
    });
  }
});
