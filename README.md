# UES · Gestión académica

Backend en **TypeScript + Express** para la **Universidad Élite Suramericana (UES)** y su centro de investigación, el **ICCIS**. Aplica de forma integrada los **9 patrones de diseño GoF** (3 creacionales, 3 estructurales y 3 de comportamiento) sobre un mismo servicio académico.

Proyecto de Aplicación (evaluación final) de la materia *Patrones de Desarrollo de Software* — Corporación Universitaria de Asturias.

## 📦 Entrega

| | |
|---|---|
| **Aplicación en línea** | API: https://ues-gestion-academica.vercel.app · **Panel web de pruebas: https://ues-gestion-academica.vercel.app/app** |
| **Punto de ejecución** | [Cómo ejecutarlo](#cómo-ejecutarlo) (Node.js 20+: `npm install`, `npm test`, `npm run dev`, `npm run demo`) y [Panel de pruebas](#panel-de-pruebas-frontend) |
| **Video de explicación** | **https://youtu.be/v4xDlN0OM8g** (YouTube, 4:55, incluye el panel de pruebas) · versión anterior sin el panel: https://youtu.be/b5aZ6DHNlc8 |
| **Informe (PDF)** | [`docs/proyecto-aplicacion-entrega.pdf`](docs/proyecto-aplicacion-entrega.pdf) (versión vigente, la misma subida al campus: panel con tutorial, permisos visibles y video actual) |

Esta sección se mantiene al día: si algo de la entrega se actualiza, el enlace vigente queda aquí.

---

## ¿Qué hace?

- **Registro académico**: facultades, cursos, profesores y estudiantes.
- **Proyectos del ICCIS**: se crean con reglas propias (un profesor dirige un solo proyecto, los integrantes deben estar inscritos en el curso) o se importan directo del catálogo del ICCIS.
- **Evaluación**: una nota (0–100) por estudiante y proyecto. El proyecto **se cierra solo** según una regla configurable; después de cerrado no admite notas nuevas.
- **Control**: permisos por rol, auditoría de cambios, bitácora de notas y alertas de cierre.

---

## Los 9 patrones, de un vistazo

| # | Patrón | Categoría | Archivo | Para qué sirve aquí |
|---|---|---|---|---|
| 1 | **Singleton** | Creacional | `database.ts` | Un único almacén en memoria compartido por todo el sistema. |
| 2 | **Factory Method** | Creacional | `members.ts` | Da de alta estudiantes y profesores según el rol recibido. |
| 3 | **Builder** | Creacional | `project-builder.ts` | Arma un proyecto paso a paso y valida todo junto antes de guardarlo. |
| 4 | **Adapter** | Estructural | `iccis-adapter.ts` | Traduce el formato del catálogo del ICCIS al que usa la UES. |
| 5 | **Decorator** | Estructural | `project-decorators.ts` | Agrega auditoría y aviso de riesgo sin tocar las reglas base. |
| 6 | **Proxy** | Estructural | `project-proxy.ts` | Filtra qué puede ver y hacer cada rol (profesor/estudiante). |
| 7 | **Observer** | Comportamiento | `evaluation-events.ts` | Avisa (bitácora, alertas) cuando se registra una nota, sin acoplarse al servicio de notas. |
| 8 | **Iterator** | Comportamiento | `project-roster.ts` | Recorre los integrantes de un proyecto, con o sin nota. |
| 9 | **Strategy** | Comportamiento | `closing-policies.ts` | La regla de cierre del proyecto se cambia en caliente, sin redesplegar. |

Una sola petición (`POST /projects/:id/evaluations`) atraviesa **5 de los 9** en cadena: Proxy → Decorator (auditoría + riesgo) → Observer → Singleton → Strategy. Cada capa recibe la siguiente por constructor (`src/projects.ts`) y no conoce su implementación, así que cambiar una no rompe las demás; eso sí, varias acceden directamente al Singleton (`Database`) o al Strategy (`closingRule`) para leer o guardar estado, una dependencia que queda fuera de la cadena.

---

## Cómo ejecutarlo

Requiere Node.js 20+ (probado con Node 24).

```bash
npm install
npm test                  # 41 pruebas
npm run typecheck         # TypeScript estricto

npm run dev               # API en http://localhost:3000 con datos de ejemplo y panel en /app
npm run demo              # demo end-to-end de los 9 patrones (46 peticiones reales)
```

Los datos viven en memoria: se reinician cada vez que arranca el servidor. La salida real de la demo queda guardada en `scripts/demo-output.txt`.

### Panel de pruebas (frontend)

**https://ues-gestion-academica.vercel.app/app** (en local: http://localhost:3000/app con `npm run dev`).

Una página sin frameworks (`public/app/`) para probar la API desde el navegador, sin `curl`. **Al abrirla arranca un
tutorial paso a paso** (también con el botón «▶ Tutorial paso a paso»): oscurece la pantalla, ilumina la parte que se
usa y explica qué se hace, cómo y qué pasó, con acciones reales sobre la API. Por ejemplo: Sofía (estudiante) y Luis
(profesor de otro curso) intentan calificar y el Proxy los rechaza; solo Ana, que está a cargo del proyecto, puede.


- **Actuar como** profesora, profesor o estudiante (envía la cabecera `X-User-Id`). Antes de enviar, el panel avisa si esa
  persona puede calificar o cambiar la regla, y por qué.
- **Proyecto del ICCIS** con estado, promedio, % de notas bajo 70, aviso de riesgo (Decorator) e integrantes (Iterator).
- **Registrar notas**, **cambiar la regla de cierre** en caliente (Strategy), **importar del ICCIS** (Adapter) y **registrar
  personas** según su rol (Factory Method).
- **Alertas y bitácora** (Observer) y **auditoría** (Decorator).
- **Verificación automática**: 11 pasos que recorren los 9 patrones y verifican cada respuesta (código HTTP y
  contenido), uno a uno o con «Ejecutar todo». Para abrir el panel sin el tutorial: `/app?sin-tutorial`.
- **Reiniciar datos** (`POST /demo/reset`): vuelve a los datos de ejemplo. Esta ruta solo existe en el modo de
  demostración (`npm run dev` y el despliegue), con `createApp(catalog, { demo: true })`.

### Demo en línea

La API está desplegada en Vercel: **https://ues-gestion-academica.vercel.app**. Arranca con los mismos datos de
ejemplo de `src/seed.ts`. Las rutas que actúan en nombre de alguien piden la cabecera `X-User-Id`: `3` es la
profesora Ana Rojas y `5` es la estudiante Sofía Lima.

```bash
curl https://ues-gestion-academica.vercel.app/
curl https://ues-gestion-academica.vercel.app/projects -H 'X-User-Id: 3'
curl https://ues-gestion-academica.vercel.app/closing-policy
curl -X POST https://ues-gestion-academica.vercel.app/demo/reset   # vuelve a los datos de ejemplo

# La demo completa contra la API desplegada (necesita datos recién sembrados)
BASE=https://ues-gestion-academica.vercel.app npm run demo
```

El despliegue usa `api/index.js`, que exporta la app compilada en `dist/` con los datos ya cargados, y `vercel.json`,
que reescribe todas las rutas a esa función; el panel se sirve como archivo estático desde `public/app`. Como los datos están en memoria, se reinician cuando la función arranca
en frío, y cualquier visitante puede modificarlos mientras tanto. Es un entorno de demostración, no de producción.

---

## Pruebas y cobertura

**41 pruebas** (`node:test`, sin librerías externas), todas en verde: Singleton, Factory Method, Builder, Adapter, Decorator, Proxy, Observer, Iterator y Strategy, 2 pruebas de flujo HTTP completo y 4 del modo demo (reinicio y estado por navegador).

| Líneas | Ramas | Funciones |
|---:|---:|---:|
| 97,2 % | 95,3 % | 93,5 % |

---

## Limitaciones conocidas

- Persistencia **en memoria** (no hay base de datos real todavía).
- `X-User-Id` identifica al usuario pero no es autenticación real (en producción sería un JWT).
- `GET /audit`, `GET /evaluation-log` y `GET /alerts` no exigen `X-User-Id`: cualquiera ve las notas, alertas y auditoría de todos los proyectos. Tampoco lo piden `POST /courses/:id/students`, `POST /faculties`, `POST /courses` ni `POST /members` (cualquiera puede registrarse como profesor y, con ese rol, cambiar la política de cierre).
- La regla de cierre es global para todos los proyectos, no por facultad o por proyecto.

---

## Por qué importa fuera del aula

Un sistema académico lo mantienen años equipos que cambian, con reglamentos y sistemas vecinos que también cambian. Por eso cada patrón resuelve un problema de *mantenimiento*, no solo de diseño: la regla de cierre cambia con **Strategy** sin tocar el servicio de notas; el formato ajeno del ICCIS se aísla con **Adapter**; auditoría, permisos y alertas se agregaron con **Decorator**, **Proxy** y **Observer** sin reescribir ni volver a probar las reglas ya validadas.
