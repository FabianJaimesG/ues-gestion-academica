# UES · Gestión académica

Backend en **TypeScript + Express** para la **Universidad Élite Suramericana (UES)** y su **ICCIS**. Aplica de forma integrada **9 patrones de diseño GoF** (3 creacionales, 3 estructurales y 3 de comportamiento) sobre un mismo servicio académico.

Proyecto de Aplicación (evaluación final) de la materia *Patrones de Desarrollo de Software* (Corporación Universitaria de Asturias). Consolida en una sola entrega los tres casos prácticos, que se construyeron uno sobre otro:

| Rama | Entrega | Patrones que suma |
|---|---|---|
| `cp1-creacionales` | Caso Práctico 1 | Singleton, Factory Method, Builder |
| `cp2-estructurales` | Caso Práctico 2 | Adapter, Decorator, Proxy |
| `cp3-comportamiento` | Caso Práctico 3 | Observer, Iterator, Strategy |
| `proyecto-aplicacion-final` | Proyecto de Aplicación | Los 9 integrados, documentados y demostrados de punta a punta |

---

## 1. Resumen del sistema

La UES tiene sedes y estudiantes de varios países de Suramérica. Su **ICCIS** registra los proyectos de investigación que se desarrollan dentro de los cursos (por ejemplo, el inventario de plantas medicinales de la triple frontera Leticia–Tabatinga–Santa Rosa). Este backend resuelve:

- **Registro académico**: facultades, cursos, profesores y estudiantes, cada uno con su país de origen.
- **Proyectos del ICCIS**: creación con sus reglas (un profesor dirige un solo proyecto, los integrantes deben estar inscritos en el curso), o importación directa desde el catálogo del ICCIS, que usa su propio formato.
- **Evaluación y cierre**: una nota (0–100) por estudiante y proyecto. El proyecto **se cierra automáticamente** según una política configurable y, a partir de ahí, no admite notas nuevas.
- **Control y trazabilidad**: control de acceso por rol, auditoría de cambios, bitácora de notas, aviso de riesgo antes del cierre y alertas cuando un proyecto se cierra.

### Reglas del negocio

- Cada miembro registra su **país de origen**.
- Un curso pertenece a una facultad y tiene **un profesor**. Un profesor puede tener **varios cursos**.
- Un estudiante puede estar en **varios cursos**.
- Cada proyecto pertenece a un curso y lo dirige el profesor del curso. **Un profesor solo puede tener un proyecto.**
- Los estudiantes de un proyecto deben estar inscritos en el curso. `GET /students/without-project` lista a quienes aún no cumplen la regla de **al menos un proyecto**.
- Cada estudiante tiene **una nota (0–100)** por proyecto. Por defecto el proyecto **se cierra** cuando el **50 % o más** de sus notas son **menores de 70**.
- Un profesor puede cambiar el criterio de cierre a **promedio menor de 70** (`PUT /closing-policy`). El cambio vale para las notas que se registren después: un proyecto cerrado sigue cerrado.

---

## 2. Arquitectura

