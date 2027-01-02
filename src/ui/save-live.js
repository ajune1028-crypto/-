// A take the app was closed on while it was being sung (audio/live-take.js): put into 비서's 녹음 when the app opens again,
// and said once. Where it was being sung is written under it.

import { unfinishedTakes, dropTake } from "../audio/live-take.js";
import { keepSound } from "./takes.js";
import { toast } from "./dom.js";

const LOOK_MS = [1200, 12000]; // the second time for one that was still growing a moment before the app opened again

export function saveUnfinished(app) {
  let busy = Promise.resolve();
  const look = async () => {
    for (const take of await unfinishedTakes(app)) {
      await keepSound(app, take.samples, take.rate, "부르다 멈춘 녹음", { from: take.where });
      await dropTake(app, take.id);
      app.events.emit("ref-sounds", {});
      toast(app.root, "부르다 멈춘 녹음을 살려 두었어요 · 비서 녹음에 있어요", 5000);
    }
  };
  for (const ms of LOOK_MS) setTimeout(() => { busy = busy.then(look).catch((err) => console.warn(err)); }, ms);
}
