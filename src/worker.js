const API_BASE = "https://router.bangunweb.com/v1";
const AAS_BASE = "https://bot.alatajaibstudio.site/api/v1";
const VIDEO_TYPES = ["video/mp4", "video/webm"];
const MAX_VIDEO_BYTES = 10 * 1024 * 1024;
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const err = (message, status) => Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
// Tebak tipe gambar dari awal data base64 (hasil bisa PNG/JPEG/WEBP)
function mimeOf(b64) {
  if (b64.startsWith("/9j/")) return "image/jpeg";
  if (b64.startsWith("UklG")) return "image/webp";
  return "image/png";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, provider: "BangunWeb", model: "bwr-image", configured: !!env.BANGUNWEB_API_KEY, aasConfigured: !!env.AAS_API_KEY });
    }

    // Alat Ajaib Studio API proxy. The provider key is only read on the Worker.
    if (url.pathname.startsWith("/api/aas/")) {
      const jsonHeaders = { "Cache-Control": "no-store" };
      const aasError = (message, status = 502, code = "provider_error") => Response.json({ ok: false, error: message, code }, { status, headers: jsonHeaders });
      const providerError = async (response) => {
        let payload = {};
        try { payload = await response.json(); } catch {}
        const detail = payload.error?.message || payload.message || "Layanan Alat Ajaib Studio mengalami kendala.";
        const code = payload.error?.code || "provider_error";
        const status = response.status === 401 ? 502 : response.status;
        return aasError(response.status === 401 ? "API Key Alat Ajaib Studio ditolak. Periksa secret AAS_API_KEY." : detail, status, code);
      };
      const hasKey = !!env.AAS_API_KEY;
      const providerFetch = (path, options = {}) => fetch(`${AAS_BASE}${path}`, {
        ...options,
        headers: { Authorization: `Bearer ${env.AAS_API_KEY}`, ...(options.headers || {}) },
        signal: AbortSignal.timeout(options.timeout || 65000)
      });

      if (url.pathname === "/api/aas/models" && request.method === "GET") {
        try {
          const r = await fetch(`${AAS_BASE}/models`, { signal: AbortSignal.timeout(20000) });
          if (!r.ok) return await providerError(r);
          return Response.json(await r.json(), { headers: jsonHeaders });
        } catch { return aasError("Tidak dapat mengambil daftar model Alat Ajaib Studio.", 504); }
      }

      if (!hasKey) return aasError("API Key Alat Ajaib Studio belum dipasang di Cloudflare sebagai AAS_API_KEY.", 503, "api_key_missing");

      if (url.pathname === "/api/aas/voices" && request.method === "GET") {
        try {
          const r = await providerFetch("/voices", { timeout: 20000 });
          if (!r.ok) return await providerError(r);
          return Response.json(await r.json(), { headers: jsonHeaders });
        } catch { return aasError("Tidak dapat mengambil daftar suara.", 504); }
      }

      if (url.pathname === "/api/aas/balance" && request.method === "GET") {
        try {
          const r = await providerFetch("/balance", { timeout: 20000 });
          if (!r.ok) return await providerError(r);
          return Response.json(await r.json(), { headers: jsonHeaders });
        } catch { return aasError("Tidak dapat memeriksa saldo API.", 504); }
      }

      if (url.pathname === "/api/aas/motion-control" && request.method === "POST") {
        const len = Number(request.headers.get("content-length") || 0);
        if (len > 22 * 1024 * 1024) return aasError("Total unggahan terlalu besar. Masing-masing file maksimal 10 MB.", 413, "file_too_large");
        let form;
        try { form = await request.formData(); } catch { return aasError("Form unggahan tidak valid.", 400, "invalid_media"); }
        const image = form.get("image");
        const video = form.get("video");
        if (!(image instanceof File) || !(video instanceof File)) return aasError("Foto karakter dan video gerakan wajib diunggah.", 400, "invalid_media");
        if (!["image/jpeg", "image/png", "image/webp"].includes(image.type)) return aasError("Foto harus JPG, PNG, atau WEBP.", 400, "invalid_media");
        if (!VIDEO_TYPES.includes(video.type)) return aasError("Video harus MP4 atau WEBM.", 400, "invalid_media");
        if (image.size > MAX_VIDEO_BYTES || video.size > MAX_VIDEO_BYTES) return aasError("Ukuran masing-masing file maksimal 10 MB.", 413, "file_too_large");
        const idem = String(request.headers.get("Idempotency-Key") || "");
        if (!/^[A-Za-z0-9._:-]{1,80}$/.test(idem)) return aasError("Kunci permintaan tidak valid. Muat ulang halaman dan coba lagi.", 400, "invalid_parameter");
        try {
          const [image64, video64] = await Promise.all([image.arrayBuffer(), video.arrayBuffer()]);
          const body = {
            image: `data:${image.type};base64,${toBase64(image64)}`,
            video: `data:${video.type};base64,${toBase64(video64)}`
          };
          const r = await providerFetch("/mc/generate", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idem }, body: JSON.stringify(body), timeout: 120000 });
          if (!r.ok) return await providerError(r);
          return Response.json(await r.json(), { status: r.status, headers: jsonHeaders });
        } catch (e) {
          if (e?.name === "TimeoutError" || e?.name === "AbortError") return aasError("Koneksi ke penyedia melewati batas waktu. Coba periksa riwayat job sebelum mengirim ulang.", 504, "upstream_timeout");
          return aasError("Gagal mengirim media ke Alat Ajaib Studio.", 502);
        }
      }

      if (url.pathname === "/api/aas/voice" && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return aasError("Data permintaan tidak valid.", 400, "invalid_json"); }
        const text = String(body.text || "").trim();
        const voice_id = String(body.voice_id || "").trim();
        if (!text || text.length > 5000 || !voice_id || voice_id.length > 200) return aasError("Teks wajib diisi (maksimal 5.000 karakter) dan suara harus dipilih.", 400, "invalid_parameter");
        try {
          const r = await providerFetch("/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, voice_id }), timeout: 65000 });
          if (!r.ok) return await providerError(r);
          return Response.json(await r.json(), { headers: jsonHeaders });
        } catch (e) {
          return aasError(e?.name === "TimeoutError" ? "Pembuatan suara melewati batas waktu. Coba lagi." : "Tidak dapat terhubung ke layanan Voice Studio.", 504);
        }
      }

      const jobMatch = url.pathname.match(/^\/api\/aas\/jobs\/([A-Za-z0-9_-]{1,100})$/);
      if (jobMatch && request.method === "GET") {
        try {
          const r = await providerFetch(`/jobs/${encodeURIComponent(jobMatch[1])}`, { timeout: 20000 });
          if (!r.ok) return await providerError(r);
          return Response.json(await r.json(), { headers: jsonHeaders });
        } catch { return aasError("Tidak dapat memeriksa status pekerjaan.", 504); }
      }

      return aasError("Endpoint Alat Ajaib Studio tidak ditemukan.", 404, "not_found");
    }

    if (url.pathname === "/api/edit") {
      if (request.method !== "POST") return err("Metode tidak diizinkan.", 405);
      if (!env.BANGUNWEB_API_KEY) return err("API Key BangunWeb belum dipasang di Cloudflare.", 503);

      // Tolak lebih awal jika body jelas terlalu besar (sisakan ruang untuk overhead multipart)
      if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 512 * 1024) {
        return err("Ukuran foto maksimal 10 MB.", 413);
      }

      let incoming;
      try { incoming = await request.formData(); }
      catch { return err("Permintaan tidak valid. Unggah ulang foto Anda.", 400); }

      const image = incoming.get("image");
      const prompt = String(incoming.get("prompt") || "").trim().slice(0, 500);

      if (!(image instanceof File)) return err("Foto belum diunggah.", 400);
      if (!prompt) return err("Instruksi edit belum diisi.", 400);
      if (!ALLOWED.includes(image.type)) return err("Format foto harus JPG, PNG, atau WEBP.", 400);
      if (image.size > MAX_BYTES) return err("Ukuran foto maksimal 10 MB.", 413);

      const outgoing = new FormData();
      outgoing.append("model", "bwr-image");
      outgoing.append("prompt", prompt);
      outgoing.append("size", env.IMAGE_SIZE || "1024x1024");
      outgoing.append("image[]", image, image.name || "upload");

      let upstream;
      try {
        upstream = await fetch(`${API_BASE}/images/edits`, {
          method: "POST",
          headers: { Authorization: `Bearer ${env.BANGUNWEB_API_KEY}` },
          body: outgoing,
          signal: AbortSignal.timeout(300000)
        });
      } catch (e) {
        const timeout = e && (e.name === "TimeoutError" || e.name === "AbortError");
        return err(timeout ? "Proses terlalu lama (lebih dari 5 menit). Coba lagi dengan foto atau prompt yang lebih sederhana."
                           : "Tidak dapat terhubung ke layanan BangunWeb. Coba lagi beberapa saat.", 504);
      }

      const body = await upstream.text();
      if (!upstream.ok) {
        let message = "Pengeditan gagal dari penyedia AI.";
        try {
          const parsed = JSON.parse(body);
          message = (typeof parsed.error === "string" ? parsed.error : parsed.error?.message) || parsed.message || message;
        } catch {}
        // Jangan teruskan 401/403 dari penyedia: itu masalah konfigurasi key, bukan sesi pengguna
        const status = upstream.status === 401 || upstream.status === 403 ? 502 : (upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502);
        if (upstream.status === 401 || upstream.status === 403) message = "API Key BangunWeb ditolak. Periksa secret BANGUNWEB_API_KEY dan saldo akun.";
        return err(message, status);
      }

      let data;
      try { data = JSON.parse(body); }
      catch { return err("Respons BangunWeb tidak dapat dibaca.", 502); }

      const first = data.data?.[0];
      if (!first?.b64_json && !first?.url) return err("BangunWeb tidak mengembalikan hasil gambar yang dikenali.", 502);

      if (first.b64_json) {
        return Response.json({ ok: true, model: "bwr-image", image: `data:${mimeOf(first.b64_json)};base64,${first.b64_json}` }, { headers: { "Cache-Control": "no-store" } });
      }

      // Hasil berupa URL: ambil di server dan kirim sebagai data URL agar unduh/riwayat tidak terblokir CORS
      try {
        const img = await fetch(first.url, { signal: AbortSignal.timeout(60000) });
        if (!img.ok) throw new Error("fetch");
        const buf = await img.arrayBuffer();
        const type = (img.headers.get("content-type") || "").split(";")[0];
        return Response.json({ ok: true, model: "bwr-image", image: `data:${ALLOWED.includes(type) ? type : "image/png"};base64,${toBase64(buf)}` }, { headers: { "Cache-Control": "no-store" } });
      } catch {
        return err("Hasil gambar tidak dapat diambil dari BangunWeb. Coba lagi.", 502);
      }
    }

    if (url.pathname.startsWith("/api/")) return err("Tidak ditemukan.", 404);
    return env.ASSETS.fetch(request);
  }
};
