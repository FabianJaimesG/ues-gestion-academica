import { Database } from './database.js';
import { DomainError } from './errors.js';
import type { Project } from './types.js';

// Builder: a project is assembled step by step and validated once in build().
export class ProjectBuilder {
  private readonly db = Database.getInstance();
  private title = '';
  private description = '';
  private courseId?: number;
  private studentIds: number[] = [];
  private startDate = new Date().toISOString().slice(0, 10);

  titled(title: string): this {
    this.title = title.trim();
    return this;
  }

  describedAs(description: string): this {
    this.description = description.trim();
    return this;
  }

  forCourse(courseId: number): this {
    this.courseId = courseId;
    return this;
  }

  withStudents(studentIds: number[]): this {
    this.studentIds = [...new Set(studentIds)];
    return this;
  }

  startingOn(date: string): this {
    if (Number.isNaN(Date.parse(date))) throw new DomainError('startDate must be a valid date');
    this.startDate = date;
    return this;
  }

  build(): Project {
    if (!this.title) throw new DomainError('title is required');
    if (this.courseId === undefined) throw new DomainError('courseId is required');

    const course = this.db.findOrFail(this.db.courses, 'course', this.courseId);
    const professorId = course.professorId;

    // ICCIS rule: a professor can lead only one project.
    const taken = [...this.db.projects.values()].some((p) => p.professorId === professorId);
    if (taken) throw new DomainError(`professor ${professorId} already has a project`, 409);

    for (const id of this.studentIds) {
      if (!course.studentIds.includes(id)) {
        throw new DomainError(`student ${id} is not enrolled in course ${course.id}`);
      }
    }

    return {
      id: this.db.nextId(),
      title: this.title,
      description: this.description,
      courseId: course.id,
      professorId,
      studentIds: this.studentIds,
      startDate: this.startDate,
      status: 'open',
    };
  }
}
