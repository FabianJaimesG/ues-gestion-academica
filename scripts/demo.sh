#!/usr/bin/env bash
# Demo end-to-end de los 9 patrones GoF de ues-gestion-academica.
#
# Levanta la API con los datos de ejemplo (src/seed.ts), recorre una sección
# por patrón con peticiones curl reales, comprueba el código HTTP de cada una
# y al final baja el servidor. Sale con código 1 si alguna respuesta no es la
# esperada, así que también sirve como prueba de humo.
#
# Uso:   ./scripts/demo.sh                      (puerto 3099 por defecto)
#        PORT=4000 ./scripts/demo.sh
#        ./scripts/demo.sh | tee scripts/demo-output.txt
#        BASE=https://ues-gestion-academica.vercel.app ./scripts/demo.sh
#             (contra una API ya desplegada; necesita datos recién sembrados)
#
# Datos de ejemplo (ids fijos porque el seed es determinista):
#   facultades 1 Ciencias de la Salud, 2 Ingeniería
#   profesores 3 Ana Rojas (Botánica), 4 Luis Prado (Ciencia de datos)
#   estudiantes 5 Sofía, 6 Mateo, 7 Valentina
#   cursos 8 Botánica amazónica (Ana: 5, 6, 7), 9 Ciencia de datos (Luis: 6)
#   proyecto 10 "Plantas medicinales..." (Ana, estudiantes 5, 6, 7)
# Los ids que se crean durante la demo se leen de las respuestas.

set -uo pipefail

cd "$(dirname "$0")/.."

PORT="${PORT:-3099}"
EXTERNAL_BASE="${BASE:-}"
BASE="${BASE:-http://localhost:$PORT}"
SERVER_LOG="$(mktemp)"
SERVER_PID=""
CHECKS=0
FAILED=0
LAST=""

# ---------------------------------------------------------------- utilidades

# Formateador de JSON: jq si está, si no python3, si no texto plano.
if command -v jq >/dev/null 2>&1; then
  FMT=(jq .)
elif command -v python3 >/dev/null 2>&1; then
  FMT=(python3 -m json.tool --no-ensure-ascii)
else
  FMT=(cat)
fi

format() {
  # Si el cuerpo no es JSON válido, se muestra tal cual.
  printf '%s\n' "$1" | "${FMT[@]}" 2>/dev/null || printf '%s\n' "$1"
}

stop_server() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null
    wait "$SERVER_PID" 2>/dev/null
  fi
  rm -f "$SERVER_LOG"
}
trap stop_server EXIT

section() {
  echo
  echo "=================================================================="
  echo "=== Patrón: $1 ==="
  echo "=================================================================="
  shift
  for line in "$@"; do echo "# $line"; done
}

step() {
  echo
  echo "--- $1"
}

# call ESPERADO MÉTODO RUTA [X-User-Id] [CUERPO JSON]
# Muestra el curl equivalente, el código HTTP (contra el esperado) y la
# respuesta formateada. El cuerpo queda en $LAST para leer campos con field().
call() {
  local expected=$1 method=$2 path=$3 user=${4:-} body=${5:-}
  local args=(-s -X "$method" "$BASE$path" -w $'\n%{http_code}')
  local shown="curl -X $method $BASE$path"

  if [[ -n "$user" ]]; then
    args+=(-H "X-User-Id: $user")
    shown+=" -H 'X-User-Id: $user'"
  fi
  if [[ -n "$body" ]]; then
    args+=(-H 'Content-Type: application/json' -d "$body")
    shown+=" -H 'Content-Type: application/json' -d '$body'"
  fi

  echo "\$ $shown"
  local out status
  out=$(curl "${args[@]}")
  status=${out##*$'\n'}
  LAST=${out%$'\n'*}

  CHECKS=$((CHECKS + 1))
  if [[ "$status" == "$expected" ]]; then
    echo "HTTP $status (esperado $expected) OK"
  else
    echo "HTTP $status (esperado $expected) FALLO"
    FAILED=$((FAILED + 1))
  fi
  format "$LAST"
}

# field CAMPO: lee un campo de la última respuesta (o "length" de un arreglo).
field() {
  printf '%s' "$LAST" | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const v = JSON.parse(s)[process.argv[1]];
      console.log(typeof v === "object" ? JSON.stringify(v) : String(v));
    });' "$1"
}

# ------------------------------------------------------ arranque del servidor

