/* =====================  PENGATURAN  =====================
   Ada DUA webhook n8n yang berbeda:
   1. CHAT_URL    -> workflow Konseling AI (Webhook -> AI Agent -> Respond to Webhook)
   2. BOOKING_URL -> workflow Booking (Webhook -> Send an Email -> Respond to Webhook)
   Tempel Production URL masing-masing dari node Webhook di n8n.
========================================================= */
const CHAT_URL    = "https://comparing-transition-testing-endangered.trycloudflare.com/webhook/konseling";
const BOOKING_URL = "https://comparing-transition-testing-endangered.trycloudflare.com/webhook/booking";

const AUTH_URL = "https://comparing-transition-testing-endangered.trycloudflare.com/webhook/auth";
// true  = akun disimpan di browser (untuk demo/uji coba, TIDAK aman untuk produksi)
// false = login lewat webhook n8n (AUTH_URL)
const USE_LOCAL_AUTH = true;

/* ---------- Navigasi: satu menu = satu tampilan ---------- */
const views = [...document.querySelectorAll(".view")];
const links = [...document.querySelectorAll("#menu a")];
const menu = document.getElementById("menu");
const burger = document.getElementById("burger");

function showView(){
  let id = (location.hash || "#beranda").slice(1);
  if(!views.find(v => v.id === id)) id = "beranda";

  // Halaman konseling wajib login
  if(id === "konseling" && !getUser()){
    sessionStorage.setItem("mb_next", "#konseling");
    location.hash = "#masuk";
    return;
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

/* ---------- Login / Daftar ---------- */
const authForm = document.getElementById("authForm");
const authInfo = document.getElementById("authInfo");
const authLink = document.getElementById("authLink");
const authTitle = document.getElementById("authTitle");
const authSubmit = document.getElementById("authSubmit");
const namaWrap = document.getElementById("namaWrap");
let authMode = "login";

function getUser(){
  try{ return JSON.parse(localStorage.getItem("mb_user")); }catch{ return null; }
}
function setUser(u){
  if(u) localStorage.setItem("mb_user", JSON.stringify(u));
  else localStorage.removeItem("mb_user");
  renderAuthUI();
}
function renderAuthUI(){
  const u = getUser();
  authLink.textContent = u ? "Keluar (" + u.nama + ")" : "Masuk";
  authLink.setAttribute("href", u ? "#beranda" : "#masuk");
}

async function sha256(text){
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function authRequest(mode, {nama, email, password}){
  if(USE_LOCAL_AUTH){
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
  // Mode n8n: webhook menerima {action, nama, email, password}
  // dan membalas {ok:true, nama, email, token} atau {ok:false, message}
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
    startChat();                 // sapa pengguna dengan sesi baru
    location.hash = next;
  }catch(err){
    authInfo.className = "note err";
    authInfo.textContent = err.message || "Terjadi kesalahan, coba lagi.";
  }
  authSubmit.disabled = false;
});

authLink.addEventListener("click", e => {
  if(getUser()){            // klik "Keluar"
    setUser(null);
    startChat();
  }
});

/* ---------- Konseling AI (chat) ---------- */
const log = document.getElementById("log");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const chips = document.getElementById("chips");
const GREETING = "Halo, aku Teman Cerita. Di sini kamu boleh bercerita apa saja, tanpa dihakimi. Hari ini apa yang sedang kamu rasakan?";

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
  addMsg(u ? "Halo " + u.nama + ", " + GREETING.charAt(5).toLowerCase() + GREETING.slice(6) : GREETING, "bot");
}

async function askAI(message){
  const res = await fetch(CHAT_URL, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ sessionId, message, history, user: getUser()?.email, token: getUser()?.token })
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
