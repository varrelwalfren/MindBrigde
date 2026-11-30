console.log("script.js jalan");
/* =====================  PENGATURAN  =====================
   CHAT_URL    -> workflow Konseling AI
   BOOKING_URL -> workflow Booking
   AUTH_URL    -> workflow Auth (login/daftar/verify)
========================================================= */
const CHAT_URL    = "https://comparing-transition-testing-endangered.trycloudflare.com/webhook/konseling";
const BOOKING_URL = "https://comparing-transition-testing-endangered.trycloudflare.com/webhook/booking";
const AUTH_URL    = "https://comparing-transition-testing-endangered.trycloudflare.com/webhook/auth";
// true  = akun disimpan di browser (demo saja, TIDAK aman untuk produksi)
// false = login lewat webhook n8n (AUTH_URL)
const USE_LOCAL_AUTH = true;

/* ---------- Elemen ---------- */
const views = [...document.querySelectorAll(".view")];
const links = [...document.querySelectorAll("#menu a")];
const menu = document.getElementById("menu");
const burger = document.getElementById("burger");
  
const log = document.getElementById("log");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const chips = document.getElementById("chips");

const authForm = document.getElementById("authForm");
const authInfo = document.getElementById("authInfo");
const authLink = document.getElementById("authLink");
const authTitle = document.getElementById("authTitle");
const authSubmit = document.getElementById("authSubmit");
const namaWrap = document.getElementById("namaWrap");

/* ---------- Pengguna (login) ---------- */
let authMode = "login";

function getUser(){
  try{ return JSON.parse(localStorage.getItem("mb_user")); }catch(e){ return null; }
}
function setUser(u){
  if(u) localStorage.setItem("mb_user", JSON.stringify(u));
  else localStorage.removeItem("mb_user");
  renderAuthUI();
}
function renderAuthUI(){
  if(!authLink) return;
  const u = getUser();
  authLink.textContent = u ? "Keluar (" + u.nama + ")" : "Masuk";
  authLink.setAttribute("href", u ? "#beranda" : "#masuk");
}

/* ---------- Navigasi: satu menu = satu tampilan ---------- */
function showView(){
  let id = (location.hash || "#beranda").slice(1);
  if(!views.find(v => v.id === id)) id = "beranda";

  // Halaman konseling wajib login
  if(id === "konseling" && !getUser()){
    sessionStorage.setItem("mb_next", "#konseling");
    if(views.find(v => v.id === "masuk")){
      location.hash = "#masuk";
      return;
    }
    id = "beranda"; // section #masuk belum ada di HTML
  }
  // Sudah login, tidak perlu ke halaman masuk
  if(id === "masuk" && getUser()){
    location.hash = "#konseling";
    return;
  }

  views.forEach(v => v.hidden = v.id !== id);
  links.forEach(l => l.classList.toggle("active", l.getAttribute("href") === "#" + id));
  menu.classList.remove("open");
  burger.setAttribute("aria-expanded", "false");
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", showView);
burger.addEventListener("click", () => {
  const open = menu.classList.toggle("open");
  burger.setAttribute("aria-expanded", open);
});

/* ---------- Konseling AI (chat) ---------- */
let sessionId = "sesi-" + Math.random().toString(36).slice(2, 10);
let history = [];
let busy = false;

function addMsg(text, who){
  const el = document.createElement("div");
  el.className = "msg " + who;
  el.textContent = text;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

function startChat(){
  log.innerHTML = "";
  history = [];
  sessionId = "sesi-" + Math.random().toString(36).slice(2, 10);
  chips.style.display = "flex";
  const u = getUser();
  const sapa = u ? "Halo " + u.nama + ", aku" : "Halo, aku";
  addMsg(sapa + " Teman Cerita. Di sini kamu boleh bercerita apa saja, tanpa dihakimi. Hari ini apa yang sedang kamu rasakan?", "bot");
}

async function askAI(message){
  const u = getUser();
  const res = await fetch(CHAT_URL, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ sessionId, message, history, user: u ? u.email : null, token: u ? u.token : null })
  });
  if(!res.ok) throw new Error("Status " + res.status);
  const data = await res.json();
  const d = Array.isArray(data) ? data[0] : data;
  return d.reply || d.output || d.text || d.message || "Maaf, aku belum bisa menjawab saat ini.";
}

