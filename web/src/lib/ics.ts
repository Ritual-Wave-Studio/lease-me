export interface Visit {
  title: string;
  address: string;
  start: Date;
  durationMin: number;
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escapeText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Calendario iCalendar con un evento por visita. */
export function buildIcs(visits: Visit[]): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Lease.me//ES"];
  visits.forEach((v, i) => {
    const end = new Date(v.start.getTime() + v.durationMin * 60_000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${stamp(v.start)}-${i}@lease.me`,
      `DTSTAMP:${stamp(v.start)}`,
      `DTSTART:${stamp(v.start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escapeText(v.title)}`,
      `LOCATION:${escapeText(v.address)}`,
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