if [[ -n "$EXTERNAL_BASE" ]]; then
  echo "Usando la API ya desplegada en $BASE (no se levanta servidor local)"
elif curl -s -o /dev/null "$BASE/faculties"; then
  echo "Ya hay algo escuchando en el puerto $PORT. Usa otro: PORT=4000 $0" >&2
  exit 1
else
  echo "Levantando la API en $BASE con datos de ejemplo (node --import tsx src/server.ts --seed)..."
  PORT="$PORT" node --import tsx src/server.ts --seed >"$SERVER_LOG" 2>&1 &
  SERVER_PID=$!

  for _ in $(seq 1 50); do
    curl -s -o /dev/null "$BASE/faculties" && break
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "El servidor no arrancó:" >&2
      cat "$SERVER_LOG" >&2
      exit 1
    fi
    sleep 0.2
  done
  echo "Servidor listo: $(head -n 1 "$SERVER_LOG")"
fi
echo "Formateador de JSON: ${FMT[*]}"

# =================================================================== CP1

section "Singleton (creacional) - src/database.ts, Database.getInstance()" \
  "Todos los módulos (seed, servicios, creadores, observadores) escriben en el MISMO" \
  "almacén en memoria. Lo que creó el seed al arrancar es lo que leen las rutas, y" \
  "hay un único contador de ids para todas las entidades."

step "Las facultades y cursos que creó src/seed.ts están en el almacén que leen las rutas"
call 200 GET /faculties
call 200 GET /courses

step "Una facultad nueva toma el siguiente id del contador compartido (el seed llegó al 10)"
call 201 POST /faculties "" '{"name": "Ciencias Sociales"}'
FACULTY_ID=$(field id)
echo "# -> id $FACULTY_ID: el contador es uno solo para facultades, miembros, cursos y proyectos."

# -------------------------------------------------------------------------

section "Factory Method (creacional) - src/members.ts, MemberCreator / creatorFor(role)" \
  "POST /members recibe un rol y creatorFor() elige el creador concreto." \
  "MemberCreator.register() valida lo común (nombre, email, país); cada subclase" \
  "decide qué miembro construir y en qué tabla guardarlo."

step "Profesora: ProfessorCreator exige especialidad y guarda en la tabla de profesores"
call 201 POST /members "" '{"role": "professor", "name": "Carla Méndez", "email": "Carla.Mendez@UES.edu", "country": "Ecuador", "specialty": "Salud pública"}'
CARLA=$(field id)
echo "# -> el email queda en minúsculas (paso común de la clase base)."

step "Estudiantes: StudentCreator crea el miembro con cursos y proyectos vacíos"
call 201 POST /members "" '{"role": "student", "name": "Camila Torres", "email": "camila@ues.edu", "country": "Colombia"}'
CAMILA=$(field id)
call 201 POST /members "" '{"role": "student", "name": "Diego Arce", "email": "diego@ues.edu", "country": "Brasil"}'
DIEGO=$(field id)

step "Cada creador aplica su propia regla: un profesor sin especialidad se rechaza"
call 400 POST /members "" '{"role": "professor", "name": "Sin Especialidad", "email": "x@ues.edu", "country": "Perú"}'

step "Un rol que no tiene creador se rechaza sin tocar ninguna clase concreta"
call 400 POST /members "" '{"role": "admin", "name": "Root", "email": "root@ues.edu", "country": "Perú"}'

step "Los miembros quedaron en tablas distintas: filtro de estudiantes por país"
call 200 GET "/students?country=Brasil"

# -------------------------------------------------------------------------

section "Builder (creacional) - src/project-builder.ts, ProjectBuilder" \
  "createProject() arma el proyecto paso a paso (titled, forCourse, withStudents," \
  "startingOn) y build() valida todas las reglas del ICCIS de una vez: profesor del" \
  "curso como director, un proyecto por profesor y estudiantes inscritos en el curso."

step "Regla del ICCIS: los estudiantes deben estar inscritos en el curso (Sofía no está en el 9)"
call 400 POST /projects 4 '{"title": "Modelos de predicción de crecidas del río", "courseId": 9, "studentIds": [5]}'

step "Luis (4) crea el proyecto de su curso 9 con Mateo (6); el director sale del curso"
call 201 POST /projects 4 '{"title": "Modelos de predicción de crecidas del río", "courseId": 9, "studentIds": [6, 6], "startDate": "2026-11-20"}'
LUIS_PROJECT=$(field id)
echo "# -> professorId 4 lo puso build(); studentIds sin duplicados lo hizo withStudents()."

