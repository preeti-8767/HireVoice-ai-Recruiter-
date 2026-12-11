const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'.env'),quiet:true});
const Job=require('./models/Job');
(async()=>{
  let mongoose;
  if(process.env.DATA_STORE==='mongo'){mongoose=require('mongoose');await mongoose.connect(process.env.MONGO_URI);}
  if(!await Job.findOne({title:'AI Engineer'}))await Job.create({title:'AI Engineer',department:'Engineering',description:'Build reliable production RAG, voice and agentic workflows. Own evaluation, latency and measurable customer impact. Collaborate with peers and respond to critical feedback.',requiredSkills:['Python','RAG','NLP','LangChain','SQL'],minExperience:2,location:'Hinjawadi, Pune',workMode:'Hybrid',salaryRange:'15–22 LPA'});
  console.log('AI Engineer sample role ready.');
  if(mongoose)await mongoose.disconnect();
})().catch(e=>{console.error(e.message);process.exitCode=1;});
