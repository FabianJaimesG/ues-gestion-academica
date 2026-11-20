import type { ProjectSummary } from './academic-service.js';
import { Database } from './database.js';

// Iterator: walks a collection one element at a time. The caller only
// asks whether there is a next element and takes it.
export interface CollectionIterator<T> {
  hasNext(): boolean;
  next(): T;
}

export interface RosterEntry {
  studentId: number;
  name: string;
  email: string;
  country: string;
  score: number | null;
}

// Aggregate: the students of a project with their score. How it stores
// them (the id list of the project, the scores by student) stays private;
// the only way to go through it is one of its iterators. It is a snapshot
// of the project at the moment it is built.
export class ProjectRoster {
  private readonly studentIds: readonly number[];
  private readonly scores: ReadonlyMap<number, number>;

  constructor(project: ProjectSummary) {
    this.studentIds = [...project.studentIds];
    this.scores = new Map(project.evaluations.map((e) => [e.studentId, e.score]));
  }

  // Every student, in the order they joined the project.
  createIterator(): CollectionIterator<RosterEntry> {
    return new RosterIterator(this.studentIds, this.scores, () => true);
  }

  // Only the students the professor still has to score.
  pendingIterator(): CollectionIterator<RosterEntry> {
    return new RosterIterator(this.studentIds, this.scores, (id) => !this.scores.has(id));
  }
}

// Concrete iterator: keeps its own position, so several walks over the
// same roster do not interfere. Students are looked up only when reached.
class RosterIterator implements CollectionIterator<RosterEntry> {
  private position = 0;

  constructor(
    private readonly studentIds: readonly number[],
    private readonly scores: ReadonlyMap<number, number>,
    private readonly includes: (studentId: number) => boolean,
  ) {}

  hasNext(): boolean {
    while (this.position < this.studentIds.length && !this.includes(this.studentIds[this.position]!)) {
      this.position++;
    }
    return this.position < this.studentIds.length;
  }

  next(): RosterEntry {
    if (!this.hasNext()) throw new Error('no more students in the roster');
    const studentId = this.studentIds[this.position++]!;
    const db = Database.getInstance();
    const { name, email, country } = db.findOrFail(db.students, 'student', studentId);
    return { studentId, name, email, country, score: this.scores.get(studentId) ?? null };
  }
}