async function send(text){
  text = (text || input.value).trim();
  if(!text || busy) return;
  busy = true; sendBtn.disabled = true;
  chips.style.display = "none";
  addMsg(text, "user");
  input.value = ""; input.style.height = "auto";
  const typing = addMsg("Sedang mengetik…", "bot typing");
  try{
    const reply = await askAI(text);
    history.push({role:"user", content:text}, {role:"assistant", content:reply});
    typing.remove();
    addMsg(reply, "bot");
  }catch(err){
    typing.remove();
    addMsg("Maaf, koneksi ke server bermasalah. Pastikan n8n menyala dan CHAT_URL benar, lalu coba lagi.", "bot");
    console.error(err);
  }
  busy = false; sendBtn.disabled = false; input.focus();
}

sendBtn.addEventListener("click", () => send());
input.addEventListener("keydown", e => { if(e.key === "Enter" && !e.shiftKey){ e.preventDefault(); send(); } });
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; });
chips.querySelectorAll("button").forEach(b => b.addEventListener("click", () => send(b.textContent)));
document.querySelectorAll("[data-topic]").forEach(b => b.addEventListener("click", () => {
  window.scrollTo(0, 0);
  send(b.dataset.topic);
}));
document.getElementById("reset").addEventListener("click", startChat);

/* ---------- Login / Daftar ---------- */
async function sha256(text){
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function authRequest(mode, {nama, email, password}){
  if(USE_LOCAL_AUTH){
    // catatan: crypto.subtle hanya jalan di localhost atau HTTPS
    const users = JSON.parse(localStorage.getItem("mb_users") || "{}");
    const hash = await sha256(password);
    if(mode === "daftar"){
      if(users[email]) throw new Error("Email sudah terdaftar. Silakan masuk.");
      users[email] = { nama, hash };
      localStorage.setItem("mb_users", JSON.stringify(users));
      return { nama, email };
    }
    if(!users[email] || users[email].hash !== hash) throw new Error("Email atau kata sandi salah.");
    return { nama: users[email].nama, email };
  }
  const res = await fetch(AUTH_URL, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ action: mode, nama, email, password })
  });
  const data = await res.json();
  const d = Array.isArray(data) ? data[0] : data;
  if(!res.ok || !d.ok) throw new Error(d.message || "Gagal masuk.");
  return { nama: d.nama, email: d.email, token: d.token };
}

if(authForm){
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
    authMode = t.dataset.mode;
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
    const daftar = authMode === "daftar";
    namaWrap.hidden = !daftar;
    authForm.nama.required = daftar;
    authForm.password.autocomplete = daftar ? "new-password" : "current-password";
    authTitle.textContent = daftar ? "Buat akun baru" : "Masuk untuk mulai konseling";
    authSubmit.textContent = daftar ? "Daftar" : "Masuk";
    authInfo.hidden = true;
  }));

  authForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    authInfo.hidden = false;
    authInfo.className = "note";
    authInfo.textContent = "Memproses…";
    authSubmit.disabled = true;
    try{
      const user = await authRequest(authMode, {
        nama: f.nama.value.trim(),
        email: f.email.value.trim().toLowerCase(),
        password: f.password.value
      });
      setUser(user);
      f.reset();
      authInfo.hidden = true;
      const next = sessionStorage.getItem("mb_next") || "#konseling";
      sessionStorage.removeItem("mb_next");
      startChat();
      location.hash = next;
    }catch(err){
      authInfo.className = "note err";
      authInfo.textContent = err.message || "Terjadi kesalahan, coba lagi.";
    }
    authSubmit.disabled = false;
  });
}

if(authLink){
  authLink.addEventListener("click", () => {
    if(getUser()){ setUser(null); startChat(); }
  });
}

/* ---------- Booking konselor (n8n -> Gmail) ---------- */
document.getElementById("bookingForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target;
  const info = document.getElementById("bookingInfo");
  const tombol = f.querySelector("button[type=submit]");

  info.hidden = false;
  info.className = "note";
  info.textContent = "Mengirim booking…";
  tombol.disabled = true;

  try{
    const res = await fetch(BOOKING_URL, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        nama: f.nama.value,
        kontak: f.kontak.value,
        topik: f.topik.value,
        metode: f.metode.value,
        tanggal: f.tanggal.value,
        jam: f.jam.value,
        email: f.email.value,
        catatan: f.catatan.value || "-"
      })
    });
    if(!res.ok) throw new Error("Status " + res.status);
    info.className = "note ok";
    info.textContent = "Booking terkirim. Konselor akan menghubungimu untuk konfirmasi jadwal.";
    f.reset();
  }catch(err){
    info.className = "note err";
    info.textContent = "Booking gagal terkirim. Pastikan n8n menyala dan BOOKING_URL benar, lalu coba lagi.";
    console.error(err);
  }
  tombol.disabled = false;
});

/* ---------- Mulai ---------- */
document.getElementById("year").textContent = new Date().getFullYear();
renderAuthUI();
startChat();
showView();