Cuatro capas. Cada una depende solo de las de abajo:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ API (Express)                       src/app.ts · src/server.ts           │
│   rutas REST, X-User-Id -> currentUser(), DomainError -> código HTTP     │
│   POST /projects/import ──> IccisCatalogAdapter ............ [Adapter]   │
│   GET  /projects/:id/students ──> ProjectRoster + iterador . [Iterator]  │
│   PUT  /closing-policy ──> closingRule.use(nombre) ......... [Strategy]  │
└───────────────┬──────────────────────────────────────────────────────────┘
                │ projectsFor(user)  (src/projects.ts, una cadena por petición)
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Composición del servicio de proyectos: misma interfaz ProjectService     │
│                                                                          │
│   ProjectAccessProxy ......................................... [Proxy]  │
│     └─ AuditedProjects ................................... [Decorator]  │
│          └─ RiskWarningProjects .......................... [Decorator]  │
│               └─ NotifyingProjects ──> EvaluationSubject .. [Observer]   │
│                    │                      ├─ EvaluationLogObserver       │
│                    │                      └─ ClosingAlertObserver        │
│                    └─ coreProjects  (servicio real, reglas de CP1)       │
└───────────────┬──────────────────────────────────────────────────────────┘
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Servicios de dominio                                                     │
│   academic-service.ts  cursos, inscripciones, proyectos, notas, resumen  │
│     ├─ ProjectBuilder (project-builder.ts) ................. [Builder]   │
│     └─ closingRule.shouldClose() (closing-policies.ts) ..... [Strategy]  │
│   members.ts  MemberCreator -> StudentCreator / ProfessorCreator         │
│                                                     [Factory Method]     │
└───────────────┬──────────────────────────────────────────────────────────┘
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Repositorio en memoria   database.ts  Database.getInstance() [Singleton] │
│   faculties · students · professors · courses · projects · evaluations   │
│   audit · evaluationLog · alerts · contador único de ids                 │
├──────────────────────────────────────────────────────────────────────────┤
│ Dominio   types.ts (Member, Student, Professor, Course, Project, ...)    │
│           errors.ts (DomainError con su código HTTP)                     │
└──────────────────────────────────────────────────────────────────────────┘
```

**Por qué la cadena tiene este orden** (`src/projects.ts`). Una petición entra por el **Proxy**, así que una llamada negada se corta antes de cualquier otra capa: no se audita ni se notifica. La **auditoría** envuelve todo lo demás y solo registra lo que terminó bien. El **notificador** del Observer va pegado al servicio real, así que solo publica notas que de verdad se guardaron. Ninguna capa conoce a las demás: todas implementan `ProjectService` y reciben la siguiente por constructor.

### Estructura de archivos

```
src/
  types.ts               modelo del dominio
  errors.ts              DomainError con su código HTTP
  database.ts            Singleton: almacén en memoria
  members.ts             Factory Method: alta de estudiantes y profesores
  project-builder.ts     Builder: armado y validación de proyectos del ICCIS
  academic-service.ts    cursos, inscripciones, proyectos, notas y regla de cierre
  project-service.ts     interfaz ProjectService y servicio real (coreProjects)
  iccis-adapter.ts       Adapter del catálogo del ICCIS
  project-decorators.ts  Decorator: auditoría y aviso de riesgo
  project-proxy.ts       Proxy de protección por rol
  evaluation-events.ts   Observer: sujeto, notificador, bitácora y alerta de cierre
  project-roster.ts      Iterator sobre los estudiantes de un proyecto
  closing-policies.ts    Strategy de la regla de cierre
  projects.ts            composición de la cadena por petición
  app.ts                 rutas de Express
  server.ts              arranque (--seed carga datos de ejemplo)
  seed.ts                datos de ejemplo
