import type { ProjectInput, ProjectSummary } from './academic-service.js';
import { Database } from './database.js';
import type { ProjectService } from './project-service.js';
import type { AuditEntry, Project } from './types.js';

// Decorator: wraps a ProjectService, keeps its interface and delegates.
// Each concrete decorator overrides only what it extends.
export abstract class ProjectServiceDecorator implements ProjectService {
  constructor(protected readonly inner: ProjectService) {}

  createProject(input: ProjectInput): Project {
    return this.inner.createProject(input);
  }
  addStudent(projectId: number, studentId: number): Project {
    return this.inner.addStudent(projectId, studentId);
  }
  addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary {
    return this.inner.addEvaluation(projectId, studentId, score);
  }
  getProject(projectId: number): ProjectSummary {
    return this.inner.getProject(projectId);
  }
  listProjects(): ProjectSummary[] {
    return this.inner.listProjects();
  }
}

// Records who changed which project, after the change succeeds.
export class AuditedProjects extends ProjectServiceDecorator {
  constructor(inner: ProjectService, private readonly actorId: number) {
    super(inner);
  }

  override createProject(input: ProjectInput): Project {
    const project = super.createProject(input);
    this.record('createProject', project.id);
    return project;
  }
  override addStudent(projectId: number, studentId: number): Project {
    const project = super.addStudent(projectId, studentId);
    this.record('addStudent', projectId);
    return project;
  }
  override addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary {
    const summary = super.addEvaluation(projectId, studentId, score);
    this.record('addEvaluation', projectId);
    return summary;
  }

  private record(action: AuditEntry['action'], projectId: number): void {
    const at = new Date().toISOString();
    Database.getInstance().audit.push({ at, actorId: this.actorId, action, projectId });
  }
}

const WARNING_RATIO = 0.3;

// Warns when an open project gets close to the closing rule (50 % below 70).
export class RiskWarningProjects extends ProjectServiceDecorator {
  override addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary {
    return withWarning(super.addEvaluation(projectId, studentId, score));
  }
  override getProject(projectId: number): ProjectSummary {
    return withWarning(super.getProject(projectId));
  }
}

function withWarning(summary: ProjectSummary): ProjectSummary {
  if (summary.status !== 'open' || summary.failingRatio < WARNING_RATIO) return summary;
  const percent = Math.round(summary.failingRatio * 100);
  return { ...summary, warning: `at risk: ${percent} % of the scores are below 70` };
}
