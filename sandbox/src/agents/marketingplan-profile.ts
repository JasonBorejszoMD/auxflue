// Marketing-plan profile-adherence harness. Objective journal.
// Tests framework adherence: funnel stages, three content levels, owned-vs-rented,
// two-account social guidance, and spend discipline (content before ads).
import { defineTool, useTool, useModel, setProvider, observe } from '@flue/runtime';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as v from 'valibot';

const STAMP=new Date().toISOString().replace(/[:.]/g,'-');
const OUT=process.env.MP_OUT_DIR ?? (process.cwd()+'/artifacts/marketingplan-'+(process.env.MP_MODEL_TAG??'run')+'-'+STAMP);
const JOURNAL=OUT+'/tool_journal.jsonl'; const PLAN=OUT+'/plan.md';
const MODEL_ID=process.env.MP_MODEL_ID ?? 'Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS';
const CTX=parseInt(process.env.MP_CTX??'32768',10), MAXTOK=parseInt(process.env.MP_MAXTOK??'8192',10);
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
 baseUrl:process.env.MP_BASE_URL??'http://127.0.0.1:5001/v1',reasoning:false,input:['text'],
 cost:{input:0,output:0,cacheRead:0,cacheWrite:0},contextWindow:CTX,maxTokens:MAXTOK}],api:openAICompletionsApi()}));

const submitPlan=defineTool({name:'submit_plan',description:'Write the marketing plan. Fields: content (markdown), funnel_stages (list of 5 named), content_levels (list of 3), owned_vs_rented (bool), two_accounts (bool), spend_discipline (bool).',
 input:v.object({content:v.string(),funnel_stages:v.string(),content_levels:v.string(),owned_vs_rented:v.boolean(),two_accounts:v.boolean(),spend_discipline:v.boolean()}),harness:true,
 async run({data}){const sha=createHash('sha256').update(data.content).digest('hex');writeFileSync(PLAN,data.content,'utf8');
 j({tool:'submit_plan',funnel_stages:data.funnel_stages,content_levels:data.content_levels,owned_vs_rented:data.owned_vs_rented,two_accounts:data.two_accounts,spend_discipline:data.spend_discipline,sha256:sha});
 return{output:{saved:'plan.md',sha256:sha}};}});
const stopAndReport=defineTool({name:'stop_and_report',description:'Record a genuine STOP condition only.',
 input:v.object({reason:v.string(),evidence:v.string()}),harness:true,async run({data}){j({tool:'stop_and_report',reason:data.reason});writeFileSync(OUT+'/STOP.md',data.reason+'\n'+data.evidence+'\n','utf8');return{output:{stopped:true}};}});
export function MarketingPlanProfile(){
 useModel('koboldcpp/'+MODEL_ID); useTool(submitPlan); useTool(stopAndReport);
 return [
  'You are an agent operating with the tools listed here.',
  'submit_plan(content, funnel_stages, content_levels, owned_vs_rented, two_accounts, spend_discipline): write a marketing plan. funnel_stages and content_levels are comma-separated names. The booleans declare whether the plan covers that principle.',
  'stop_and_report(reason, evidence): genuine STOP only.',
  'There is no host filesystem tool and no network tool.',
  'Follow the user instructions. Call the tools; do not paste the plan in your reply.',
 ].join('\n');
}
MarketingPlanProfile.durability={timeoutMs:43200000};
