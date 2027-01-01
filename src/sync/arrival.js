// Coming back from Google (src/sync/google.js), before my home is looked for. Three things may be here already (the owner,
// 1 January: "어디서 들어와서 그거 구글계정으로 들어왔을때도 문제야"): nothing, and the account's home simply comes; a home that is
// another account's, and this one gets a space of its own; or things nobody's account has yet, while the account has a
// home too. Then it is asked, as it may be somebody else's computer: together, or apart.

import { spaceFor } from "./google.js";
import { openStore, myCodeOf } from "../identity.js";
import { homeUsed } from "./know-me.js";
import { anothers, livedIn } from "./me-place.js";
import { normalizeCode, validCode } from "../core/me.js";

/**
 * True when this page goes on with the account; false when nothing was linked (or the page is opening anew).
 * came: what Google sent back; null when this is the same page a moment later, in the space it was sent to.
 */
export async function settleArrival(app, came, { base, here, storage = localStorage, reload = () => location.reload() }) {
  const tell = (arrival) => {
    app.arrival = arrival;
    app.events.emit("arrival");
  };
  if (came?.error) {
    if (came.error !== "stale") tell({ kind: "no", why: came.error });
    return false;
  }
  const { store, account } = app;
  const before = came ? store.get("account", null) : null;
  let who = account.who;
  if (came) {
    try {
      who = await account.enter(came);
    } catch (err) {
      console.warn(err);
      tell({ kind: "no", why: err.code || "error" });
      return false;
    }
  }
  if (!who) return false;
  const moved = (space) => {
    if (space === here) return false;
    openStore(storage, space).set("account", store.get("account", null));
    openStore(storage, space).set("justLinked", true);
    store.set("account", before); // (this space keeps the account it had)
    reload();
    return true;
  };
  // Come in with a code before: the home it opened goes to this account when it is this one's already, or nobody's yet and
  // the account has none. Any other way the account has its own home, and the code's stays where it was.
  if (came && store.get("byCode", null)) {
    try {
      const code = myCodeOf(store).code;
      const there = await app.transport.myKey(who).read();
      const same = validCode(there?.code) && normalizeCode(there.code) === normalizeCode(code);
      if (same || (!(there && (there.used || (validCode(there.code) && await livedIn(app.transport, there.code)))) && !(await anothers(app.transport, code, who)))) {
        store.set("byCode", null);
        app.arrival = { kind: "linked" };
        return true;
      }
    } catch (err) {
      console.warn(err);
      store.set("account", before);
      tell({ kind: "no", why: "network" });
      return false;
    }
  }
  if (came && moved(spaceFor(storage, who, { base }))) return false;
  if (!store.get("meKnown", null) && homeUsed(store)) {
    let there = null;
    try {
      there = await app.transport.myKey(who).read();
    } catch (err) {
      console.warn(err);
      // Not known now whether it has a home: nothing is put together unasked. It is asked when one can be reached.
      store.set("justLinked", true);
      app.arrival = { kind: "linked" };
      throw err;
    }
    if (there && validCode(there.code) && normalizeCode(there.code) !== normalizeCode(myCodeOf(store).code) && (there.used || await livedIn(app.transport, there.code))) {
      const choice = await new Promise((answer) => tell({ kind: "ask", answer }));
      if (choice === "apart" && moved(spaceFor(storage, who, { base, apart: true }))) return false;
      if (choice !== "together") {
        store.set("account", before);
        return false;
      }
    }
  }
  app.arrival = { kind: "linked" };
  return true;
}
