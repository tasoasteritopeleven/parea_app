/**
 * Nakamas dev/production server — Express + Vite + Socket.IO + AI proxy.
 * Pattern adapted from CoFounderBay production shell.
 */
import express from 'express';
import path from 'path';
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { createEvent, listEvents, updateEvent, eventExists, getEvent } from './server/eventsCatalog.ts';
import {
  authConfig,
  bearerToken,
  verifierKeys,
  canEditEvent,
  createFirebaseVerifier,
  ownEventPayload,
  type AuthUser,
} from './server/auth.ts';
import { buildCsp, cspHeaderName, cspMode } from './server/csp.ts';
import { parseTravelQuery, routingConfigured, travelTime } from './server/travelTime.ts';
import { cachedForecastBody, parseForecastQuery } from './server/forecast.ts';
import {
  INVITE_ID_PATTERN,
  addResponse,
  getPublicInvite,
  listResponses,
  openInvitesDb,
  sanitizeCard,
  sanitizeResponse,
  upsertInvite,
  validHostKey,
} from './server/invitesStore.ts';
import { listMatches, openSeeAgainDb, sanitizePicks, submitPicks, validSeeAgainId } from './server/seeAgainStore.ts';
import { CallRegistry, PendingCallJoinGate, iceServersFromEnv, sanitizeCallSignal, type CallMode } from './server/calls.ts';
import { buildReport, openMetricsDb, recordPing } from './server/loyaltyMetrics.ts';
import { sanitizePing } from './src/lib/loyaltyCore.ts';
import {
  addRoomMember,
  aliases as chatAliases,
  chatMembersOf,
  ensureDirectTrusted,
  ensureGroupTrusted,
  getRoom,
  identitiesFor,
  isChatMember,
  isChatMemberAny,
  isChatMemberAsync,
  isRoomHost,
  onMemberRemoved,
  openChatRoomsDb,
  removeRoomMember,
  useChatRoomsDb,
} from './server/chatMembership.ts';
import {
  GROUP_ID_PATTERN,
  HOLD_ID_PATTERN,
  cancelHold,
  cancelHoldForGroup,
  createHold,
  decideHold,
  hasActiveGroupHold,
  linkHoldToGroup,
  markMemberPaid,
  markPaidByHostKey,
  openTicketHoldsDb,
  readHold,
  readHoldForMember,
  sanitizeHoldCard,
  validKey,
} from './server/ticketHolds.ts';
import {
  CHAT_ID_PATTERN,
  EVENT_ID_PATTERN,
  RateLimiter,
  SECURITY_HEADERS,
  allowedModels,
  bearerMatches,
  checkChatJoin,
  checkChatSend,
  cspForPath,
  headersForPath,
  parseCalendarFeedId,
  eventsWriteMode,
  isOriginAllowed,
  isValidToolDeclaration,
  parseAllowedOrigins,
  sanitizeEventInput,
  type OriginPolicy,
} from './server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PORT = parseInt(process.env.PORT || '3000', 10);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const DEV_PREVIEW_ORIGINS = !IS_PRODUCTION
  ? [
      process.env.APP_URL,
      ...(process.env.NG_ALLOWED_HOSTS ?? '')
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('http') ? h : `https://${h}`)),
    ]
      .filter((v): v is string => Boolean(v && !v.includes('MY_APP_URL')))
      .join(',')
  : '';
const ORIGIN_POLICY: OriginPolicy = {
  allowed: parseAllowedOrigins([process.env.ALLOWED_ORIGINS, DEV_PREVIEW_ORIGINS].filter(Boolean).join(',')),
  isProduction: IS_PRODUCTION,
};
// Firebase ID-token verification when a project id is configured (server/auth.ts).
const AUTH = authConfig(process.env);
const verifyIdToken =
  AUTH.mode === 'firebase' ? createFirebaseVerifier(AUTH.projectId as string, verifierKeys(process.env)) : null;

interface RealtimeMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
}

