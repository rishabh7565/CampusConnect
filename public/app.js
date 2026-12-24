let adminToken = '';
try { localStorage.removeItem('cc_admin_token'); } catch { /* storage disabled */ }
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
async function api(url, opts = {}) {
  const headers = new Headers(opts.headers);
  if (opts.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response, data;
  try {
    response = await fetch(url, {...opts, headers, signal: controller.signal});
    data = await response.json();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Request timed out. Check the latest data before retrying.');
    if (err instanceof SyntaxError) throw new Error('Unexpected reply from the server.');
    throw new Error('Cannot reach CampusConnect. Check your connection.');
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
function dateFmt(d){return new Date(d+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}
let eventVersion = 0;
async function loadEvents(){
  const version = ++eventVersion;
  try {const q=encodeURIComponent($('search').value);const c=encodeURIComponent($('category').value);const events=await api(`/api/events?q=${q}&category=${c}`);
if (version !== eventVersion) return;
$('eventGrid').innerHTML=events.length?events.map(e=>`<article class="event-card"><span class="tag">${esc(e.category)}</span><h3>${esc(e.name)}</h3><p class="desc">${esc(e.description)}</p><div class="meta">📅 ${dateFmt(e.date)} • ${esc(e.time)}<br>📍 ${esc(e.venue)}</div><button class="btn primary" data-register="${Number(e.id)}">Register Now</button></article>`).join(''):`<div class="panel"><p>No events found.</p></div>`;const featured=events.find(e=>e.featured)||events[0];if(featured){$('heroTitle').textContent=featured.name;$('heroMeta').textContent=`${dateFmt(featured.date)} • ${featured.venue}`}
    else {
      $('heroTitle').textContent = 'No matching events';
      $('heroMeta').textContent = 'Try a different search or category.';
    }
  } catch (error) {
    if (version !== eventVersion) return;
    $('eventGrid').textContent = error.message;
  }
}
let registrationTrigger;
async function openRegistration(id) {
  const trigger = document.activeElement;
  try {
    const event = await api('/api/events/' + id);
    registrationTrigger = trigger;
    $('regForm').reset();
    $('regEventId').value = event.id;
    $('modalTitle').textContent = event.name;
    $('regMsg').textContent = '';
    $('modal').classList.remove('hidden');
    $('regName').focus();
  } catch (error) {
    alert(error.message);
  }
}
function closeModal() {
  $('modal').classList.add('hidden');
  registrationTrigger?.focus();
}
$('regForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type=submit]');
  if (button.disabled) return;
  const id = $('regEventId').value;
  button.disabled = true;
  try {
    const body = {
      eventId: Number(id), name: $('regName').value.trim(),
      email: $('regEmail').value.trim(), collegeYear: $('regCollege').value.trim(),
      phone: $('regPhone').value.trim()
    };
    await api('/api/registrations', {method: 'POST', body: JSON.stringify(body)});
    if (id !== $('regEventId').value) return;
    $('regMsg').style.color = '#186930';
    $('regMsg').textContent = 'Registered successfully!';
    form.reset();
    if (adminToken) loadRegistrations();
  } catch (error) {
    if (id !== $('regEventId').value) return;
    $('regMsg').style.color = '#b42318';
    $('regMsg').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
async function login(){try{const d=await api('/api/admin/login',{method:'POST',body:JSON.stringify({username:$('adminUser').value,password:$('adminPass').value})});adminToken=d.token;$('adminPass').value='';$('loginMsg').textContent='';showDashboard()}catch(e){$('loginMsg').textContent=e.message}}
function showDashboard(){$('loginBox').classList.add('hidden');$('dashboard').classList.remove('hidden');loadAdminEvents();loadRegistrations();}
let editableEvents = new Map();
function editById(id) {
  if (editableEvents.has(id)) editEvent(editableEvents.get(id));
}
async function loadAdminEvents(){try{const events=await api('/api/events');editableEvents = new Map(events.map(event => [event.id, event]));$('adminEvents').innerHTML=events.map(e=>`<div class="admin-event"><div><h4>${esc(e.name)} ${e.featured?'⭐':''}</h4><small>${esc(e.category)} • ${dateFmt(e.date)} • ${esc(e.venue)}</small></div><div class="actions"><button class="btn ghost" data-edit="${Number(e.id)}">Edit</button><button class="btn danger" data-delete="${Number(e.id)}">Delete</button></div></div>`).join('')}catch(e){if(e.message==='Unauthorized')logout()}}
function editEvent(e){$('eventId').value=e.id;$('eventName').value=e.name;$('eventCategory').value=e.category;$('eventDate').value=e.date;$('eventTime').value=e.time;$('eventVenue').value=e.venue;$('eventDescription').value=e.description;$('eventFeatured').checked=e.featured;$('formTitle').textContent='Edit Event';scrollTo({top:$('manage').offsetTop-80,behavior:'smooth'})}
function resetForm(){$('eventForm').reset();$('eventId').value='';$('formTitle').textContent='Add Event'}
$('eventForm').addEventListener('submit',async ev=>{ev.preventDefault();const id=$('eventId').value;const data={name:$('eventName').value,category:$('eventCategory').value,date:$('eventDate').value,time:$('eventTime').value,venue:$('eventVenue').value,description:$('eventDescription').value,featured:$('eventFeatured').checked};try{await api(id?'/api/admin/events/'+id:'/api/admin/events',{method:id?'PUT':'POST',headers:{'x-admin-token':adminToken},body:JSON.stringify(data)});resetForm();
  loadAdminEvents();
  loadRegistrations();
  loadEvents()}catch(e){alert(e.message)}});
async function deleteEvent(id){if(!confirm('Delete this event and its registrations?'))return;try{await api('/api/admin/events/'+id,{method:'DELETE',headers:{'x-admin-token':adminToken}});
  if (String(id) === $('eventId').value) resetForm();
  loadAdminEvents();
  loadRegistrations();
  loadEvents()}catch(e){alert(e.message)}}
let rosterVersion = 0;
async function loadRegistrations(){
  if (!adminToken) return;
  const version = ++rosterVersion;
  try {
    const events = await api('/api/events');
    if (version !== rosterVersion) return;

const previous = $('regEvent').value;
$('regEvent').innerHTML='<option value="all">All events</option>'+events.map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join('');
if (events.some(event => String(event.id) === previous)) $('regEvent').value = previous;
const q=encodeURIComponent($('regSearch').value);const eid=encodeURIComponent($('regEvent').value);const rows=await api(`/api/admin/registrations?q=${q}&eventId=${eid}`,{headers:{'x-admin-token':adminToken}});
if (version !== rosterVersion) return;
$('regBody').innerHTML=rows.length?rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.collegeYear)}</td><td>${esc(r.phone)}</td><td>${esc(r.eventName)}</td></tr>`).join(''):'<tr><td colspan="5">No registrations found.</td></tr>'
  } catch(e) {
    if (version !== rosterVersion) return;
    if (e.message === 'Unauthorized') return logout();
    $('regBody').innerHTML = '<tr><td colspan="5">' + esc(e.message) + '</td></tr>';
  }
}
function showTab(id,btn){document.querySelectorAll('.tab-panel').forEach(x=>x.classList.add('hidden'));$(id).classList.remove('hidden');document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));btn.classList.add('active');if(id==='registrations')loadRegistrations()}
async function logout() {
  const token = adminToken;
  if (!token) return;
  adminToken = '';
  try {
    await api('/api/admin/logout', {method: 'POST', headers: {'x-admin-token': token}});
  } catch {
    // Local sign-out still works offline. Server sessions expire independently.
  } finally {
    location.reload();
  }
}
document.querySelector('.menu').addEventListener('click', () => document.querySelector('nav').classList.toggle('open'));
document.querySelector('.close').addEventListener('click', closeModal);
$('signIn').addEventListener('click', login);
$('signOut').addEventListener('click', logout);
$('clearEvent').addEventListener('click', resetForm);
document.querySelectorAll('.dash-tabs .tab').forEach((button, i) =>
  button.addEventListener('click', () => showTab(i ? 'registrations' : 'manage', button)));
for (const [input, filter, refresh] of [
  ['search', 'category', loadEvents], ['regSearch', 'regEvent', loadRegistrations]
]) {
  let timer;
  $(input).addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 250);
  });
  $(filter).addEventListener('change', () => refresh());
}
$('eventGrid').addEventListener('click', ({target}) => {
  if (target.dataset.register) openRegistration(Number(target.dataset.register));
});
$('adminEvents').addEventListener('click', ({target}) => {
  if (target.dataset.edit) editById(Number(target.dataset.edit));
  if (target.dataset.delete) deleteEvent(Number(target.dataset.delete));
});
loadEvents();
$('modal').addEventListener('keydown', event => {
  if (event.key === 'Escape') return closeModal();
  if (event.key !== 'Tab') return;
  const controls = $('modal').querySelectorAll('button:enabled,input:enabled:not([type=hidden])');
  const first = controls[0], last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
