import { createCourse, createFaculty, enrollStudent } from '../src/academic-service.js';
import { Database } from '../src/database.js';
import { creatorFor } from '../src/members.js';

// Fresh store plus one professor, one course and the given number of enrolled students.
export function setupCourse(studentCount = 2) {
  Database.getInstance().reset();
  const faculty = createFaculty('Salud');
  const professor = creatorFor('professor').register({
    name: 'Ana', email: 'ana@ues.edu', country: 'Colombia', specialty: 'Biología',
  });
  const course = createCourse({ name: 'Botánica', facultyId: faculty.id, professorId: professor.id });
  const students = Array.from({ length: studentCount }, (_, i) => {
    const student = creatorFor('student').register({
      name: `Student ${i}`, email: `s${i}@ues.edu`, country: 'Perú',
    });
    enrollStudent(course.id, student.id);
    return student;
  });
  return { faculty, professor, course, students };
}
