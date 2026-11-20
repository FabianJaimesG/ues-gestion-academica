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

## Patrones estructurales (CP2)

Los tres comparten la interfaz `ProjectService` (`src/project-service.ts`), así que las rutas no saben si hablan con el servicio real, con un decorador o con el proxy.

| Patrón | Archivo | Para qué |
|---|---|---|
| **Adapter** | `src/iccis-adapter.ts` | `IccisCatalogAdapter` traduce los registros del catálogo del ICCIS (`codigo`, `nombre`, `fechaInicio` en `DD/MM/AAAA`…) al borrador de proyecto que espera la UES. Adapter de objeto: contiene el catálogo y le delega. |
| **Decorator** | `src/project-decorators.ts` | `AuditedProjects` registra quién cambió qué proyecto y `RiskWarningProjects` avisa cuando un proyecto abierto llega al 30 % de notas menores de 70. Se apilan en cualquier orden. |
| **Proxy** | `src/project-proxy.ts` | `ProjectAccessProxy` (proxy de protección) decide si la llamada llega al servicio: solo el profesor a cargo cambia el proyecto y un estudiante solo lee los proyectos en los que participa. |

`src/projects.ts` los compone por petición: servicio real → aviso de riesgo → auditoría → proxy de acceso. El proxy va por fuera para que una llamada rechazada no recorra ninguna otra capa; la auditoría solo registra los cambios que tuvieron éxito.

Las rutas de `/projects` identifican a quien llama con la cabecera `X-User-Id` (el id de un miembro registrado). Es identificación, no autenticación: sirve para mostrar el patrón, no para producción.

## Patrones de comportamiento (CP3)

Se montan sobre lo anterior sin cambiar las reglas: el Observer entra como un decorador más en la cadena de CP2 y la Strategy encapsula la regla de cierre de CP1, que sigue siendo la política por defecto.

| Patrón | Archivo | Para qué |
|---|---|---|
| **Observer** | `src/evaluation-events.ts` | `EvaluationSubject` avisa a sus observadores cada vez que se guarda una nota. `NotifyingProjects` (decorador junto al servicio real) publica solo las notas que se guardaron. `EvaluationLogObserver` lleva la bitácora de notas con el promedio y el estado del proyecto, y `ClosingAlertObserver` alerta al profesor y a los estudiantes cuando una nota cierra el proyecto. La alerta reacciona al estado que dejó la regla de cierre; no la vuelve a calcular. Si un observador falla, los demás reciben el evento igual. |
| **Iterator** | `src/project-roster.ts` | `ProjectRoster` (agregado) guarda los estudiantes de un proyecto con su nota y solo deja recorrerlos con sus iteradores (`hasNext()` / `next()`): `createIterator()` los da todos en orden de llegada y `pendingIterator()` solo los que aún no tienen nota. Cada recorrido lleva su propia posición. |
| **Strategy** | `src/closing-policies.ts` | `ClosingPolicy` es el criterio para cerrar un proyecto. `FailingRatioPolicy` es la regla de CP1 (50 % o más de notas menores de 70) y `LowAveragePolicy` cierra cuando el promedio baja de 70. `ClosingRule` (contexto) guarda la política activa; el servicio solo le pregunta `shouldClose()` y se puede cambiar en ejecución por nombre. |

`src/projects.ts` ahora compone: servicio real → notificador → aviso de riesgo → auditoría → proxy de acceso, y suscribe los dos observadores al sujeto de la aplicación.

## Reglas del negocio

- Cada miembro registra su **país de origen**.
- Un curso pertenece a una facultad y tiene **un profesor**; un profesor puede tener **varios cursos**.
- Un estudiante puede estar en **varios cursos**.
- Cada proyecto pertenece a un curso y lo dirige el profesor del curso. **Un profesor solo puede tener un proyecto.**
- Los estudiantes de un proyecto deben estar inscritos en el curso. `GET /students/without-project` lista a quienes aún no cumplen la regla de **al menos un proyecto**.
- Cada estudiante tiene **una nota (0–100)** por proyecto. El proyecto **se cierra** cuando el **50 % o más** de sus notas son **menores de 70**, y ya no admite notas nuevas.
- Un profesor puede cambiar el criterio de cierre a **promedio menor de 70** (`PUT /closing-policy`). El cambio vale para las notas que se registren después: un proyecto cerrado sigue cerrado.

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
| POST | `/projects/import` | `{ code: "ICCIS-001", courseId, studentIds? }` trae el proyecto del catálogo del ICCIS |
| GET | `/audit` | cambios hechos a los proyectos |
| GET | `/projects/:id` | devuelve notas, promedio y estado |
| GET | `/projects/:id/students?pending=true` | estudiantes del proyecto con su nota; `pending=true` deja solo los que no tienen nota |
| POST | `/projects/:id/students` | `{ studentId }` |
| POST | `/projects/:id/evaluations` | `{ studentId, score }` |
| GET | `/evaluation-log` | bitácora de notas registradas (Observer) |
| GET | `/alerts` | alertas de proyectos cerrados (Observer) |
| GET | `/closing-policy` | política de cierre activa y las disponibles |
| PUT | `/closing-policy` | `{ policy: "failing-ratio" \| "low-average" }`, solo profesores (`X-User-Id`) |

Las rutas de `/projects` exigen la cabecera `X-User-Id`. Los errores responden `{ "error": "..." }` con 400 (datos inválidos), 401 (sin identificar), 403 (sin permiso), 404 (no existe) o 409 (regla de negocio).

Ejemplo con los datos de `npm run dev`:

```bash
curl -X POST http://localhost:3000/projects/10/evaluations \
  -H 'Content-Type: application/json' -H 'X-User-Id: 3' \
  -d '{"studentId": 6, "score": 60}'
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
  project-service.ts   interfaz ProjectService y servicio real
  project-decorators.ts  Decorator (auditoría y aviso de riesgo)
  project-proxy.ts     Proxy de protección
  iccis-adapter.ts     Adapter del catálogo del ICCIS
  evaluation-events.ts Observer (bitácora de notas y alerta de cierre)
  project-roster.ts    Iterator sobre los estudiantes de un proyecto
  closing-policies.ts  Strategy de la regla de cierre
  projects.ts          composición de decoradores, notificador y proxy
  app.ts               rutas de Express
  server.ts            arranque
  seed.ts              datos de ejemplo
tests/                 pruebas por patrón, de la regla de cierre y de la API
```
