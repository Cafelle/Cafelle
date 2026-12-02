// Kompres foto di browser sebelum disimpan, supaya website tetap ringan.
// Hasilnya berupa data URL (WebP, atau JPEG jika browser tidak mendukung WebP).

export async function compressImage(file, { maxSide = 800, maxBytes = 150000 } = {}) {
  if (!file || !/^image\//.test(file.type)) throw new Error("bukan-gambar");
  const img = await loadImage(file);
  let side = maxSide, q = 0.82, out = "";
  for (let i = 0; i < 10; i++) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    out = cv.toDataURL("image/webp", q);
    if (!out.startsWith("data:image/webp")) out = cv.toDataURL("image/jpeg", q);
    if (out.length <= maxBytes) return out;
    if (q > 0.5) q = Math.round((q - 0.1) * 100) / 100; else side = Math.round(side * 0.8);
  }
  throw new Error("terlalu-besar");
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("gagal-baca")); };
    img.src = url;
  });
}

// Hanya tampilkan gambar yang memang hasil kompresi kita (data URL base64).
export const safeImg = (s) => typeof s === "string" && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s);
export const sizeKb = (dataUrl) => Math.round((dataUrl.length * 3) / 4 / 1024);
