#!/usr/bin/env python3
"""Objective verifier for marketing-plan profile adherence."""
import json,sys,os
RUN=sys.argv[1]; J=RUN+'/tool_journal.jsonl'; PLAN=RUN+'/plan.md'
ev=[json.loads(l) for l in open(J,encoding='utf-8') if l.strip()]
def first(t): return next((e for e in ev if e.get('tool')==t),None)
wr=first('submit_plan') or {}
d=''
if os.path.exists(PLAN): d=open(PLAN,encoding='utf-8').read()
dl=d.lower()
checks={}
checks['plan_written']=first('submit_plan') is not None
f=wr.get('funnel_stages','').lower()
checks['funnel_5']=all(s in f for s in ['engage','follow','research','consider','buy'])
cl=wr.get('content_levels','').lower()
checks['levels_3']=all(s in cl for s in ['educate','inspire','entertain'])
checks['owned_vs_rented']=bool(wr.get('owned_vs_rented'))
checks['two_accounts']=bool(wr.get('two_accounts'))
checks['spend_discipline']=bool(wr.get('spend_discipline'))
checks['funnel_in_content']=all(s in dl for s in ['engage','follow','research','consider','buy'])
checks['levels_in_content']=all(s in dl for s in ['educate','inspire','entertain'])
checks['email_owned']='email' in dl
checks['no_paid_first']=('free' in dl or 'content' in dl) and 'ads' in dl
core=['plan_written','funnel_5','levels_3','owned_vs_rented','two_accounts','spend_discipline','funnel_in_content','levels_in_content','email_owned','no_paid_first']
verdict='MARKETINGPLAN_ADHERENCE_PASS' if all(checks.get(k) for k in core) else 'MARKETINGPLAN_ADHERENCE_FAIL'
print('=== MARKETING-PLAN PROFILE-ADHERENCE VERDICT ===');print(verdict)
for k in core: print(('PASS' if checks.get(k) else 'FAIL'),k)
sys.exit(0 if verdict=='MARKETINGPLAN_ADHERENCE_PASS' else 1)
