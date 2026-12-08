import { CALENDAR_PRESETS } from "./calendar";
import type { AppData, Assignment, Availability, Brand, CalendarRule, Employee, Process } from "./types";

export const SAMPLE_MONTH = "2027-01";

const ALL = CALENDAR_PRESETS.ALL_365.rule;
const DAILY = CALENDAR_PRESETS.DAILY_EXCEPT_PH.rule;
const SUN = CALENDAR_PRESETS.SUN_PH_OFF.rule;

const PNAME: Record<string, string> = { CS: "CS", ACC: "ACC", NDR: "NDR", RET: "RET" };

/** A fresh copy of the sample company. Fictional names throughout.
 *  Shape: 4 pods, 20 brands (16 single-employee, 4 shared), 34 employees
 *  including 4 pod leads and 4 floaters who are trained as backups. */
export function makeSeed(): AppData {
  const pods = [
    { id: "p-alpha", name: "Pod Alpha", leadId: "e-meera" },
    { id: "p-beta", name: "Pod Beta", leadId: "e-arjun" },
    { id: "p-gamma", name: "Pod Gamma", leadId: "e-sana" },
    { id: "p-delta", name: "Pod Delta", leadId: "e-rohit" },
  ];

  const brands: Brand[] = [
    ["b01", "Glowkind Skincare", "p-alpha"], ["b02", "Urban Stride Footwear", "p-alpha"],
    ["b03", "Nutrabloom Wellness", "p-alpha"], ["b04", "Kettle & Co Tea", "p-alpha"],
    ["b05", "Loomcraft Home", "p-alpha"],
    ["b06", "Bold Brew Coffee", "p-beta"], ["b07", "Zestora Juices", "p-beta"],
    ["b08", "Velvet Rose Perfumes", "p-beta"], ["b09", "FitForge Supplements", "p-beta"],
    ["b10", "TinyTrunk Kids", "p-beta"],
    ["b11", "Denimist", "p-gamma"], ["b12", "Lumen Lighting", "p-gamma"],
    ["b13", "Mighty Mane Haircare", "p-gamma"], ["b14", "SilkRoute Sarees", "p-gamma"],
    ["b15", "Oakleaf Organics", "p-gamma"],
    ["b16", "Trailhead Outdoor", "p-delta"], ["b17", "Mocha Mug Gifts", "p-delta"],
    ["b18", "Brightbite Snacks", "p-delta"], ["b19", "Zenith Time", "p-delta"],
    ["b20", "PureNest Bedding", "p-delta"],
  ].map(([id, name, podId]) => ({ id, name, podId }));

  const P = (b: string, code: string, calendar: CalendarRule, extra: Partial<Process> = {}): Process => ({
    id: `${b}-${code.toLowerCase()}`, brandId: b, name: PNAME[code], calendar, minStaff: 1, ...extra,
  });
  const processes: Process[] = [
    P("b01", "CS", ALL), P("b01", "ACC", ALL),
    P("b02", "CS", DAILY), P("b02", "NDR", DAILY),
    P("b03", "CS", SUN), P("b03", "RET", SUN),
    P("b04", "CS", SUN), P("b04", "ACC", SUN),
    P("b05", "CS", ALL), P("b05", "ACC", DAILY), P("b05", "NDR", SUN),
    P("b06", "CS", ALL),
    P("b07", "CS", DAILY), P("b07", "ACC", DAILY),
    P("b08", "CS", SUN), P("b08", "NDR", SUN),
    P("b09", "CS", DAILY), P("b09", "RET", DAILY),
    P("b10", "CS", ALL), P("b10", "ACC", DAILY), P("b10", "NDR", DAILY, { weekdayMin: { 1: 2 } }),
    P("b11", "CS", DAILY), P("b11", "ACC", DAILY),
    P("b12", "CS", SUN),
    P("b13", "CS", DAILY), P("b13", "NDR", DAILY),
    P("b14", "CS", ALL, { dateMin: { "2027-01-25": 2, "2027-01-26": 2 } }),
    P("b15", "CS", ALL), P("b15", "ACC", SUN), P("b15", "RET", DAILY),
    P("b16", "CS", DAILY), P("b16", "ACC", DAILY),
    P("b17", "CS", SUN), P("b17", "ACC", SUN),
    P("b18", "CS", ALL), P("b18", "NDR", ALL),
    P("b19", "CS", DAILY), P("b19", "RET", DAILY),
    P("b20", "CS", ALL), P("b20", "NDR", DAILY),
  ];

  const E = (id: string, name: string, podId: string, extra: Partial<Employee> = {}): Employee => ({
    id: `e-${id}`, name, podId, weeklyOffsPerWeek: 1, preferredOffDays: [], ...extra,
  });
  const employees: Employee[] = [
    E("meera", "Meera Kulkarni", "p-alpha", { title: "Pod Lead" }),
    E("arjun", "Arjun Nair", "p-beta", { title: "Pod Lead" }),
    E("sana", "Sana Qureshi", "p-gamma", { title: "Pod Lead" }),
    E("rohit", "Rohit Deshpande", "p-delta", { title: "Pod Lead" }),
    // Alpha
    E("priya", "Priya Sharma", "p-alpha", { preferredOffDays: [0] }),
    E("rahul", "Rahul Verma", "p-alpha", { preferredOffDays: [3] }),
    E("anjali", "Anjali Iyer", "p-alpha"),
    E("karan", "Karan Mehta", "p-alpha", { preferredOffDays: [6] }),
    E("neha", "Neha Joshi", "p-alpha", { preferredOffDays: [0] }),
    E("siddharth", "Siddharth Rao", "p-alpha"),
    E("pooja", "Pooja Patil", "p-alpha", { preferredOffDays: [0] }),
    E("isha", "Isha Bose", "p-alpha", { title: "Floater", coverCapacity: 4 }),
    // Beta
    E("vikram", "Vikram Singh", "p-beta", { preferredOffDays: [0, 6] }),
    E("zoya", "Zoya Khan", "p-beta", { preferredOffDays: [1] }),
    E("aditya", "Aditya Menon", "p-beta"),
    E("nisha", "Nisha Reddy", "p-beta"),
    E("tara", "Tara Bhatt", "p-beta", { preferredOffDays: [6] }),
    E("kabir", "Kabir Malhotra", "p-beta"),
    E("ishaan", "Ishaan Gupta", "p-beta", { preferredOffDays: [2] }),
    E("farhan", "Farhan Ali", "p-beta", { title: "Floater", coverCapacity: 4 }),
    // Gamma
    E("meghna", "Meghna Das", "p-gamma", { preferredOffDays: [0] }),
    E("yash", "Yash Agarwal", "p-gamma"),
    E("divya", "Divya Pillai", "p-gamma", { preferredOffDays: [2] }),
    E("harshit", "Harshit Jain", "p-gamma"),
    E("lakshmi", "Lakshmi Narayan", "p-gamma"),
    E("mohit", "Mohit Saxena", "p-gamma", { preferredOffDays: [0] }),
    E("reema", "Reema Kapoor", "p-gamma"),
    E("gauri", "Gauri Bhide", "p-gamma", { title: "Floater", coverCapacity: 4 }),
    // Delta
    E("sameer", "Sameer Khan", "p-delta", { preferredOffDays: [1] }),
    E("tanvi", "Tanvi Shetty", "p-delta"),
    E("varun", "Varun Kohli", "p-delta", { preferredOffDays: [0] }),
    E("aisha", "Aisha Siddiqui", "p-delta", { preferredOffDays: [3] }),
    E("dev", "Dev Chopra", "p-delta", { preferredOffDays: [6] }),
    E("uma", "Uma Reddy", "p-delta", { title: "Floater", coverCapacity: 4 }),
  ];

  let n = 0;
  const A = (emp: string, proc: string, kind: "primary" | "backup", allocation = 100): Assignment => ({
    id: `a${String(++n).padStart(3, "0")}`, employeeId: `e-${emp}`, processId: proc, kind, allocation: kind === "primary" ? allocation : 0,
  });
  const solo = (emp: string, b: string, codes: string[]) => codes.map((c) => A(emp, `${b}-${c}`, "primary", Math.round(100 / codes.length)));
  const assignments: Assignment[] = [
    // Alpha, single-employee brands handle every process of the brand
    ...solo("priya", "b01", ["cs", "acc"]), ...solo("rahul", "b02", ["cs", "ndr"]),
    ...solo("anjali", "b03", ["cs", "ret"]), ...solo("karan", "b04", ["cs", "acc"]),
    // Loomcraft: three people, CS shared between two of them
    A("neha", "b05-cs", "primary", 100), A("siddharth", "b05-acc", "primary", 100),
    A("pooja", "b05-cs", "primary", 50), A("pooja", "b05-ndr", "primary", 50), A("pooja", "b05-acc", "backup"),
    ...["b01-cs", "b01-acc", "b02-cs", "b02-ndr", "b05-acc"].map((p) => A("isha", p, "backup")),
    // Beta
    ...solo("vikram", "b06", ["cs"]), ...solo("zoya", "b07", ["cs", "acc"]),
    ...solo("aditya", "b08", ["cs", "ndr"]), ...solo("nisha", "b09", ["cs", "ret"]),
    A("tara", "b10-cs", "primary"), A("kabir", "b10-acc", "primary"), A("ishaan", "b10-ndr", "primary", 60), A("ishaan", "b20-ndr", "primary", 40),
    ...["b06-cs", "b07-cs", "b07-acc", "b09-cs", "b09-ret", "b10-cs", "b10-acc", "b10-ndr"].map((p) => A("farhan", p, "backup")),
    // Gamma
    ...solo("meghna", "b11", ["cs", "acc"]), ...solo("yash", "b12", ["cs"]),
    ...solo("divya", "b13", ["cs", "ndr"]), ...solo("harshit", "b14", ["cs"]),
    A("lakshmi", "b15-cs", "primary"), A("mohit", "b15-cs", "primary", 50), A("mohit", "b15-ret", "primary", 50),
    A("reema", "b15-acc", "primary"), A("reema", "b15-ret", "backup"),
    ...["b11-cs", "b11-acc", "b13-cs", "b13-ndr", "b14-cs", "b15-ret", "b15-acc"].map((p) => A("gauri", p, "backup")),
    // Delta
    ...solo("sameer", "b16", ["cs", "acc"]), ...solo("tanvi", "b17", ["cs", "acc"]),
    ...solo("varun", "b18", ["cs", "ndr"]), ...solo("aisha", "b19", ["cs", "ret"]),
    A("dev", "b20-cs", "primary"),
    ...["b16-cs", "b16-acc", "b17-cs", "b17-acc", "b18-cs", "b18-ndr", "b19-cs", "b19-ret", "b20-cs", "b20-ndr", "b14-cs"].map((p) => A("uma", p, "backup")),
  ];

  const holidays = [
    { date: "2026-12-25", name: "Christmas" },
    { date: "2027-01-01", name: "New Year's Day" },
    { date: "2027-01-14", name: "Makar Sankranti" },
    { date: "2027-01-26", name: "Republic Day" },
  ];

  let v = 0;
  const L = (emp: string, type: "LEAVE" | "COMP_OFF", from: string, to: string, status: "approved" | "pending", note?: string): Availability => ({
    id: `v${String(++v).padStart(3, "0")}`, employeeId: `e-${emp}`, type, from, to, status, note,
  });
  const availability: Availability[] = [
    L("neha", "LEAVE", "2027-01-18", "2027-01-19", "approved", "Family function"),
    L("zoya", "LEAVE", "2027-01-20", "2027-01-20", "approved"),
    L("lakshmi", "LEAVE", "2027-01-12", "2027-01-13", "approved"),
    L("divya", "COMP_OFF", "2027-01-04", "2027-01-04", "approved", "For working Christmas"),
    L("harshit", "COMP_OFF", "2027-01-28", "2027-01-28", "approved"),
    L("tanvi", "LEAVE", "2027-01-06", "2027-01-08", "approved", "Travel"),
    // not yet approved: used in the change demo
    L("vikram", "LEAVE", "2027-01-12", "2027-01-13", "pending", "Requested"),
    L("isha", "LEAVE", "2027-01-20", "2027-01-22", "pending", "Medical appointment"),
  ];

  return {
    pods, brands, processes, employees, assignments, holidays, availability,
    settings: { defaultCalendar: SUN, maxConsecutiveWork: 6 },
  };
}
