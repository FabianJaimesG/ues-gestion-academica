import { AuditedProjects, RiskWarningProjects } from './project-decorators.js';
import { ProjectAccessProxy } from './project-proxy.js';
import { coreProjects, type ProjectService } from './project-service.js';
import type { Member } from './types.js';

// Composition, from the inside out: real service -> risk warning -> audit
// -> access proxy. The proxy goes last so a denied call stops before any other layer.
export function projectsFor(user: Member): ProjectService {
  const audited = new AuditedProjects(new RiskWarningProjects(coreProjects), user.id);
  return new ProjectAccessProxy(audited, user);
}
