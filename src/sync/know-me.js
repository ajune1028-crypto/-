// 나를 알아보기 (the owner, 26 December: "이 앱 지우면 다 사라지거나, 버그로서 다 사라지고 막 그런 거 있는지"). 나의 고유 코드
// lived on the device alone: a new phone, a cleared browser or another view of the page began with a new code, an empty
// home, as if everything were gone. Where the page knows who is signed in (the trial page), the code is kept in that
// person's own private place in the store (nobody else can read it, not even the page's owner), so a new screen finds the
// home by itself. No name, no address: only the opaque id the page is given.
//
// What this device last agreed on (`meKnown`) tells who changed: a code put in by hand here goes to the place, one put
// in on another device comes here. Two homes that were both lived in become one: everything here goes along into the
// other (as when a code is typed in), and the code before is remembered (`was`).

import { myCodeOf, markMyCodeShown, adoptMyCode } from "../identity.js";
import { validCode, normalizeCode } from "../core/me.js";
import { livedIn } from "./me-place.js";

const KNOWN = "meKnown";
const same = (a, b) => normalizeCode(a) === normalizeCode(b);
const some = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : !!v);

/** Something of mine is here: a room, a house, a note, a face, a recording of my own. */
export function homeUsed(store) {
  return ["rooms", "houses", "notes", "profiles", "homeStars", "reference", "reference-note"].some((k) => some(store.get(k, null))) ||
    (store.get("reference-sounds", []) || []).some((s) => s && !s.example);
}

/**
 * Looks who is here and makes the code theirs. Resolves with "nobody" (no one signed in, or a transport that cannot
 * know), "unreachable" (nothing was changed), "other" (this device's home is another person's), "same", "found" (a new
 * screen got its home back) or "joined" (this device's home went into the one there).
 */
export async function knowMe({ store, transport, now = Date.now() }) {
  let who = null;
  try {
    who = await transport?.whoAmI?.();
  } catch {
    return "unreachable";
  }
  if (!who) return "nobody";
  const known = store.get(KNOWN, null);
  if (known && known.who !== who) return "other";
  try {
    let there = await transport.myKey(who).read();
    // (It was noted empty when it was begun, and may have been lived in since.)
    if (there && !there.used && validCode(there.code) && !same(there.code, myCodeOf(store).code)) there = { ...there, used: await livedIn(transport, there.code) };
    const mine = myCodeOf(store).code;
    const used = homeUsed(store);
    const agreed = (code) => store.set(KNOWN, { who, code });
    const keep = async () => {
      await transport.myKey(who).write({ code: mine, used, at: now });
      agreed(mine);
      return "same";
    };
    if (!there || !validCode(there.code)) return await keep();
    if (same(there.code, mine)) {
      if (used && !there.used) return await keep();
      agreed(mine);
      return "same";
    }
    const mineMoved = known && !same(known.code, mine); // put in by hand here since
    const theirsMoved = !known || !same(known.code, there.code);
    if ((mineMoved && !theirsMoved) || (theirsMoved && used && !there.used && !(known && !mineMoved))) return await keep();
    adoptMyCode(store, there.code);
    markMyCodeShown(store);
    agreed(there.code);
    return used ? "joined" : "found";
  } catch (err) {
    console.warn(err);
    return "unreachable";
  }
}
