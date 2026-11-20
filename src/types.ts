export type Role = 'student' | 'professor';

export interface Member {
  id: number;
  role: Role;
  name: string;
  email: string;
  country: string;
}

export interface Student extends Member {
  role: 'student';
  courseIds: number[];
  projectIds: number[];
}

export interface Professor extends Member {
  role: 'professor';
  specialty: string;
}

export interface Faculty {
  id: number;
  name: string;
}

export interface Course {
  id: number;
  name: string;
  facultyId: number;
  professorId: number;
  studentIds: number[];
}

export type ProjectStatus = 'open' | 'closed';

export interface Project {
  id: number;
  title: string;
  description: string;
  courseId: number;
  professorId: number;
  studentIds: number[];
  startDate: string;
  status: ProjectStatus;
}

export interface AuditEntry {
  at: string;
  actorId: number;
  action: 'createProject' | 'addStudent' | 'addEvaluation';
  projectId: number;
}

export interface Evaluation {
  id: number;
  projectId: number;
  studentId: number;
  score: number;
}
