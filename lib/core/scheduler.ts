import { Progress, Rating } from "./model";
export const ALGORITHM = "quizmaker-sm2-v1";
export function initialProgress(questionId: string, now: Date): Progress {
  return {
    questionId,
    due: now.toISOString(),
    interval: 0,
    ease: 2.5,
    reviews: 0,
    lapses: 0,
    lastReview: null,
  };
}
// SM-2-inspired scheduler: deterministic, replaceable, not FSRS.
export function schedule(
  previous: Progress,
  rating: Rating,
  now: Date,
): Progress {
  let interval: number;
  let ease = previous.ease;
  if (rating === "again") {
    interval = 0;
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === "hard") {
    interval = Math.max(1, Math.round(previous.interval * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (rating === "easy") {
    interval =
      previous.interval === 0
        ? 4
        : Math.max(
            previous.interval + 1,
            Math.round(previous.interval * ease * 1.3),
          );
    ease = Math.min(3, ease + 0.15);
  } else {
    interval =
      previous.interval === 0
        ? 1
        : previous.interval === 1
          ? 3
          : Math.max(
              previous.interval + 1,
              Math.round(previous.interval * ease),
            );
  }
  interval = Math.min(interval, 36500);
  return {
    ...previous,
    interval,
    ease,
    reviews: previous.reviews + 1,
    lapses: previous.lapses + (rating === "again" ? 1 : 0),
    lastReview: now.toISOString(),
    due: new Date(
      now.getTime() + (rating === "again" ? 600000 : interval * 86400000),
    ).toISOString(),
  };
}
export function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
