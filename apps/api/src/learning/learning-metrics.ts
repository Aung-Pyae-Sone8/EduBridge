export const MAX_VIDEO_SECONDS = 86_400;
export function creditedSeconds(previous: Date, current: Date) {
  const elapsed = Math.floor((current.getTime() - previous.getTime()) / 1000);
  return elapsed > 0 && elapsed <= 60 ? Math.min(elapsed, 30) : 0;
}

export function progressPercent(completed: number, total: number) {
  return total > 0 ? Math.floor((completed * 100) / total) : 0;
}
