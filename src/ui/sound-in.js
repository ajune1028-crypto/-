// The ways a sound comes in, shared by the song room, the whiteboard's 노래 모드, 애니메이션 소리
// and 비서: record in the app, or bring in what the phone's recorder app (or 음성 메모) keeps.
//
// One honest way to bring sounds in (the owner, 28 November and 3 December: "녹음 앱이 아니라 파일
// 앱이 열림", "폰 녹음 앱으로 녹음하기 누르면 파일 앱이 뜬다… 그것부터 고쳐 줘"). A page asks Android
// for the recorder with a capture picker, and Android opens the recorder only when one answers that
// request: Samsung 녹음 does not, and the Claude app's view never does, so the button that said
// "폰 녹음 앱" opened the Files app. No page can open the recorder and get the take back, so there is
// one button that says what it does: 녹음 앱·파일에서 가져오기 (the recorder app keeps its takes as
// files; the take stays there too).
//
// Pickers are opened by <label>s, never by a script: some phones and app views
// only open a file chooser straight from a person's tap. A tap that opens no
// chooser (the Claude app's view does this) gets a way out instead of silence:
// the same room in the phone's browser.

import { h, openSheet, toast } from "./dom.js";
import { watchPickers } from "./picker-watch.js";
import { micProblem } from "../audio/recorder.js";

// Videos too: their sound is used (an iPhone or iPad answers "record a sound" with the camera).
export const AUDIO_TYPES = "audio/*,video/*,.m4a,.mp3,.wav,.aac,.ogg,.oga,.opus,.webm,.3gp,.amr,.flac,.mov,.mp4";

/** iPhone and iPad (an iPad says it is a Mac, with a touch screen). */
export function isApple() {
  const n = globalThis.navigator;
  return !!n && (/iP(hone|ad|od)/.test(n.userAgent || "") || (n.platform === "MacIntel" && n.maxTouchPoints > 1));
}
export const KEEP_RATE = 24000; // recordings are kept at this rate: clear voice, a quarter of CD size

/**
 * What ● takes when it is the door to the recordings: sounds only. A chooser asked for sounds alone lists
 * recordings (the take just made in the recorder app on top of 최근) and offers no camera or videos; Chrome
 * on Android also lists a recorder app that answers its "record a sound" call (Chromium's SelectFileDialog).
 */
export const RECORDING_TYPES = "audio/*";

/** The one button for sounds made elsewhere, as this phone calls them. */
export const importLabel = () => (isApple() ? "음성 메모·파일에서 가져오기" : "녹음 앱·파일에서 가져오기");

/** What that button does, in one line (● 's door shows sounds only: `videos` false). */
export const importHelp = ({ videos = true } = {}) => (isApple()
  ? "음성 메모에서 녹음 → 공유 → '파일에 저장' 한 뒤 여기서 골라요. 아이폰·아이패드는 웹에서 음성 메모를 바로 열 수 없어요(애플이 막아 둠)."
  : "폰의 녹음 앱(삼성 녹음 등)에서 녹음해 두고, 여기서 골라요(파일 창이 열려요). 녹음은 그 앱에도 그대로 남아요. " + (videos ? "m4a·mp3·wav, 영상(소리만)도 돼요." : "소리 파일만 보여서 방금 녹음이 맨 위에 있어요."));

/** Why this page cannot record in the app, in words a person can act on. */
export function micReason(reason) {
  if (reason === "blocked") return `Claude 안에서는 Claude가 이 화면에 마이크를 열어 주지 않아요. 폰의 녹음 앱에서 녹음해 두고 '${importLabel()}'로 넣어 주세요.`;
  if (reason === "insecure") return `이 주소에서는 브라우저가 마이크를 열어 주지 않아요(https 주소에서만 돼요). 아래 '${importLabel()}'를 써 주세요.`;
  if (reason === "unsupported") return `이 브라우저는 앱 안 녹음을 지원하지 않아요. 아래 '${importLabel()}'를 써 주세요.`;
  return reason || "";
}

/**
 * The hidden picker (id `${name}-file`), watched for taps that open nothing. onFile(file) gets
 * what was picked. Returns { inputs, stop }; put the inputs in the page once.
 */
export function soundPickers(name, { onFile, onSilent, accept = AUDIO_TYPES }) {
  const inputs = [
    h("input", { type: "file", accept, id: name + "-file", class: "vh", tabindex: "-1" }),
  ];
  for (const input of inputs) {
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      input.value = "";
      if (file) onFile(file);
    });
  }
  return { inputs, stop: watchPickers(inputs, onSilent) };
}

/**
 * The public build: opens in any browser with no login and records there (its rooms stay on that
 * device until the room server is set). Claude's own page needs its owner's Claude login in that
 * browser and has no microphone anyway, so from inside Claude, Chrome is sent here.
 */
export const PUBLIC_APP = "https://raw.githack.com/ajune1028-crypto/-/main/site/index.html";

/** 크롬에서 열기 and 링크 복사: the same room, or from inside Claude the public build. */
export function elsewhere({ app, roomId, root, prefix }) {
  const inClaude = app.transport?.info?.().kind === "claude";
  // Outside a room (레퍼런스 from home), the app's own address.
  const link = inClaude ? PUBLIC_APP : roomId ? app.linkFor(roomId) : String(app.shareBase() || location.href).split("#")[0];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(root, "링크를 복사했어요. 크롬 주소창에 붙여 넣으면 같은 방이 열려요", 3600);
    } catch {
      toast(root, link, 8000);
    }
  };
  return [
    h("a", { class: "btn quiet small", id: prefix + "open-browser", href: link, target: "_blank", rel: "noopener" }, inClaude ? "크롬에서 열기 (녹음되는 공개 주소)" : "크롬에서 열기"),
    inClaude && h("p", { class: "help", id: prefix + "public-note", text: "로그인 없이 열리고 녹음이 돼요. 다만 그곳의 방은 그 기기에만 생겨요(서버를 켜기 전까지)." }),
    h("button", { type: "button", class: "btn quiet small", id: prefix + "copy-link", onclick: copy }, "링크 복사"),
  ];
}