step "build() exige título"
call 400 POST /projects 4 '{"courseId": 9}'

step "Regla del ICCIS: un profesor solo dirige un proyecto (Ana ya dirige el 10)"
call 409 POST /projects 3 '{"title": "Segundo proyecto de Ana", "courseId": 8}'

# =================================================================== CP2

section "Adapter (estructural) - src/iccis-adapter.ts, IccisCatalogAdapter" \
  "El catálogo del ICCIS habla otro idioma (codigo, nombre, resumen," \
  "lineaInvestigacion, fechaInicio DD/MM/AAAA). El adaptador lo traduce al borrador" \
  "que espera la UES y POST /projects/import lo pasa por el mismo Builder y Proxy."

step "Carla (nueva profesora) abre un curso e inscribe a Camila y Diego"
call 201 POST /courses "" "{\"name\": \"Salud comunitaria amazónica\", \"facultyId\": $FACULTY_ID, \"professorId\": $CARLA}"
CARLA_COURSE=$(field id)
call 200 POST "/courses/$CARLA_COURSE/students" "" "{\"studentId\": $CAMILA}"
call 200 POST "/courses/$CARLA_COURSE/students" "" "{\"studentId\": $DIEGO}"

step "Importa ICCIS-002 (en minúsculas y con espacios: el adaptador normaliza el código)"
call 201 POST /projects/import "$CARLA" "{\"code\": \" iccis-002 \", \"courseId\": $CARLA_COURSE, \"studentIds\": [$CAMILA, $DIEGO]}"
CARLA_PROJECT=$(field id)
echo "# -> nombre -> title, resumen + línea -> description, 16/11/2026 -> 2026-11-16."

step "Un código que no existe en el ICCIS responde 404"
call 404 POST /projects/import "$CARLA" "{\"code\": \"ICCIS-999\", \"courseId\": $CARLA_COURSE}"

# -------------------------------------------------------------------------

section "Decorator (estructural) - src/project-decorators.ts, AuditedProjects / RiskWarningProjects" \
  "Se envuelve el servicio real sin cambiarlo: AuditedProjects deja constancia de" \
  "quién cambió qué proyecto y RiskWarningProjects añade 'warning' cuando un proyecto" \
  "abierto llega al 30 % de notas menores de 70."

step "Ana (3) califica a Sofía (5) y Mateo (6): 0 % de notas bajas, sin aviso"
call 201 POST /projects/10/evaluations 3 '{"studentId": 5, "score": 85}'
call 201 POST /projects/10/evaluations 3 '{"studentId": 6, "score": 90}'

step "Valentina (7) saca 60: 1 de 3 notas bajas (33 %), sigue abierto pero llega el aviso"
call 201 POST /projects/10/evaluations 3 '{"studentId": 7, "score": 60}'

step "El aviso también decora las lecturas"
call 200 GET /projects/10 3

step "La auditoría registró cada cambio con su autor"
call 200 GET /audit
AUDIT_BEFORE=$(field length)

# -------------------------------------------------------------------------

section "Proxy (estructural) - src/project-proxy.ts, ProjectAccessProxy" \
  "Proxy de protección con la misma interfaz que el servicio: solo el profesor a" \
  "cargo cambia un proyecto y un estudiante solo ve los proyectos en los que está." \
  "Es la capa más externa, así que una llamada negada no llega a ninguna otra."

step "Sin X-User-Id no hay identidad"
call 401 GET /projects

step "Sofía (estudiante 5) lista proyectos: solo ve el 10, donde participa"
call 200 GET /projects 5

step "Sofía no puede leer el proyecto de Luis, donde no participa"
call 403 GET "/projects/$LUIS_PROJECT" 5

step "Sofía no puede ponerse nota"
call 403 POST /projects/10/evaluations 5 '{"studentId": 5, "score": 100}'

step "Luis (4) es profesor, pero no el de este proyecto"
call 403 POST /projects/10/students 4 '{"studentId": 6}'

step "Las llamadas negadas no llegaron a la auditoría (la cuenta no cambió)"
call 200 GET /audit
echo "# -> entradas de auditoría antes: $AUDIT_BEFORE, después: $(field length)"

# =================================================================== CP3