tests/                   37 pruebas con node:test (ver sección 5)
scripts/demo.sh          demo end-to-end de los 9 patrones
scripts/demo-output.txt  salida real de la última ejecución de la demo
```

---

## 3. Los 9 patrones GoF en este sistema

| # | Patrón | Categoría | Dónde vive | Qué problema resuelve aquí |
|---|---|---|---|---|
| 1 | **Singleton** | Creacional | `src/database.ts` · `Database.getInstance()` | Sin base de datos externa, el seed, los creadores, el Builder, el proxy y los observadores tienen que leer y escribir **el mismo estado** y compartir **un único contador de ids**. Si cada módulo hiciera `new Database()`, un proyecto creado por el Builder no lo vería el proxy. El constructor privado impide crear un segundo almacén por error, y `reset()` deja el estado limpio entre pruebas. |
| 2 | **Factory Method** | Creacional | `src/members.ts` · `MemberCreator` → `StudentCreator`, `ProfessorCreator`; `creatorFor(role)` | `POST /members` recibe un rol en texto. Estudiantes y profesores comparten validaciones (nombre, email normalizado, país), pero cada uno tiene campos y tabla propios: el profesor exige especialidad y el estudiante nace con cursos y proyectos vacíos. `register()` fija los pasos comunes y cada subclase decide qué objeto crear y dónde guardarlo. Un rol nuevo (p. ej. investigador externo) es una subclase más; la ruta no cambia. |
| 3 | **Builder** | Creacional | `src/project-builder.ts` · `ProjectBuilder` | Un proyecto del ICCIS tiene campos opcionales (descripción, integrantes, fecha) y reglas que cruzan entidades: el director sale del curso, **un profesor dirige un solo proyecto** y los integrantes deben estar inscritos. El Builder arma el proyecto paso a paso (`titled().forCourse().withStudents()`) y `build()` valida todo junto, así que nunca se guarda un proyecto a medias. Tanto `POST /projects` como la importación del ICCIS pasan por él. |
| 4 | **Adapter** | Estructural | `src/iccis-adapter.ts` · `IccisCatalogAdapter` (adaptee `IccisCatalog`, target `ProjectCatalog`) | El catálogo del ICCIS **no se puede modificar** y usa su propio formato (`codigo`, `nombre`, `resumen`, `lineaInvestigacion`, fecha `DD/MM/AAAA`). El adaptador de objeto lo traduce al borrador que espera la UES (`title`, `description`, `startDate` ISO) y normaliza el código. `createApp()` recibe cualquier `ProjectCatalog`, de modo que en las pruebas o ante un cambio de proveedor se inyecta otro catálogo sin tocar las rutas. |
| 5 | **Decorator** | Estructural | `src/project-decorators.ts` · `ProjectServiceDecorator`, `AuditedProjects`, `RiskWarningProjects` | Hacían falta **auditoría** (quién cambió qué proyecto) y un **aviso temprano** (`warning` cuando un proyecto abierto llega al 30 % de notas menores de 70) sin tocar las reglas ya probadas de CP1. Cada decorador envuelve un `ProjectService`, sobreescribe solo lo que extiende y se apila en cualquier orden. También es el punto de enganche del Observer (`NotifyingProjects`). |
| 6 | **Proxy** | Estructural | `src/project-proxy.ts` · `ProjectAccessProxy` (proxy de protección) | El permiso depende del rol y de la relación con el proyecto: solo **el profesor a cargo** crea, inscribe o califica, y un estudiante solo **ve los proyectos en los que participa**. El proxy tiene la misma interfaz que el servicio, decide si la llamada sigue o responde 403, y filtra los listados. Al ser la capa externa, las llamadas negadas no dejan rastro en la auditoría. |
| 7 | **Observer** | Comportamiento | `src/evaluation-events.ts` · `EvaluationSubject`, `NotifyingProjects`, `EvaluationLogObserver`, `ClosingAlertObserver` | Registrar una nota debe disparar efectos secundarios (bitácora con promedio y estado, alerta al profesor y a los estudiantes cuando el proyecto se cierra) sin que el servicio de notas los conozca. El sujeto avisa a sus suscriptores. La alerta **reacciona al estado que dejó la regla de cierre** y no la vuelve a calcular. Si un observador falla, los demás reciben el evento igual. Agregar, por ejemplo, un aviso por correo es suscribir un observador nuevo. |
| 8 | **Iterator** | Comportamiento | `src/project-roster.ts` · `ProjectRoster` (agregado), `RosterIterator`, `CollectionIterator<T>` | El profesor necesita recorrer los integrantes de un proyecto **con su nota**, o solo los **pendientes de calificar**. Esos datos viven en tres sitios (ids del proyecto, evaluaciones y tabla de estudiantes). El agregado esconde esa estructura y solo ofrece `createIterator()` y `pendingIterator()` con `hasNext()`/`next()`. Cada recorrido tiene su propia posición y busca al estudiante solo cuando llega a él. |
| 9 | **Strategy** | Comportamiento | `src/closing-policies.ts` · `ClosingPolicy`, `FailingRatioPolicy`, `LowAveragePolicy`, contexto `ClosingRule` | El criterio de cierre es una **decisión académica que cambia**. CP1 fijó "50 % o más de notas menores de 70"; un comité puede preferir "promedio menor de 70", y las dos reglas dan resultados distintos con las mismas notas (75 y 66 cierran con la primera y no con la segunda). El servicio solo pregunta `closingRule.shouldClose(notas)`, y la política se cambia en ejecución con `PUT /closing-policy` sin redesplegar ni tocar el servicio. |

### Cómo colaboran (el valor de tenerlos juntos)

Una sola petición `POST /projects/:id/evaluations` atraviesa **cinco** de los nueve patrones: el **Proxy** valida que quien llama sea el profesor a cargo. **AuditedProjects** y **RiskWarningProjects** (Decorator) envuelven la llamada. **NotifyingProjects** publica el evento al **Observer**. El servicio real guarda la nota en el **Singleton** y consulta la **Strategy** activa para decidir si cierra. Ninguna de esas piezas importa a las otras. Así, cambiar la política de cierre no toca la alerta, y agregar una capa de caché no toca el proxy.

---

## 4. Cómo ejecutarlo

Requiere **Node.js 20 o superior** (probado con Node 24). `curl` para probar la API; `jq` o `python3` son opcionales y solo formatean la salida de la demo.

```bash
npm install
npm test                  # 37 pruebas con node:test
npm run test:coverage     # las mismas pruebas con reporte de cobertura
npm run typecheck         # TypeScript estricto (código y pruebas)

