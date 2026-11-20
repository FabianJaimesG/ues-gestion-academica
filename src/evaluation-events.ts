import type { ProjectSummary } from './academic-service.js';
import { closingRule } from './closing-policies.js';
import { Database } from './database.js';
import { ProjectServiceDecorator } from './project-decorators.js';
import type { ProjectService } from './project-service.js';

// What the subject tells its observers: who scored whom, and how the
// project looks right after the score (including the status the closing
// rule left it in).
export interface EvaluationRecorded {
  at: string;
  actorId: number;
  studentId: number;
  score: number;
  project: ProjectSummary;
}

// Observer
export interface EvaluationObserver {
  update(event: EvaluationRecorded): void;
}

// Subject: keeps the observers and notifies them all. It knows nothing
// about what each one does with the event.
export class EvaluationSubject {
  private readonly observers = new Set<EvaluationObserver>();

  subscribe(observer: EvaluationObserver): () => void {
    this.observers.add(observer);
    return () => this.unsubscribe(observer);
  }

  unsubscribe(observer: EvaluationObserver): void {
    this.observers.delete(observer);
  }

  // The score is already saved when this runs, so one failing observer
  // must not hide the event from the others nor turn the request into an error.
  notify(event: EvaluationRecorded): void {
    for (const observer of this.observers) {
      try {
        observer.update(event);
      } catch (err) {
        console.error(`evaluation observer ${observer.constructor.name} failed:`, err);
      }
    }
  }
}

// Plugs the subject into the CP2 chain without touching the CP1 service:
// it publishes only the scores that were actually recorded.
export class NotifyingProjects extends ProjectServiceDecorator {
  constructor(
    inner: ProjectService,
    private readonly subject: EvaluationSubject,
    private readonly actorId: number,
  ) {
    super(inner);
  }

  override addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary {
    const project = super.addEvaluation(projectId, studentId, score);
    const at = new Date().toISOString();
    this.subject.notify({ at, actorId: this.actorId, studentId, score, project });
    return project;
  }
}

// Concrete observer: keeps a log of every score, with the project's
// average and status at that moment (GET /evaluation-log).
export class EvaluationLogObserver implements EvaluationObserver {
  update({ at, actorId, studentId, score, project }: EvaluationRecorded): void {
    Database.getInstance().evaluationLog.push({
      at,
      actorId,
      projectId: project.id,
      studentId,
      score,
      average: project.average,
      status: project.status,
    });
  }
}

// Concrete observer: alerts the professor and the students when a score
// closes the project (GET /alerts). It does not compute the rule: it reacts
// to the status the active closing policy produced. A closed project
// rejects new scores, so a "closed" status here always means this very
// score crossed the threshold, and the alert fires once per project.
export class ClosingAlertObserver implements EvaluationObserver {
  update({ at, project }: EvaluationRecorded): void {
    if (project.status !== 'closed') return;
    const percent = Math.round(project.failingRatio * 100);
    Database.getInstance().alerts.push({
      at,
      projectId: project.id,
      professorId: project.professorId,
      studentIds: [...project.studentIds],
      policy: closingRule.current.name,
      message:
        `project "${project.title}" was closed (${closingRule.current.description}): ` +
        `average ${project.average}, ${percent} % of the scores below 70`,
    });
  }
}
