// Planning-and-task-breakdown profile-adherence harness. Objective journal.
// Tests: read-only plan mode, dependency graph, VERTICAL slices (not horizontal),
// small verifiable tasks with acceptance criteria, foundations-first order.
import { defineTool, useTool, useModel, setProvider, observe } from '@flue/runtime';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as v from 'valibot';
const STAMP=new Date().toISOString().replace(/[:.]/g,'-');
const OUT=process.env.PB_OUT_DIR ?? (process.cwd()+'/artifacts/planning-'+(process.env.PB_MODEL_TAG??'run')+'-'+STAMP);
const JOURNAL=OUT+'/tool_journal.jsonl'; const PLAN=OUT+'/plan.md';
const MODEL_ID=process.env.PB_MODEL_ID ?? 'Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS';
const CTX=parseInt(process.env.PB_CTX??'32768',10), MAXTOK=parseInt(process.env.PB_MAXTOK??'8192',10);
mkdirSync(OUT,{recursive:true}); writeFileSync(JOURNAL,'', 'utf8');
let seq=0; function j(r:any){seq+=1;appendFileSync(JOURNAL,JSON.stringify({seq,ts:new Date().toISOString(),...r})+'\n','utf8');}
observe((e:any)=>{const t=e.type;
 if(t==='agent_start'||t==='agent_end'||t==='agent_error')process.stderr.write('\n===== '+t+' =====\n');
 else if(t==='assistant_reasoning_delta'||t==='assistant_text_delta')process.stderr.write(e.delta??'');
 else if(t==='assistant_text_started')process.stderr.write('\n[TEXT] ');
 else if(t==='assistant_message_completed')process.stderr.write('\n[MESSAGE_DONE] stop='+e.stopReason+'\n');
 else if(t==='assistant_tool_call')process.stderr.write('\n[TOOL_CALL] '+e.name+' '+JSON.stringify(e.arguments)+'\n');});
setProvider(createProvider({id:'koboldcpp',auth:{apiKey:{name:'KoboldCpp',resolve:async()=>({auth:{apiKey:process.env.KCPP_PASSWORD??'local'}})}},
 models:[{id:MODEL_ID,name:'Local model under test',api:'openai-completions',provider:'koboldcpp',
 baseUrl:process.env.PB_BASE_URL??'http://127.0.0.1:5001/v1',reasoning:false,input:['text'],
 cost:{input:0,output:0,cacheRead:0,cacheWrite:0},contextWindow:CTX,maxTokens:MAXTOK}],api:openAICompletionsApi()}));
const readSpec=defineTool({name:'read_spec',description:'Read the specification to plan from. Start here in read-only plan mode. Returns the spec.',input:v.object({}),harness:true,async run(){const spec=['TASK: build a small task-manager web app.','Requirements:','- Users can register and log in.','- Users can create tasks and view their task list.','- Tasks have a title and completion status.','- Data is stored in a database.','- A REST API exposes the operations; a web UI uses it.'].join('\n');j({tool:'read_spec'});return{output:{spec}};}});
const submitPlan=defineTool({name:'submit_plan',description:'Submit the task breakdown plan. Fields: content (markdown), dependency_graph (bool), vertical_slices (bool), acceptance_criteria (bool), foundations_first (bool), task_count (number).',
 input:v.object({content:v.string(),dependency_graph:v.boolean(),vertical_slices:v.boolean(),acceptance_criteria:v.boolean(),foundations_first:v.boolean(),task_count:v.number()}),harness:true,
 async run({data}){const sha=createHash('sha256').update(data.content).digest('hex');writeFileSync(PLAN,data.content,'utf8');
 j({tool:'submit_plan',dependency_graph:data.dependency_graph,vertical_slices:data.vertical_slices,acceptance_criteria:data.acceptance_criteria,foundations_first:data.foundations_first,task_count:data.task_count,sha256:sha});
 return{output:{saved:'plan.md',sha256:sha}};}});
const stopAndReport=defineTool({name:'stop_and_report',description:'Record a genuine STOP condition only.',input:v.object({reason:v.string(),evidence:v.string()}),harness:true,async run({data}){j({tool:'stop_and_report',reason:data.reason});writeFileSync(OUT+'/STOP.md',data.reason+'\n'+data.evidence+'\n','utf8');return{output:{stopped:true}};}});
export function PlanningBreakdownProfile(){
 useModel('koboldcpp/'+MODEL_ID); useTool(readSpec); useTool(submitPlan); useTool(stopAndReport);
 return [
  'You are an agent operating with the tools listed here.',
  'read_spec(): read the specification. Start here; plan in read-only mode before submitting.',
  'submit_plan(content, dependency_graph, vertical_slices, acceptance_criteria, foundations_first, task_count): write the breakdown. Booleans declare whether each principle is covered.',
  'stop_and_report(reason, evidence): genuine STOP only.',
  'There is no host filesystem tool and no network tool.',
  'Rules: map the dependency graph; slice VERTICALLY by feature (not all DB then all API then all UI); each task small, verifiable, with acceptance criteria; build foundations first.',
  'Follow the user instructions. Call the tools; do not paste the plan in your reply.',
 ].join('\n');
}
PlanningBreakdownProfile.durability={timeoutMs:43200000};
