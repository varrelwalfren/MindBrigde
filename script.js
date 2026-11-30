/* =====================  PENGATURAN  =====================
   Ada DUA webhook n8n yang berbeda:
   1. CHAT_URL    -> workflow Konseling AI (Webhook -> AI Agent -> Respond to Webhook)
   2. BOOKING_URL -> workflow Booking (Webhook -> Send an Email -> Respond to Webhook)
   Tempel Production URL masing-masing dari node Webhook di n8n.
========================================================= */
const CHAT_URL    = "https://violin-ottawa-britney-attacked.trycloudflare.com/webhook/konseling";
const BOOKING_URL = "https://violin-ottawa-britney-attacked.trycloudflare.com/webhook/konselin";
/* ---------- Navigasi: satu menu = satu tampilan ---------- */
const views = [...document.querySelectorAll(".view")];
const links = [...document.querySelectorAll("#menu a")];
const menu = document.getElementById("menu");
const burger = document.getElementById("burger");

function showView(){
  const id = (location.hash || "#beranda").slice(1);
  const target = views.find(v => v.id === id) ? id : "beranda";
  views.forEach(v => v.hidden = v.id !== target);
  links.forEach(l => l.classList.toggle("active", l.getAttribute("href") === "#" + target));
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
  addMsg(GREETING, "bot");
}

async function askAI(message){
  const res = await fetch(CHAT_URL, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ sessionId, message, history })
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
startChat();
showView();
