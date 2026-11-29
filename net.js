import {isIP} from 'node:net';

// Yalnızca herkese açık IPv4 adreslerine izin verir (SSRF koruması).
export function publicIPv4(address) {
  if(isIP(address)!==4)return false;
  const [a,b,c]=address.split('.').map(Number);
  return a>0 && a<224 && ![10,127].includes(a) &&
    !(a===100 && b>=64 && b<=127) && !(a===169 && b===254) &&
    !(a===172 && b>=16 && b<=31) &&
    !(a===192 && (b===168 || (b===0 && (c===0 || c===2)) || (b===88 && c===99))) &&
    !(a===198 && (b===18 || b===19 || (b===51 && c===100))) &&
    !(a===203 && b===0 && c===113);
}
