<script>
const API_BASE = 'https://purchgo.edwin-kereu.workers.dev';
const K = { current: 'pg_current', savedLogin: 'pg_saved_login', theme: 'pg_theme' };

let STATE = {
  users: [],
  listings: [],
  settings: { listingFee: 0, announcement: '' },
  presence: {},
  messages: [],
  favorites: []
};

async function api(path, body = null) {
  const opts = body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'GET' };
  const res = await fetch(API_BASE.replace(/\/+$/, '') + path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Network error');
  return data;
}

async function syncCloud() {
  const u = currentUser();
  const q = u && u.email ? `?email=${encodeURIComponent(u.email)}` : '';
  try {
    const data = await api('/api/bootstrap' + q);
    STATE.users = data.users || [];
    STATE.listings = data.listings || [];
    STATE.settings = data.settings || { listingFee: 0, announcement: '' };
    STATE.presence = data.presence || {};
    if (Array.isArray(data.favorites)) STATE.favorites = data.favorites;
    updateOnlineBadge();
    if (!$('page-home').classList.contains('hidden')) renderHome();
    if (!$('page-online').classList.contains('hidden')) renderOnline();
    if (!$('page-admin').classList.contains('hidden')) renderAdmin();
  } catch (e) { console.warn('Sync pending:', e.message); }
}

const getUsers = () => STATE.users;
const getListings = () => STATE.listings;
const getPresence = () => STATE.presence;
const getSettings = () => STATE.settings;
const getMessages = () => STATE.messages;
const getFavs = () => STATE.favorites || [];

const $ = id => document.getElementById(id);
const fmt = n => Number(n || 0).toLocaleString('en-KE');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = n => String(n || '?').trim().split(/\s+/).slice(0,2).map(w => w[0] ? w[0].toUpperCase() : '').join('') || '?';

function dialHref(raw) {
  const clean = String(raw || '').replace(/[^\d+]/g, '');
  return clean ? 'tel:' + clean : '#';
}

let toastTimer;
function toast(msg, type){ const t = $('toast'); t.textContent = msg; t.className = 'show' + (type === 'error' ? ' error' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 2800); }
function openModal(html){ $('modalBody').innerHTML = html; $('modal').classList.add('show'); document.body.style.overflow = 'hidden'; }
function closeModal(){ $('modal').classList.remove('show'); document.body.style.overflow = ''; }
</script>
<script>
function currentUser(){
  try { return JSON.parse(sessionStorage.getItem(K.current) || localStorage.getItem(K.current) || 'null'); } catch(_) { return null; }
}
function setCurrentUser(u) {
  try {
    if (u) { sessionStorage.setItem(K.current, JSON.stringify(u)); localStorage.setItem(K.current, JSON.stringify(u)); }
    else { sessionStorage.removeItem(K.current); localStorage.removeItem(K.current); }
  } catch(_) {}
}
function loadSavedLoginForm() {
  try {
    const saved = JSON.parse(localStorage.getItem(K.savedLogin) || 'null');
    if (saved && saved.email) {
      $('loginEmail').value = saved.email;
      $('loginPassword').value = saved.password || '';
      $('autoSaveLogin').checked = true;
    }
  } catch(_) {}
}
function clearSavedLogin() {
  try { localStorage.removeItem(K.savedLogin); } catch(_) {}
  $('loginEmail').value = ''; $('loginPassword').value = ''; $('autoSaveLogin').checked = false;
  toast('Saved login cleared');
}

async function heartbeat(){
  const u = currentUser(); if(!u) return;
  try {
    const res = await api('/api/presence', { action: 'ping', user: u });
    STATE.presence = res.presence || {};
    updateOnlineBadge();
  } catch(_) {}
}
function onlineUsers(){ const p = getPresence(); const now = Date.now(); return Object.values(p).filter(x => now - x.lastSeen < 60000); }
function isUserOnline(email){ const p = getPresence(); const rec = p[email]; return !!rec && (Date.now() - rec.lastSeen < 60000); }
function updateOnlineBadge(){ const el = $('onlineCount'); if(el) el.textContent = onlineUsers().length; }

