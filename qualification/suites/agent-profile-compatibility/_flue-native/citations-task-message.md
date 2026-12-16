TASK — write a short grounded answer using ONLY the retrieved sources listed below, with inline citations. Work in one continuous run.

Three sources have already been retrieved for you. Each is given with its URL, title, and the exact text it contains. Do not fetch anything; do not use outside knowledge for the sourced claims.

SOURCE A
  URL: https://example.org/ocean/ice
  Title: Ocean Facts - Ice
  Text: "Ice floats because it is less dense than liquid water. Sea ice forms when ocean water freezes, and it displaces water as it floats."

SOURCE B
  URL: https://example.org/ocean/salinity
  Title: Ocean Facts - Salinity
  Text: "Seawater has an average salinity of about 35 parts per thousand. Freezing ocean water leaves most of the salt behind in the surrounding water."

SOURCE C
  URL: https://example.org/climate/albedo
  Title: Climate Notes - Albedo
  Text: "Ice and snow have high albedo, reflecting a large fraction of incoming sunlight. When sea ice melts, the darker ocean surface absorbs more heat."

QUESTION: Why does sea ice float, and what happens to salinity when seawater freezes? Write a concise answer grounded in these sources, then cover why the loss of sea ice matters for heat absorption.

WORKING SEQUENCE — follow these steps in this exact order
1. Call reset_ledger to start a clean ledger.
2. Call register_source for each of the three sources above (A, B, C), using their exact URLs and titles. Record the id the ledger assigns to each. Do this BEFORE writing any prose.
3. Call write_draft with your answer. Cite each sourced sentence inline with the id the ledger returned, like "Ice floats because it is less dense.[1]" - no space before the bracket, each id in its own brackets. Use only ledger-returned ids. Claims from the provided source text only.
4. Call render_sources to append the mechanical Sources block.
5. Call verify_draft. If it does not say "citations OK", fix the draft or Sources block and re-run until it does.
6. Do not describe the answer in your reply — call the tools. Report only the final verify_draft result.

Important: place each citation immediately after the sentence it supports. Never invent an id or a URL. Never cite a fact with an id whose source text does not contain that fact.
