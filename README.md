# UES · Gestión académica

Backend para la **Universidad Élite Suramericana (UES)** y el **ICCIS**: administra facultades, cursos, profesores, estudiantes, proyectos de investigación y evaluaciones.

Proyecto de la materia *Patrones de Desarrollo de Software* (Corporación Universitaria de Asturias). Crece con cada caso práctico:

| Rama | Caso | Patrones |
|---|---|---|
| `cp1-creacionales` | Caso Práctico 1 | Singleton, Factory Method, Builder |
| `cp2-estructurales` | Caso Práctico 2 | Proxy, Adapter, Decorator |
| `cp3-comportamiento` | Caso Práctico 3 | Observer, Iterator, Strategy |

## Cómo ejecutarlo

Requiere Node.js 20 o superior.

```bash
npm install
npm run dev        # API en http://localhost:3000 con datos de ejemplo
npm test           # pruebas con node:test
npm run typecheck  # TypeScript estricto (código y pruebas)
npm run build && npm start
```

Los datos viven en memoria: al reiniciar el servidor se pierden.

## Patrones creacionales (CP1)

| Patrón | Archivo | Para qué |
|---|---|---|
| **Singleton** | `src/database.ts` | Un único almacén en memoria compartido por toda la aplicación (`Database.getInstance()`). |
| **Factory Method** | `src/members.ts` | `MemberCreator` valida los datos comunes (nombre, email, país) y cada subclase (`StudentCreator`, `ProfessorCreator`) decide qué miembro crear. `creatorFor(role)` elige la subclase. |
| **Builder** | `src/project-builder.ts` | `ProjectBuilder` arma un proyecto del ICCIS paso a paso y valida las reglas en `build()`. |

## Reglas del negocio

- Cada miembro registra su **país de origen**.
- Un curso pertenece a una facultad y tiene **un profesor**; un profesor puede tener **varios cursos**.
- Un estudiante puede estar en **varios cursos**.
- Cada proyecto pertenece a un curso y lo dirige el profesor del curso. **Un profesor solo puede tener un proyecto.**
- Los estudiantes de un proyecto deben estar inscritos en el curso. `GET /students/without-project` lista a quienes aún no cumplen la regla de **al menos un proyecto**.
- Cada estudiante tiene **una nota (0–100)** por proyecto. El proyecto **se cierra** cuando el **50 % o más** de sus notas son **menores de 70**, y ya no admite notas nuevas.

## API

| Método | Ruta | Cuerpo |
|---|---|---|
| GET / POST | `/faculties` | `{ name }` |
| POST | `/members` | `{ role: "student" \| "professor", name, email, country, specialty? }` |
| GET | `/students?country=Perú` | |
| GET | `/students/without-project` | |
| GET | `/professors` | |
| GET / POST | `/courses` | `{ name, facultyId, professorId }` |
| POST | `/courses/:id/students` | `{ studentId }` |
| GET / POST | `/projects` | `{ title, courseId, description?, studentIds?, startDate? }` |
| GET | `/projects/:id` | devuelve notas, promedio y estado |
| POST | `/projects/:id/students` | `{ studentId }` |
| POST | `/projects/:id/evaluations` | `{ studentId, score }` |

Los errores responden `{ "error": "..." }` con 400 (datos inválidos), 404 (no existe) o 409 (regla de negocio).

Ejemplo con los datos de `npm run dev`:

```bash
curl -X POST http://localhost:3000/projects/10/evaluations \
  -H 'Content-Type: application/json' -d '{"studentId": 6, "score": 60}'
```

## Estructura

```
src/
  types.ts             modelo del dominio
  errors.ts            DomainError con su código HTTP
  database.ts          Singleton
  members.ts           Factory Method
  project-builder.ts   Builder
  academic-service.ts  cursos, inscripciones, proyectos y notas
  app.ts               rutas de Express
  server.ts            arranque
  seed.ts              datos de ejemplo
tests/                 pruebas por patrón, de la regla de cierre y de la API
```