section "Observer (comportamiento) - src/evaluation-events.ts, EvaluationSubject" \
  "NotifyingProjects publica cada nota guardada y el sujeto avisa a sus" \
  "observadores sin saber qué hacen: EvaluationLogObserver lleva la bitácora y" \
  "ClosingAlertObserver alerta cuando una nota cierra el proyecto."

step "La bitácora ya tiene las 3 notas del proyecto 10, con promedio y estado de cada momento"
call 200 GET /evaluation-log

step "Todavía no hay alertas: ningún proyecto se ha cerrado"
call 200 GET /alerts

step "Luis califica a Mateo con 50 en su proyecto: 100 % de notas bajas, se cierra"
call 201 POST "/projects/$LUIS_PROJECT/evaluations" 4 '{"studentId": 6, "score": 50}'

step "ClosingAlertObserver reaccionó al cierre: alerta para el profesor y los estudiantes"
call 200 GET /alerts

step "Un proyecto cerrado ya no admite notas (409); no se publica nada nuevo"
call 409 POST "/projects/$LUIS_PROJECT/evaluations" 4 '{"studentId": 6, "score": 95}'
call 200 GET /evaluation-log
echo "# -> entradas en la bitácora: $(field length) (3 del proyecto 10 + 1 del proyecto $LUIS_PROJECT)"

# -------------------------------------------------------------------------

section "Iterator (comportamiento) - src/project-roster.ts, ProjectRoster / RosterIterator" \
  "ProjectRoster guarda los estudiantes de un proyecto con su nota y solo deja" \
  "recorrerlos con hasNext()/next(). createIterator() da todos en orden de llegada;" \
  "pendingIterator() solo los que aún no tienen nota."

step "Carla califica a Camila con 75 en el proyecto importado del ICCIS"
call 201 POST "/projects/$CARLA_PROJECT/evaluations" "$CARLA" "{\"studentId\": $CAMILA, \"score\": 75}"

step "Recorrido completo: Camila con su nota, Diego con null"
call 200 GET "/projects/$CARLA_PROJECT/students" "$CARLA"

step "Recorrido de pendientes: solo Diego"
call 200 GET "/projects/$CARLA_PROJECT/students?pending=true" "$CARLA"

step "La ruta pasa primero por el Proxy: un estudiante ajeno no puede recorrer la lista"
call 403 GET "/projects/$CARLA_PROJECT/students" 5

# -------------------------------------------------------------------------

section "Strategy (comportamiento) - src/closing-policies.ts, ClosingRule / ClosingPolicy" \
  "La regla de cierre es intercambiable en ejecución. failing-ratio (regla de CP1," \
  "por defecto) cierra con 50 % o más de notas menores de 70; low-average cierra" \
  "cuando el promedio baja de 70. El servicio solo pregunta shouldClose()."

step "Política activa y disponibles"
call 200 GET /closing-policy

step "Solo un profesor puede cambiarla"
call 403 PUT /closing-policy 5 '{"policy": "low-average"}'
call 400 PUT /closing-policy "$CARLA" '{"policy": "no-existe"}'

step "Carla cambia a low-average"
call 200 PUT /closing-policy "$CARLA" '{"policy": "low-average"}'

step "Diego saca 66: 1 de 2 notas bajas (50 %). Con failing-ratio el proyecto se cerraría"
echo "# (como le pasó al de Luis), pero el promedio es (75 + 66) / 2 = 70.5 y con"
echo "# low-average sigue ABIERTO. RiskWarningProjects sigue avisando del 50 %."
call 201 POST "/projects/$CARLA_PROJECT/evaluations" "$CARLA" "{\"studentId\": $DIEGO, \"score\": 66}"

step "Sin alerta nueva: el observador reacciona al estado que dejó la política activa"
call 200 GET /alerts
echo "# -> alertas: $(field length)"

step "Se restaura la política por defecto"
call 200 PUT /closing-policy "$CARLA" '{"policy": "failing-ratio"}'

# ------------------------------------------------------------------ cierre

echo
echo "=================================================================="
echo "Comprobaciones: $((CHECKS - FAILED)) de $CHECKS con el código HTTP esperado."
[[ -n "$SERVER_PID" ]] && echo "Bajando el servidor (pid $SERVER_PID)."
stop_server
SERVER_PID=""
if [[ $FAILED -gt 0 ]]; then
  echo "Resultado: FALLO ($FAILED respuestas inesperadas)"
  exit 1
fi
echo "Resultado: OK"