async function startServer() {
  useChatRoomsDb(openChatRoomsDb());
  const app = express();
  const httpServer = createHttpServer(app);
  // Socket.IO: same origin-policy as HTTP (was `origin: '*'`).
  const requestHost = (headers: { host?: string; 'x-forwarded-host'?: string | string[] }) => {
    const fwd = headers['x-forwarded-host'];
    const firstFwd = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0]?.trim();
    return (!IS_PRODUCTION && firstFwd) || headers.host;
  };
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, cb) => cb(null, isOriginAllowed(origin, undefined, ORIGIN_POLICY)),
    },
    allowRequest: (req, cb) => cb(null, isOriginAllowed(req.headers.origin, requestHost(req.headers), ORIGIN_POLICY)),
    // Room for a WebRTC offer (Φ29 calls); chat bodies keep their own, much smaller limit.
    maxHttpBufferSize: 32_000,
  });

  app.disable('x-powered-by');
  // Honour X-Forwarded-For only when a proxy is declared (Cloudflare, Render…), so rate limits key on the real client.
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);

  // CSP only for the production bundle: the Vite dev server injects inline scripts for HMR.
  const CSP_HEADER = IS_PRODUCTION ? cspHeaderName(cspMode(process.env)) : null;
  const CSP_VALUE = buildCsp(process.env, { reportUri: '/api/csp-report' });
  app.use((req, res, next) => {
    // Φ27 — only the read-only organizer widget may be framed by other sites (dev preview allows iframe embedding).
    for (const [k, v] of Object.entries(headersForPath(req.path, SECURITY_HEADERS))) {
      if (!IS_PRODUCTION && (k === 'X-Frame-Options' || k === 'Cross-Origin-Opener-Policy')) continue;
      res.setHeader(k, v);
    }
    if (CSP_HEADER) res.setHeader(CSP_HEADER, cspForPath(CSP_VALUE, req.path));
    next();
  });

  // Browsers report CSP violations here (logged, never stored). Accepts the
  // legacy application/csp-report body and the Reporting API format.
  const cspReportLimiter = new RateLimiter(30, 60_000);
  app.post(
    '/api/csp-report',
    express.json({ type: ['application/csp-report', 'application/reports+json', 'application/json'], limit: '16kb' }),
    (req, res) => {
      if (cspReportLimiter.hit(req.ip || 'unknown') === null) {
        const body = req.body as Record<string, unknown> | unknown[];
        const report = Array.isArray(body) ? (body[0] as { body?: unknown })?.body : (body as { 'csp-report'?: unknown })?.['csp-report'];
        const r = (report ?? {}) as Record<string, unknown>;
        console.warn('CSP violation', {
          directive: r['effective-directive'] ?? r.effectiveDirective ?? r['violated-directive'],
          blocked: String(r['blocked-uri'] ?? r.blockedURL ?? '').slice(0, 200),
          page: String(r['document-uri'] ?? r.documentURL ?? '').slice(0, 200),
        });
      }
      res.sendStatus(204);
    },
  );

  app.use(express.json({ limit: '200kb' }));

  // CORS: same-origin always; cross-origin only from ALLOWED_ORIGINS (and localhost in dev).
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (!isOriginAllowed(origin, requestHost(req.headers), ORIGIN_POLICY)) {
      return res.status(403).json({ error: 'Origin not allowed' });
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Invite-Key, X-Demo-User, X-Host-Key, X-Venue-Key');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Identity: a verified Firebase user, or null. Never trusted from the body.
  app.use('/api', async (req, res, next) => {
    res.locals.user = null;
    const token = bearerToken(req.headers.authorization);
    if (token && verifyIdToken) res.locals.user = await verifyIdToken(token);
    next();
  });
  const currentUser = (res: express.Response): AuthUser | null => (res.locals.user as AuthUser | null) ?? null;

  /** With Firebase configured, AI and other personal endpoints need a verified user. */
  const requireUser: express.RequestHandler = (_req, res, next) => {
    if (!AUTH.required || currentUser(res)) return next();
    return res.status(401).json({ error: 'Sign-in required' });
  };

  const writeLimiter = new RateLimiter(parseInt(process.env.EVENTS_WRITE_LIMIT_PER_MINUTE || '20', 10), 60_000);
  const ipKey = (req: express.Request) => req.ip || req.socket.remoteAddress || 'unknown';
  /** Rate limits follow the person when known, so shared IPs do not share a budget. */
  const clientKey = (req: express.Request, res?: express.Response) => {
    const user = res ? currentUser(res) : null;
    return user ? `uid:${user.uid}` : ipKey(req);
  };

  /**
   * Event writes (audit §4 Critical):
   * 1. the service token (EVENTS_WRITE_TOKEN) for trusted back-office jobs;
   * 2. with Firebase configured, a verified non-guest user, limited to their own events;
   * 3. otherwise the previous modes: open, development, or closed.
   */
  const guardEventWrite: express.RequestHandler = (req, res, next) => {
    const serviceToken = process.env.EVENTS_WRITE_TOKEN;
    const limit = () => {
      const retry = writeLimiter.hit(clientKey(req, res));
      if (retry !== null) return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: retry });
      next();
    };
    if (serviceToken && serviceToken.length >= 16 && bearerMatches(req.headers.authorization, serviceToken)) {
      res.locals.writer = 'service';
      return limit();
    }
    if (AUTH.mode === 'firebase') {
      const user = currentUser(res);
      if (!user) return res.status(401).json({ error: 'Sign-in required' });
      if (user.anonymous) return res.status(403).json({ error: 'Guest accounts cannot publish events' });
      res.locals.writer = 'user';
      return limit();
    }
    const mode = eventsWriteMode(process.env, IS_PRODUCTION);
    if (mode === 'closed') {
      return res.status(403).json({ error: 'Event writes are disabled on this server (set EVENTS_WRITE_TOKEN or FIREBASE_PROJECT_ID)' });
    }
    if (mode === 'token') {
      return res.status(401).json({ error: 'Missing or invalid write token' });
    }
    res.locals.writer = 'open';
    return limit();
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'nakamas',
      eventsStore: 'sqlite',
      auth: AUTH.mode,
      ts: new Date().toISOString(),
    });
  });

  // The verified identity as the server sees it (role from signed custom claims).
  app.get('/api/auth/me', (_req, res) => {
    res.json({ mode: AUTH.mode, user: currentUser(res) });
  });

  // Φ28 — friend invitations that open on any device. The card is public
  // (event, area, host first name, counts); guests' names need the host key.
  const invitesDb = openInvitesDb();
  const inviteReadLimiter = new RateLimiter(120, 60_000);
  const inviteWriteLimiter = new RateLimiter(20, 60_000);
  const limited = (limiter: RateLimiter, req: express.Request, res: express.Response) => {
    if (limiter.hit(ipKey(req)) === null) return false;
    res.status(429).json({ error: 'Rate limit exceeded' });
    return true;
  };

  app.put('/api/invites/:id', (req, res) => {
    const id = String(req.params.id);
    if (!INVITE_ID_PATTERN.test(id)) return res.status(400).json({ error: 'Invalid invite id' });
    if (limited(inviteWriteLimiter, req, res)) return;
    const card = sanitizeCard((req.body as { card?: unknown } | undefined)?.card);
    const hostKey = (req.body as { hostKey?: unknown } | undefined)?.hostKey;
    if (!card || !validHostKey(hostKey)) return res.status(400).json({ error: 'Invalid invite' });
    const result = upsertInvite(invitesDb, id, card, hostKey);
    if (result === 'forbidden') return res.status(403).json({ error: 'Not your invite' });
    res.status(result === 'created' ? 201 : 200).json({ ok: true });
  });

  app.get('/api/invites/:id', (req, res) => {
    const id = String(req.params.id);
    if (!INVITE_ID_PATTERN.test(id)) return res.status(404).json({ error: 'Not found' });
    if (limited(inviteReadLimiter, req, res)) return;
    const invite = getPublicInvite(invitesDb, id);
    if (!invite) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(invite);
  });

  app.post('/api/invites/:id/responses', (req, res) => {
    const id = String(req.params.id);
    if (!INVITE_ID_PATTERN.test(id)) return res.status(404).json({ error: 'Not found' });
    if (limited(inviteWriteLimiter, req, res)) return;
    const input = sanitizeResponse(req.body);
    if (!input) return res.status(400).json({ error: 'Invalid answer' });
    const result = addResponse(invitesDb, id, input);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'closed') return res.status(409).json({ error: 'This outing no longer takes answers' });
    if (result === 'full') return res.status(429).json({ error: 'Too many answers' });
    // The guest gets back their own answer only — never the list.
    res.status(201).json({ response: { name: result.name, status: result.status, at: result.at } });
  });

  app.get('/api/invites/:id/responses', (req, res) => {
    const id = String(req.params.id);
    const hostKey = req.get('X-Invite-Key');
    if (!INVITE_ID_PATTERN.test(id) || !validHostKey(hostKey)) return res.status(403).json({ error: 'Host key required' });
    if (limited(inviteReadLimiter, req, res)) return;
    const result = listResponses(invitesDb, id, hostKey);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not your invite' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ responses: result });
  });

  // «Ξανά μαζί» — picks stay on the server; only mutual matches come back.
  // Identity: a verified (non-guest) Firebase user. Without Firebase, local
  // development accepts the demo id the app declares; production refuses it
  // unless ALLOW_DEMO_IDENTITY=true (a public demo), because anyone could
  // claim to be anyone and so create matches between two other people.
  const seeAgainDb = openSeeAgainDb();
  const seeAgainLimiter = new RateLimiter(30, 60_000);
  const demoIdentityAllowed = AUTH.mode === 'off' && (!IS_PRODUCTION || process.env.ALLOW_DEMO_IDENTITY === 'true');
  const actorIdentities = (req: express.Request, res: express.Response): string[] => {
    const user = currentUser(res);
    if (user && !user.anonymous) return identitiesFor({ uid: user.uid, email: user.email, emailVerified: user.emailVerified });
    const declared = req.get('X-Demo-User');
    return demoIdentityAllowed && validSeeAgainId(declared) ? [declared] : [];
  };
  const actorId = (req: express.Request, res: express.Response): string | null => actorIdentities(req, res)[0] ?? null;

  app.post('/api/see-again/:eventId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const eventId = String(req.params.eventId);
    const me = actorId(req, res);
    if (!me) return res.status(401).json({ error: 'Sign-in required' });
    if (!validSeeAgainId(eventId)) return res.status(400).json({ error: 'Invalid event' });
    // Per person, so nobody can probe by sending many pick lists in a row.
    if (seeAgainLimiter.hit(`sa:${me}`) !== null) return res.status(429).json({ error: 'Rate limit exceeded' });
    const to = sanitizePicks(me, (req.body as { to?: unknown } | undefined)?.to);
    if (!to) return res.status(400).json({ error: 'Invalid picks' });
    res.json(submitPicks(seeAgainDb, eventId, me, to));
  });

  app.get('/api/see-again/matches', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const me = actorId(req, res);
    if (!me) return res.status(401).json({ error: 'Sign-in required' });
    if (limited(inviteReadLimiter, req, res)) return;
    res.json({ matches: listMatches(seeAgainDb, me) });
  });

  // Φ29 — group calls: which STUN/TURN servers browsers use to reach each
  // other. TURN credentials are short-lived (see server/calls.ts).
  const iceLimiter = new RateLimiter(30, 60_000);
  app.get('/api/calls/ice', requireUser, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (iceLimiter.hit(clientKey(req, res)) !== null) return res.status(429).json({ error: 'Rate limit exceeded' });
    const user = currentUser(res);
    res.json({ iceServers: iceServersFromEnv(process.env, user?.uid ?? 'guest') });
  });

  // Φ29 — seat holds the venue confirms through a link (no account, no partnership needed).
  const holdsDb = openTicketHoldsDb();
  const holdWriteLimiter = new RateLimiter(10, 60_000);
  app.post('/api/ticket-holds', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (limited(holdWriteLimiter, req, res)) return;
    const body = (req.body ?? {}) as { card?: unknown; hostKey?: unknown; groupId?: unknown };
    const card = sanitizeHoldCard(body.card);
    const hostKey = body.hostKey;
    if (!card || !validKey(hostKey)) return res.status(400).json({ error: 'Invalid request' });
    const groupId = typeof body.groupId === 'string' && GROUP_ID_PATTERN.test(body.groupId) ? body.groupId : undefined;
    if (groupId) {
      const identities = actorIdentities(req, res);
      if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
      if (!isRoomHost(groupId, identities)) return res.status(403).json({ error: 'Not the host' });
      const members = chatMembersOf(groupId);
      const hostId = getRoom(groupId)?.hostId;
      if (!members.length || !hostId) return res.status(403).json({ error: 'Not the host' });
      if (card.seats !== members.length) {
        return res.status(409).json({ error: 'Roster mismatch', seats: members.length, members });
      }
      if (hasActiveGroupHold(holdsDb, groupId)) return res.status(409).json({ error: 'Hold already open' });
      return res.status(201).json(createHold(holdsDb, { ...card, seats: members.length }, hostKey, new Date(), { groupId, members, hostId }));
    }
    res.status(201).json(createHold(holdsDb, card, hostKey));
  });
  const memberHold = (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const groupId = String(req.params.groupId);
    const identities = actorIdentities(req, res);
    if (!identities.length) return { error: 401 as const, body: { error: 'Sign-in required' } };
    if (!GROUP_ID_PATTERN.test(groupId)) return { error: 404 as const, body: { error: 'Not found' } };
    return { identities, groupId };
  };
  const liveOf = (groupId: string) => (userId: string) => isChatMember(groupId, userId);
  app.get('/api/ticket-holds/group/:groupId', (req, res) => {
    const parsed = memberHold(req, res);
    if ('error' in parsed) return res.status(parsed.error).json(parsed.body);
    if (limited(inviteReadLimiter, req, res)) return;
    const result = readHoldForMember(holdsDb, parsed.groupId, parsed.identities, liveOf(parsed.groupId));
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not a member' });
    res.json(result);
  });
  app.post('/api/ticket-holds/group/:groupId/pay', (req, res) => {
    const parsed = memberHold(req, res);
    if ('error' in parsed) return res.status(parsed.error).json(parsed.body);
    if (limited(holdWriteLimiter, req, res)) return;
    const holdId = (req.body as { holdId?: unknown } | undefined)?.holdId;
    if (typeof holdId !== 'string' || !HOLD_ID_PATTERN.test(holdId)) return res.status(400).json({ error: 'Hold required' });
    const result = markMemberPaid(holdsDb, parsed.groupId, parsed.identities, holdId, liveOf(parsed.groupId));
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not a member' });
    if (result === 'not_confirmed') return res.status(409).json({ error: 'Not confirmed' });
    if (result === 'mismatch') return res.status(409).json({ error: 'Hold mismatch' });
    res.json(result);
  });
  app.post('/api/ticket-holds/group/:groupId/cancel', (req, res) => {
    const parsed = memberHold(req, res);
    if ('error' in parsed) return res.status(parsed.error).json(parsed.body);
    if (limited(holdWriteLimiter, req, res)) return;
    const holdId = (req.body as { holdId?: unknown } | undefined)?.holdId;
    if (typeof holdId !== 'string' || !HOLD_ID_PATTERN.test(holdId)) return res.status(400).json({ error: 'Hold required' });
    const result = cancelHoldForGroup(holdsDb, parsed.groupId, parsed.identities, holdId);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not the host' });
    if (result === 'mismatch') return res.status(409).json({ error: 'Hold mismatch' });
    res.json({ ok: true });
  });
  app.post('/api/ticket-holds/:id/link', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const host = req.get('X-Host-Key');
    const groupId = (req.body as { groupId?: unknown } | undefined)?.groupId;
    const identities = actorIdentities(req, res);
    if (!HOLD_ID_PATTERN.test(id) || !validKey(host)) return res.status(403).json({ error: 'Host key required' });
    if (typeof groupId !== 'string' || !GROUP_ID_PATTERN.test(groupId)) return res.status(400).json({ error: 'Invalid group' });
    if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
    if (!isRoomHost(groupId, identities)) return res.status(403).json({ error: 'Not the host' });
    if (limited(holdWriteLimiter, req, res)) return;
    const members = chatMembersOf(groupId);
    const hostId = getRoom(groupId)?.hostId;
    if (!members.length || !hostId) return res.status(403).json({ error: 'Not the host' });
    const result = linkHoldToGroup(holdsDb, id, host, groupId, members, hostId);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not your hold' });
    if (result === 'conflict') return res.status(409).json({ error: 'Already linked' });
    res.json(result);
  });
  app.post('/api/ticket-holds/:id/pay', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const host = req.get('X-Host-Key');
    const identities = actorIdentities(req, res);
    if (!HOLD_ID_PATTERN.test(id) || !validKey(host)) return res.status(403).json({ error: 'Host key required' });
    if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
    if (limited(holdWriteLimiter, req, res)) return;
    const result = markPaidByHostKey(holdsDb, id, host, identities[0]);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not your hold' });
    if (result === 'not_confirmed') return res.status(409).json({ error: 'Not confirmed' });
    if (result === 'use_group') return res.status(409).json({ error: 'Use group payment' });
    res.json(result);
  });
  const chatRoomLimiter = new RateLimiter(40, 60_000);
  app.get('/api/chat-rooms/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const identities = actorIdentities(req, res);
    if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
    if (!CHAT_ID_PATTERN.test(id)) return res.status(400).json({ error: 'Invalid room' });
    if (limited(inviteReadLimiter, req, res)) return;
    const room = getRoom(id);
    if (!room) return res.status(404).json({ error: 'Not found' });
    if (!isChatMemberAny(id, identities)) return res.status(403).json({ error: 'Not a member' });
    res.json({ id: room.id, kind: room.kind, hostId: room.hostId, members: [...room.members], seats: room.members.size });
  });
  app.put('/api/chat-rooms/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const identities = actorIdentities(req, res);
    if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
    if (!CHAT_ID_PATTERN.test(id)) return res.status(400).json({ error: 'Invalid room' });
    if (limited(chatRoomLimiter, req, res)) return;
    const body = (req.body as { kind?: unknown; peerId?: unknown; memberIds?: unknown } | undefined) ?? {};
    const kind = body.kind;
    const token = bearerToken(req.get('Authorization'));
    const projectId = AUTH.mode === 'firebase' ? AUTH.projectId : undefined;
    if (kind === 'direct') {
      const peerId = body.peerId;
      if (typeof peerId !== 'string') return res.status(400).json({ error: 'Peer required' });
      const result = await ensureDirectTrusted(id, identities, peerId, { token, projectId });
      if (result === 'invalid') return res.status(400).json({ error: 'Invalid room' });
      if (result === 'forbidden') return res.status(403).json({ error: 'Not a member' });
      return res.json({ ok: true });
    }
    const extras = Array.isArray(body.memberIds)
      ? body.memberIds.filter((uid): uid is string => typeof uid === 'string')
      : [];
    const result = await ensureGroupTrusted(id, identities[identities.length - 1], {
      token,
      projectId,
      identities,
      extras,
    });
    if (result === 'invalid') return res.status(400).json({ error: 'Invalid room' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not a member' });
    res.status(result === 'created' ? 201 : 200).json({ ok: true });
  });
  app.post('/api/chat-rooms/:id/members', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const identities = actorIdentities(req, res);
    const userId = (req.body as { userId?: unknown } | undefined)?.userId;
    if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
    if (!CHAT_ID_PATTERN.test(id) || typeof userId !== 'string') return res.status(400).json({ error: 'Invalid request' });
    if (limited(chatRoomLimiter, req, res)) return;
    const result = addRoomMember(id, userId, identities);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden' || result === 'invalid') return res.status(403).json({ error: 'Not allowed' });
    res.json({ ok: true });
  });
  app.delete('/api/chat-rooms/:id/members/:userId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const userId = String(req.params.userId);
    const identities = actorIdentities(req, res);
    if (!identities.length) return res.status(401).json({ error: 'Sign-in required' });
    if (!CHAT_ID_PATTERN.test(id)) return res.status(400).json({ error: 'Invalid room' });
    if (limited(chatRoomLimiter, req, res)) return;
    const result = removeRoomMember(id, userId, identities);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not allowed' });
    res.json({ ok: true });
  });
  app.get('/api/ticket-holds/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    if (!HOLD_ID_PATTERN.test(id)) return res.status(404).json({ error: 'Not found' });
    if (limited(inviteReadLimiter, req, res)) return;
    const venue = req.get('X-Venue-Key');
    const host = req.get('X-Host-Key');
    const result = readHold(holdsDb, id, { venue: validKey(venue) ? venue : undefined, host: validKey(host) ? host : undefined });
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Key required' });
    res.json(result);
  });
  app.post('/api/ticket-holds/:id/decision', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    const venue = req.get('X-Venue-Key');
    const decision = (req.body as { decision?: unknown } | undefined)?.decision;
    if (!HOLD_ID_PATTERN.test(id) || !validKey(venue)) return res.status(403).json({ error: 'Venue key required' });
    if (decision !== 'confirmed' && decision !== 'declined') return res.status(400).json({ error: 'Invalid decision' });
    if (limited(holdWriteLimiter, req, res)) return;
    const result = decideHold(holdsDb, id, venue, decision, (req.body as { note?: unknown }).note);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not this venue' });
    if (result === 'already_decided') return res.status(409).json({ error: 'Already decided' });
    res.json(result);
  });
  app.post('/api/ticket-holds/:id/cancel', (req, res) => {
    const id = String(req.params.id);
    const host = req.get('X-Host-Key');
    if (!HOLD_ID_PATTERN.test(id) || !validKey(host)) return res.status(403).json({ error: 'Host key required' });
    if (limited(holdWriteLimiter, req, res)) return;
    const result = cancelHold(holdsDb, id, host);
    if (result === 'not_found') return res.status(404).json({ error: 'Not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'Not your hold' });
    res.json({ ok: true });
  });

  // Φ29 — loyalty metrics: anonymous counters (src/lib/loyaltyCore.ts). Browsers
  // that send Global Privacy Control or Do Not Track are not counted at all.
  const metricsDb = openMetricsDb();
  const metricsLimiter = new RateLimiter(20, 60_000);
  app.post('/api/metrics/ping', (req, res) => {
    if (process.env.METRICS_OFF === 'true' || req.get('Sec-GPC') === '1' || req.get('DNT') === '1') return res.sendStatus(204);
    if (metricsLimiter.hit(ipKey(req)) !== null) return res.sendStatus(204);
    const ping = sanitizePing(req.body);
    if (!ping) return res.status(400).json({ error: 'Invalid ping' });
    recordPing(metricsDb, ping);
    res.status(200).json({ ok: true });
  });
  app.get('/api/metrics/report', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = currentUser(res);
    const staff = user && (user.role === 'admin' || user.role === 'moderator');
    if (!staff && !(AUTH.mode === 'off' && !IS_PRODUCTION)) return res.status(403).json({ error: 'Admins only' });
    res.json(buildReport(metricsDb));
  });

  // Φ27 — live organizer calendar (Luma, adapted): calendar apps poll this
  // feed; each event says whether a group is forming. Public data only.
  const icsLimiter = new RateLimiter(60, 60_000);
  app.get('/api/calendar/organizer/:file', async (req, res) => {
    const organizerId = parseCalendarFeedId(String(req.params.file));
    if (!organizerId) return res.status(404).json({ error: 'Not found' });
    if (icsLimiter.hit(ipKey(req)) !== null) return res.status(429).json({ error: 'Rate limit exceeded' });
    try {
      const [{ buildOrganizerIcs }, { mockUsers }, { mockGroups }, { mockOutingGroups }] = await Promise.all([
        import('./src/lib/organizerCalendar.ts'),
        import('./src/data/mockUsers.ts'),
        import('./src/data/mockGroups.ts'),
        import('./src/data/mockOutings.ts'),
      ]);
      const organizer = mockUsers.find((u) => u.id === organizerId);
      const name = organizerId === 'platform' ? 'Nakamas' : organizer?.name ?? organizerId;
      const origin = `${req.protocol}://${req.get('host')}`;
      const ics = buildOrganizerIcs({ id: organizerId, name }, await listEvents(), [...mockGroups, ...mockOutingGroups], origin);
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="nakamas-${organizerId}.ics"`);
      res.setHeader('Cache-Control', 'public, max-age=900');
      res.send(ics);
    } catch (err) {
      console.error('organizer calendar', err);
      res.status(500).json({ error: 'Calendar unavailable' });
    }
  });

  // «Πριν πας» and the Home weather: forecasts through one shared cache.
  const forecastLimiter = new RateLimiter(120, 60_000);
  app.get('/api/forecast', async (req, res) => {
    if (limited(forecastLimiter, req, res)) return;
    const q = parseForecastQuery(req.query as Record<string, unknown>);
    if (!q) return res.status(400).json({ error: 'Invalid query' });
    const body = await cachedForecastBody(q.lat, q.lng);
    if (!body) return res.status(502).json({ error: 'Forecast unavailable' });
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.type('application/json').send(body);
  });

  // «Πριν πας»: driving time with traffic when a routing provider is configured.
  // No logging: the rounded origin is the person's whereabouts.
  const travelLimiter = new RateLimiter(60, 60_000);
  app.get('/api/travel-time', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!routingConfigured()) return res.status(503).json({ error: 'No routing provider' });
    if (limited(travelLimiter, req, res)) return;
    const q = parseTravelQuery(req.query as Record<string, unknown>);
    if (!q) return res.status(400).json({ error: 'Invalid query' });
    const answer = await travelTime(q);
    if (!answer) return res.status(502).json({ error: 'Route unavailable' });
    res.json(answer);
  });

  app.get('/api/events', async (_req, res) => {
    try {
      const events = await listEvents();
      res.json({
        events,
        source: 'api',
        count: events.length,
        ts: new Date().toISOString(),
      });
    } catch (err) {
      console.error('GET /api/events failed:', err);
      res.status(500).json({ error: 'Failed to load events catalog' });
    }
  });

  app.post('/api/events', guardEventWrite, async (req, res) => {
    try {
      const { ok, value, errors } = sanitizeEventInput(req.body, false);
      if (!ok) return res.status(400).json({ error: 'Invalid event', details: errors });
      // Client ids are kept so later PUTs line up, but may never overwrite an existing event.
      const requestedId = typeof req.body?.id === 'string' && EVENT_ID_PATTERN.test(req.body.id) ? req.body.id : undefined;
      if (requestedId && (await eventExists(requestedId))) {
        return res.status(409).json({ error: 'Event id already exists' });
      }
      const user = currentUser(res);
      const owned = res.locals.writer === 'user' && user ? ownEventPayload(user, value as Record<string, unknown>, true) : value;
      const event = await createEvent({ ...(owned as object), id: requestedId } as Parameters<typeof createEvent>[0]);
      res.status(201).json({ event, ts: new Date().toISOString() });
    } catch (err) {
      console.error('POST /api/events failed:', err);
      res.status(500).json({ error: 'Failed to create event' });
    }
  });

  app.put('/api/events/:id', guardEventWrite, async (req, res) => {
    try {
      if (!EVENT_ID_PATTERN.test(req.params.id)) return res.status(400).json({ error: 'Invalid event id' });
      const { ok, value, errors } = sanitizeEventInput(req.body, true);
      if (!ok) return res.status(400).json({ error: 'Invalid event', details: errors });
      let patch = value;
      const user = currentUser(res);
      if (res.locals.writer === 'user' && user) {
        const existing = await getEvent(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Event not found' });
        if (!canEditEvent(user, existing)) return res.status(403).json({ error: 'Only the organizer or a moderator can edit this event' });
        patch = ownEventPayload(user, value as Record<string, unknown>, false);
      }
      const updated = await updateEvent(req.params.id, patch);
      if (!updated) return res.status(404).json({ error: 'Event not found' });
      res.json({ event: updated, ts: new Date().toISOString() });
    } catch (err) {
      console.error('PUT /api/events/:id failed:', err);
      res.status(500).json({ error: 'Failed to update event' });
    }
  });

  app.get('/api/notifications', async (_req, res) => {
    try {
      const { mockNotifications } = await import('./src/data/mockNotifications.ts');
      res.json({ notifications: mockNotifications, ts: new Date().toISOString() });
    } catch (err) {
      console.error('GET /api/notifications failed:', err);
      res.status(500).json({ error: 'Failed to load notifications' });
    }
  });

  // ── AI Proxy (keeps GEMINI_API_KEY server-side) ─────────────────────────
  const aiLimiter = new RateLimiter(parseInt(process.env.AI_RATE_LIMIT_PER_MINUTE || '30', 10), 60_000);
  // The server picks the model; clients can no longer request arbitrary ones (audit §4 High).
  const MODELS = allowedModels(process.env);
  const COPILOT_MODEL = MODELS.copilot;
  const getServerApiKey = () => {
    const key = process.env.GEMINI_API_KEY;
    return key && !key.includes('MY_GEMINI') ? key : null;
  };
  /** Returns a retry delay (ms) when the caller exceeded the per-minute budget, else null. */
  const rateLimited = (req: express.Request, res: express.Response): number | null => aiLimiter.hit(clientKey(req, res));

  // Φ23 — copilot engine discovery (never exposes the key itself).
  app.get('/api/ai/status', (_req, res) => {
    const configured = Boolean(getServerApiKey());
    res.json({ configured, model: configured ? COPILOT_MODEL : null });
  });

  // Φ23 — copilot function calling. The client sends the tool declarations,
  // the system instruction and the conversation; tools execute client-side
  // against the user's own state, so the server only relays to Gemini.
  app.post('/api/ai/copilot', requireUser, async (req, res) => {
    const retry = rateLimited(req, res);
    if (retry !== null) return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: retry });
    const apiKey = getServerApiKey();
    if (!apiKey) return res.status(503).json({ error: 'AI proxy not configured — set GEMINI_API_KEY on the server' });

    const { system, contents, tools } = req.body ?? {};
    const size = JSON.stringify(req.body ?? {}).length;
    if (
      typeof system !== 'string' ||
      !Array.isArray(contents) ||
      contents.length === 0 ||
      contents.length > 40 ||
      !Array.isArray(tools) ||
      tools.length === 0 ||
      tools.length > 64 ||
      !tools.every(isValidToolDeclaration) ||
      !contents.every((c: unknown) => c && typeof c === 'object' && ['user', 'model'].includes((c as { role?: string }).role ?? '')) ||
      size > 120_000
    ) {
      return res.status(400).json({ error: 'Invalid copilot payload' });
    }
    try {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: COPILOT_MODEL,
        contents,
        config: {
          systemInstruction: system.slice(0, 24_000),
          tools: [{ functionDeclarations: tools }],
          temperature: 0.3,
          maxOutputTokens: 1024,
        },
      });
      const content = response.candidates?.[0]?.content;
      const functionCalls = (response.functionCalls ?? []).map((fc) => ({ id: fc.id, name: fc.name, args: fc.args ?? {} }));
      const text = functionCalls.length ? '' : (response.text ?? '');
      return res.json({ text, functionCalls, content });
    } catch (err) {
      console.error('AI copilot error:', err);
      return res.status(502).json({ error: 'Upstream AI provider error' });
    }
  });

  // Short text helpers (event blurbs, icebreakers). Prompt only: the model and
  // generation settings are fixed server-side (was client-controlled).
  app.post('/api/ai/generate', requireUser, async (req, res) => {
    const retry = rateLimited(req, res);
    if (retry !== null) return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: retry });

    const apiKey = getServerApiKey();
    if (!apiKey) {
      return res.status(503).json({ error: 'AI proxy not configured — set GEMINI_API_KEY on the server' });
    }

    const { prompt } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000) {
      return res.status(400).json({ error: '`prompt` (1–4000 characters) is required' });
    }
    try {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: MODELS.text,
        contents: prompt,
        config: { maxOutputTokens: 300, temperature: 0.7 },
      });
      return res.json({ text: response.text ?? '' });
    } catch (err) {
      console.error('AI proxy error:', err);
      return res.status(502).json({ error: 'Upstream AI provider error' });
    }
  });

  // ── Socket.IO group chat relay (dev/mock realtime) ─────────────────────
  // Identity is fixed at connection time: a socket can no longer send as
  // someone else by changing senderId per message (audit §4 High). Without
  // real sessions the handshake id is still self-declared; see docs.
  const chatLimiter = new RateLimiter(20, 10_000);
  // Φ29 — calls: one registry per server; ICE candidates come in bursts.
  const calls = new CallRegistry();
  const pendingCallJoins = new PendingCallJoinGate();
  const signalLimiter = new RateLimiter(300, 10_000);
  onMemberRemoved((roomId, userId) => {
    for (const alias of chatAliases(roomId)) {
      void io.in(alias).fetchSockets().then((sockets) => {
        for (const sock of sockets) {
          const ids = (sock.data.identities as string[] | undefined) ?? [];
          if (!ids.includes(userId)) continue;
          const rooms = sock.data.joined as Set<string> | undefined;
          rooms?.delete(alias);
          rooms?.delete(roomId);
          sock.leave(alias);
          sock.leave(`call:${alias}`);
          if (calls.leave(alias, sock.id)) {
            io.to(`call:${alias}`).emit('call_peer_left', { conversationId: alias, peerId: sock.id });
            io.to(alias).emit('call_state', calls.state(alias));
          }
        }
      });
    }
  });
  // With Firebase configured the socket identity is the verified uid; a
  // self-declared userId is only honoured in demo mode (no project id).
  io.use(async (socket, next) => {
    const raw = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    const verified = typeof raw === 'string' && verifyIdToken ? await verifyIdToken(raw) : null;
    if (AUTH.required && !verified) return next(new Error('unauthorized'));
    socket.data.user = verified;
    next();
  });
  io.on('connection', (socket) => {
    const verified = socket.data.user as AuthUser | null;
    const declared = (socket.handshake.auth as { userId?: unknown } | undefined)?.userId;
    const identities = verified
      ? identitiesFor({ uid: verified.uid, email: verified.email, emailVerified: verified.emailVerified })
      : AUTH.mode === 'off' && typeof declared === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(declared)
        ? [declared]
        : [];
    const userId = identities[0];
    const joined = new Set<string>();
    socket.data.identities = identities;
    socket.data.joined = joined;
    socket.data.userId = userId;
    const handshakeToken = typeof (socket.handshake.auth as { token?: unknown } | undefined)?.token === 'string'
      ? ((socket.handshake.auth as { token: string }).token)
      : null;
    const projectId = AUTH.mode === 'firebase' ? AUTH.projectId : undefined;
    const admitChat = async (conversationId: unknown): Promise<string | null> => {
      // Shape first (id, identity, join limit). Membership always rechecks the
      // authoritative roster so Firestore revocations drop people who were local.
      const shape = checkChatJoin(conversationId, userId, joined);
      if (!shape.ok) return null;
      const id = conversationId as string;
      if (handshakeToken && projectId) {
        return (await isChatMemberAsync(id, userId, { token: handshakeToken, projectId, identities })) ? id : null;
      }
      return isChatMemberAny(id, identities) ? id : null;
    };

    socket.on('join_room', async (conversationId: unknown) => {
      const id = await admitChat(conversationId);
      if (!id) return;
      joined.add(id);
      socket.join(id);
      // A call already going on in this chat shows up at once.
      const state = calls.state(id);
      if (state.count > 0) socket.emit('call_state', state);
    });

    // ── Φ29 group calls: relay WebRTC signaling between people in the same chat.
    const callState = (conversationId: string) => io.to(conversationId).emit('call_state', calls.state(conversationId));
    socket.on('call_join', async (data: unknown) => {
      const d = (data ?? {}) as { conversationId?: unknown; mode?: unknown };
      const conversationId = typeof d.conversationId === 'string' ? d.conversationId : '';
      const token = pendingCallJoins.begin(socket.id, conversationId);
      const id = await admitChat(conversationId);
      if (!pendingCallJoins.stillPending(socket.id, conversationId, token) || !socket.connected) return;
      if (!userId || !id) return socket.emit('call_error', { conversationId, reason: 'not_member' });
      // Signaling subscription is independent of the text transport.
      joined.add(id);
      socket.join(id);
      const mode: CallMode = d.mode === 'audio' ? 'audio' : 'video';
      const result = calls.join(id, { peerId: socket.id, userId, mode, joinedAt: Date.now() });
      if (!result.ok) return socket.emit('call_error', { conversationId: id, reason: 'full' });
      socket.join(`call:${id}`);
      socket.emit('call_peers', { conversationId: id, peers: result.peers.map(({ peerId, userId: uid }) => ({ peerId, userId: uid })) });
      socket.to(`call:${id}`).emit('call_peer_joined', { conversationId: id, peerId: socket.id, userId });
      callState(id);
    });
    socket.on('call_signal', (data: unknown) => {
      const d = (data ?? {}) as { conversationId?: unknown; to?: unknown; signal?: unknown };
      const conversationId = typeof d.conversationId === 'string' ? d.conversationId : '';
      const to = typeof d.to === 'string' ? d.to : '';
      // Both ends must be in this call; the sender's identity is the server's, never the client's.
      if (!userId || !isChatMemberAny(conversationId, identities)) return;
      if (!calls.has(conversationId, socket.id) || !calls.has(conversationId, to)) return;
      if (signalLimiter.hit(socket.id) !== null) return;
      const signal = sanitizeCallSignal(d.signal);
      if (!signal) return;
      io.to(to).emit('call_signal', { conversationId, from: socket.id, userId, signal });
    });
    const leaveCall = (conversationId: string) => {
      pendingCallJoins.cancel(socket.id, conversationId);
      if (!calls.leave(conversationId, socket.id)) return;
      socket.leave(`call:${conversationId}`);
      io.to(`call:${conversationId}`).emit('call_peer_left', { conversationId, peerId: socket.id });
      callState(conversationId);
    };
    socket.on('call_leave', (data: unknown) => {
      const conversationId = (data as { conversationId?: unknown } | null)?.conversationId;
      if (typeof conversationId === 'string') leaveCall(conversationId);
    });
    socket.on('disconnect', () => {
      pendingCallJoins.cancelAll(socket.id);
      for (const conversationId of calls.leaveAll(socket.id)) {
        io.to(`call:${conversationId}`).emit('call_peer_left', { conversationId, peerId: socket.id });
        callState(conversationId);
      }
    });

    socket.on('send_message', (data: unknown) => {
      // A verified socket always speaks as its uid (the client may know itself by a
      // linked demo id). Unverified demo sockets must declare their own id exactly.
      const payload =
        verified && data && typeof data === 'object' ? { ...(data as Record<string, unknown>), senderId: verified.uid } : data;
      const check = checkChatSend(payload, userId, joined);
      if (!check.ok) return;
      const d = data as { conversationId: string; body: string };
      if (!isChatMemberAny(d.conversationId, identities)) {
        joined.delete(d.conversationId);
        return;
      }
      if (chatLimiter.hit(socket.id) !== null) return;
      const msg: RealtimeMessage = {
        id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        conversationId: d.conversationId,
        senderId: userId as string,
        body: d.body.trim(),
        createdAt: new Date().toISOString(),
      };
      io.to(d.conversationId).emit('receive_message', msg);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true' || Boolean(process.env.APPLET_ID);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Nakamas server http://localhost:${PORT} (API + WS + Vite)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
