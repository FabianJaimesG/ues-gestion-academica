import type { ProjectInput, ProjectSummary } from './academic-service.js';
import { Database } from './database.js';
import { DomainError } from './errors.js';
import type { ProjectService } from './project-service.js';
import type { Member, Project } from './types.js';

// Protection Proxy: same interface as the real service, but it decides
// whether the call reaches it. Only the professor in charge changes a
// project; a student reads only the projects they take part in.
export class ProjectAccessProxy implements ProjectService {
  private readonly db = Database.getInstance();

  constructor(
    private readonly real: ProjectService,
    private readonly user: Member,
  ) {}

  createProject(input: ProjectInput): Project {
    const course = this.db.findOrFail(this.db.courses, 'course', input.courseId);
    this.requireProfessor(course.professorId);
    return this.real.createProject(input);
  }

  addStudent(projectId: number, studentId: number): Project {
    this.requireProfessor(this.project(projectId).professorId);
    return this.real.addStudent(projectId, studentId);
  }

  addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary {
    this.requireProfessor(this.project(projectId).professorId);
    return this.real.addEvaluation(projectId, studentId, score);
  }

  getProject(projectId: number): ProjectSummary {
    if (!this.canRead(this.project(projectId))) throw forbidden();
    return this.real.getProject(projectId);
  }

  listProjects(): ProjectSummary[] {
    return this.real.listProjects().filter((p) => this.canRead(p));
  }

  private project(id: number): Project {
    return this.db.findOrFail(this.db.projects, 'project', id);
  }

  private canRead(project: Project): boolean {
    return this.user.role === 'professor' || project.studentIds.includes(this.user.id);
  }

  private requireProfessor(professorId: number): void {
    if (this.user.role !== 'professor' || this.user.id !== professorId) throw forbidden();
  }
}

function forbidden(): DomainError {
  return new DomainError('you do not have access to this project', 403);
}
