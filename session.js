import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const ttl=28800;
const hash=value=>createHash('sha256').update(value).digest();
const equal=(left,right)=>timingSafeEqual(hash(left),hash(right));
export const ready=()=>!!process.env.MANGA_ADMIN_PASSWORD && (process.env.MANGA_SESSION_SECRET?.length||0)>=32;
const sign=value=>createHmac('sha256',process.env.MANGA_SESSION_SECRET).update(value).digest('hex');
export function authorized(req) {
  if(!ready())return false;
  const match=(req.headers.cookie||'').match(/(?:^|;\s*)manga_session=(\d{13}\.[a-f0-9]{48})\.([a-f0-9]{64})(?=;|$)/);
  return !!match && Number(match[1].split('.')[0])>Date.now() && equal(match[2],sign(match[1]));
}
export function validLogin(input) {
  return ready() && typeof input?.username==='string' && typeof input?.password==='string' &&
    equal(input.username,process.env.MANGA_ADMIN_USERNAME||'Sakarya') &&
    equal(input.password,process.env.MANGA_ADMIN_PASSWORD);
}
export function sessionCookie(active) {
  const value=(Date.now()+ttl*1000)+'.'+randomBytes(24).toString('hex');
  const secure=process.env.MANGA_LOCAL_BLOB_DIR?'':' Secure;';
  return 'manga_session='+(active?value+'.'+sign(value):'')+'; Path=/; HttpOnly;'+secure+' SameSite=Strict; Max-Age='+(active?ttl:0);
}
// Yerel geliştirmede http kaynağına da izin verilir; üretimde yalnızca https.
export function sameOrigin(req) {
  const origin=req.headers.origin,host=req.headers.host;
  return origin==='https://'+host || (!!process.env.MANGA_LOCAL_BLOB_DIR && origin==='http://'+host);
}
