// Konfigurasi penyedia (bisa diubah lewat Variables/Secrets Cloudflare tanpa edit kode):
//   API_KEY (secret)  : kunci API (Kenari: kn-...); KENARI_API_KEY / BANGUNWEB_API_KEY tetap didukung
//   API_BASE          : alamat dasar API, contoh https://api.openai.com/v1 (bawaan Kenari: https://kenari.id/v1)
//   IMAGE_MODEL       : nama model gambar (bawaan gpt-image-2)
//   PROVIDER_NAME     : nama yang ditampilkan di aplikasi (opsional)
const cfg = (env) => {
  const custom = !!env.API_BASE;
  return {
    base: (env.API_BASE || "https://kenari.id/v1").replace(/\/+$/, ""),
    model: env.IMAGE_MODEL || "gpt-image-2",
    key: env.API_KEY || env.KENARI_API_KEY || env.BANGUNWEB_API_KEY || "",
    name: env.PROVIDER_NAME || (custom ? "Penyedia AI" : "Kenari")
  };
};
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
    const c = cfg(env);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, provider: c.name, model: c.model, configured: !!c.key });
    }

    if (url.pathname === "/api/edit") {
      if (request.method !== "POST") return err("Metode tidak diizinkan.", 405);
      if (!c.key) return err(`API Key ${c.name} belum dipasang di Cloudflare.`, 503);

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
      outgoing.append("model", c.model);
      outgoing.append("prompt", prompt);
      outgoing.append("size", env.IMAGE_SIZE || "1024x1024");
      outgoing.append("image[]", image, image.name || "upload");

      let upstream;
      try {
        upstream = await fetch(`${c.base}/images/edits`, {
          method: "POST",
          headers: { Authorization: `Bearer ${c.key}` },
          body: outgoing,
          signal: AbortSignal.timeout(300000)
        });
      } catch (e) {
        const timeout = e && (e.name === "TimeoutError" || e.name === "AbortError");
        return err(timeout ? "Proses terlalu lama (lebih dari 5 menit). Coba lagi dengan foto atau prompt yang lebih sederhana."
                           : `Tidak dapat terhubung ke layanan ${c.name}. Coba lagi beberapa saat.`, 504);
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
        if (upstream.status === 401 || upstream.status === 403) message = `API Key ${c.name} ditolak. Periksa secret API_KEY dan saldo akun.`;
        return err(message, status);
      }

      let data;
      try { data = JSON.parse(body); }
      catch { return err(`Respons ${c.name} tidak dapat dibaca.`, 502); }

      const first = data.data?.[0];
      if (!first?.b64_json && !first?.url) return err(`${c.name} tidak mengembalikan hasil gambar yang dikenali.`, 502);

      if (first.b64_json) {
        return Response.json({ ok: true, model: c.model, image: `data:${mimeOf(first.b64_json)};base64,${first.b64_json}` }, { headers: { "Cache-Control": "no-store" } });
      }

      // Hasil berupa URL: ambil di server dan kirim sebagai data URL agar unduh/riwayat tidak terblokir CORS
      try {
        const img = await fetch(first.url, { signal: AbortSignal.timeout(60000) });
        if (!img.ok) throw new Error("fetch");
        const buf = await img.arrayBuffer();
        const type = (img.headers.get("content-type") || "").split(";")[0];
        return Response.json({ ok: true, model: c.model, image: `data:${ALLOWED.includes(type) ? type : "image/png"};base64,${toBase64(buf)}` }, { headers: { "Cache-Control": "no-store" } });
      } catch {
        return err(`Hasil gambar tidak dapat diambil dari ${c.name}. Coba lagi.`, 502);
      }
    }

    if (url.pathname.startsWith("/api/")) return err("Tidak ditemukan.", 404);
    return env.ASSETS.fetch(request);
  }
};