npm run dev               # API en http://localhost:3000 con datos de ejemplo (recarga en caliente)
npm run build && npm start              # producción: node dist/server.js, sin datos
npm run build && npm start -- --seed    # producción con datos de ejemplo

npm run demo              # demo end-to-end de los 9 patrones (puerto 3099, PORT=... para cambiarlo)
```

Los datos viven en memoria: al reiniciar el servidor se pierden.

### Demo end-to-end (`scripts/demo.sh`)

Levanta el servidor con los datos de ejemplo en segundo plano y recorre **una sección por patrón** (`=== Patrón: ... ===`) con peticiones `curl` reales. Para cada petición muestra el comando, el código HTTP comparado con el esperado y la respuesta formateada (con `jq`, `python3 -m json.tool` o texto plano). Al final baja el servidor. Comprueba 46 respuestas y sale con código 1 si alguna no es la esperada, así que también sirve como prueba de humo de la API.

```bash
./scripts/demo.sh                              # o npm run demo
./scripts/demo.sh | tee scripts/demo-output.txt
```

`scripts/demo-output.txt` guarda la salida completa de una ejecución real como evidencia.

### API

Las rutas de `/projects` y `PUT /closing-policy` exigen la cabecera **`X-User-Id`** con el id de un miembro registrado. Es identificación, no autenticación: sirve para mostrar el Proxy, no para producción. Los errores responden `{ "error": "..." }` con 400 (datos inválidos), 401 (sin identificar), 403 (sin permiso), 404 (no existe) o 409 (regla de negocio).

| Método | Ruta | Cuerpo / notas | Patrón principal |
|---|---|---|---|
| GET / POST | `/faculties` | `{ name }` | Singleton |
| POST | `/members` | `{ role: "student" \| "professor", name, email, country, specialty? }` | Factory Method |
| GET | `/students?country=Perú` | | |
| GET | `/students/without-project` | | |
| GET | `/professors` | | |
| GET / POST | `/courses` | `{ name, facultyId, professorId }` | |
| POST | `/courses/:id/students` | `{ studentId }` | |
| GET / POST | `/projects` | `{ title, courseId, description?, studentIds?, startDate? }` | Builder + Proxy |
| POST | `/projects/import` | `{ code: "ICCIS-001", courseId, studentIds? }` | Adapter |
| GET | `/projects/:id` | notas, promedio, estado y `warning` | Decorator + Proxy |
| GET | `/projects/:id/students?pending=true` | integrantes con su nota; `pending=true` deja solo los que no tienen | Iterator |
| POST | `/projects/:id/students` | `{ studentId }` | Proxy |
| POST | `/projects/:id/evaluations` | `{ studentId, score }` | Proxy, Decorator, Observer, Strategy |
| GET | `/audit` | cambios hechos a los proyectos | Decorator |
| GET | `/evaluation-log` | bitácora de notas registradas | Observer |
| GET | `/alerts` | alertas de proyectos cerrados | Observer |
| GET / PUT | `/closing-policy` | `{ policy: "failing-ratio" \| "low-average" }`, PUT solo para profesores | Strategy |

### Ejemplos con `curl`

Con `npm run dev` (puerto 3000) los datos de ejemplo tienen ids fijos: profesores **3** Ana Rojas y **4** Luis Prado; estudiantes **5** Sofía, **6** Mateo y **7** Valentina; cursos **8** Botánica amazónica (Ana; 5, 6, 7) y **9** Ciencia de datos (Luis; 6); proyecto **10** de Ana con los estudiantes 5, 6 y 7.

```bash
# Factory Method: alta de un profesor (exige specialty) y filtro de estudiantes por país
curl -X POST http://localhost:3000/members -H 'Content-Type: application/json' \
  -d '{"role": "professor", "name": "Carla Méndez", "email": "carla@ues.edu", "country": "Ecuador", "specialty": "Salud pública"}'
