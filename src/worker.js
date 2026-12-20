const API_BASE = "https://router.bangunweb.com/v1";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, provider: "BangunWeb", model: "bwr-image" });
    }

    if (url.pathname === "/api/edit" && request.method === "POST") {
      if (!env.BANGUNWEB_API_KEY) {
        return Response.json({ error: "API Key BangunWeb belum dipasang di Cloudflare." }, { status: 503 });
      }

      const incoming = await request.formData();
      const image = incoming.get("image");
      const prompt = String(incoming.get("prompt") || "").trim();

      if (!(image instanceof File)) {
        return Response.json({ error: "Foto belum diunggah." }, { status: 400 });
      }
      if (!prompt) {
        return Response.json({ error: "Instruksi edit belum diisi." }, { status: 400 });
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(image.type)) {
        return Response.json({ error: "Format foto harus JPG, PNG, atau WEBP." }, { status: 400 });
      }
      if (image.size > 10 * 1024 * 1024) {
        return Response.json({ error: "Ukuran foto maksimal 10 MB." }, { status: 413 });
      }

      const outgoing = new FormData();
      outgoing.append("model", "bwr-image");
      outgoing.append("prompt", prompt);
      outgoing.append("size", "1024x1024");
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
        return Response.json({ error: "Tidak dapat terhubung ke layanan BangunWeb. Coba lagi beberapa saat." }, { status: 502 });
      }

      const body = await upstream.text();
      if (!upstream.ok) {
        let message = "Pengeditan gagal dari penyedia AI.";
        try {
          const parsed = JSON.parse(body);
          message = parsed.error?.message || parsed.message || message;
        } catch {}
        return Response.json({ error: message }, { status: upstream.status });
      }

      try {
        const data = JSON.parse(body);
        const first = data.data?.[0];
        if (!first?.b64_json && !first?.url) {
          return Response.json({ error: "BangunWeb tidak mengembalikan hasil gambar yang dikenali." }, { status: 502 });
        }
        return Response.json({
          ok: true,
          model: "bwr-image",
          image: first.b64_json ? `data:image/png;base64,${first.b64_json}` : first.url
        });
      } catch {
        return Response.json({ error: "Respons BangunWeb tidak dapat dibaca." }, { status: 502 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};