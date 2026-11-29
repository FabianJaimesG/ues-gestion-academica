import { notFound } from './errors.js';
import type {
  AuditEntry,
  ClosingAlert,
  Course,
  Evaluation,
  EvaluationLogEntry,
  Faculty,
  Professor,
  Project,
  Student,
} from './types.js';

// Singleton: the whole app shares one in-memory store.
export class Database {
  private static instance: Database | undefined;

  readonly faculties = new Map<number, Faculty>();
  readonly students = new Map<number, Student>();
  readonly professors = new Map<number, Professor>();
  readonly courses = new Map<number, Course>();
  readonly projects = new Map<number, Project>();
  readonly evaluations = new Map<number, Evaluation>();
  readonly audit: AuditEntry[] = [];
  readonly evaluationLog: EvaluationLogEntry[] = [];
  readonly alerts: ClosingAlert[] = [];
  private lastId = 0;

  private constructor() {}

  static getInstance(): Database {
    if (!Database.instance) {
      Database.instance = new Database();
    }
    return Database.instance;
  }

  nextId(): number {
    return ++this.lastId;
  }

  findOrFail<T>(table: Map<number, T>, entity: string, id: number): T {
    const row = table.get(id);
    if (!row) throw notFound(entity, id);
    return row;
  }

  // Plain copy of every table, used by the web panel's demo mode to carry the
  // state between serverless instances (see demo-routes.ts).
  snapshot(): DatabaseSnapshot {
    return {
      faculties: [...this.faculties.values()],
      students: [...this.students.values()],
      professors: [...this.professors.values()],
      courses: [...this.courses.values()],
      projects: [...this.projects.values()],
      evaluations: [...this.evaluations.values()],
      audit: [...this.audit],
      evaluationLog: [...this.evaluationLog],
      alerts: [...this.alerts],
      lastId: this.lastId,
    };
  }

  restore(snapshot: DatabaseSnapshot): void {
    this.reset();
    for (const row of snapshot.faculties) this.faculties.set(row.id, row);
    for (const row of snapshot.students) this.students.set(row.id, row);
    for (const row of snapshot.professors) this.professors.set(row.id, row);
    for (const row of snapshot.courses) this.courses.set(row.id, row);
    for (const row of snapshot.projects) this.projects.set(row.id, row);
    for (const row of snapshot.evaluations) this.evaluations.set(row.id, row);
    this.audit.push(...snapshot.audit);
    this.evaluationLog.push(...snapshot.evaluationLog);
    this.alerts.push(...snapshot.alerts);
    this.lastId = snapshot.lastId;
  }

  // Only for tests: global state leaks between them otherwise.
  reset(): void {
    this.faculties.clear();
    this.students.clear();
    this.professors.clear();
    this.courses.clear();
    this.projects.clear();
    this.evaluations.clear();
    this.audit.length = 0;
    this.evaluationLog.length = 0;
    this.alerts.length = 0;
    this.lastId = 0;
  }
}

export interface DatabaseSnapshot {
  faculties: Faculty[];
  students: Student[];
  professors: Professor[];
  courses: Course[];
  projects: Project[];
  evaluations: Evaluation[];
  audit: AuditEntry[];
  evaluationLog: EvaluationLogEntry[];
  alerts: ClosingAlert[];
  lastId: number;
}