curl -G http://localhost:3000/students --data-urlencode 'country=Perú'

# Adapter + Builder: Luis importa ICCIS-002 a su curso 9 con Mateo
curl -X POST http://localhost:3000/projects/import -H 'Content-Type: application/json' -H 'X-User-Id: 4' \
  -d '{"code": "ICCIS-002", "courseId": 9, "studentIds": [6]}'

# Proxy: Sofía (estudiante) solo ve los proyectos donde participa; si intenta calificar recibe 403
curl http://localhost:3000/projects -H 'X-User-Id: 5'
curl -X POST http://localhost:3000/projects/10/evaluations -H 'Content-Type: application/json' -H 'X-User-Id: 5' \
  -d '{"studentId": 5, "score": 100}'

# Decorator + Observer + Strategy: Ana califica en su proyecto 10
curl -X POST http://localhost:3000/projects/10/evaluations -H 'Content-Type: application/json' -H 'X-User-Id: 3' \
  -d '{"studentId": 5, "score": 85}'
curl http://localhost:3000/audit
curl http://localhost:3000/evaluation-log

# Iterator: integrantes del proyecto 10 que aún no tienen nota
curl 'http://localhost:3000/projects/10/students?pending=true' -H 'X-User-Id: 3'

# Strategy: consultar y cambiar la política de cierre (solo profesores)
curl http://localhost:3000/closing-policy
curl -X PUT http://localhost:3000/closing-policy -H 'Content-Type: application/json' -H 'X-User-Id: 3' \
  -d '{"policy": "low-average"}'
