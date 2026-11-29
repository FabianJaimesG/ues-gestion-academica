// Panel de pruebas de la API de la UES. Sin dependencias: habla con la misma API
// (mismo origen) que sirve este archivo, en local (npm run dev) o en Vercel.

const PROJECT_ID = 10;
const people = new Map(); // id -> { name, role }
let actor = 3; // Ana Rojas, profesora a cargo del proyecto 10
let activeTab = 'alerts';
let lastProject = null; // último proyecto leído (para saber quién está a cargo)

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Estado propio de este navegador: la API lo devuelve en X-Demo-State y el panel lo
// reenvía en cada petición. Así cada visitante tiene su propia copia de los datos y
// la demo funciona aunque Vercel atienda cada petición con una instancia distinta.
const STATE_KEY = 'ues-demo-state';
let demoState = null;
try { demoState = sessionStorage.getItem(STATE_KEY); } catch { /* sin almacenamiento */ }

function keepState(value) {
  if (!value) return;
  demoState = value;
  try { sessionStorage.setItem(STATE_KEY, value); } catch { /* sin almacenamiento */ }
}

async function api(method, path, body, user) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (user !== undefined) headers['X-User-Id'] = String(user);
  if (demoState) headers['X-Demo-State'] = demoState;
  const res = await fetch(path, { method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
  keepState(res.headers.get('X-Demo-State'));
  let data = null;
  try { data = await res.json(); } catch { /* respuesta sin cuerpo JSON */ }
  return { status: res.status, data };
}

// Mensajes de la API (en inglés) traducidos para el panel.
function explain(error) {
  const m = String(error ?? '');
  if (m.includes('do not have access')) return 'Sin acceso: solo el profesor a cargo modifica el proyecto.';
  if (m.includes('only professors')) return 'Solo un profesor puede cambiar la regla de cierre.';
  if (m.includes('already has a project')) return 'Ese profesor ya dirige un proyecto (regla del ICCIS).';
  if (m.includes('closed')) return 'El proyecto está cerrado: ya no admite notas.';
  if (m.includes('not enrolled')) return 'El estudiante no está inscrito en el curso.';
  if (m.includes('ICCIS project')) return 'Ese código no existe en el catálogo del ICCIS.';
  return m || 'Error';
}

const POLICY_ES = {
  'failing-ratio': ['Mitad o más bajo 70', 'Cierra si el 50 % o más de las notas son menores de 70 (regla original).'],
  'low-average': ['Promedio bajo 70', 'Cierra si el promedio del grupo queda por debajo de 70.'],
};
const ACTION_ES = { createProject: 'creó un proyecto', addStudent: 'agregó un integrante', addEvaluation: 'registró una nota' };
const nameOf = (id) => people.get(id)?.name ?? `#${id}`;
const fmt = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 1 }));
const when = (iso) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function flash(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1100);
}

// ------------------------------------------------------------ personas

async function loadPeople() {
  const profs = await api('GET', '/professors');
  const studs = await api('GET', '/students');
  people.clear();
  for (const p of profs.data ?? []) people.set(p.id, { name: p.name, role: 'professor' });
  for (const s of studs.data ?? []) people.set(s.id, { name: s.name, role: 'student' });
  renderWho();
}

function relation(id) {
  const p = people.get(id);
  if (!p) return '';
  if (p.role === 'professor') return lastProject && lastProject.professorId === id ? 'A cargo del proyecto' : 'Profesor de otro curso';
  return lastProject && lastProject.studentIds.includes(id) ? 'Integrante del proyecto' : 'Estudiante';
}

function renderWho() {
  const who = $('who');
  who.innerHTML = '';
  for (const [id, p] of people) {
    const b = document.createElement('button');
    b.className = id === actor ? 'on' : '';
    b.dataset.id = id;
    const charge = p.role === 'professor' && lastProject?.professorId === id;
    b.innerHTML = `<b>${esc(p.name)}</b><span>${p.role === 'professor' ? 'Profesor' : 'Estudiante'} · id ${id}</span>`
      + `<em class="${charge ? 'lead-tag' : ''}">${esc(relation(id))}</em>`;
    b.onclick = () => setActor(id);
    who.append(b);
  }
  renderPermission();
}

