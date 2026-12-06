import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { config } from '../config.js';
import { decrypt, encrypt, signState, verifyState } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Google OAuth 2.0 (web server flow) + Calendar API v3 + Gmail API, called over HTTPS with fetch.
 * Scopes requested are the minimum: calendar.events (create/update/delete our events),
 * gmail.send (send only — no mailbox access), openid email (to show which account is connected).
 */
export const GOOGLE_SCOPES = {
  base: ['openid', 'email'],
  calendar: 'https://www.googleapis.com/auth/calendar.events',
  gmail: 'https://www.googleapis.com/auth/gmail.send',
};

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const STATE_TTL_MS = 10 * 60_000;

export class GoogleAuthRevoked extends Error {}

@Injectable()
export class GoogleService {
  private readonly logger = new Logger('Google');
  constructor(private readonly prisma: PrismaService) {}

  /** Google is available only when the operator configured OAuth credentials and an encryption key. */
  get configured() {
    const c = config();
    return Boolean(c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET && c.TOKEN_ENCRYPTION_KEY);
  }

  private get key() {
    return config().TOKEN_ENCRYPTION_KEY!;
  }

  get redirectUri() {
    return `${config().API_PUBLIC_URL}/v1/integrations/google/callback`;
  }

  authUrl(businessId: string, userId: string, wantGmail: boolean): string {
    if (!this.configured) throw new AppError('GOOGLE_NOT_CONFIGURED', 'Google integration is not configured on this server', HttpStatus.SERVICE_UNAVAILABLE);
    const scopes = [...GOOGLE_SCOPES.base, GOOGLE_SCOPES.calendar, ...(wantGmail ? [GOOGLE_SCOPES.gmail] : [])];
    const state = signState({ b: businessId, u: userId, g: wantGmail ? 1 : 0, exp: Date.now() + STATE_TTL_MS }, this.key);
    const params = new URLSearchParams({
      client_id: config().GOOGLE_CLIENT_ID!,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'consent',
      state,
    });
    return `${AUTH_URL}?${params.toString()}`;
  }

  parseState(state: string) {
    const data = verifyState<{ b: string; u: string; g: number; exp: number }>(state, this.key);
    if (!data || data.exp < Date.now()) return null;
    return data;
  }

  async exchangeCode(code: string) {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config().GOOGLE_CLIENT_ID!,
        client_secret: config().GOOGLE_CLIENT_SECRET!,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const json = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string };
    if (!res.ok || !json.access_token) throw new Error(`Token exchange failed: ${json.error ?? res.status}`);
    let email = '';
    if (json.id_token) {
      try {
        // The token came straight from Google's token endpoint over TLS, so its payload is trusted for display only.
        email = String(JSON.parse(Buffer.from(json.id_token.split('.')[1], 'base64url').toString('utf8')).email ?? '');
      } catch {
        email = '';
      }
    }
    return {
      accessTokenEnc: encrypt(json.access_token, this.key),
      refreshTokenEnc: json.refresh_token ? encrypt(json.refresh_token, this.key) : null,
      accessTokenExpires: new Date(Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000),
      scopes: json.scope ?? '',
      googleEmail: email,
    };
  }

  /** Returns a valid access token, refreshing it when needed. Marks the integration revoked on invalid_grant. */
  async accessToken(businessId: string): Promise<string> {
    const row = await this.prisma.googleIntegration.findUnique({ where: { businessId } });
    if (!row || row.status === 'REVOKED') throw new GoogleAuthRevoked('Not connected');
    if (row.accessTokenExpires && row.accessTokenExpires > new Date()) return decrypt(row.accessTokenEnc, this.key);
    if (!row.refreshTokenEnc) throw new GoogleAuthRevoked('No refresh token; reconnect Google');
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config().GOOGLE_CLIENT_ID!,
        client_secret: config().GOOGLE_CLIENT_SECRET!,
        refresh_token: decrypt(row.refreshTokenEnc, this.key),
        grant_type: 'refresh_token',
      }),
    });
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !json.access_token) {
      if (json.error === 'invalid_grant') {
        await this.prisma.googleIntegration.update({ where: { businessId }, data: { status: 'REVOKED', lastError: 'Access was revoked in the Google account. Reconnect to resume.' } });
        throw new GoogleAuthRevoked('Access revoked');
      }
      throw new Error(`Token refresh failed: ${json.error ?? res.status}`);
    }
    await this.prisma.googleIntegration.update({
      where: { businessId },
      data: { accessTokenEnc: encrypt(json.access_token, this.key), accessTokenExpires: new Date(Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000), status: 'ACTIVE', lastError: '' },
    });
    return json.access_token;
  }

  async revoke(businessId: string) {
    const row = await this.prisma.googleIntegration.findUnique({ where: { businessId } });
    if (!row) return;
    if (this.configured) {
      try {
        const token = row.refreshTokenEnc ? decrypt(row.refreshTokenEnc, this.key) : decrypt(row.accessTokenEnc, this.key);
        await fetch(REVOKE_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
      } catch (e) {
        this.logger.warn(`Google revoke call failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    await this.prisma.googleIntegration.delete({ where: { businessId } });
  }

  private async api(businessId: string, url: string, init: RequestInit) {
    const token = await this.accessToken(businessId);
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${token}`);
    headers.set('content-type', 'application/json');
    const res = await fetch(url, { ...init, headers });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      if (res.status === 401) await this.prisma.googleIntegration.update({ where: { businessId }, data: { accessTokenExpires: new Date(0) } });
      throw new Error(`Google API ${res.status}: ${text.slice(0, 200)}`);
    }
    return res;
  }

  /** Creates or updates a calendar event with a deterministic ID so retries never duplicate it. */
  async upsertEvent(businessId: string, appointmentId: string, event: { summary: string; description: string; location: string; start: Date; end: Date; timezone: string }) {
    const eventId = `slotter${appointmentId.replace(/-/g, '')}`; // base32hex-compatible (0-9a-v)
    const body = JSON.stringify({
      id: eventId,
      summary: event.summary,
      description: event.description,
      location: event.location,
      start: { dateTime: event.start.toISOString(), timeZone: event.timezone },
      end: { dateTime: event.end.toISOString(), timeZone: event.timezone },
      status: 'confirmed',
    });
    const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
    let res = await this.api(businessId, `${base}/${eventId}`, { method: 'PUT', body });
    if (res.status === 404) res = await this.api(businessId, base, { method: 'POST', body });
    if (!res.ok) throw new Error(`Calendar ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return eventId;
  }

  async deleteEvent(businessId: string, eventId: string) {
    const res = await this.api(businessId, `https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Calendar delete ${res.status}`);
  }

  /** Sends a plain-text e-mail from the connected Gmail account (gmail.send scope). */
  async sendGmail(businessId: string, to: string, subject: string, text: string) {
    const safe = (s: string) => s.replace(/[\r\n]/g, ' ');
    const mime = [`To: ${safe(to)}`, `Subject: =?UTF-8?B?${Buffer.from(safe(subject)).toString('base64')}?=`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(text).toString('base64')].join('\r\n');
    const res = await this.api(businessId, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', body: JSON.stringify({ raw: Buffer.from(mime).toString('base64url') }) });
    if (!res.ok) throw new Error(`Gmail ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}