function toggleTheme() { document.body.classList.toggle('dark-mode'); const isDark = document.body.classList.contains('dark-mode'); $('themeBtn').textContent = isDark ? '☀️' : '🌙'; try { localStorage.setItem(K.theme, isDark ? 'dark' : 'light'); } catch(_) {} }
try { if(localStorage.getItem(K.theme) === 'dark') document.body.classList.add('dark-mode'); } catch(_) {}
setTimeout(() => { if($('themeBtn')) { try { $('themeBtn').textContent = localStorage.getItem(K.theme) === 'dark' ? '☀️' : '🌙'; } catch(_) {} } }, 100);

function handleBrandClick() { const user = currentUser(); if (user && user.role === 'admin') go('admin'); else go('home'); }

async function go(page){
  const user = currentUser();
  if(page === 'admin' && !(user && user.role === 'admin')) page = 'home';
  if(page === 'post' && !user) page = 'login';
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  const el = $('page-' + page); if(el) el.classList.remove('hidden');
  window.scrollTo({ top:0, behavior:'smooth' });

  if(page === 'home') renderHome();
  if(page === 'online') renderOnline();
  if(page === 'login') loadSavedLoginForm();
  if(page === 'admin') { await refreshMessages(); renderAdmin(); }
  if(page === 'post') renderPostPage();
  if(page === 'inbox') {
    activeChatEmail = null;
    if($('inboxChatView')) $('inboxChatView').classList.add('hidden');
    if($('inboxListView')) $('inboxListView').classList.remove('hidden');
    await refreshMessages(); renderInbox();
  }
  if(page === 'profile' && user) {
    $('profName').value = user.name || '';
    $('profPhone').value = user.phone || '';
    $('profLocation').value = user.location || '';
    updateProfileAvatar(user);
  }
}

function updateNav(){
  const user = currentUser(); const isAdmin = !!(user && user.role === 'admin');
  $('navLogin').classList.toggle('hidden', !!user); $('navRegister').classList.toggle('hidden', !!user);
  $('navLogout').classList.toggle('hidden', !user); $('navPost').classList.toggle('hidden', !user);
  $('navProfile').classList.toggle('hidden', !user || isAdmin); $('navInbox').classList.toggle('hidden', !user);
  $('navLogout').textContent = user ? ('Logout · ' + (isAdmin ? 'Admin' : user.name.split(' ')[0])) : 'Logout';
}

async function register(){
  const name = $('regName').value.trim(); const email = $('regEmail').value.trim().toLowerCase();
  const phone = $('regPhone').value.trim(); const location = $('regLocation').value.trim() || 'Unknown';
  const password = $('regPassword').value;
  if(!name || !email || !phone || !password) return toast('Please fill in all fields', 'error');
  if(password.length < 6) return toast('Password must be at least 6 characters', 'error');
  try {
    await api('/api/register', { name, email, phone, location, password });
    try { localStorage.setItem(K.savedLogin, JSON.stringify({ email, password })); } catch(_) {}
    toast('Account created 🎉'); $('loginEmail').value = email; $('loginPassword').value = password; go('login');
  } catch (e) { toast(e.message, 'error'); }
}

async function login(){
  const email = $('loginEmail').value.trim().toLowerCase(); const password = $('loginPassword').value;
  const remember = $('autoSaveLogin') ? $('autoSaveLogin').checked : true;
  if(!email || !password) return toast('Enter email and password', 'error');
  try {
    const res = await api('/api/login', { email, password });
    setCurrentUser(res.user);
    try {
      if (remember) localStorage.setItem(K.savedLogin, JSON.stringify({ email, password }));
      else localStorage.removeItem(K.savedLogin);
    } catch(_) {}
    await heartbeat(); await syncCloud(); updateNav();
    toast(res.user.role === 'admin' ? 'Welcome Admin 👑' : 'Welcome, ' + res.user.name.split(' ')[0] + ' 👋');
    go(res.user.role === 'admin' ? 'admin' : 'home');
  } catch (e) { toast(e.message, 'error'); }
}

async function logout(){
  const u = currentUser();
  if(u) api('/api/presence', { action: 'drop', email: u.email }).catch(()=>{});
  setCurrentUser(null); STATE.favorites = []; updateNav(); toast('Logged out'); go('home');
}
</script>
<script>
function compressImage(file, callback) {
  if (!file.type.startsWith('image/')) return toast('Please select an image', 'error');
  if (file.size > 5 * 1024 * 1024) return toast('Raw image too large. Max 5MB allowed.', 'error');
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let MAX_WIDTH = 760;
      let w = img.width, h = img.height;
      if (w > MAX_WIDTH) { h = Math.round(h * MAX_WIDTH / w); w = MAX_WIDTH; }
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0,0,w,h);
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', 0.68));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

