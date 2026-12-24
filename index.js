import express from "express";
import axios from "axios";
import dns from "node:dns";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import ipaddr from "ipaddr.js";
import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 4;

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
// Semua file frontend berada di root repository.
app.use(express.static(new URL(".", import.meta.url).pathname, {
  etag: true,
  maxAge: "1h",
  index: "index.html"
}));

function isPublicAddress(address) {
  if (!net.isIP(address)) return false;
  try {
    let parsed = ipaddr.parse(address);
    if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) {
      parsed = parsed.toIPv4Address();
    }
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

async function resolvePublicHost(hostname) {
  if (hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new Error("Alamat lokal tidak diizinkan.");
  }
  if (net.isIP(hostname)) {
    if (!isPublicAddress(hostname)) throw new Error("Alamat IP privat tidak diizinkan.");
    return [{ address: hostname, family: net.isIP(hostname) }];
  }
  const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some((r) => !isPublicAddress(r.address))) {
    throw new Error("Host mengarah ke alamat non-publik dan diblokir.");
  }
  return records;
}

function validateUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("URL tidak valid."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Hanya URL HTTP dan HTTPS yang didukung.");
  if (url.username || url.password) throw new Error("URL dengan kredensial tidak diizinkan.");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("Port khusus tidak diizinkan.");
  url.hash = "";
  return url;
}

async function safeRequest(rawUrl) {
  let current = validateUrl(rawUrl);
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
    const records = await resolvePublicHost(current.hostname);
    const pinned = records[0];
    const agentOptions = {
      keepAlive: false,
      lookup: (_hostname, _options, callback) => callback(null, pinned.address, pinned.family)
    };
    const response = await axios.get(current.href, {
      responseType: "arraybuffer",
      timeout: TIMEOUT_MS,
      maxRedirects: 0,
      maxContentLength: MAX_BYTES,
      maxBodyLength: MAX_BYTES,
      validateStatus: (status) => status >= 200 && status < 400,
      headers: {
        "User-Agent": "JackLinkReader/1.0",
        "Accept": "text/html,application/xhtml+xml;q=0.9"
      },
      httpAgent: current.protocol === "http:" ? new http.Agent(agentOptions) : undefined,
      httpsAgent: current.protocol === "https:" ? new https.Agent(agentOptions) : undefined
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location || redirect === MAX_REDIRECTS) throw new Error("Terlalu banyak pengalihan URL.");
      current = validateUrl(new URL(location, current).href);
      continue;
    }

    const type = String(response.headers["content-type"] || "").toLowerCase();
    if (!type.includes("text/html") && !type.includes("application/xhtml+xml")) {
      throw new Error("Tautan ini tidak mengarah ke halaman HTML.");
    }
    if (Buffer.byteLength(response.data) > MAX_BYTES) throw new Error("Halaman terlalu besar (maksimum 2 MB).");
    return { html: Buffer.from(response.data).toString("utf8"), finalUrl: current.href };
  }
  throw new Error("Permintaan tidak dapat diselesaikan.");
}

function getMeta(document, selectors) {
  for (const selector of selectors) {
    const value = document.querySelector(selector)?.getAttribute("content")?.trim();
    if (value) return value;
  }
  return "";
}

function makeSummary(text, maxSentences = 4) {
  const sentences = text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  const clean = sentences.map((s) => s.trim()).filter((s) => s.length > 45);
  if (clean.length <= maxSentences) return clean.join(" ");
  const words = text.toLowerCase().match(/[a-z0-9À-ÿ]{3,}/g) || [];
  const stop = new Set(["yang","dan","atau","dari","untuk","dengan","pada","ini","itu","the","and","for","that","this","with","from","are","was","were","have","has"]);
  const freq = new Map();
  for (const word of words) if (!stop.has(word)) freq.set(word, (freq.get(word) || 0) + 1);
  return clean.map((sentence, index) => {
    const tokens = sentence.toLowerCase().match(/[a-z0-9À-ÿ]{3,}/g) || [];
    const score = tokens.reduce((sum, word) => sum + (freq.get(word) || 0), 0) / Math.max(tokens.length, 1);
    return { sentence, index, score };
  }).sort((a,b) => b.score-a.score).slice(0,maxSentences).sort((a,b) => a.index-b.index).map((x) => x.sentence).join(" ");
}

app.post("/api/read", async (req, res) => {
  let dom;
  try {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!rawUrl || rawUrl.length > 2048) return res.status(400).json({ error: "Masukkan URL valid (maksimum 2048 karakter)." });

    const { html, finalUrl } = await safeRequest(rawUrl);
    dom = new JSDOM(html, { url: finalUrl });
    const document = dom.window.document;
    const metadata = {
      title: getMeta(document, ['meta[property="og:title"]','meta[name="twitter:title"]']) || document.title || "",
      description: getMeta(document, ['meta[name="description"]','meta[property="og:description"]','meta[name="twitter:description"]']),
      siteName: getMeta(document, ['meta[property="og:site_name"]']) || new URL(finalUrl).hostname,
      image: getMeta(document, ['meta[property="og:image"]','meta[name="twitter:image"]']),
      canonical: document.querySelector('link[rel="canonical"]')?.href || finalUrl,
      url: finalUrl
    };
    if (metadata.image) {
      try { metadata.image = new URL(metadata.image, finalUrl).href; } catch { metadata.image = ""; }
    }
    const parsed = new Readability(document).parse();
    const content = (parsed?.textContent || document.body?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 100000);
    if (!content) return res.status(422).json({ error: "Konten teks tidak ditemukan pada halaman ini." });
    const title = parsed?.title || metadata.title || new URL(finalUrl).hostname;
    return res.json({
      metadata: { ...metadata, title },
      article: {
        title,
        byline: parsed?.byline || "",
        excerpt: parsed?.excerpt || metadata.description,
        content,
        summary: makeSummary(content),
        wordCount: content.split(/\s+/).filter(Boolean).length
      }
    });
  } catch (error) {
    const message = error?.message || "Terjadi kesalahan saat membaca tautan.";
    const status = /URL|alamat|host|port|kredensial|pengalihan|HTTP|HTML|besar/i.test(message) ? 400 : 502;
    return res.status(status).json({ error: message });
  } finally {
    dom?.window.close();
  }
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.listen(PORT, "0.0.0.0", () => console.log(`Jack Link Reader berjalan pada port ${PORT}`));
