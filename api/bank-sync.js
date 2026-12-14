import {timingSafeEqual} from 'node:crypto';
import {bankAction} from './_money.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const token=process.env.CRON_SECRET;
  const expected=Buffer.from('Bearer '+token);
  const supplied=Buffer.from(String(req.headers.authorization||''));
  if(req.method!=='GET'||!token||expected.length!==supplied.length||!timingSafeEqual(expected,supplied)){
    return res.status(401).end();
  }
  try{
    const {status}=await bankAction('sync');
    return res.status(status==='connected'?200:503).json({status});
  }catch{
    return res.status(503).json({error:'Sync unavailable'});
  }
}
