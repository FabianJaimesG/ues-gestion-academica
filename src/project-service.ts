import {
  addEvaluation,
  addStudentToProject,
  createProject,
  getProject,
  listProjects,
  type ProjectInput,
  type ProjectSummary,
} from './academic-service.js';
import type { Project } from './types.js';

// Common interface of the structural patterns: the real service,
// its decorators and its proxy are interchangeable for the routes.
export interface ProjectService {
  createProject(input: ProjectInput): Project;
  addStudent(projectId: number, studentId: number): Project;
  addEvaluation(projectId: number, studentId: number, score: number): ProjectSummary;
  getProject(projectId: number): ProjectSummary;
  listProjects(): ProjectSummary[];
}

// Real subject / concrete component: the CP1 rules, untouched.
export const coreProjects: ProjectService = {
  createProject,
  addStudent: addStudentToProject,
  addEvaluation,
  getProject,
  listProjects,
};
