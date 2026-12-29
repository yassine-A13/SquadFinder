export function getMatchDateTime(matchDate: string | Date, matchTime: string): Date | null {
  if (matchDate instanceof Date && !Number.isFinite(matchDate.getTime())) {
    return null;
  }

  const date = matchDate instanceof Date ? matchDate.toISOString().slice(0, 10) : matchDate;
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeParts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(matchTime);

  if (!dateParts || !timeParts) {
    return null;
  }

  const [, year, month, day] = dateParts;
  const [, hour, minute] = timeParts;
  const result = new Date(0);
  result.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  result.setUTCHours(Number(hour), Number(minute), 0, 0);

  return result.toISOString().slice(0, 10) === date ? result : null;
}

export function isMatchExpired(
  matchDate: string | Date,
  matchTime: string,
  now: Date = new Date(),
): boolean {
  const matchDateTime = getMatchDateTime(matchDate, matchTime);
  return !matchDateTime || matchDateTime.getTime() <= now.getTime();
}
