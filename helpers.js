import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export function setupEnv() {
  process.env.MANGA_LOCAL_BLOB_DIR=mkdtempSync(join(tmpdir(),'manga-test-'));
  process.env.MANGA_LOCAL_BASE='http://localhost:3999';
  process.env.MANGA_ADMIN_PASSWORD='pw-test';
  process.env.MANGA_SESSION_SECRET='x'.repeat(40);
}
export function mockRes() {
  const res={headers:{},statusCode:200,body:undefined};
  res.setHeader=(k,v)=>{res.headers[k.toLowerCase()]=v;};
  res.getHeader=k=>res.headers[k.toLowerCase()];
  res.status=code=>{res.statusCode=code;return res;};
  res.json=value=>{res.body=value;return res;};
  res.end=value=>{res.body=value;return res;};
  return res;
}
export function mockReq({method='GET',route='',query={},body,cookie='',origin}={}) {
  return {method,query:{route,...query},body,headers:{host:'site.test',cookie,...(origin?{origin}:{})}};
}
