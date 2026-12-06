import { describe, expect, it } from 'vitest';
import { buildIcs } from './ics.js';

const base = { uid: 'appt-1', start: new Date('2026-03-29T08:30:00Z'), end: new Date('2026-03-29T09:15:00Z'), summary: 'Haircut', description: 'With Dren', location: 'Atelier Fade, Pristina' };

describe('buildIcs', () => {
  it('writes UTC times, CRLF line endings and a confirmed event', () => {
    const ics = buildIcs(base);
    expect(ics).toContain('DTSTART:20260329T083000Z\r\n');
    expect(ics).toContain('DTEND:20260329T091500Z\r\n');
    expect(ics).toContain('METHOD:PUBLISH');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
  });

  it('escapes text so user input cannot add properties', () => {
    const ics = buildIcs({ ...base, summary: 'Cut; trim, wash\nATTENDEE:mailto:x@example.com', description: String.raw`a\b` });
    expect(ics).toContain(String.raw`SUMMARY:Cut\; trim\, wash\nATTENDEE:mailto:x@example.com`);
    expect(ics).not.toMatch(/\r\nATTENDEE:/);
    expect(ics).toContain(String.raw`DESCRIPTION:a\\b`);
  });

  it('folds long lines at 75 octets, including multi-byte text', () => {
    const ics = buildIcs({ ...base, description: 'Përshëndetje '.repeat(20) });
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(`DESCRIPTION:${'Përshëndetje '.repeat(20)}`);
  });

  it('marks cancellations', () => {
    const ics = buildIcs({ ...base, cancelled: true, sequence: 2 });
    expect(ics).toContain('METHOD:CANCEL');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('SEQUENCE:2');
  });
});