// Antes de enviar, el panel dice qué hará el Proxy con la persona elegida.
function renderPermission() {
  const box = $('perm');
  const btn = $('send-score');
  if (!box || !btn) return;
  const p = people.get(actor);
  const first = nameOf(actor).split(' ')[0];
  let ok = false;
  let text = '';
  if (!p) {
    text = 'Elija quién actúa en el paso 1.';
  } else if (p.role === 'professor' && lastProject?.professorId === actor) {
    ok = true;
    text = `<b>${esc(nameOf(actor))} puede calificar:</b> está a cargo de este proyecto.`;
  } else if (p.role === 'professor') {
    text = `<b>${esc(nameOf(actor))} no puede calificar:</b> es profesor, pero no está a cargo de este proyecto. El Proxy responderá 403.`;
  } else {
    text = `<b>${esc(nameOf(actor))} no puede calificar:</b> es estudiante; puede ver el proyecto, pero no ponerse notas. El Proxy responderá 403.`;
  }
  if (ok && lastProject?.status === 'closed') {
    ok = false;
    text = `<b>${esc(nameOf(actor))} está a cargo, pero el proyecto está cerrado:</b> ya no admite notas (409).`;
  }
  box.className = `perm ${ok ? 'yes' : 'no'}`;
  box.innerHTML = `<span class="perm-icon">${ok ? '✓' : '⛔'}</span><span>${text}</span>`;
  btn.textContent = ok ? `Registrar nota como ${first}` : `Intentar como ${first} (se espera rechazo)`;
  btn.className = ok ? 'btn primary' : 'btn warn';
  const pol = $('perm-policy');
  if (pol && p) {
    const can = p.role === 'professor';
    pol.className = `perm small ${can ? 'yes' : 'no'}`;
    pol.innerHTML = `<span class="perm-icon">${can ? '✓' : '⛔'}</span><span>${can ? `${esc(first)} puede cambiarla (es profesor).` : `${esc(first)} no puede cambiarla: solo un profesor (403).`}</span>`;
  }
}

// Un resultado viejo confunde: se borra al cambiar quién actúa o qué se va a enviar.
function clearResults(...ids) {
  for (const id of ids.length ? ids : ['score-result', 'policy-result', 'import-result', 'member-result']) $(id).hidden = true;
}

async function setActor(id) {
  if (id !== actor) clearResults();
  actor = id;
  renderWho();
  flash('who-card');
  await refreshProject();
}

// ------------------------------------------------------------ proyecto

async function refreshProject() {
  // Peticiones en serie: la demo guarda los datos en memoria y conviene que todas
  // lleguen a la misma instancia del servidor.
  const proj = await api('GET', `/projects/${PROJECT_ID}`, undefined, actor);
  const roster = await api('GET', `/projects/${PROJECT_ID}/students`, undefined, actor);
  const denied = $('denied');
  if (proj.status !== 200) {
    denied.hidden = false;
    denied.textContent = `HTTP ${proj.status} · Proxy: ${explain(proj.data?.error)}`;
    renderPermission();
    return;
  }
  denied.hidden = true;
  const p = proj.data;
  lastProject = p;
  const status = $('status');
  status.textContent = p.status === 'open' ? 'Abierto' : 'Cerrado';
  status.className = `pill ${p.status}`;
  $('ptitle').textContent = p.title;
  $('avg').textContent = fmt(p.average);
  $('ratio').textContent = p.evaluations.length ? `${Math.round(p.failingRatio * 100)} %` : '—';
  const w = $('warning');
  w.hidden = !p.warning;
  if (p.warning) w.textContent = `Decorator · aviso de riesgo: ${p.warning.replace('at risk:', '').replace('% of the scores are below 70', '% de las notas están bajo 70')}`;
  $('roster').innerHTML = (roster.data ?? []).map((r) => {
    const cls = r.score === null ? '' : r.score < 70 ? 'low' : 'high';
    return `<tr><td>${esc(r.name)}</td><td>${esc(r.country)}</td><td class="${cls}">${r.score === null ? 'pendiente' : r.score}</td></tr>`;
  }).join('');
  const sel = $('student');
  const keep = sel.value;
  sel.innerHTML = (roster.data ?? []).map((r) => `<option value="${r.studentId}">${esc(r.name)}</option>`).join('');
  if (keep) sel.value = keep;
  renderWho();
}

async function refreshPolicy() {
  const { data } = await api('GET', '/closing-policy');
  if (!data) return;
  $('policy-mini').textContent = POLICY_ES[data.current.name]?.[0] ?? data.current.name;
  const box = $('policies');
  box.innerHTML = '';
  for (const pol of data.available) {
    const [title, desc] = POLICY_ES[pol.name] ?? [pol.name, pol.description];
    const b = document.createElement('button');
    b.className = pol.name === data.current.name ? 'on' : '';
    b.innerHTML = `<b>${esc(title)}${pol.name === data.current.name ? ' · activa' : ''}</b><span>${esc(desc)}</span>`;
    b.onclick = () => changePolicy(pol.name);
    box.append(b);
  }
}

