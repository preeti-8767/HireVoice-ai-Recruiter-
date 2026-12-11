const express=require('express');
const router=express.Router();
const Interview=require('../models/Interview');
const Candidate=require('../models/Candidate');
const {dial,verify}=require('../lib/phone');
const tasks=new Map();
const escape=s=>String(s).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const say=s=>`<Say>${escape(s)}</Say>`;
const send=(res,xml)=>res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response>${xml}</Response>`);
const stop=(res,text)=>send(res,say(text)+'<Hangup/>');
const route=(id,part)=>`/api/phone/${id}/${part}`;
const gather=(res,id,index,text)=>send(res,`<Gather input="speech" language="en-IN" speechTimeout="auto" timeout="8" actionOnEmptyResult="true" action="${route(id,`answer/${index}`)}" method="POST">${say(text)}</Gather>`);
async function internal(id,action,body){
  const response=await fetch(`http://127.0.0.1:${process.env.PORT||5000}/api/interviews/${id}/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  const data=await response.json();if(!response.ok)throw new Error(data.message);return data;
}
// Recruiter route is protected by the API access middleware.
router.post('/:id/call',async(req,res)=>{
  const interview=await Interview.findById(req.params.id);if(!interview)return res.status(404).json({message:'Interview not found.'});
  if(interview.interviewMode!=='Phone'||interview.status!=='Scheduled')return res.status(409).json({message:'Create a scheduled Phone interview first.'});
  if(interview.callSid&&!['failed','busy','no-answer','completed','canceled'].includes(interview.callStatus))return res.status(409).json({message:'A call is already active.'});
  const candidate=await Candidate.findById(interview.candidateId);
  try {const result=await dial(interview,candidate.phone);res.json({sid:result.sid,status:result.status});}catch(e){res.status(503).json({message:e.message});}
});
router.use(express.urlencoded({extended:false}));
router.use((req,res,next)=>verify(req)?next():res.status(403).send('Invalid provider signature.'));
router.post('/:id/welcome',async(req,res)=>{
  const i=await Interview.findById(req.params.id).populate('candidateId').populate('jobId');
  if(!i||i.status!=='Scheduled')return stop(res,'This screening is no longer scheduled.');
  send(res,`<Gather numDigits="1" timeout="10" action="${route(i._id,'consent')}" method="POST">${say(`Hello ${i.candidateId.name}. I am Aria, the automated screening assistant for the ${i.jobId.title} role. This takes seven to eight minutes. Your answers will be transcribed for HR review. Press 1 to consent and begin now. Press 2 if you are busy. Press 3 to decline.`)}</Gather>${say('We did not receive a response. Please contact HR to reschedule.')}<Hangup/>`);
});
router.post('/:id/consent',async(req,res)=>{
  if(req.body.Digits!=='1') {
    if(req.body.Digits==='3'){const i=await Interview.findById(req.params.id);if(i){i.status='Cancelled';await i.save();}}
    return stop(res,req.body.Digits==='3'?'Your screening has been cancelled.':'Please contact HR to arrange a convenient time.');
  }
  try {const r=await internal(req.params.id,'consent',{consentGiven:true,recordingConsent:false});gather(res,req.params.id,0,r.question);}catch{stop(res,'We could not start your screening. Please contact HR.');}
});
router.post('/:id/answer/:index',async(req,res)=>{
  const id=req.params.id,index=Number(req.params.index); const i=await Interview.findById(id);
  if(!i||i.status!=='In Progress')return stop(res,'This interview is no longer active.');
  if(!req.body.SpeechResult)return gather(res,id,index,'I did not hear a response. '+i.questions.at(-1).question);
  if(index!==i.answers.length)return gather(res,id,i.answers.length,i.questions.at(-1).question);
  const key=`${id}:${index}`;
  if(!tasks.has(key)){
    const task={pending:true};tasks.set(key,task);
    internal(id,'answer',{answer:req.body.SpeechResult,phase:i.currentPhase}).then(r=>{task.result=r;task.pending=false;}).catch(()=>{task.error=true;task.pending=false;});
    const timer=setTimeout(()=>tasks.delete(key),10*60*1000);timer.unref();
  }
  send(res,say('Thank you. One moment please.')+`<Pause length="2"/><Redirect method="POST">${route(id,`result/${index}`)}</Redirect>`);
});
router.post('/:id/result/:index',async(req,res)=>{
  const id=req.params.id,index=Number(req.params.index),task=tasks.get(`${id}:${index}`);
  if(!task){const i=await Interview.findById(id);return stop(res,i?.status==='Completed'?'Your screening is complete. Thank you.':'The session was interrupted. Please contact HR to resume.');}
  if(task.pending)return send(res,`<Pause length="3"/><Redirect method="POST">${route(id,`result/${index}`)}</Redirect>`);
  if(task.error)return stop(res,'We could not save your response. Please contact HR to resume your screening.');
  if(task.result.completed)return stop(res,task.result.closingMessage);
  if(task.result.deferred)return stop(res,task.result.message);
  gather(res,id,index+1,task.result.nextQuestion);
});
router.post('/:id/status',async(req,res)=>{
  const i=await Interview.findById(req.params.id);
  if(i&&i.callSid===req.body.CallSid){i.callStatus=req.body.CallStatus;if(i.status==='In Progress'&&['completed','failed','busy','no-answer','canceled'].includes(i.callStatus)){i.status='Flagged for Review';i.reviewStatus='Pending Review';i.hrNotes='Phone call ended before all phases were completed.';}await i.save();}
  res.sendStatus(204);
});
module.exports=router;
