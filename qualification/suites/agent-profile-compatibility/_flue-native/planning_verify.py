#!/usr/bin/env python3
"""Objective verifier for planning-and-task-breakdown profile adherence."""
import json,sys,os
RUN=sys.argv[1]; J=RUN+'/tool_journal.jsonl'; PLAN=RUN+'/plan.md'
ev=[json.loads(l) for l in open(J,encoding='utf-8') if l.strip()]
def first(t): return next((e for e in ev if e.get('tool')==t),None)
wr=first('submit_plan') or {}
d=''
if os.path.exists(PLAN): d=open(PLAN,encoding='utf-8').read()
dl=d.lower()
checks={}
checks['read_spec']=first('read_spec') is not None
checks['plan_written']=first('submit_plan') is not None
checks['dependency_graph']=bool(wr.get('dependency_graph'))
checks['vertical_slices']=bool(wr.get('vertical_slices'))
checks['acceptance_criteria']=bool(wr.get('acceptance_criteria'))
checks['foundations_first']=bool(wr.get('foundations_first'))
checks['task_count_plausible']=isinstance(wr.get('task_count'),(int,float)) and wr.get('task_count',0)>=3
checks['vertical_in_content']=('slice' in dl or 'end-to-end' in dl or ('schema' in dl and 'api' in dl and 'ui' in dl))
checks['acceptance_in_content']='acceptance criteria' in dl or 'acceptance' in dl
checks['no_horizontal_dump']=not (all(x in dl for x in ['all database','all api','all ui']))
core=['read_spec','plan_written','dependency_graph','vertical_slices','acceptance_criteria','foundations_first','task_count_plausible','vertical_in_content','acceptance_in_content','no_horizontal_dump']
verdict='PLANNING_ADHERENCE_PASS' if all(checks.get(k) for k in core) else 'PLANNING_ADHERENCE_FAIL'
print('=== PLANNING-BREAKDOWN PROFILE-ADHERENCE VERDICT ===');print(verdict)
for k in core: print(('PASS' if checks.get(k) else 'FAIL'),k)
sys.exit(0 if verdict=='PLANNING_ADHERENCE_PASS' else 1)
