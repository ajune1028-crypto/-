// A photo may be a film's first picture: wherever a photo is carried (a card, a paper, words, 비서), its film goes along.
//   video: the film's key among the files of its room; dur: how long it is, in ms.

const KEY = /^[\w@-]{1,64}$/;
export const MAX_FILM_MS = 600000;

/** The film of a photo, as fields to put beside its picture ({} for a plain photo). */
export const filmOf = (o) => (o?.video ? { video: o.video, dur: o.dur || 1 } : {});

/** Whether what came from anyone says nothing of a film, or says it rightly. */
export const filmOk = (o) => (o.video === undefined || (typeof o.video === "string" && KEY.test(o.video))) &&
  (o.dur === undefined || (Number.isInteger(o.dur) && o.dur >= 1 && o.dur <= MAX_FILM_MS));
