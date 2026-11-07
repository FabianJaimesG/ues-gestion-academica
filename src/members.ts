import { Database } from './database.js';
import { DomainError } from './errors.js';
import type { Member, Professor, Role, Student } from './types.js';

export interface MemberInput {
  name: string;
  email: string;
  country: string;
  specialty?: string;
}

// Factory Method: the base class runs the common steps and
// each subclass decides which concrete member to create.
export abstract class MemberCreator<T extends Member> {
  protected readonly db = Database.getInstance();

  register(input: MemberInput): T {
    const name = required(input.name, 'name');
    const email = required(input.email, 'email').toLowerCase();
    const country = required(input.country, 'country');

    const member = this.createMember(this.db.nextId(), { ...input, name, email, country });
    this.save(member);
    return member;
  }

  protected abstract createMember(id: number, input: MemberInput): T;
  protected abstract save(member: T): void;
}

export class StudentCreator extends MemberCreator<Student> {
  protected createMember(id: number, input: MemberInput): Student {
    const { name, email, country } = input;
    return { id, role: 'student', name, email, country, courseIds: [], projectIds: [] };
  }

  protected save(student: Student): void {
    this.db.students.set(student.id, student);
  }
}

export class ProfessorCreator extends MemberCreator<Professor> {
  protected createMember(id: number, input: MemberInput): Professor {
    const { name, email, country } = input;
    const specialty = required(input.specialty, 'specialty');
    return { id, role: 'professor', name, email, country, specialty };
  }

  protected save(professor: Professor): void {
    this.db.professors.set(professor.id, professor);
  }
}

// The client asks for a role and never touches the concrete classes.
const creators: Record<Role, MemberCreator<Member>> = {
  student: new StudentCreator(),
  professor: new ProfessorCreator(),
};

export function creatorFor(role: string): MemberCreator<Member> {
  const creator = creators[role as Role];
  if (!creator) throw new DomainError(`role must be one of: ${Object.keys(creators).join(', ')}`);
  return creator;
}

function required(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError(`${field} is required`);
  }
  return value.trim();
}
