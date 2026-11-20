import {
  ClosingAlertObserver,
  EvaluationLogObserver,
  EvaluationSubject,
  NotifyingProjects,
} from './evaluation-events.js';
import { AuditedProjects, RiskWarningProjects } from './project-decorators.js';
import { ProjectAccessProxy } from './project-proxy.js';
import { coreProjects, type ProjectService } from './project-service.js';
import type { Member } from './types.js';

// One subject for the whole app, with the observers that care about scores.
export const evaluationEvents = new EvaluationSubject();
evaluationEvents.subscribe(new EvaluationLogObserver());
evaluationEvents.subscribe(new ClosingAlertObserver());

// Composition, from the inside out: real service -> notifier -> risk warning
// -> audit -> access proxy. The proxy goes last so a denied call stops before
// any other layer; the notifier sits next to the real service so it publishes
// only scores that were saved.
export function projectsFor(user: Member): ProjectService {
  const notifying = new NotifyingProjects(coreProjects, evaluationEvents, user.id);
  const audited = new AuditedProjects(new RiskWarningProjects(notifying), user.id);
  return new ProjectAccessProxy(audited, user);
}
