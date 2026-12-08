import type { AppData, Employee, Process } from "./types";

export type ScopeType = "company" | "pod" | "brand" | "process" | "employee";
export interface Scope { type: ScopeType; id: string }

/** Which people and processes a view shows. */
export function scopeMembers(data: AppData, scope: Scope): { emps: Employee[]; procs: Process[] } {
  const byPod = (a: Employee, b: Employee) => a.podId.localeCompare(b.podId) || a.name.localeCompare(b.name);
  const assignedTo = (procIds: Set<string>) => {
    const ids = new Set(data.assignments.filter((a) => procIds.has(a.processId)).map((a) => a.employeeId));
    return ids;
  };
  switch (scope.type) {
    case "company":
      return { emps: [...data.employees].sort(byPod), procs: data.processes };
    case "pod": {
      const brandIds = new Set(data.brands.filter((b) => b.podId === scope.id).map((b) => b.id));
      const procs = data.processes.filter((p) => brandIds.has(p.brandId));
      const ids = assignedTo(new Set(procs.map((p) => p.id)));
      const emps = data.employees.filter((e) => e.podId === scope.id || ids.has(e.id));
      return { emps: emps.sort(byPod), procs };
    }
    case "brand": {
      const procs = data.processes.filter((p) => p.brandId === scope.id);
      const ids = assignedTo(new Set(procs.map((p) => p.id)));
      return { emps: data.employees.filter((e) => ids.has(e.id)).sort(byPod), procs };
    }
    case "process": {
      const procs = data.processes.filter((p) => p.id === scope.id);
      const ids = assignedTo(new Set([scope.id]));
      return { emps: data.employees.filter((e) => ids.has(e.id)).sort(byPod), procs };
    }
    case "employee": {
      const emp = data.employees.find((e) => e.id === scope.id);
      const pids = new Set(data.assignments.filter((a) => a.employeeId === scope.id).map((a) => a.processId));
      return { emps: emp ? [emp] : [], procs: data.processes.filter((p) => pids.has(p.id)) };
    }
  }
}
