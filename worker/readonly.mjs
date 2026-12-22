import {digest} from './digest.mjs';

/**
 * What a read-only verification session may see. This site holds one person's
 * photos, so the role gets the shape of the data, never the content: photos become
 * placeholders, text keeps only its length, and ids are replaced. Fields are
 * listed, so a field added later stays hidden until someone lists it here.
 */

// Raw Ed25519 public keys of the AgentOps broker by key id. They are not secret.
export const BROKER_KEYS = {k1: 'lI0X2ZBagKBPqFRhTLLk5F1yBxRkYXXhFhSMN0_-JZA'};
const BROKER_TOKEN = /^ed1\.([A-Za-z0-9_-]{1,1024})\.([A-Za-z0-9_-]{86})$/;
const BROKER_MAX_TTL_SECONDS = 300;

const base64Url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Claims of a valid broker session for this origin, otherwise null. */
export async function brokerSession(token, origin, keys = BROKER_KEYS) {
  const parts = BROKER_TOKEN.exec(token);
  if (!parts) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(base64Url(parts[1])));
    if (typeof claims?.kid !== 'string' || !Object.hasOwn(keys, claims.kid)) return null;
    const key = await crypto.subtle.importKey('raw', base64Url(keys[claims.kid]), {name: 'Ed25519'}, false, ['verify']);
    const signed = new TextEncoder().encode(`ed1.${parts[1]}`);
    if (!(await crypto.subtle.verify('Ed25519', key, base64Url(parts[2]), signed))) return null;
    const {iss, role, aud, iat, exp} = claims, now = Math.floor(Date.now() / 1000);
    if (iss !== 'agentops-broker' || role !== 'readonly_verify' || aud !== origin) return null;
    if (!Number.isInteger(iat) || !Number.isInteger(exp)) return null;
    if (iat > now + 60 || exp <= now || exp <= iat || exp - iat > BROKER_MAX_TTL_SECONDS) return null;
    return claims;
  } catch {
    return null;
  }
}

const words = (text) => new Set(text.trim().split(/\s+/));
// Numbers, flags and fixed codes. Strings must also look like a code.
const PLAIN = words(`
  adaptive adaptivePublishing analysisLimit analyzed approvalSource aspect at autoPublishHour autoPublishWeekday
  autoRefresh backend backlogPaused batches canRecover captionGrounded captionLanguage category checkedAt cleanupEnabled
  code complete configured confirmedCount connected created draftLimit enabled error expires frequency full githubConfigured
  historyCoverage hour httpStatus lastAt lastRenewedAt lastRun legacyPreviews limitBytes locationGrounded login maxPhotos
  microsoftConfigured mode monthDay nextAt nextRun now onedriveConnected pausedReason pending pendingCount pendingLimit phase
  photos posts processed proposalCount publishMode publishingEnabled range readLimit readonlyVerify reads refreshState
  retentionDays retryAfterMs reviewMode scheduled stage status stopRequested total trashedAt uniquePhotos usedBytes version
  warning weekday writeLimit writes x y`);
const TEXT = words('alt caption flags folder hashtags locationHint mediaId note reason title username');
const IDS = words('coverPhotoId draftId duplicateIds id photoId');
const NESTED = words(`active cleanup crossReview failure frame instagram matching ownerFeedback photos progress publication
  publishingIssue publishingSchedule records screens selection settings storage strictReviewEvidence temporaryCleanup user`);
const CODE = /^[A-Za-z0-9_:.-]{1,64}$/;

/** Same length and line breaks, no words. */
export const maskText = (text) => text.replace(/\p{L}|\p{N}/gu, (c) => (/\p{N}/u.test(c) ? '0' : /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(c) ? '字' : 'x'));
const alias = async (id) => (await digest(new TextEncoder().encode(`readonly:${id}`))).slice(0, 24);
const each = (value, change) => (Array.isArray(value) ? Promise.all(value.map(change)) : change(value));

async function maskField(name, value) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return PLAIN.has(name) ? value : undefined;
  if (TEXT.has(name)) return each(value, (v) => (typeof v === 'string' ? maskText(v) : null));
  if (IDS.has(name)) return each(value, (v) => (typeof v === 'string' ? alias(v) : null));
  if (typeof value === 'object') return NESTED.has(name) ? maskReadonly(value) : undefined;
  return PLAIN.has(name) && CODE.test(value) ? value : undefined;
}

export async function maskReadonly(value) {
  if (Array.isArray(value)) return Promise.all(value.map(maskReadonly));
  if (!value || typeof value !== 'object') return null;
  const fields = await Promise.all(Object.entries(value).map(async ([name, v]) => [name, await maskField(name, v)]));
  return Object.fromEntries(fields.filter(([, v]) => v !== undefined));
}

/** A neutral picture in one of two shapes, so layouts are still exercised. */
function placeholder(id) {
  const tall = [...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 3 === 0;
  const [w, h] = tall ? [800, 1200] : [1200, 800];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#8fa3a0"/><path d="M0 ${h}L${w * 0.4} ${h * 0.45}L${w * 0.62} ${h * 0.7}L${w * 0.78} ${h * 0.55}L${w} ${h * 0.8}V${h}Z" fill="#5f7673"/><circle cx="${w * 0.75}" cy="${h * 0.25}" r="${w * 0.06}" fill="#dfe6e4"/></svg>`;
  return new Response(svg, {headers: {'Content-Type': 'image/svg+xml'}});
}

const PHOTO_ROUTES = [/^\/api\/photos\/([A-Za-z0-9_-]{1,128})$/, /^\/api\/publish\/[^/]+\/[^/]+\/images\/([A-Za-z0-9_-]{1,128})$/];
const DATA_ROUTES = new Set(['/api/session', '/api/drafts', '/api/history', '/api/history/matches', '/api/jobs', '/api/settings']);

/** Answers an /api/ GET for the read-only role; `load` runs the normal route. */
export async function readonlyResponse(path, load, forbidden) {
  for (const route of PHOTO_ROUTES) {
    const match = route.exec(path);
    if (match) return placeholder(match[1]);
  }
  if (!DATA_ROUTES.has(path)) return forbidden();
  const answer = await load();
  return Response.json(await maskReadonly(await answer.json()), {status: answer.status});
}
