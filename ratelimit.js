// Basit bellek içi hız sınırlayıcı (örnek başına). Kaba kuvvet girişlerini yavaşlatır.
const buckets=new Map();
export function clientIp(req) {
  return String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
}
export function blocked(key,now=Date.now()) {
  const bucket=buckets.get(key);
  return !!bucket && bucket.until>now;
}
export function fail(key,{limit=8,windowMs=600000,now=Date.now()}={}) {
  const bucket=buckets.get(key)&&buckets.get(key).reset>now?buckets.get(key):{count:0,reset:now+windowMs,until:0};
  bucket.count++;
  if(bucket.count>=limit)bucket.until=now+windowMs;
  buckets.set(key,bucket);
  if(buckets.size>5000)for(const [k,v] of buckets)if(v.reset<=now)buckets.delete(k);
}
export const success=key=>buckets.delete(key);
export const reset=()=>buckets.clear();
