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


// Alat Ajaib Studio integration
let aasImageUrl="", aasVideoUrl="", aasPollTimer=null;
function aasStatus(id,message,kind=""){const el=$(id);el.className="aas-status"+(kind?" "+kind:"");el.innerHTML=message;}
function safeAasUrl(value){try{const u=new URL(value);return u.protocol==="https:"&&u.hostname==="bot.alatajaibstudio.site"?u.href:"";}catch{return "";}}
async function loadAasBalance(){try{const d=await aasJson("/api/aas/balance");$("aasBalance").textContent="Saldo API: "+Number(d.balance||0).toLocaleString("id-ID")+" kredit";}catch(e){$("aasBalance").textContent="Saldo API tidak dapat dimuat: "+e.message;}}
function aasFilePreview(){const host=$("aasMotionPreview");const parts=[];if(aasImageUrl)parts.push(`<img src="${aasImageUrl}" alt="Pratinjau foto karakter">`);if(aasVideoUrl)parts.push(`<video src="${aasVideoUrl}" controls playsinline></video>`);host.innerHTML=parts.length?parts.join(""):'<div class="aas-preview-empty">Pratinjau foto dan video akan tampil di sini.</div>';}
function aasTab(panel){document.querySelectorAll(".aas-tab").forEach(b=>b.classList.toggle("active",b.dataset.aasTab===panel));$("motionPanel").hidden=panel!=="motionPanel";$("voicePanel").hidden=panel!=="voicePanel";}
document.querySelectorAll(".aas-tab").forEach(b=>b.addEventListener("click",()=>aasTab(b.dataset.aasTab)));
$("aasImage").addEventListener("change",e=>{const f=e.target.files[0];if(aasImageUrl)URL.revokeObjectURL(aasImageUrl);aasImageUrl=f?URL.createObjectURL(f):"";aasFilePreview();});
$("aasVideo").addEventListener("change",e=>{const f=e.target.files[0];if(aasVideoUrl)URL.revokeObjectURL(aasVideoUrl);aasVideoUrl=f?URL.createObjectURL(f):"";aasFilePreview();});
$("aasVoiceText").addEventListener("input",e=>$("aasVoiceCount").textContent=e.target.value.length+"/5000");
async function aasJson(url,options={}){const r=await fetch(url,options);const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||data.message||"Permintaan AI gagal.");return data;}
async function loadAasVoices(){try{const data=await aasJson("/api/aas/voices");const voices=data.voices||data.data||[];$("aasVoiceSelect").innerHTML='<option value="">Pilih suara</option>'+voices.map(v=>`<option value="${escapeHtml(v.voice_id)}">${escapeHtml(v.name||v.voice_id)}${v.gender?" · "+escapeHtml(v.gender):""}</option>`).join("");if(!voices.length)$("aasVoiceSelect").innerHTML='<option value="">Belum ada suara tersedia</option>';}catch(e){$("aasVoiceSelect").innerHTML='<option value="">Gagal memuat suara</option>';aasStatus("aasVoiceStatus",escapeHtml(e.message),"error");}}
$("aasMotionBtn").addEventListener("click",async()=>{
 const image=$("aasImage").files[0],video=$("aasVideo").files[0];
 if(!image||!video){aasStatus("aasMotionStatus","Unggah foto karakter dan video gerakan terlebih dahulu.","error");return;}
 if(image.size>10*1024*1024||video.size>10*1024*1024){aasStatus("aasMotionStatus","Ukuran masing-masing file maksimal 10 MB.","error");return;}
 if(!["image/jpeg","image/png","image/webp"].includes(image.type)){aasStatus("aasMotionStatus","Foto harus JPG, PNG, atau WEBP.","error");return;}
 if(!["video/mp4","video/webm"].includes(video.type)){aasStatus("aasMotionStatus","Video harus MP4 atau WEBM.","error");return;}
 const meta=await new Promise(resolve=>{const v=document.createElement("video");v.preload="metadata";v.onloadedmetadata=()=>{URL.revokeObjectURL(v.src);resolve(v.duration)};v.onerror=()=>resolve(null);v.src=URL.createObjectURL(video);});
 if(meta!==null&&meta>15.05){aasStatus("aasMotionStatus","Durasi video melebihi 15 detik.","error");return;}
 const btn=$("aasMotionBtn");btn.disabled=true;btn.textContent="Mengirim pekerjaan...";aasStatus("aasMotionStatus","Mengirim media ke Alat Ajaib Studio. Jangan tutup halaman.");
 try{
  const fd=new FormData();fd.append("image",image,image.name);fd.append("video",video,video.name);
  const job=await aasJson("/api/aas/motion-control",{method:"POST",headers:{"Idempotency-Key":"teknova-"+crypto.randomUUID()},body:fd});
  if(!job.id)throw new Error("Penyedia tidak mengembalikan ID pekerjaan.");
  aasStatus("aasMotionStatus",`Pekerjaan <b>${escapeHtml(job.id)}</b> diterima. Status: <b>${escapeHtml(job.status||"queued")}</b>. Pemeriksaan status otomatis setiap 15 detik.`);
  pollAasJob(job.id);
 }catch(e){aasStatus("aasMotionStatus",escapeHtml(e.message),"error");btn.disabled=false;btn.textContent="Buat Video Motion Control";}
});
async function pollAasJob(id){if(aasPollTimer)clearTimeout(aasPollTimer);try{const job=await aasJson("/api/aas/jobs/"+encodeURIComponent(id));if(job.status==="succeeded"&&job.output?.url){const outputUrl=safeAasUrl(job.output.url);if(!outputUrl)throw new Error("URL hasil dari penyedia tidak valid.");aasStatus("aasMotionStatus",`<b>Video selesai dibuat.</b><br><a href="${escapeHtml(outputUrl)}" target="_blank" rel="noopener">Buka / unduh hasil video</a><br><small>Tautan hasil berlaku 24 jam. Simpan hasil ke perangkat.</small>`,"success");$("aasMotionBtn").disabled=false;$("aasMotionBtn").textContent="Buat Video Motion Control";return;}if(job.status==="failed"){aasStatus("aasMotionStatus",escapeHtml(job.error?.message||"Pekerjaan gagal. Kredit penyedia mengikuti mekanisme refund otomatis."),"error");$("aasMotionBtn").disabled=false;$("aasMotionBtn").textContent="Coba lagi";return;}aasStatus("aasMotionStatus",`Status pekerjaan: <b>${escapeHtml(job.status||"processing")}</b>. ${job.queue_position?"Posisi antrean: "+escapeHtml(job.queue_position)+". ":""}Pemeriksaan berikutnya dalam 15 detik.`);aasPollTimer=setTimeout(()=>pollAasJob(id),15000);}catch(e){aasStatus("aasMotionStatus",`Belum dapat memeriksa status: ${escapeHtml(e.message)}. ID pekerjaan: ${escapeHtml(id)}. Tekan tombol kembali nanti untuk memeriksa lagi.`,"error");$("aasMotionBtn").disabled=false;$("aasMotionBtn").textContent="Kirim ulang / buat pekerjaan baru";}}
$("aasVoiceBtn").addEventListener("click",async()=>{const text=$("aasVoiceText").value.trim(),voice_id=$("aasVoiceSelect").value;if(!text){aasStatus("aasVoiceStatus","Masukkan teks terlebih dahulu.","error");return;}if(!voice_id){aasStatus("aasVoiceStatus","Pilih suara terlebih dahulu.","error");return;}const btn=$("aasVoiceBtn");btn.disabled=true;btn.textContent="Membuat suara...";aasStatus("aasVoiceStatus","Sedang membuat audio. Proses biasanya membutuhkan beberapa detik.");try{const data=await aasJson("/api/aas/voice",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text,voice_id})});const audio=safeAasUrl(data.output?.url||data.url);if(!audio)throw new Error("Penyedia tidak mengembalikan URL audio HTTPS yang valid.");aasStatus("aasVoiceStatus",`<b>Audio berhasil dibuat.</b><audio controls preload="none" src="${escapeHtml(audio)}"></audio><br><a href="${escapeHtml(audio)}" target="_blank" rel="noopener">Unduh MP3</a>`,"success");}catch(e){aasStatus("aasVoiceStatus",escapeHtml(e.message),"error");}finally{btn.disabled=false;btn.textContent="Buat Suara";}});
const originalShowPage=showPage;
showPage=function(id){originalShowPage(id);if(id==="aasPage"&&!$("aasVoiceSelect").dataset.loaded){$("aasVoiceSelect").dataset.loaded="1";loadAasVoices();loadAasBalance();}};
