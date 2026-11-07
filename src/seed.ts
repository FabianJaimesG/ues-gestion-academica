import { createCourse, createFaculty, createProject, enrollStudent } from './academic-service.js';
import { creatorFor } from './members.js';

// Demo data so the API can be explored right away (npm run dev).
export function seedDemoData(): void {
  const health = createFaculty('Ciencias de la Salud');
  const engineering = createFaculty('Ingeniería');

  const professors = creatorFor('professor');
  const ana = professors.register({
    name: 'Ana Rojas', email: 'ana.rojas@ues.edu', country: 'Colombia', specialty: 'Biología',
  });
  const luis = professors.register({
    name: 'Luis Prado', email: 'luis.prado@ues.edu', country: 'Perú', specialty: 'Software',
  });

  const students = creatorFor('student');
  const sofia = students.register({ name: 'Sofía Lima', email: 'sofia@ues.edu', country: 'Brasil' });
  const mateo = students.register({ name: 'Mateo Díaz', email: 'mateo@ues.edu', country: 'Colombia' });
  const valen = students.register({ name: 'Valentina Ruiz', email: 'valen@ues.edu', country: 'Perú' });

  const botany = createCourse({ name: 'Botánica amazónica', facultyId: health.id, professorId: ana.id });
  const data = createCourse({ name: 'Ciencia de datos', facultyId: engineering.id, professorId: luis.id });

  for (const s of [sofia, mateo, valen]) enrollStudent(botany.id, s.id);
  enrollStudent(data.id, mateo.id);

  createProject({
    title: 'Plantas medicinales de la triple frontera',
    description: 'Inventario de especies con uso medicinal en Leticia, Tabatinga y Santa Rosa',
    courseId: botany.id,
    studentIds: [sofia.id, mateo.id, valen.id],
    startDate: '2026-11-02',
  });
}
