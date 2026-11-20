import { closingRule, PASSING_SCORE } from './closing-policies.js';
import { Database } from './database.js';
import { DomainError } from './errors.js';
import { ProjectBuilder } from './project-builder.js';
import type { Course, Evaluation, Faculty, Project, Student } from './types.js';

const db = Database.getInstance();

export function createFaculty(name: string): Faculty {
  if (!name?.trim()) throw new DomainError('name is required');
  const faculty = { id: db.nextId(), name: name.trim() };
  db.faculties.set(faculty.id, faculty);
  return faculty;
}

export function createCourse(input: { name: string; facultyId: number; professorId: number }): Course {
  if (!input.name?.trim()) throw new DomainError('name is required');
  db.findOrFail(db.faculties, 'faculty', input.facultyId);
  db.findOrFail(db.professors, 'professor', input.professorId);

  const course: Course = {
    id: db.nextId(),
    name: input.name.trim(),
    facultyId: input.facultyId,
    professorId: input.professorId,
    studentIds: [],
  };
  db.courses.set(course.id, course);
  return course;
}

export function enrollStudent(courseId: number, studentId: number): Course {
  const course = db.findOrFail(db.courses, 'course', courseId);
  const student = db.findOrFail(db.students, 'student', studentId);
  if (course.studentIds.includes(studentId)) {
    throw new DomainError(`student ${studentId} is already enrolled`, 409);
  }
  course.studentIds.push(studentId);
  student.courseIds.push(courseId);
  return course;
}

export interface ProjectInput {
  title: string;
  description?: string;
  courseId: number;
  studentIds?: number[];
  startDate?: string;
}

export function createProject(input: ProjectInput): Project {
  const builder = new ProjectBuilder().titled(input.title ?? '').forCourse(input.courseId);
  if (input.description) builder.describedAs(input.description);
  if (input.studentIds) builder.withStudents(input.studentIds);
  if (input.startDate) builder.startingOn(input.startDate);

  const project = builder.build();
  db.projects.set(project.id, project);
  for (const id of project.studentIds) {
    db.findOrFail(db.students, 'student', id).projectIds.push(project.id);
  }
  return project;
}

export function addStudentToProject(projectId: number, studentId: number): Project {
  const project = db.findOrFail(db.projects, 'project', projectId);
  const student = db.findOrFail(db.students, 'student', studentId);
  const course = db.findOrFail(db.courses, 'course', project.courseId);

  if (!course.studentIds.includes(studentId)) {
    throw new DomainError(`student ${studentId} is not enrolled in course ${course.id}`);
  }
  if (project.studentIds.includes(studentId)) {
    throw new DomainError(`student ${studentId} is already in the project`, 409);
  }
  project.studentIds.push(studentId);
  student.projectIds.push(projectId);
  return project;
}

export function addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary {
  const project = db.findOrFail(db.projects, 'project', projectId);
  if (project.status === 'closed') throw new DomainError('project is closed', 409);
  if (!project.studentIds.includes(studentId)) {
    throw new DomainError(`student ${studentId} is not in project ${projectId}`);
  }
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    throw new DomainError('score must be a number between 0 and 100');
  }
  if (evaluationsOf(projectId).some((e) => e.studentId === studentId)) {
    throw new DomainError(`student ${studentId} already has a score in this project`, 409);
  }

  const evaluation: Evaluation = { id: db.nextId(), projectId, studentId, score };
  db.evaluations.set(evaluation.id, evaluation);

  const summary = summarize(project);
  // The active closing policy (Strategy) decides; by default, the CP1 rule.
  if (closingRule.shouldClose(summary.evaluations.map((e) => e.score))) project.status = 'closed';
  return { ...summary, status: project.status };
}

export interface ProjectSummary extends Project {
  evaluations: Evaluation[];
  average: number | null;
  failingRatio: number;
  warning?: string;
}

export function getProject(projectId: number): ProjectSummary {
  return summarize(db.findOrFail(db.projects, 'project', projectId));
}

export function listProjects(): ProjectSummary[] {
  return [...db.projects.values()].map(summarize);
}

export function listStudents(country?: string): Student[] {
  const students = [...db.students.values()];
  if (!country) return students;
  return students.filter((s) => s.country.toLowerCase() === country.toLowerCase());
}

export function studentsWithoutProject(): Student[] {
  return listStudents().filter((s) => s.projectIds.length === 0);
}

function evaluationsOf(projectId: number): Evaluation[] {
  return [...db.evaluations.values()].filter((e) => e.projectId === projectId);
}

function summarize(project: Project): ProjectSummary {
  const evaluations = evaluationsOf(project.id);
  const total = evaluations.length;
  const failing = evaluations.filter((e) => e.score < PASSING_SCORE).length;
  const sum = evaluations.reduce((acc, e) => acc + e.score, 0);

  return {
    ...project,
    evaluations,
    average: total ? Math.round((sum / total) * 10) / 10 : null,
    failingRatio: total ? failing / total : 0,
  };
}
