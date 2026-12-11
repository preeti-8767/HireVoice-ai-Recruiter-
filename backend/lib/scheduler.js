const Interview=require('../models/Interview');
const Candidate=require('../models/Candidate');
const {configured,dial}=require('./phone');
function startScheduler(){
  let running=false;
  const timer=setInterval(async()=>{
    if(running||process.env.AUTO_CALL!=='true'||!configured())return;
    running=true;
    try{
      const pending=await Interview.find({status:'Scheduled',interviewMode:'Phone'});
      for(const i of pending){
        if(i.callSid||i.callStatus==='dispatch-failed'||(i.scheduledAt&&i.scheduledAt>new Date()))continue;
        const c=await Candidate.findById(i.candidateId);
        try{await dial(i,c.phone);}catch(e){i.callStatus='dispatch-failed';i.hrNotes=e.message;await i.save();}
      }
    }catch(error){console.error('Phone scheduler:',error.message);}finally{running=false;}
  },15000);timer.unref();return timer;
}
module.exports={startScheduler};
