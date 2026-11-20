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
