// What was changed in my home by somebody who came in with 나의 고유 코드 alone, without my 구글 계정 (the owner, 2 January:
// "누가 이 고유 코드로 들어왔는데. 변경사항을 찐저장할까요?"). In my place (sync/me-place.js) such a change lies apart:
//
//   h { dev, at, sealed }   sealed: { items, drop: { take: true | false }, from }   held: counted nowhere until it is judged
//   j { dev, at, sealed }   sealed: { ok: [ids], no: [ids] }                        what the one with the account said of them
//
// An app from before this does not know either and goes on without them.

/** A held piece's own name: the beginning of its seal, which is drawn at random. */
export const heldId = (op) => op.sealed.slice(3, 23);

/** Of what was said of each (the newest word counts): Map id → true (kept) | false (put back). */
export function judged(list) {
  const said = new Map();
  for (const { at, bundle } of [...list].sort((a, b) => a.at - b.at)) {
    for (const id of bundle?.ok || []) said.set(id, true);
    for (const id of bundle?.no || []) said.set(id, false);
  }
  return said;
}

/** A room that was only opened: nothing of it changed but when it was last seen. */
export function onlyOpened(item, was) {
  if (!item.key.startsWith("room:") || item.gone || !was || was.gone) return false;
  const plain = (v) => JSON.stringify(Object.entries({ ...v, at: 0 }).sort());
  return plain(item.v) === plain(was.v);
}

const SETTINGS = { accent: "글라스 색을", theme: "밝기를", textScale: "글자 크기를", roomView: "방 보기를", profile: "내 프로필을", face: "내 프로필을" };

/** The held changes in plain words, what was taken out first. `store`: my home as it is. */
export function changesSaid(waiting, store) {
  const rooms = new Map((store.get("rooms", []) || []).map((r) => [r.id, r.name]));
  const houses = new Map((store.get("houses", []) || []).map((r) => [r.id, r.name]));
  const notes = new Map((store.get("notes", []) || []).map((r) => [r.id, r.title || r.name]));
  const faces = new Map((store.get("profiles", []) || []).map((r) => [r.id, r.name]));
  const takes = new Map((store.get("reference-sounds", []) || []).map((s) => [s.blob, s.name]));
  const last = new Map();
  const drops = new Map();
  for (const w of [...waiting].sort((a, b) => a.at - b.at)) {
    for (const it of w.items) last.set(it.key, it);
    for (const [k, v] of Object.entries(w.drop || {})) drops.set(k, v);
  }
  const out = [[], [], []];
  const named = (name, other) => (name ? `'${name}' ` : "") + other;
  for (const [key, it] of last) {
    const cut = key.indexOf(":");
    const kind = key.slice(0, cut), id = key.slice(cut + 1);
    const say = (here, name, one, [object, gone, added]) => {
      if (it.gone) return here.has(id) && out[0].push(`${named(here.get(id), one)}${object} ${gone}`);
      out[here.has(id) ? 2 : 1].push(`${named(name || here.get(id), one)}${object} ${here.has(id) ? "바꿨어요" : added}`);
    };
    if (kind === "room") say(rooms, it.v?.name, "방", ["을", "뺐어요", "넣었어요"]);
    else if (kind === "house") say(houses, it.v?.name, "집", ["을", "없앴어요", "지었어요"]);
    else if (kind === "note") say(notes, it.v?.title || it.v?.name, "노트", ["를", "지웠어요", "만들었어요"]);
    else if (kind === "prof") say(faces, it.v?.name, "프로필", ["을", "지웠어요", "만들었어요"]);
    else if (kind === "spot") out[2].push("방 자리와 크기를 바꿨어요");
    else if (kind === "look" || kind === "door") out[2].push("방 꾸민 것을 바꿨어요");
    else if (kind === "star") out[2].push("별을 바꿨어요");
    else if (kind === "set") out[2].push((SETTINGS[id] || "다른 설정을") + " 바꿨어요");
  }
  for (const [k, gone] of drops) if (gone && takes.has(k)) out[0].push(named(takes.get(k), "녹음") + "을 지웠어요");
  return [...new Set(out.flat())];
}
