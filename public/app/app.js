// Panel de pruebas de la API de la UES. Sin dependencias: habla con la misma API
// (mismo origen) que sirve este archivo, en local (npm run dev) o en Vercel.

const PROJECT_ID = 10;
const people = new Map(); // id -> { name, role }
let actor = 3; // Ana Rojas, profesora a cargo del proyecto 10
let activeTab = 'alerts';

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

function renderWho() {
  const who = $('who');
  who.innerHTML = '';
  for (const [id, p] of people) {
    if (id > 7) continue; // solo las personas del seed
    const b = document.createElement('button');
    b.className = id === actor ? 'on' : '';
    b.innerHTML = `<b>${esc(p.name)}</b><span>${p.role === 'professor' ? 'Profesor' : 'Estudiante'} · id ${id}</span>`;
    b.onclick = () => setActor(id);
    who.append(b);
  }
  $('send-score').textContent = `Registrar como ${nameOf(actor).split(' ')[0]}`;
}

async function setActor(id) {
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
    return;
  }
  denied.hidden = true;
  const p = proj.data;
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

function showResult(id, res, okText, tags) {
  const box = $(id);
  box.hidden = false;
  const ok = res.status < 300;
  box.className = `result ${ok ? 'ok' : 'bad'}`;
  const tagHtml = tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  box.innerHTML = `<div>${tagHtml}<b>HTTP ${res.status}</b> · ${esc(ok ? okText(res.data) : explain(res.data?.error))}</div>`
    + `<div class="code">${esc(JSON.stringify(res.data))}</div>`;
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
}

async function changePolicy(name) {
  const res = await api('PUT', '/closing-policy', { policy: name }, actor);
  showResult('policy-result', res, (d) => `Regla activa: ${POLICY_ES[d.current.name]?.[0] ?? d.current.name}.`, ['Strategy']);
  flash('policy-card');
  await refreshAll();
}

async function importIccis() {
  const res = await api('POST', '/projects/import', { code: $('iccis-code').value, courseId: 9, studentIds: [6] }, actor);
  const tags = res.status === 201 ? ['Adapter', 'Builder'] : res.status === 403 ? ['Proxy'] : ['Builder'];
  showResult('import-result', res, (d) => `Importado como «${d.title}», inicio ${d.startDate} (traducido de DD/MM/AAAA).`, tags);
  flash('import-card');
  await refreshAll();
}

async function resetData() {
  demoState = null; // el reinicio parte del seed, no del estado guardado
  const res = await api('POST', '/demo/reset');
  for (const id of ['score-result', 'policy-result', 'import-result']) $(id).hidden = true;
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

$('score').addEventListener('input', (e) => { $('score-out').textContent = e.target.value; });
press($('send-score'), sendScore);
press($('import'), importIccis);
press($('reset'), async () => { await resetData(); restart(); });
press($('step'), runStep);
$('run-all').addEventListener('click', runAll);
$('restart').addEventListener('click', restart);
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));

// Para la grabación del video y las pruebas automatizadas.
window.panel = { runStep, runAll, restart, resetData, setActor };

renderSteps();
if (!demoState) await api('POST', '/demo/reset'); // primera visita: copia limpia de los datos
await loadPeople();
await refreshAll();