/**
 * The ways in, as buttons, for a start card or a sheet: record here, and bring in.
 * name: the pickers' name (see soundPickers); prefix: for these buttons' ids;
 * mic: micSupport(); canRecord: false while read-only; onRecord: start recording.
 */
export function waysIn({ app, roomId, root, name, prefix, mic, canRecord, onRecord }) {
  return [
    h("button", { type: "button", class: "btn rec-way", id: prefix + "record", disabled: !canRecord || !mic.ok, onclick: () => onRecord() }, h("span", { class: "dot-rec" }), "지금 이 앱에서 녹음"),
    !mic.ok && h("p", { class: "help warn", id: prefix + "mic-reason", text: micReason(mic.reason) }),
    mic.reason === "blocked" && h("div", { class: "elsewhere" }, ...elsewhere({ app, roomId, root, prefix })),
    // What the phone's recorder app (or 음성 메모) keeps, brought in: one button that says what it does.
    h("label", { class: "btn quiet way", id: prefix + "file", for: name + "-file" }, importLabel()),
    h("p", { class: "help", id: prefix + "import-help", text: importHelp() }),
    // Only what is there: a caller may append these as they are, and `false` would show as the word.
  ].filter(Boolean);
}

/** Where this browser keeps a site's microphone permission, in steps a person can follow. */
export function micSteps() {
  const ua = globalThis.navigator?.userAgent || "";
  if (isApple() && /CriOS/.test(ua)) return "설정 앱 → Chrome → 마이크를 켜 주세요. 그다음 '다시 불러오기'를 누르세요.";
  if (isApple()) return "주소창 왼쪽의 '가가'(aA) → '웹 사이트 설정' → '마이크' → '허용'(또는 '확인')을 고르세요. 그다음 '다시 불러오기'를 누르세요. 그래도 안 되면 설정 앱 → Safari → 마이크 → '확인'.";
  if (/SamsungBrowser/.test(ua)) return "주소창의 자물쇠 → '권한'(사이트 권한) → '마이크' → 허용. 그다음 '다시 불러오기'를 누르세요.";
  if (/Android/.test(ua)) return "주소창 왼쪽의 아이콘(ⓘ 또는 조절 모양) → '권한' → '마이크' → 허용. 안 보이면 크롬 ⋮ → 설정 → 사이트 설정 → 마이크. 그다음 '다시 불러오기'를 누르세요.";
  return "주소창 왼쪽의 자물쇠(또는 조절 모양) → '마이크' → 허용. 그다음 '다시 불러오기'를 누르세요.";
}

/**
 * Recording was refused. Where the browser can still ask, one tap brings its own
 * "허용하시겠습니까?" back (the question only comes from a tap); where the site is
 * blocked, the steps for this browser and a reload. retry() records once allowed.
 */
export function micRefused({ app, root, err, retry }) {
  const name = err?.name || "";
  if (name !== "NotAllowedError" && name !== "SecurityError") return void toast(root, micProblem(err), 3600);
  // Claude's own page has no microphone to give.
  if (app.transport?.info?.().kind === "claude") return void toast(root, micReason("blocked"), 5200);
  openSheet(root, "마이크를 허용해 주세요", (panel, close) => {
    const steps = h("p", { class: "help warn", id: "mic-steps", hidden: true, text: micSteps() });
    const allow = h("button", { type: "button", class: "btn", id: "mic-allow", onclick: () => {
      // Asked straight from this tap, so the browser shows its own question.
      const asked = performance.now();
      let ask;
      try {
        ask = navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        ask = Promise.reject(e);
      }
      ask.then((stream) => {
        for (const t of stream.getTracks()) t.stop();
        close();
        toast(root, "마이크가 켜졌어요", 1800);
        retry?.();
      }, () => {
        // Refused at once, with no question: the site is blocked in the browser's settings.
        steps.hidden = false;
        allow.textContent = performance.now() - asked < 700 ? "다시 물어보기" : "마이크 허용하기";
      });
    } }, "마이크 허용하기");
    panel.append(h("div", { class: "form", id: "mic-help" },
      h("p", { class: "help", text: "녹음하려면 이 페이지에 마이크를 허용해야 해요. 아래 버튼을 누르면 브라우저가 허용할지 물어봐요." }),
      allow, steps,
      h("button", { type: "button", class: "btn quiet", id: "mic-reload", onclick: () => location.reload() }, "다시 불러오기")));
    // Already blocked: the steps at once (the button may still bring the question back).
    navigator.permissions?.query?.({ name: "microphone" }).then((p) => { if (p.state === "denied") steps.hidden = false; }, () => {});
  });
}

/** A picker was tapped and no chooser came. */
export function pickerHelp({ app, roomId, root, mic }) {
  return openSheet(root, "선택 창이 안 열렸나요?", (panel) => {
    panel.append(h("div", { class: "form", id: "picker-help" },
      h("p", { class: "help", text: mic.reason === "blocked"
        ? "Claude 앱 안에서는 파일 선택 창이 열리지 않을 수 있어요. 같은 방을 크롬에서 열면 녹음 앱·파일에서 가져올 수 있어요."
        : "이 화면에서는 파일 선택 창이 열리지 않았어요. 같은 방을 크롬에서 열어 보세요." }),
      h("div", { class: "elsewhere" }, ...elsewhere({ app, roomId, root, prefix: "help-" }))));
  });
}