// ------------------------------------------------------------ actividad

async function refreshFeed() {
  const path = { alerts: '/alerts', log: '/evaluation-log', audit: '/audit' }[activeTab];
  const { data } = await api('GET', path);
  const rows = [...(data ?? [])].reverse();
  const feed = $('feed');
  if (!rows.length) {
    feed.innerHTML = `<p class="empty">${{ alerts: 'Sin alertas: ningún proyecto se ha cerrado.', log: 'Aún no hay notas registradas.', audit: 'Aún no hay acciones auditadas.' }[activeTab]}</p>`;
    return;
  }
  feed.innerHTML = rows.map((r) => {
    let text = '';
    if (activeTab === 'alerts') {
      text = `<b>Proyecto ${r.projectId} cerrado</b> con la regla «${esc(POLICY_ES[r.policy]?.[0] ?? r.policy)}». Se avisó a ${esc(nameOf(r.professorId))} y a ${r.studentIds.length} estudiantes.`;
    } else if (activeTab === 'log') {
      text = `<b>${esc(nameOf(r.actorId))}</b> registró <b>${r.score}</b> a ${esc(nameOf(r.studentId))} → promedio ${fmt(r.average)}, ${r.status === 'open' ? 'abierto' : 'cerrado'}`;
    } else {
      text = `<b>${esc(nameOf(r.actorId))}</b> ${ACTION_ES[r.action] ?? r.action} (proyecto ${r.projectId})`;
    }
    return `<div class="item"><time>${when(r.at)}</time>${text}</div>`;
  }).join('');
}

async function refreshAll() {
  await refreshProject();
  await refreshPolicy();
  await refreshFeed();
}

const clip = (t) => (t && t.length > 180 ? `${t.slice(0, 180)}…` : t);

function showResult(id, res, okText, tags) {
  const box = $(id);
  box.hidden = false;
  const ok = res.status < 300;
  box.className = `result ${ok ? 'ok' : 'bad'}`;
  const tagHtml = tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  box.innerHTML = `<div>${tagHtml}<b>HTTP ${res.status}</b> · ${esc(ok ? okText(res.data) : explain(res.data?.error))}</div>`
    + `<div class="code">${esc(clip(JSON.stringify(res.data)))}</div>`;
}

// ------------------------------------------------------------ acciones

async function sendScore() {
  const studentId = Number($('student').value);
  const score = Number($('score').value);
  const res = await api('POST', `/projects/${PROJECT_ID}/evaluations`, { studentId, score }, actor);
  const tags = res.status === 403 ? ['Proxy'] : res.status === 201 ? ['Decorator', 'Observer', 'Strategy'] : ['Regla de negocio'];
  showResult('score-result', res, (d) => `Nota guardada. Promedio ${fmt(d.average)}; el proyecto queda ${d.status === 'open' ? 'abierto' : 'cerrado'}.`, tags);
  flash('score-card');
  await refreshAll();
  return res;
}

async function changePolicy(name) {
  const res = await api('PUT', '/closing-policy', { policy: name }, actor);
  showResult('policy-result', res, (d) => `Regla activa: ${POLICY_ES[d.current.name]?.[0] ?? d.current.name}.`, ['Strategy']);
  flash('policy-card');
  await refreshAll();
  return res;
}

async function importIccis() {
  const res = await api('POST', '/projects/import', { code: $('iccis-code').value, courseId: 9, studentIds: [6] }, actor);
  const tags = res.status === 201 ? ['Adapter', 'Builder'] : res.status === 403 ? ['Proxy'] : ['Builder'];
  showResult('import-result', res, (d) => `Importado como «${d.title}», inicio ${d.startDate} (traducido de DD/MM/AAAA).`, tags);
  flash('import-card');
  await refreshAll();
  return res;
}

