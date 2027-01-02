// A file given to whoever is here to keep, and what is truly known of how that went (the owner, 26 December: "자꾸 눈속임
// 할래?"). It used to be a link pressed by the script and "폰에 저장했어요" said whatever came of it; inside the trial page
// that link does nothing at all. Now the page's own way of saving is asked (`downloads`: the viewer is asked, and it answers),
// the phone's share sheet or the browser's download is used where the app has a page to itself, and only what is
// known to be saved is said to be.

import { toast } from "./dom.js";

/**
 * Resolves with "saved" (known to be), "handed" (the browser took it; it does not tell more), "shared", "declined",
 * "busy" (another file is being asked about), "elsewhere" (this view cannot save files at all) or "failed".
 * way: { framed, downloads: { save } | null, share: (file) => Promise | null, download: (file) => void }
 */
export async function saveFile(file, { framed, downloads = null, share = null, download }) {
  if (downloads) {
    try {
      const { status } = await downloads.save({ filename: file.name, data: file });
      return status === "saved" ? "saved" : "handed";
    } catch (err) {
      const code = err?.code;
      if (code === "declined") return "declined";
      if (code === "rate_limited") return "busy";
      return ["host_unavailable", "unavailable", "not_granted", "capability_disabled", "capability_removed"].includes(code) ? "elsewhere" : "failed";
    }
  }
  if (share) {
    try {
      await share(file);
      return "shared";
    } catch (err) {
      if (err?.name === "AbortError") return "declined";
    }
  }
  if (framed) return "elsewhere"; // a page inside another cannot start a download, and is not told so
  download(file);
  return "handed";
}

/** What is said of it: `what` with its particle ("녹음을"). Empty when there is nothing to say. */
export function savedWords(how, what) {
  if (how === "saved") return `${what} 저장했어요`;
  if (how === "handed") return "다운로드로 보냈어요";
  if (how === "busy") return "앞의 파일을 먼저 저장하거나 닫아 주세요";
  if (how === "elsewhere") return "이 화면에서는 파일로 저장할 수 없어요 · 크롬에서 이 방을 열면 돼요";
  if (how === "failed") return "저장하지 못했어요";
  return "";
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The ways this page has. `share`: whether the phone's share sheet may be asked first. */
export async function waysOf(app, file, { share = false } = {}) {
  const downloads = (await app.downloads) || null;
  let can = false;
  try {
    can = share && !!navigator.canShare?.({ files: [file] });
  } catch {
    // Not this kind of file.
  }
  return { framed: window.parent !== window, downloads, share: can ? (f) => navigator.share({ files: [f], title: f.name.replace(/\.[a-z0-9]+$/, "") }) : null, download };
}

/** Saves it and says how it went. `action`: a button on the notice of one that was kept. Resolves with how it went. */
export async function keepFile(app, file, what, { share = false, action = null } = {}) {
  const how = await saveFile(file, await waysOf(app, file, { share }));
  const said = savedWords(how, what);
  if (said) toast(app.root, said, how === "elsewhere" ? 4500 : 2600, how === "saved" || how === "handed" ? action : null);
  return how;
}