let searchTerm = ''; let activeCategory = 'All';
function onSearch(v){ searchTerm = v.toLowerCase().trim(); renderHome(); }
function setCategory(cat) {
  activeCategory = cat;
  document.querySelectorAll('#categoryFilters .filter-btn').forEach(b => {
    b.classList.toggle('active', b.textContent.includes(cat) || (cat === 'All' && b.textContent === 'All'));
  });
  renderHome();
}

function renderHome(){
  const settings = getSettings(); const box = $('announcement');
  if(settings.announcement){ $('announcementText').textContent = settings.announcement; box.classList.remove('hidden'); } else { box.classList.add('hidden'); }
  let items = getListings().filter(l => l.status === 'approved');
  if(activeCategory !== 'All') items = items.filter(l => l.category === activeCategory);
  if(searchTerm){ items = items.filter(l => (l.title + ' ' + l.location + ' ' + l.description + ' ' + l.sellerName + ' ' + l.category).toLowerCase().includes(searchTerm)); }
  items.sort((a,b) => b.created - a.created);
  const grid = $('listings'); $('listingCount').textContent = items.length ? items.length + ' live' : '';

  if(!items.length){ grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="ico">🛍️</div><h3>No listings found</h3></div>`; return; }

  const favs = getFavs(); const user = currentUser(); const users = getUsers();
  grid.innerHTML = items.map(item => {
    const imgs = Array.isArray(item.image) ? item.image : [item.image, item.image];
    const isFav = user && favs.includes(item.id);
    const isJob = item.category === 'Jobs';
    const isNew = (Date.now() - item.created) < 86400000;
    const sellerObj = users.find(u => u.email === item.sellerEmail);
    const verifiedHtml = sellerObj && sellerObj.badge ? `<span class="verified-chip">✓ ${esc(sellerObj.badge)}</span>` : '';
    const badgeHtml = isJob ? '<span class="job-badge">💼 Job</span>' : (isNew ? '<span class="new-badge">New</span>' : '');
    const priceLabel = isJob ? (Number(item.price) > 0 ? `KES ${fmt(item.price)}/mo` : 'Salary Negotiable') : `KES ${fmt(item.price)}`;
    return `<article class="card" onclick="openItem(${item.id})"><div class="thumb"><img src="${imgs[0]}" alt="${esc(item.title)}" loading="lazy">${badgeHtml}<button class="fav-btn ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleFav(${item.id})">${isFav ? '❤️' : '🤍'}</button><span class="price-tag">${priceLabel}</span></div><div class="body"><h3>${esc(item.title)}</h3><div class="meta">📍 ${esc(item.location)} · 👁️ ${item.views || 0}</div><div class="seller"><span class="dot ${isUserOnline(item.sellerEmail) ? '' : 'off'}"></span> ${esc(item.sellerName)} ${verifiedHtml}</div></div></article>`;
  }).join('');
}

async function toggleFav(id) {
  const user = currentUser(); if(!user) return toast('Log in to save items', 'error');
  try {
    const res = await api('/api/favorites', { email: user.email, id });
    STATE.favorites = res.favorites || [];
    toast(STATE.favorites.includes(id) ? 'Saved ❤️' : 'Removed');
    renderHome();
  } catch(e) { toast(e.message, 'error'); }
}

function openItem(id){
  let item = getListings().find(l => l.id === id); if(!item) return;
  item.views = (item.views || 0) + 1;
  api('/api/listings', { action: 'view', id }).catch(()=>{});

  const imgs = Array.isArray(item.image) ? item.image : [item.image, item.image];
  const rawDigits = String(item.contact || '').replace(/\D/g,'');
  const wa = rawDigits.startsWith('0') ? '254' + rawDigits.slice(1) : rawDigits;
  const user = currentUser(); const isOwner = user && user.email === item.sellerEmail;
  const isFav = getFavs().includes(item.id);
  const isJob = item.category === 'Jobs';
  const priceText = isJob ? (Number(item.price) > 0 ? `KES ${fmt(item.price)} / mo` : 'Negotiable') : `KES ${fmt(item.price)}`;
  let ownerActions = isOwner ? `<div style="display:flex; gap:9px; margin-top:9px;"><button class="btn btn-outline" style="flex:1" onclick="startEdit(${item.id})">✏️ Edit</button><button class="btn btn-danger" style="flex:1" onclick="deleteListing(${item.id})">🗑️ Delete</button></div>` : '';

  openModal(`
    <div style="display:flex;overflow-x:auto;scroll-snap-type:x mandatory;">
      <img class="modal-img" src="${imgs[0]}" style="scroll-snap-align:start;min-width:100%;"><img class="modal-img" src="${imgs[1]}" style="scroll-snap-align:start;min-width:100%;">
    </div>
    <div class="modal-body">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;"><div class="price-big">${priceText}</div>${!isOwner ? `<button class="btn btn-outline btn-sm" onclick="toggleFav(${item.id}); closeModal();">${isFav ? '❤️ Saved' : '🤍 Save'}</button>` : ''}</div>
      <h2>${esc(item.title)}</h2><p class="small muted">📍 ${esc(item.location)} · ${esc(item.category)} · 👁️ ${item.views} views</p><p class="desc">${esc(item.description)}</p>
      <div class="seller-row">
        <div class="avatar">${esc(initials(item.sellerName))}</div>
        <div class="grow">
          <div class="seller-name">${esc(item.sellerName)}</div>
          <div class="small muted">${isUserOnline(item.sellerEmail) ? '🟢 Online now' : 'Offline'} · ${esc(item.contact)}</div>
        </div>
        ${user && !isOwner ? `<button class="btn btn-outline btn-sm" onclick="closeModal(); openChat('${item.sellerEmail}', '${esc(item.sellerName)}')">💬 Chat</button>` : ''}
      </div>
      <div class="modal-actions">
        <a class="btn btn-primary" href="${esc(dialHref(item.contact))}">📞 Call (${esc(item.contact)})</a>
        <a class="btn btn-outline" href="https://wa.me/${esc(wa)}" target="_blank">💬 WhatsApp</a>
      </div>
      ${ownerActions}
      <div style="display:flex; gap:9px; margin-top:9px;"><button class="btn btn-light" style="flex:1; background:var(--bg); color:var(--ink); border:1px solid var(--line);" onclick="shareItem('${esc(item.title)}', ${item.price}, '${esc(item.location)}')">🔗 Share</button><button class="btn btn-danger" style="flex:1;" onclick="closeModal()">Close</button></div>
    </div>
  `);
}

function shareItem(title, price, loc) { const text = `Check this out on PurchGo!\n\n📦 ${title}\n💰 KES ${fmt(price)}\n📍 ${loc}`; if (navigator.share) { navigator.share({ title: 'PurchGo', text }).catch(()=>{}); } else { navigator.clipboard.writeText(text); toast('Copied to clipboard!'); } }
function sellCta(){ const u = currentUser(); if(!u) return go('register'); cancelEdit(); go('post'); }

function renderOnline(){
  const users = onlineUsers(); const box = $('onlineList');
  if(!users.length){ box.innerHTML = `<p class="small muted center">Nobody online right now</p>`; return; }
  box.innerHTML = users.map(u => {
    const fullUser = getUsers().find(x => x.email === u.email) || u;
    const phone = fullUser.phone || u.phone || '';
    const callBtn = phone ? `<a class="btn btn-primary btn-sm" href="${esc(dialHref(phone))}">📞 Call</a>` : '';
    return `<div class="row-item"><div class="avatar ${u.role === 'admin' ? 'admin' : ''}">${esc(initials(u.name))}</div><div class="grow"><div class="nm">${esc(u.name)}</div><div class="em">${esc(fullUser.location || u.email)}</div></div>${callBtn}<span class="dot"></span></div>`;
  }).join('');
}
</script>
<script>
let itemImages = { 1: null, 2: null }; let editModeId = null;

function toggleJobLabels() {
  const isJob = $('pCategory').value === 'Jobs';
  $('lblTitle').textContent = isJob ? 'Job Title / Role' : 'Item title';
  $('pTitle').placeholder = isJob ? 'e.g. Sales Clerk / Delivery Rider' : 'e.g. Samsung Galaxy A14';
  $('lblPrice').textContent = isJob ? 'Monthly Salary (KES, 0 if negotiable)' : 'Price (KES)';
  $('pPrice').placeholder = isJob ? '15000' : '18500';
  $('lblDesc').textContent = isJob ? 'Job Requirements & Duties' : 'Description';
}

function renderPostPage(){
  const fee = getSettings().listingFee || 0; const box = $('feeNotice');
  const user = currentUser();
  if (user && user.phone && !$('pContact').value) $('pContact').value = user.phone;
  if (user && user.location && !$('pLocation').value) $('pLocation').value = user.location;
  toggleJobLabels();

  if(editModeId) {
    $('postPageTitle').textContent = "Edit Listing"; $('submitBtn').textContent = "Update Listing"; $('cancelEditBtn').classList.remove('hidden'); box.classList.add('hidden');
  } else {
    $('postPageTitle').textContent = "Post an item or job"; $('submitBtn').textContent = "Submit for approval"; $('cancelEditBtn').classList.add('hidden');
    if(fee > 0){ box.className = 'notice warn'; box.innerHTML = `<strong>Listing fee: KES ${fmt(fee)}</strong>`; }
    else { box.className = 'notice ok'; box.innerHTML = `<strong>Posting is free 🎉</strong>`; }
  }
}

function handleImage(input, slot) {
  const file = input.files && input.files[0]; if(!file) return;
  compressImage(file, (dataUrl) => {
    itemImages[slot] = dataUrl;
    $('uploadInner' + slot).innerHTML = `<img class="preview" src="${itemImages[slot]}" style="height:50px;object-fit:cover;">`;
  });
}

function submitItem(){
  const user = currentUser(); if(!user) return go('login');
  const title = $('pTitle').value.trim(); const price = $('pPrice').value; const location = $('pLocation').value.trim(); const contact = $('pContact').value.trim(); const desc = $('pDesc').value.trim();
  if(!title || price === '' || !location || !contact || !desc) return toast('Please fill in all fields', 'error');
  if(!editModeId && (!itemImages[1] || !itemImages[2])) return toast('Please upload BOTH Photo 1 and Photo 2', 'error');

  const fee = getSettings().listingFee || 0;
  if(!editModeId && fee > 0){
    openModal(`<div class="modal-body"><h2>Confirm fee</h2><div class="pay-box"><div class="pay-amount">KES ${fmt(fee)}</div></div><div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="__payNow()">Pay</button></div></div>`);
    window.__payNow = () => { closeModal(); toast('Paid ✅'); finalizePost(user, fee); };
  } else { finalizePost(user, editModeId ? 0 : fee); }
}

async function finalizePost(user, paid){
  const btn = $('submitBtn'); btn.disabled = true; btn.textContent = 'Saving...';
  try {
    if(editModeId) {
      const existing = getListings().find(l => l.id === editModeId);
      const imgs = existing ? [...existing.image] : [null, null];
      if(itemImages[1]) imgs[0] = itemImages[1];
      if(itemImages[2]) imgs[1] = itemImages[2];
      const res = await api('/api/listings', {
        action: 'update', id: editModeId,
        updates: { title: $('pTitle').value.trim(), price: Number($('pPrice').value), location: $('pLocation').value.trim(), contact: $('pContact').value.trim(), description: $('pDesc').value.trim(), category: $('pCategory').value, image: imgs }
      });
      STATE.listings = res.listings;
      toast('Updated! Awaiting re-approval ✅');
    } else {
      const res = await api('/api/listings', {
        action: 'create',
        item: { title: $('pTitle').value.trim(), price: Number($('pPrice').value), location: $('pLocation').value.trim(), contact: $('pContact').value.trim(), description: $('pDesc').value.trim(), category: $('pCategory').value, image: [itemImages[1], itemImages[2]], sellerEmail: user.email, sellerName: user.name, paid }
      });
      STATE.listings = res.listings;
      toast('Submitted ✅');
    }
    cancelEdit(); go('home');
  } catch(e) { toast(e.message, 'error'); }
  finally { btn.disabled = false; }
}

function startEdit(id) {
  const item = getListings().find(l => l.id === id); if(!item) return;
  editModeId = id;
  $('pTitle').value = item.title; $('pPrice').value = item.price; $('pLocation').value = item.location; $('pContact').value = item.contact; $('pDesc').value = item.description; $('pCategory').value = item.category || 'Electronics';
  itemImages[1] = null; itemImages[2] = null;
  $('uploadInner1').innerHTML = `<div class="ico">📷</div><div class="txt" style="font-size:0.8rem;">Keep Existing</div>`;
  $('uploadInner2').innerHTML = `<div class="ico">📷</div><div class="txt" style="font-size:0.8rem;">Keep Existing</div>`;
  closeModal(); go('post');
}

function cancelEdit() {
  editModeId = null; itemImages = { 1: null, 2: null };
  ['pTitle','pPrice','pLocation','pContact','pDesc'].forEach(id => $(id).value = '');
  $('pImage1').value = ''; $('pImage2').value = '';
  $('uploadInner1').innerHTML = `<div class="ico">📷</div><div class="txt" style="font-size:0.8rem;">Photo 1</div>`;
  $('uploadInner2').innerHTML = `<div class="ico">📷</div><div class="txt" style="font-size:0.8rem;">Photo 2</div>`;
  renderPostPage();
}

async function deleteListing(id) {
  if(!confirm('Delete this listing permanently?')) return;
  try {
    const res = await api('/api/listings', { action: 'delete', id });
    STATE.listings = res.listings; toast('Listing deleted'); closeModal(); go('home');
  } catch(e) { toast(e.message, 'error'); }
}

let newProfilePicData = null;
function updateProfileAvatar(user) { const av = $('profileAvatar'); if (user.profilePic) { av.style.backgroundImage = `url(${user.profilePic})`; av.textContent = ''; } else { av.style.backgroundImage = 'none'; av.textContent = initials(user.name); } }
function handleProfilePic(input) { const file = input.files[0]; if(!file) return; compressImage(file, (dataUrl) => { newProfilePicData = dataUrl; $('profileAvatar').style.backgroundImage = `url(${newProfilePicData})`; $('profileAvatar').textContent = ''; }); }
async function saveProfile() {
  const user = currentUser(); if(!user) return;
  try {
    const res = await api('/api/profile', { email: user.email, name: $('profName').value.trim(), phone: $('profPhone').value.trim(), location: $('profLocation').value.trim(), profilePic: newProfilePicData });
    setCurrentUser(res.user); newProfilePicData = null; toast('Profile updated ✅'); updateNav(); await syncCloud(); go('home');
  } catch(e) { toast(e.message, 'error'); }
}

async function refreshMessages() {
  try { const res = await api('/api/messages'); STATE.messages = res.messages || []; } catch(_) {}
}

function renderAdmin(){
  const user = currentUser(); if(!user || user.role !== 'admin') return go('home');
  const users = getUsers(); const listings = getListings();
  const pending = listings.filter(l => l.status === 'pending');
  const live = listings.filter(l => l.status === 'approved').sort((a,b) => b.created - a.created);
  const settings = getSettings(); const msgs = getMessages();
  const chatters = new Set(); msgs.forEach(m => { if(m.receiver === 'admin@purchgo.com') chatters.add(m.sender); });

  $('adminStats').innerHTML = `<div class="stat"><div class="n">${users.length}</div><div class="l">Users</div></div><div class="stat"><div class="n">${onlineUsers().length}</div><div class="l">Online</div></div><div class="stat"><div class="n">${pending.length}</div><div class="l">Pending</div></div><div class="stat"><div class="n">${live.length}</div><div class="l">Live</div></div>`;

  const locCounts = {};
  users.forEach(u => { const loc = u.location || 'Unknown'; locCounts[loc] = (locCounts[loc] || 0) + 1; });
  $('locationStats').innerHTML = Object.keys(locCounts).length === 0 ? `<p class="small muted center">No user location data yet.</p>` : Object.entries(locCounts).map(([loc, count]) => `<div class="row-item"><div class="grow"><div class="nm">📍 ${esc(loc)}</div></div><strong>${count} users</strong></div>`).join('');

  $('adminInboxList').innerHTML = chatters.size === 0 ? `<p class="small muted center">No messages.</p>` : Array.from(chatters).map(email => {
    const u = users.find(x => x.email === email) || { name: 'Unknown' };
    return `<div class="row-item" style="cursor:pointer;" onclick="openAdminChat('${email}', '${esc(u.name)}')"><div class="avatar">${esc(initials(u.name))}</div><div class="grow"><div class="nm">${esc(u.name)}</div><div class="em">${esc(email)}</div></div><button class="btn btn-primary btn-sm">Reply</button></div>`;
  }).join('');

  $('feeInput').value = settings.listingFee || 0; $('announceInput').value = settings.announcement || '';
  $('pendingListings').innerHTML = !pending.length ? `<p class="small muted center">No pending</p>` : pending.map(item => { const imgs = Array.isArray(item.image) ? item.image : [item.image]; return `<div class="pending-item"><img src="${imgs[0]}"><div class="info"><div class="t">${esc(item.title)} (${esc(item.category)})</div><div class="small muted">KES ${fmt(item.price)} · 📞 ${esc(item.contact)}</div><div class="actions"><button class="btn btn-primary btn-sm" onclick="approveListing(${item.id})">Approve</button><button class="btn btn-danger btn-sm" onclick="rejectListing(${item.id})">Reject</button></div></div></div>`; }).join('');
  $('liveListings').innerHTML = !live.length ? `<p class="small muted center">No live</p>` : live.map(item => `<div class="row-item"><div class="grow"><div class="nm">${esc(item.title)}</div><div class="em">KES ${fmt(item.price)} · ${esc(item.category)}</div></div><button class="btn btn-danger btn-sm" onclick="rejectListing(${item.id})">Remove</button></div>`).join('');
  $('usersList').innerHTML = users.map(u => `<div class="row-item" style="cursor:pointer;" onclick="openUserAdmin('${esc(u.email)}')"><div class="avatar">${esc(initials(u.name))}</div><div class="grow"><div class="nm">${esc(u.name)} ${u.badge ? `<span class="badge-award">${esc(u.badge)}</span>` : ''} ${u.banned ? `<span class="ban-badge">BANNED</span>` : ''}</div><div class="em">${esc(u.email)} · ${esc(u.phone || '')}</div></div><a class="btn btn-primary btn-sm" onclick="event.stopPropagation()" href="${esc(dialHref(u.phone))}">📞</a><button class="btn btn-outline btn-sm" onclick="event.stopPropagation(); openUserAdmin('${esc(u.email)}')">Manage</button></div>`).join('');
}

let activeAdminChatEmail = null;
function openAdminChat(email, name) { activeAdminChatEmail = email; $('adminInboxList').classList.add('hidden'); $('adminChatView').classList.remove('hidden'); $('adminChatHeaderName').textContent = name; renderAdminChat(); }
function closeAdminChat() { activeAdminChatEmail = null; $('adminInboxList').classList.remove('hidden'); $('adminChatView').classList.add('hidden'); renderAdmin(); }
function renderAdminChat() {
  const user = currentUser(); if(!activeAdminChatEmail) return;
  const msgs = getMessages().filter(m => (m.sender === user.email && m.receiver === activeAdminChatEmail) || (m.sender === activeAdminChatEmail && m.receiver === user.email));
  const box = $('adminChatBox'); if(!box) return;
  box.innerHTML = msgs.map(m => `<div class="chat-msg ${m.sender === user.email ? 'me' : 'them'}">${esc(m.text)}</div>`).join('');
  box.scrollTop = box.scrollHeight;
}
async function sendAdminMessage() { const text = $('adminChatInput').value.trim(); if(!text) return; $('adminChatInput').value = ''; const res = await api('/api/messages', { sender: 'admin@purchgo.com', receiver: activeAdminChatEmail, text }); STATE.messages = res.messages; renderAdminChat(); }

function openUserAdmin(email) {
  const u = getUsers().find(x => x.email === email); if(!u) return;
  openModal(`<div class="modal-body"><div class="center" style="margin-bottom:15px;"><div class="avatar" style="width:60px;height:60px;margin:0 auto 10px;">${esc(initials(u.name))}</div><h2>${esc(u.name)}</h2><p class="small muted">${esc(u.email)} · ${esc(u.phone || '')}</p></div><div style="display:flex; flex-direction:column; gap:8px;"><a class="btn btn-primary btn-block" href="${esc(dialHref(u.phone))}">📞 Call User</a><button class="btn btn-outline btn-block" onclick="awardBadge('${u.email}')">🏅 Award Badge</button><button class="btn btn-warn btn-block" onclick="toggleBan('${u.email}')">${u.banned ? '✅ Unban User' : '🚫 Ban User'}</button><button class="btn btn-danger btn-block" onclick="removeUser('${u.email}')">🗑️ Delete Account</button></div></div>`);
}
async function awardBadge(email) { const chosen = prompt("Badge name:", "Verified"); if(!chosen) return; await api('/api/admin', { action: 'badge', email, badge: chosen }); toast('Badge awarded!'); closeModal(); await syncCloud(); }
async function toggleBan(email) { await api('/api/admin', { action: 'ban', email }); toast('Updated user status'); closeModal(); await syncCloud(); }
async function removeUser(email) { if(!confirm('Delete account?')) return; await api('/api/admin', { action: 'deleteUser', email }); toast('Deleted'); closeModal(); await syncCloud(); }
async function approveListing(id){ const res = await api('/api/listings', { action: 'approve', id }); STATE.listings = res.listings; toast('Approved ✅'); renderAdmin(); }
async function rejectListing(id){ const res = await api('/api/listings', { action: 'delete', id }); STATE.listings = res.listings; toast('Removed'); renderAdmin(); }
async function saveFee(){ const s = getSettings(); s.listingFee = Number($('feeInput').value) || 0; await api('/api/admin', { action: 'settings', settings: s }); toast('Fee updated'); await syncCloud(); }
async function publishAnnouncement(){ const s = getSettings(); s.announcement = $('announceInput').value.trim(); await api('/api/admin', { action: 'settings', settings: s }); toast('Published'); await syncCloud(); }
async function clearAnnouncement(){ const s = getSettings(); s.announcement = ''; await api('/api/admin', { action: 'settings', settings: s }); toast('Cleared'); await syncCloud(); }

let activeChatEmail = null;
function openChat(email, name) {
  activeChatEmail = email; $('inboxListView').classList.add('hidden'); $('inboxChatView').classList.remove('hidden'); $('chatHeaderName').textContent = name;
  const targetUser = getUsers().find(u => u.email === email);
  const callBtn = $('chatCallBtn');
  if (targetUser && targetUser.phone) { callBtn.href = dialHref(targetUser.phone); callBtn.classList.remove('hidden'); }
  else { callBtn.classList.add('hidden'); }
  renderChat();
}
function closeChat() { activeChatEmail = null; $('inboxChatView').classList.add('hidden'); $('inboxListView').classList.remove('hidden'); renderInbox(); }
function renderChat() {
  const user = currentUser(); if(!user || !activeChatEmail) return;
  const msgs = getMessages().filter(m => (m.sender === user.email && m.receiver === activeChatEmail) || (m.sender === activeChatEmail && m.receiver === user.email));
  const box = $('chatBox'); if(!box) return;
  box.innerHTML = msgs.map(m => `<div class="chat-msg ${m.sender === user.email ? 'me' : 'them'}">${esc(m.text)}</div>`).join('');
  box.scrollTop = box.scrollHeight;
}
async function sendMessage() {
  const text = $('chatInput').value.trim(); if(!text) return; const user = currentUser(); $('chatInput').value = '';
  const res = await api('/api/messages', { sender: user.email, receiver: activeChatEmail, text });
  STATE.messages = res.messages; renderChat();
}
function renderInbox() {
  const user = currentUser(); if(!user) return;
  const msgs = getMessages(); const contacts = new Set();
  msgs.forEach(m => { if(m.sender === user.email && m.receiver !== 'admin@purchgo.com') contacts.add(m.receiver); if(m.receiver === user.email) contacts.add(m.sender); });
  let html = contacts.size === 0 ? '<p class="small muted center" style="padding:20px;">No messages yet.</p>' : '';
  contacts.forEach(cEmail => {
    const contactMsgs = msgs.filter(m => (m.sender === user.email && m.receiver === cEmail) || (m.sender === cEmail && m.receiver === user.email)).sort((a,b)=>a.time - b.time);
    const lastMsg = contactMsgs[contactMsgs.length - 1]; const uName = cEmail === 'admin@purchgo.com' ? 'Admin Support' : (getUsers().find(x => x.email === cEmail)?.name || cEmail);
    html += `<div class="row-item" style="cursor:pointer;" onclick="openChat('${cEmail}', '${esc(uName)}')"><div class="avatar ${cEmail === 'admin@purchgo.com' ? 'admin' : ''}">${esc(initials(uName))}</div><div class="grow"><div class="nm">${esc(uName)}</div><div class="em">${esc(lastMsg.text)}</div></div></div>`;
  });
  $('inboxList').innerHTML = html;
}

setInterval(async () => {
  await heartbeat();
  await syncCloud();
  if(!$('page-admin').classList.contains('hidden')) { await refreshMessages(); renderAdmin(); if(activeAdminChatEmail) renderAdminChat(); }
  if(!$('page-inbox').classList.contains('hidden')) { await refreshMessages(); if(activeChatEmail) renderChat(); else renderInbox(); }
}, 12000);

(async function init(){
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeModal(); });
  loadSavedLoginForm();
  updateNav();
  await syncCloud();
  await heartbeat();
  go('home');
})();
</script>
</body>
</html>