async function createMember() {
  const role = $('m-role').value;
  const name = $('m-name').value.trim();
  const body = { role, name, email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/ +/g, '.')}@ues.edu`, country: 'Colombia' };
  if (role === 'professor') body.specialty = $('m-spec').value;
  const res = await api('POST', '/members', body);
  showResult('member-result', res, (d) => `${d.name} quedó creado como ${d.role === 'student' ? 'estudiante' : 'profesor'} (id ${d.id}); ya aparece en «Actuar como».`, ['Factory Method']);
  flash('member-card');
  await loadPeople();
  return res;
}

async function resetData() {
  demoState = null; // el reinicio parte del seed, no del estado guardado
  const res = await api('POST', '/demo/reset');
  for (const id of ['score-result', 'policy-result', 'import-result', 'member-result']) $(id).hidden = true;
  $('iccis-code').value = 'iccis-002';
  await loadPeople();
  await refreshAll();
  flash('project-card');
  return res;
}

// ------------------------------------------------------------ pruebas guiadas

const STEPS = [
  { title: 'Reiniciar los datos de ejemplo', pattern: 'Singleton', expect: 200,
    why: 'Todo vive en un único almacén en memoria; el reinicio lo deja como el seed.',
    run: () => resetData(), check: (d) => d?.policy?.name === 'failing-ratio' },
  { title: 'La estudiante Sofía intenta calificar', pattern: 'Proxy', user: 5, expect: 403,
    req: ['POST', `/projects/${PROJECT_ID}/evaluations`, { studentId: 5, score: 95 }],
    why: 'Misma interfaz que el servicio real, pero solo deja calificar al profesor a cargo.' },
  { title: 'Ana califica a Sofía con 95', pattern: 'Decorator + Observer', user: 3, expect: 201,
    req: ['POST', `/projects/${PROJECT_ID}/evaluations`, { studentId: 5, score: 95 }],
    why: 'La auditoría (Decorator) registra la acción y el Observer anota la nota en la bitácora.',
    check: (d) => d.status === 'open', tab: 'log' },
  { title: 'Ana califica a Mateo con 90', pattern: 'Strategy', user: 3, expect: 201,
    req: ['POST', `/projects/${PROJECT_ID}/evaluations`, { studentId: 6, score: 90 }],
    why: 'Con la regla original (mitad o más bajo 70) el proyecto sigue abierto: promedio 92,5.',
    check: (d) => d.status === 'open' && d.average === 92.5 },
  { title: 'Recorrer solo a quien le falta nota', pattern: 'Iterator', user: 3, expect: 200,
    req: ['GET', `/projects/${PROJECT_ID}/students?pending=true`],
    why: 'Un iterador recorre la colección sin exponer cómo se guarda: queda Valentina.',
    check: (d) => d.length === 1 && d[0].studentId === 7 },
  { title: 'Ana cambia la regla al promedio del grupo', pattern: 'Strategy', user: 3, expect: 200,
    req: ['PUT', '/closing-policy', { policy: 'low-average' }],
    why: 'La política de cierre se intercambia en caliente, sin redesplegar.',
    check: (d) => d.current.name === 'low-average' },
  { title: 'Ana califica a Valentina con 20', pattern: 'Strategy', user: 3, expect: 201,
    req: ['POST', `/projects/${PROJECT_ID}/evaluations`, { studentId: 7, score: 20 }],
    why: 'Promedio 68,3 < 70: la nueva regla cierra el proyecto (con la original, 1 de 3 bajo 70, seguiría abierto).',
    check: (d) => d.status === 'closed' },
  { title: 'La alerta de cierre llegó sola', pattern: 'Observer', expect: 200, req: ['GET', '/alerts'],
    why: 'El observador de alertas reaccionó al cierre sin que el servicio de notas lo llamara.',
    check: (d) => d.length >= 1, tab: 'alerts' },
  { title: 'Se registra una estudiante nueva', pattern: 'Factory Method', expect: 201,
    req: ['POST', '/members', { role: 'student', name: 'Camila Torres', email: 'camila@ues.edu', country: 'Colombia' }],
    why: 'Según el rol recibido, la fábrica elige qué miembro crear y dónde guardarlo.',
    check: (d) => d.name === 'Camila Torres' },
  { title: 'Luis importa ICCIS-002 del catálogo externo', pattern: 'Adapter + Builder', user: 4, expect: 201,
    req: ['POST', '/projects/import', { code: ' iccis-002 ', courseId: 9, studentIds: [6] }],
    why: 'El Adapter traduce nombre y fecha (DD/MM/AAAA); el Builder valida antes de guardar.',
    check: (d) => /^\d{4}-\d{2}-\d{2}$/.test(d.startDate), tab: 'audit' },
  { title: 'Luis intenta dirigir un segundo proyecto', pattern: 'Builder', user: 4, expect: 409,
    req: ['POST', '/projects/import', { code: 'ICCIS-001', courseId: 9, studentIds: [6] }],
    why: 'Regla del ICCIS: un profesor dirige un solo proyecto; build() la valida.' },
];

let next = 0;
let passed = 0;
let running = false;

function renderSteps() {
  $('steps').innerHTML = STEPS.map((s, i) => `
    <li id="step-${i}" data-n="${i + 1}" class="${i === next && !running ? 'current' : ''}">
      <div class="st"><span class="tag">${esc(s.pattern)}</span>${esc(s.title)}</div>
      <div class="why">${esc(s.why)}</div>
      <div class="io" id="io-${i}">${s.req ? `${s.req[0]} ${esc(s.req[1])}${s.user ? ` · X-User-Id ${s.user}` : ''} · esperado <b>${s.expect}</b>` : `POST /demo/reset · esperado <b>${s.expect}</b>`}</div>
    </li>`).join('');
  $('guided-score').textContent = `${passed} / ${STEPS.length}`;
}

async function runStep() {
  if (next >= STEPS.length) return;
  const i = next;
  const s = STEPS[i];
  const li = $(`step-${i}`);
  document.querySelectorAll('.steps li.current').forEach((el) => el.classList.remove('current'));
  li.classList.add('current');
  li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (s.user && s.user !== actor) {
    actor = s.user;
    renderWho();
  }
  const res = s.run ? await s.run() : await api(s.req[0], s.req[1], s.req[2], s.user);
  const ok = res.status === s.expect && (!s.check || (res.status < 300 && s.check(res.data)));
  li.classList.remove('current');
  li.classList.add(ok ? 'pass' : 'fail');
  if (ok) passed++;
  const detail = res.status >= 400 ? explain(res.data?.error) : summarize(res.data);
  $(`io-${i}`).innerHTML += ` · obtenido <b>${res.status}</b> ${ok ? '✓' : '✗'} — ${esc(detail)}`;
  next++;
  if (next < STEPS.length) $(`step-${next}`).classList.add('current');
  if (s.tab) selectTab(s.tab);
  await refreshAll();
  await loadPeople();
  $('guided-score').textContent = `${passed} / ${STEPS.length}`;
  $('step').disabled = next >= STEPS.length;
  $('step').textContent = next >= STEPS.length ? (passed === STEPS.length ? 'Todo en verde ✓' : 'Terminado') : 'Siguiente paso ▸';
}

function summarize(d) {
  if (!d) return '';
  if (Array.isArray(d)) return `${d.length} elemento(s)`;
  if (d.policy) return 'datos de ejemplo restaurados';
  if (d.current) return `regla activa: ${POLICY_ES[d.current.name]?.[0] ?? d.current.name}`;
  if (d.status && 'average' in d) return `estado ${d.status === 'open' ? 'abierto' : 'cerrado'}, promedio ${fmt(d.average)}`;
  if (d.startDate) return `«${d.title}» desde ${d.startDate}`;
  if (d.role) return `${d.name} creada como ${d.role === 'student' ? 'estudiante' : 'profesor'} (id ${d.id})`;
  return 'OK';
}

function restart() {
  next = 0;
  passed = 0;
  running = false;
  $('step').disabled = false;
  $('step').textContent = 'Siguiente paso ▸';
  renderSteps();
}

async function runAll() {
  restart();
  running = true;
  for (const b of ['step', 'run-all', 'restart']) $(b).disabled = true;
  while (next < STEPS.length) {
    await runStep();
    await sleep(650);
  }
  running = false;
  for (const b of ['run-all', 'restart']) $(b).disabled = false;
}

function selectTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  refreshFeed();
}


// ------------------------------------------------------------ tutorial

// Recorrido guiado: oscurece la pantalla, ilumina la parte que se usa y explica
// qué se hace, cómo se hace y qué pasó. Las acciones son reales (misma API).
const setScore = (studentId, score) => {
  clearResults('score-result');
  $('student').value = String(studentId);
  $('score').value = String(score);
  $('score-out').textContent = String(score);
};
const first = (id) => nameOf(id).split(' ')[0];

const TOUR = [
  { title: 'Tutorial: los 9 patrones en acción',
    body: 'En unos minutos vas a usar la API real como distintas personas y vas a ver qué patrón de diseño responde en cada caso. En cada paso se ilumina la parte de la pantalla que se usa. Empezamos con datos limpios.',
    prepare: async () => { await resetData(); restart(); } },
  { target: '#who-card', title: '¿Quién está usando el sistema?',
    body: 'Aquí eliges quién actúa. La API lo sabe por la cabecera <code>X-User-Id</code>. <b>Ana Rojas</b> está a cargo del proyecto; <b>Luis Prado</b> es profesor de otro curso; Sofía, Mateo y Valentina son estudiantes del proyecto.' },
  { target: '#project-card', title: 'El proyecto que vamos a calificar',
    body: 'Lo dirige Ana. La tabla recorre a sus integrantes con un <b>Iterator</b>, sin saber cómo se guardan. Nadie tiene nota todavía y el proyecto está <b>ABIERTO</b>.' },
  { target: '#score-card', title: 'Sofía intenta ponerse una nota',
    prepare: async () => { await setActor(5); setScore(5, 95); },
    body: 'Ahora actúa <b>Sofía</b>, que es estudiante. Mira el aviso rojo: el panel ya te anticipa que no podrá. Pulsa <b>Hacerlo</b> para intentarlo igual.',
    do: () => sendScore(),
    after: (r) => `La API respondió <b>${r.status}</b>. El <b>Proxy</b> tiene la misma interfaz que el servicio real, pero revisa quién llama antes de dejar pasar la petición. No se guardó nada.`,
    resultTarget: '#score-card' },
  { target: '#score-card', title: 'Luis tampoco puede',
    prepare: async () => { await setActor(4); setScore(5, 95); },
    body: '<b>Luis</b> es profesor, pero no de este proyecto. El Proxy no solo mira el rol: también exige que sea quien está a cargo.',
    do: () => sendScore(),
    after: (r) => `Otra vez <b>${r.status}</b>. Conclusión: solo <b>Ana</b> puede calificar este proyecto.` },
  { target: '#score-card', title: 'Ana califica a Sofía con 95',
    prepare: async () => { await setActor(3); setScore(5, 95); },
    body: 'Ahora sí actúa <b>Ana</b>, y el aviso está en verde.',
    do: () => sendScore(),
    after: (r) => `<b>${r.status}</b>: nota guardada. Por el camino, el <b>Decorator</b> de auditoría registró la acción y el <b>Observer</b> anotó la nota en la bitácora.`,
    resultTarget: '#project-card' },
  { target: '#score-card', title: 'Ana califica a Mateo con 90',
    prepare: async () => { await setActor(3); setScore(6, 90); },
    body: 'Una segunda nota aprobatoria.',
    do: () => sendScore(),
    after: (r) => `Promedio <b>${fmt(r.data?.average)}</b>. Con la regla actual («mitad o más de las notas bajo 70») el proyecto sigue <b>ABIERTO</b>.`,
    resultTarget: '#project-card' },
  { target: '#policy-card', title: 'Cambiar la regla de cierre en caliente',
    prepare: async () => { await setActor(3); },
    body: 'La regla de cierre es una <b>Strategy</b>: varias reglas con la misma interfaz. Vamos a pasar a «Promedio bajo 70» sin redesplegar ni tocar el servicio de notas.',
    do: () => changePolicy('low-average'),
    after: () => 'Listo: ahora manda «Promedio bajo 70». El servicio de notas no cambió; solo se cambió la estrategia que consulta.' },
  { target: '#score-card', title: 'Ana califica a Valentina con 20',
    prepare: async () => { await setActor(3); setScore(7, 20); },
    body: 'Con la regla original, 1 de 3 notas bajo 70 no cerraría el proyecto. Con la nueva, decide el promedio.',
    do: () => sendScore(),
    after: (r) => `Promedio <b>${fmt(r.data?.average)}</b> &lt; 70: el proyecto quedó <b>CERRADO</b>.`,
    resultTarget: '#project-card' },
  { target: '#activity-card', title: 'La alerta llegó sola',
    prepare: async () => { selectTab('alerts'); },
    body: 'Nadie pidió crear esta alerta: el <b>Observer</b> de alertas está suscrito a las notas, vio el cierre y avisó a Ana y a los estudiantes. El servicio de notas ni sabe que existe.' },
  { target: '#activity-card', title: 'Todo quedó auditado',
    prepare: async () => { selectTab('audit'); },
    body: 'El <b>Decorator</b> de auditoría envuelve el servicio y registra cada acción que tuvo éxito, sin tocar las reglas de negocio. Los intentos que el Proxy rechazó no aparecen.' },
  { target: '#import-card', title: 'Traer un proyecto de otro sistema',
    prepare: async () => { await setActor(4); $('iccis-code').value = 'iccis-002'; },
    body: 'El catálogo del ICCIS habla otro idioma: <i>nombre</i> y fechas <i>DD/MM/AAAA</i>. Como <b>Luis</b> (profesor del curso 9) importamos <code>iccis-002</code>.',
    do: () => importIccis(),
    after: (r) => r.status === 201
      ? `<b>201</b>: el <b>Adapter</b> lo tradujo a «${esc(r.data.title)}» con fecha <b>${esc(r.data.startDate)}</b>, y el <b>Builder</b> validó las reglas antes de guardarlo.`
      : `La API respondió <b>${r.status}</b>: ${esc(explain(r.data?.error))}` },
  { target: '#import-card', title: 'Una regla que protege el Builder',
    prepare: async () => { await setActor(4); $('iccis-code').value = 'ICCIS-001'; clearResults('import-result'); },
    body: 'Regla del ICCIS: un profesor dirige <b>un solo</b> proyecto. Luis ya tiene uno. ¿Qué pasa si intenta importar otro?',
    do: () => importIccis(),
    after: (r) => `<b>${r.status}</b>: rechazado. El método <code>build()</code> del Builder valida la regla antes de crear nada.` },
  { target: '#member-card', title: 'Registrar a una persona',
    prepare: async () => { $('m-role').value = 'student'; $('m-role').dispatchEvent(new Event('change')); $('m-name').value = 'Camila Torres'; },
    body: 'Se envía solo el <b>rol</b>, y la <b>Factory Method</b> decide qué crear: un estudiante va a su tabla; un profesor, además, exige una especialidad.',
    do: () => createMember(),
    after: (r) => `<b>${r.status}</b>: ${esc(r.data?.name)} quedó creada como estudiante (id ${r.data?.id}) y ya aparece en «Actuar como».`,
    resultTarget: '#who-card' },
  { target: '#guided-card', title: '¡Listo! Viste los 9 patrones',
    body: 'Proxy, Decorator, Observer, Iterator, Strategy, Adapter, Builder y Factory Method, todos sobre un único almacén (<b>Singleton</b>). Para repetir todo de un golpe y comprobarlo, usa <b>Ejecutar todo</b> en la verificación automática. <b>Reiniciar datos</b> vuelve al inicio.' },
];

let tourIdx = -1;
let tourRes = null;
let tourBusy = false;
let tourEl = null;

async function tourStart() {
  $('tour').hidden = false;
  document.body.classList.add('touring');
  await tourGo(0);
}

function tourEnd() {
  tourIdx = -1;
  tourEl = null;
  $('tour').hidden = true;
  document.body.classList.remove('touring');
  try { sessionStorage.setItem('ues-tour-seen', '1'); } catch { /* sin almacenamiento */ }
}

async function tourGo(i) {
  tourIdx = i;
  tourRes = null;
  const s = TOUR[i];
  tourBusy = true;
  renderBubble();
  if (s.prepare) await s.prepare();
  tourBusy = false;
  await tourFocus(s.target);
}

async function tourFocus(sel) {
  tourEl = sel ? document.querySelector(sel) : null;
  if (tourEl) {
    tourEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await sleep(450);
  }
  renderBubble();
  placeTour();
}

async function tourDo() {
  const s = TOUR[tourIdx];
  tourBusy = true;
  renderBubble();
  tourRes = await s.do();
  tourBusy = false;
  await tourFocus(s.resultTarget ?? s.target);
}

function renderBubble() {
  const s = TOUR[tourIdx];
  if (!s) return;
  const last = tourIdx === TOUR.length - 1;
  const pending = s.do && !tourRes;
  const text = tourRes && s.after ? s.after(tourRes) : s.body;
  const label = tourRes ? 'Qué pasó' : s.do ? 'Qué vamos a hacer' : 'Qué estás viendo';
  $('tour-bubble').innerHTML = `
    <div class="tour-top"><span class="tour-n">Paso ${tourIdx + 1} de ${TOUR.length}</span><button class="tour-x" id="tour-x" aria-label="Salir del tutorial">✕</button></div>
    <div class="tour-bar"><i style="width:${((tourIdx + (tourRes || !s.do ? 1 : 0.5)) / TOUR.length) * 100}%"></i></div>
    <h3>${s.title}</h3>
    <p class="tour-label ${tourRes ? (tourRes.status < 300 ? 'ok' : 'bad') : ''}">${label}</p>
    <p>${text}</p>
    <div class="tour-actions">
      <button class="btn ghost" id="tour-back" ${tourIdx === 0 || tourBusy ? 'disabled' : ''}>◂ Atrás</button>
      ${pending
        ? `<button class="btn primary" id="tour-do" ${tourBusy ? 'disabled' : ''}>${tourBusy ? 'Un momento…' : 'Hacerlo ▸'}</button>`
        : `<button class="btn primary" id="tour-next" ${tourBusy ? 'disabled' : ''}>${last ? 'Terminar ✓' : tourIdx === 0 ? 'Empezar ▸' : 'Siguiente ▸'}</button>`}
    </div>`;
  $('tour-x').onclick = tourEnd;
  $('tour-back').onclick = () => tourGo(tourIdx - 1);
  if ($('tour-do')) $('tour-do').onclick = tourDo;
  if ($('tour-next')) $('tour-next').onclick = () => (last ? tourEnd() : tourGo(tourIdx + 1));
}

function placeTour() {
  const spot = $('tour-spot');
  const bubble = $('tour-bubble');
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!tourEl) {
    spot.style.cssText = `top:${vh / 2}px;left:${vw / 2}px;width:0;height:0;`;
    bubble.style.cssText = `top:${Math.max(16, vh / 2 - bubble.offsetHeight / 2)}px;left:${Math.max(16, vw / 2 - bubble.offsetWidth / 2)}px;`;
    return;
  }
  const r = tourEl.getBoundingClientRect();
  const pad = 8;
  spot.style.cssText = `top:${r.top - pad}px;left:${r.left - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;`;
  if (vw < 700) { // móvil: el globo va abajo, fijo
    bubble.style.cssText = 'left:12px;right:12px;bottom:12px;top:auto;width:auto;';
    return;
  }
  const bw = bubble.offsetWidth;
  const bh = bubble.offsetHeight;
  let left;
  let top;
  if (r.right + 24 + bw < vw) { left = r.right + 24; top = r.top; }
  else if (r.left - 24 - bw > 0) { left = r.left - 24 - bw; top = r.top; }
  else if (r.bottom + 16 + bh < vh) { left = r.left; top = r.bottom + 16; }
  else { left = r.left; top = r.top - 16 - bh; }
  left = Math.min(Math.max(16, left), vw - bw - 16);
  top = Math.min(Math.max(16, top), vh - bh - 16);
  bubble.style.cssText = `top:${top}px;left:${left}px;`;
}

window.addEventListener('resize', () => { if (tourIdx >= 0) placeTour(); });
window.addEventListener('scroll', () => { if (tourIdx >= 0) placeTour(); }, { passive: true });
document.addEventListener('keydown', (e) => {
  if (tourIdx < 0 || tourBusy) return;
  if (e.key === 'Escape') tourEnd();
  if (e.key === 'ArrowRight' || e.key === 'Enter') {
    e.preventDefault();
    (document.getElementById('tour-do') ?? document.getElementById('tour-next'))?.click();
  }
  if (e.key === 'ArrowLeft' && tourIdx > 0) tourGo(tourIdx - 1);
});

// ------------------------------------------------------------ arranque

function press(btn, fn) {
  btn.addEventListener('click', async () => {
    btn.classList.add('pressed');
    btn.disabled = true;
    try { await fn(); } finally {
      btn.classList.remove('pressed');
      if (!running && !(btn.id === 'step' && next >= STEPS.length)) btn.disabled = false;
    }
  });
}

$('score').addEventListener('input', (e) => { $('score-out').textContent = e.target.value; clearResults('score-result'); });
$('student').addEventListener('change', () => clearResults('score-result'));
$('iccis-code').addEventListener('input', () => clearResults('import-result'));
for (const id of ['m-role', 'm-name', 'm-spec']) $(id).addEventListener('input', () => clearResults('member-result'));
press($('send-score'), sendScore);
press($('import'), importIccis);
press($('m-send'), createMember);
$('m-role').addEventListener('change', () => { $('m-spec-wrap').hidden = $('m-role').value !== 'professor'; });
$('tour-start').addEventListener('click', tourStart);
press($('reset'), async () => { await resetData(); restart(); });
press($('step'), runStep);
$('run-all').addEventListener('click', runAll);
$('restart').addEventListener('click', restart);
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));

// Para la grabación del video y las pruebas automatizadas.
window.panel = { runStep, runAll, restart, resetData, setActor, tourStart, tourGo, tourDo, tourEnd };

renderSteps();
if (!demoState) await api('POST', '/demo/reset'); // primera visita: copia limpia de los datos
await loadPeople();
await refreshAll();

// Primera visita en esta pestaña: se ofrece el tutorial.
let seen = false;
try { seen = sessionStorage.getItem('ues-tour-seen') === '1'; } catch { /* sin almacenamiento */ }
if (!seen && !new URLSearchParams(location.search).has('sin-tutorial')) tourStart();
