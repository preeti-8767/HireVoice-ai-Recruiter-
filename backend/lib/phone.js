const crypto = require('node:crypto');
const Interview = require('../models/Interview');
function configured() { return ['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM_NUMBER','PUBLIC_BASE_URL'].every(k=>process.env[k]); }
async function dial(interview, phone) {
  if (!configured()) throw new Error('Configure Twilio credentials, a voice number and PUBLIC_BASE_URL before calling.');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Phone must use international format, for example +919876543210.');
  const response=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Calls.json`,{
    method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:'Basic '+Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({To:phone,From:process.env.TWILIO_FROM_NUMBER,Url:`${process.env.PUBLIC_BASE_URL.replace(/\/$/,'')}/api/phone/${interview._id}/welcome`,StatusCallback:`${process.env.PUBLIC_BASE_URL.replace(/\/$/,'')}/api/phone/${interview._id}/status`,StatusCallbackEvent:'completed'})
  });
  const result=await response.json(); if(!response.ok)throw new Error(result.message||'Phone provider rejected the call.');
  interview.callSid=result.sid; interview.callStatus=result.status; await interview.save(); return result;
}
function verify(req) {
  if(!configured())return false;
  let value=process.env.PUBLIC_BASE_URL.replace(/\/$/,'')+req.originalUrl;
  for(const key of Object.keys(req.body).sort())value+=key+req.body[key];
  const expected=crypto.createHmac('sha1',process.env.TWILIO_AUTH_TOKEN).update(value).digest('base64');
  const actual=req.get('X-Twilio-Signature')||'';
  return actual.length===expected.length&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
module.exports={configured,dial,verify};
