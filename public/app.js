const $ = (id) => id.startsWith(".") ? document.querySelector(id) : document.getElementById(id);
const prompts = [
 ["Ubah background menjadi pantai","Ganti latar belakang menjadi pantai dengan suasana cerah.","🌊","Ubah background menjadi pantai saat sunset, pertahankan subjek utama dan buat hasil realistis."],
 ["Cerahkan foto dengan alami","Tingkatkan pencahayaan agar foto terlihat lebih cerah dan natural.","☀️","Cerahkan foto ini agar pencahayaan seimbang, pertahankan detail dan warna alami."],
 ["Buat foto bergaya sinematik","Berikan tone sinematik dengan warna dan kontras dramatis.","🎬","Buat foto bergaya sinematik dengan pencahayaan dramatis dan warna yang tetap realistis."],
 ["Hapus objek yang mengganggu","Hapus objek yang tidak diinginkan dari foto.","✦","Hapus objek yang mengganggu di latar belakang dan isi area tersebut secara alami."]
];
let sourceFile=null, sourceUrl="", resultUrl="", currentPrompt="", currentPage="homePage";
let historyItems=[], pendingPrompt="", toastTimer;
function toast(m){const t=$("toast");t.textContent=m;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2800)}
function showPage(id){currentPage=id;document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===id));document.querySelectorAll(".nav-item").forEach(n=>n.classList.toggle("active",n.dataset.page===id));if(id==="homePage"||id==="historyPage")renderHistory();window.scrollTo(0,0)}
const DB_NAME="teknova-local", STORE="edits";
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id",autoIncrement:true});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function saveHistory(item){
 try{
  const resultBlob=await (await fetch(item.result)).blob();
  const record={title:item.title,prompt:item.prompt,date:item.date,sourceBlob:sourceFile,resultBlob};
  const db=await openDB();
  await new Promise((res,rej)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).add(record);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
  await loadHistory();
 }catch(e){toast("Hasil dibuat, tetapi riwayat lokal tidak dapat disimpan.")}
}
async function loadHistory(){
 try{
  const db=await openDB();
  historyItems=await new Promise((res,rej)=>{const tx=db.transaction(STORE);const req=tx.objectStore(STORE).getAll();req.onsuccess=()=>res(req.result.sort((a,b)=>b.date-a.date).slice(0,30));req.onerror=()=>rej(req.error)});
  renderHistory();
 }catch{historyItems=[];renderHistory()}
}
function renderPrompts(){const html=prompts.map((p,i)=>`<div class="prompt-item" data-prompt-index="${i}"><div class="prompt-thumb">${p[2]}</div><div class="prompt-copy"><strong>${p[0]}</strong><small>${p[1]}</small></div><span class="prompt-arrow">›</span></div>`).join("");$("promptList").innerHTML=html;$("allPromptList").innerHTML=html;document.querySelectorAll("[data-prompt-index]").forEach(el=>el.onclick=()=>{if(!sourceFile){pendingPrompt=prompts[+el.dataset.promptIndex][3];openFile();return}$("promptInput").value=prompts[+el.dataset.promptIndex][3];updateCounter();showPage("editorPage")})}
function renderHistory(){
 const html=historyItems.length?historyItems.slice(0,4).map(historyCard).join(""):'<div class="empty">Belum ada riwayat edit.</div>';
 $("homeHistory").innerHTML=html;
 $("fullHistory").innerHTML=historyItems.length?historyItems.map(historyCard).join(""):'<div class="empty">Belum ada riwayat edit.</div>';
}
function historyCard(h){
 const preview=h._previewUrl||(h.resultBlob?URL.createObjectURL(h.resultBlob):h.result||"");
 h._previewUrl=preview;
 return `<div class="history-item"><img src="${preview}" alt=""><div><strong>${escapeHtml(h.title||"Edit foto")}</strong><small>${new Date(h.date).toLocaleString("id-ID")}</small></div></div>`;
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function openFile(){ $("fileInput").click() }
async function normalizePhoto(file){
 const okType=["image/jpeg","image/png","image/webp"].includes(file.type);
 if(okType&&file.size<=10*1024*1024)return file;
 // HEIC/HEIF, tipe kosong, atau terlalu besar: baca lewat browser lalu simpan ulang sebagai JPEG (maks. 2048 px)
 const bmp=await createImageBitmap(file,{imageOrientation:"from-image"});
 const sc=Math.min(1,2048/Math.max(bmp.width,bmp.height));
 const c=document.createElement("canvas");c.width=Math.max(1,Math.round(bmp.width*sc));c.height=Math.max(1,Math.round(bmp.height*sc));
 c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
 const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",.92));
 if(!blob)throw new Error("convert");
 return new File([blob],(file.name||"foto").replace(/\.[^.]+$/,"")+".jpg",{type:"image/jpeg"});
}
async function setFile(file){if(!file)return;let f;
 try{f=await normalizePhoto(file)}catch(e){toast("Foto tidak dapat dibaca. Gunakan JPG, PNG, atau WEBP.");return}
 if(f.size>10*1024*1024){toast("Ukuran foto maksimal 10 MB.");return}
 if(sourceUrl)URL.revokeObjectURL(sourceUrl);sourceFile=f;sourceUrl=URL.createObjectURL(f);$("sourcePreview").src=sourceUrl;
 if(pendingPrompt){$("promptInput").value=pendingPrompt;pendingPrompt="";updateCounter()}showPage("editorPage")}
$("sourcePreview").onerror=()=>toast("Foto tidak dapat ditampilkan. Coba foto lain atau format JPG/PNG.");
function updateCounter(){$("counter").textContent=$("promptInput").value.length+"/500"}
async function editPhoto(){const prompt=$("promptInput").value.trim();if(!sourceFile){toast("Unggah foto terlebih dahulu.");return}if(!prompt){toast("Tulis instruksi edit terlebih dahulu.");$("promptInput").focus();return}
 currentPrompt=prompt;$("editBtn").disabled=true;$("editBtn").textContent="Sedang memproses...";$("loadingBox").hidden=false;
 try{const fd=new FormData();fd.append("image",sourceFile,sourceFile.name||"foto-upload");fd.append("prompt",prompt);const response=await fetch("/api/edit",{method:"POST",body:fd});const data=await response.json().catch(()=>({}));if(!response.ok||!data.ok)throw new Error(data.error||"Pengeditan gagal.");resultUrl=data.image;$("beforeImage").src=sourceUrl;$("afterImage").src=resultUrl;$("resultPrompt").textContent=prompt;$("compareRange").value=50;updateCompare(50);await saveHistory({title:prompt.length>30?prompt.slice(0,30)+"…":prompt,source:sourceUrl,result:resultUrl,prompt,date:Date.now()});showPage("resultPage")}
 catch(e){toast(e.message||"Terjadi kesalahan saat mengedit foto.")}
 finally{$("editBtn").disabled=false;$("editBtn").textContent="✦ Edit dengan AI";$("loadingBox").hidden=true}}
function updateCompare(v){$("afterImage").style.opacity="1";$("beforeImage").style.clipPath=`inset(0 ${100-v}% 0 0)`;$(".compare-line").style.left=v+"%";$(".compare-handle").style.left=v+"%"}
$("homeUpload").onclick=openFile;$("homeDrop").onclick=(e)=>{if(e.target.id!=="homeUpload")openFile()};$("fileInput").onchange=e=>{setFile(e.target.files[0]);e.target.value=""};$("changePhoto").onclick=openFile;$("navAdd").onclick=openFile;$("editBtn").onclick=editPhoto;$("promptInput").oninput=updateCounter;
document.querySelectorAll(".chip").forEach(c=>c.onclick=()=>{$("promptInput").value=c.dataset.prompt;updateCounter();document.querySelectorAll(".chip").forEach(x=>x.classList.remove("selected"));c.classList.add("selected")});
document.querySelectorAll(".back-home").forEach(b=>b.onclick=()=>showPage("homePage"));$(".back-editor").onclick=()=>showPage("editorPage");$("goHome").onclick=()=>showPage("homePage");
document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>showPage(b.dataset.page));
$("allPrompts").onclick=()=>showPage("promptPage");$("allHistory").onclick=()=>showPage("historyPage");$("moreIdeas").onclick=()=>$("promptInput").focus();$("compareRange").oninput=e=>updateCompare(+e.target.value);
$("beforeTab").onclick=()=>{ $("beforeTab").classList.add("active");$("afterTab").classList.remove("active");$("beforeImage").style.clipPath="none";$("afterImage").style.opacity=".0"};
$("afterTab").onclick=()=>{ $("afterTab").classList.add("active");$("beforeTab").classList.remove("active");$("beforeImage").style.clipPath="inset(0 100% 0 0)";$("afterImage").style.opacity="1"};
$("downloadBtn").onclick=()=>{if(!resultUrl)return;const a=document.createElement("a");a.href=resultUrl;a.download="teknova-hasil-edit.png";a.click()};
$("shareBtn").onclick=async()=>{try{if(navigator.share){const r=await fetch(resultUrl);const blob=await r.blob();const file=new File([blob],"teknova-hasil.png",{type:blob.type});await navigator.share({files:[file],title:"Hasil edit TEKNOVA"})}else{await navigator.clipboard.writeText(resultUrl);toast("Tautan hasil disalin.")}}catch{toast("Fitur bagikan tidak tersedia di perangkat ini.")}};
$("saveBtn").onclick=async()=>{try{const r=await fetch(resultUrl);const b=await r.blob();const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download="teknova-hasil-edit.png";a.click();toast("Hasil disimpan ke perangkat.")}catch{toast("Tidak dapat menyimpan hasil.")}};
$("editAgainBtn").onclick=()=>showPage("editorPage");$("copyPrompt").onclick=async()=>{await navigator.clipboard.writeText(currentPrompt);toast("Prompt disalin.")};
$("stars").querySelectorAll("button").forEach((b,i)=>b.onclick=()=>{$("stars").querySelectorAll("button").forEach((x,j)=>x.style.opacity=j<=i?"1":".25");$("ratingMessage").textContent="Terima kasih atas rating Anda."});
$("menuBtn").onclick=()=>toast("Gunakan navigasi bawah untuk membuka menu.");
renderPrompts();loadHistory();
fetch("/api/health").then(r=>r.json()).then(d=>{$("cfgModel").textContent=d.model||"-";$("cfgProv").textContent=d.provider||"-"}).catch(()=>{});
