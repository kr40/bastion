/** "in 10 minutes", "tomorrow", "in 5 days", for the answer feedback. */
export function describeInterval(from: Date, to: Date): string {
  const mins = Math.round((to.getTime() - from.getTime()) / 60_000);
  if (!Number.isFinite(mins)) return "";
  if (mins < 60) return mins <= 1 ? "in a minute" : `in ${mins} minutes`;
  const hours = Math.round(mins / 60);
  if (hours < 20) return hours === 1 ? "in an hour" : `in ${hours} hours`;
  const days = Math.round(mins / 1440);
  if (days <= 1) return "tomorrow";
  if (days < 45) return `in ${days} days`;
  const months = Math.round(days / 30);
  return months === 1 ? "in a month" : `in ${months} months`;
}
