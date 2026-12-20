const API_BASE = "https://router.bangunweb.com/v1";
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
      return Response.json({ ok: true, provider: "BangunWeb", model: "bwr-image", configured: !!env.BANGUNWEB_API_KEY });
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
