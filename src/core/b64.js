// Bytes as base64 text, written out so it works the same in the page and in tests.

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// The browser's own coder (btoa/atob, also in Node) where there is one: a picture of a megabyte or two
// goes several times faster than letter by letter. Chunks are a multiple of 3 bytes, so no padding
// falls in the middle.
const CHUNK = 3 * 8192;

export function toBase64(bytes) {
  if (typeof btoa === "function") {
    const u8 = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    let text = "";
    for (let i = 0; i < u8.length; i += CHUNK) text += btoa(String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK)));
    return text;
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return out;
}

export function fromBase64(text) {
  const clean = String(text).replace(/[^A-Za-z0-9+/]/g, "");
  if (typeof atob === "function" && clean.length % 4 !== 1) {
    try {
      const bin = atob(clean + "=".repeat((4 - (clean.length % 4)) % 4));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    } catch {
      // letter by letter below
    }
  }
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2] ?? "A") & 63) << 6) | (B64.indexOf(clean[i + 3] ?? "A") & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
