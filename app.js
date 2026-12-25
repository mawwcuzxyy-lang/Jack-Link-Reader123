const form = document.querySelector("#reader-form");
const input = document.querySelector("#url-input");
const button = document.querySelector("#read-button");
const statusBox = document.querySelector("#status");
const result = document.querySelector("#result");

const historyKey = "jack-link-reader-history-v1";
let latestResult = null;

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle("error", isError);
}

function safeText(value, fallback = "—") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function getHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(historyKey) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveHistory(item) {
  const current = getHistory().filter(entry => entry.url !== item.url);
  current.unshift(item);
  localStorage.setItem(historyKey, JSON.stringify(current.slice(0, 20)));
  renderHistory();
}

function renderHistory() {
  const container = document.querySelector("#history-list");
  container.replaceChildren();

  const items = getHistory();

  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-history";
    empty.textContent = "Belum ada tautan yang dibaca.";
    container.append(empty);
    return;
  }

  for (const item of items) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "history-item";

    const title = document.createElement("strong");
    title.textContent = safeText(item.title, item.url);

    const url = document.createElement("span");
    url.textContent = item.url;

    row.append(title, url);

    row.addEventListener("click", () => {
      input.value = item.url;
      form.requestSubmit();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    container.append(row);
  }
}

function renderMetadata(metadata) {
  const list = document.querySelector("#metadata-list");
  list.replaceChildren();

  const entries = [
    ["Title", metadata.title],
    ["Description", metadata.description],
    ["Site", metadata.siteName],
    ["Canonical URL", metadata.canonical],
    ["Final URL", metadata.url],
    ["Preview image", metadata.image]
  ];

  for (const [label, value] of entries) {
    const dt = document.createElement("dt");
    dt.textContent = label;

    const dd = document.createElement("dd");
    dd.textContent = safeText(value);

    list.append(dt, dd);
  }
}

function renderResult(data) {
  if (!data?.metadata || !data?.article) {
    throw new Error("Format data dari server tidak lengkap.");
  }

  latestResult = data;

  const meta = data.metadata;
  const article = data.article;

  document.querySelector("#site-name").textContent =
    safeText(meta.siteName);

  document.querySelector("#page-title").textContent =
    safeText(article.title);

  document.querySelector("#page-description").textContent =
    safeText(meta.description, article.excerpt || "Tidak ada deskripsi tersedia.");

  const image = document.querySelector("#preview-image");
  const placeholder = document.querySelector("#preview-placeholder");

  if (meta.image) {
    image.src = meta.image;
    image.classList.remove("hidden");
    placeholder.classList.add("hidden");

    image.onerror = () => {
      image.classList.add("hidden");
      placeholder.classList.remove("hidden");
    };
  } else {
    image.removeAttribute("src");
    image.classList.add("hidden");
    placeholder.classList.remove("hidden");
  }

  const canonical = document.querySelector("#canonical-link");
  canonical.href = meta.url;

  document.querySelector("#summary-text").textContent =
    safeText(article.summary, "Ringkasan tidak tersedia.");

  document.querySelector("#word-count").textContent =
    Number(article.wordCount || 0).toLocaleString("id-ID");

  document.querySelector("#byline").textContent =
    safeText(article.byline, "Penulis tidak diketahui");

  document.querySelector("#article-content").textContent =
    article.content || "";

  renderMetadata(meta);
  result.classList.remove("hidden");

  saveHistory({
    title: article.title,
    url: meta.url,
    readAt: Date.now()
  });
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  const url = input.value.trim();
  if (!url) return;

  button.disabled = true;
  button.querySelector("span").textContent = "Memproses…";

  setStatus("Mengambil dan menganalisis halaman...");
  result.classList.add("hidden");

  try {
    const response = await fetch("/api/read", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({ url })
    });

    const responseText = await response.text();

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      const preview = responseText
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180);

      throw new Error(
        "Server mengirim HTML, bukan JSON. HTTP " +
        response.status + ". " +
        (preview || "Periksa konfigurasi backend.")
      );
    }

    if (!response.ok) {
      throw new Error(
        data.error || "Gagal membaca halaman. HTTP " + response.status
      );
    }

    renderResult(data);
    setStatus("Halaman berhasil dibaca.");

    result.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    setStatus(error.message || "Terjadi kesalahan jaringan.", true);
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Baca halaman";
  }
});

document.querySelector("#copy-link").addEventListener("click", async () => {
  if (!latestResult) return;

  await navigator.clipboard.writeText(latestResult.metadata.url);
  setStatus("URL berhasil disalin.");
});

document.querySelector("#copy-content").addEventListener("click", async () => {
  if (!latestResult) return;

  await navigator.clipboard.writeText(latestResult.article.content);
  setStatus("Isi artikel berhasil disalin.");
});

document.querySelector("#clear-history").addEventListener("click", () => {
  localStorage.removeItem(historyKey);
  renderHistory();
  setStatus("Riwayat lokal dihapus.");
});

renderHistory();