curl http://localhost:3000/alerts
```

---

## 5. Cobertura de pruebas

**37 pruebas** con `node:test` (sin dependencias de testing externas) en 7 archivos. Todas pasan, igual que el chequeo de tipos estricto (`strict`, `noUncheckedIndexedAccess`). Cada prueba parte de un almacén limpio (`Database.reset()` vía `tests/helpers.ts`).

| Archivo | Pruebas | Qué cubre |
|---|---:|---|
| `tests/database.test.ts` | 2 | Singleton: `getInstance()` siempre devuelve la misma instancia y lo guardado por una referencia se ve por otra. |
| `tests/members.test.ts` | 4 | Factory Method: alta de estudiante y de profesor en su tabla, país obligatorio, rol desconocido. |
| `tests/project-builder.test.ts` | 5 | Builder: proyecto abierto dirigido por el profesor del curso, título y curso obligatorios, un proyecto por profesor, integrantes inscritos, vínculo proyecto–estudiante. |
| `tests/evaluations.test.ts` | 5 | Regla de cierre de CP1 (abierto por debajo del 50 %, cerrado al llegar), proyecto cerrado rechaza notas, validación de nota y estudiante, estudiantes sin proyecto. |
| `tests/structural.test.ts` | 7 | Adapter (traducción del registro del ICCIS, catálogo inyectable, código inexistente), Decorator (auditoría solo de lo que tuvo éxito, aviso de riesgo, apilado en cualquier orden), Proxy (solo el profesor a cargo cambia; el estudiante solo lee lo suyo). |
| `tests/behavioral.test.ts` | 12 | Observer (bitácora con estado posterior, alerta una sola vez, alerta según la política que cerró, desuscripción y observador que falla, la cadena solo publica lo que el proxy deja pasar), Iterator (orden de llegada con nota o `null`, iterador de pendientes, recorridos independientes y snapshot), Strategy (las políticas discrepan con las mismas notas, cambio en ejecución, política desconocida y proyecto cerrado que sigue cerrado) y API de CP3. |
| `tests/api.test.ts` | 2 | Flujo HTTP completo contra la app Express levantada en un puerto efímero: facultad → miembros → curso → proyecto → cierre; identidad por `X-User-Id`, importación del ICCIS, aviso de riesgo y auditoría. |

Cobertura medida con `npm run test:coverage` (cobertura nativa de Node) sobre `src/`:

| Líneas | Ramas | Funciones |
|---:|---:|---:|
| 97,6 % | 95,1 % | 93,8 % |

`seed.ts` y `server.ts` (arranque y datos de ejemplo) no los importan las pruebas. Los ejercita la demo, que además comprueba **46 respuestas HTTP** contra el servidor real.

---

## 6. Limitaciones conocidas

- **Persistencia en memoria.** El Singleton es el único punto de acceso a los datos. Pasar a una base real implicaría reemplazar `Database` por un repositorio con la misma forma, sin tocar la cadena de patrones.
- **`X-User-Id` no es autenticación.** En producción el Proxy recibiría la identidad desde un token verificado (JWT/OIDC). Su lógica de permisos no cambiaría.
- **La política de cierre es global.** La comparten todos los proyectos. Una mejora natural sería guardarla por facultad o por proyecto; el contexto `ClosingRule` ya la aísla del servicio.
- **El aviso de riesgo usa siempre el umbral del 30 % de notas bajas**, aunque la política activa sea `low-average`. Además, `GET /projects` (listado) no lleva `warning`, solo `GET /projects/:id` y el registro de notas.

---

## 7. Reflexión: los patrones fuera del aula

Un sistema académico o un ERP universitario no se escribe una vez.
Lo mantienen durante años equipos que cambian, mientras cambian los reglamentos, los convenios con otras instituciones y los sistemas vecinos. Aquí eso se ve en piezas concretas.
La regla de cierre es una decisión de un comité y ya tiene dos versiones: con **Strategy** cambiarla es una configuración, no una modificación del servicio de notas.
El ICCIS es un sistema ajeno que la UES no controla: con el **Adapter**, si mañana cambia su formato o se integra otra fuente, el impacto queda en un solo archivo.
Auditoría, permisos y alertas son exigencias que llegan con el tiempo (control interno, protección de datos, quejas de estudiantes).
Con **Decorator**, **Proxy** y **Observer** se agregaron sin reescribir ni volver a probar las reglas de CP1, que siguen intactas.
El costo es real: más clases e indirección, y un orden de composición que hay que documentar (por eso `projects.ts` explica el suyo), pero se paga una vez.
Con acoplamiento alto, en cambio, cada cambio de reglamento obliga a tocar código central y aumenta el riesgo de romper algo.
En un equipo profesional, el valor de estos patrones es que permiten cambiar una parte del sistema sin miedo a romper las demás.
