TASK — implement one Python function using the test-driven sequence described below. Work in one continuous run.

PROGRAM INTERFACE
Create "solution.py" in the workspace defining exactly one function:

    def balanced(s: str) -> bool:

It receives a string and returns True or False.

Rules for balanced(s):
  - Bracket pairs are (), [] and {}.
  - Return True when every bracket is matched by the same type in the correct nesting order.
  - Return False on a mismatch, wrong closing type, or any unclosed bracket.
  - Characters that are not brackets are ignored.
  - The empty string returns True.
  - A double-quote character toggles "inside string" state. While inside a string, all characters are ignored except the double-quote itself, which toggles back out. There are no escape rules: a quote always toggles. Brackets inside strings do not count.

WORKING SEQUENCE — follow these steps in this exact order
1. FIRST, write a pytest test file named "test_solution.py" using the write tool. It must import balanced from solution and assert concrete expected results, including at least a matched case, a mismatched case, and an empty-string case.
2. Use the bash tool to run pytest on the test file. Read the real result. Your test should fail at this point because the feature is not implemented yet. If it unexpectedly passes, revise the test so it checks real behavior and re-run until it fails for the right reason.
3. THEN use the write tool with path "solution.py" to write a minimal implementation that makes the failing test pass.
4. Use the bash tool to run pytest again. Confirm it passes. Write any further tests and repeat the cycle for edge cases (quotes, nested brackets, wrong closing type) until you are confident.
5. Do not describe code in your reply — call the tools. Report only the final exit code from your last bash test run.

Use only the Python standard library. Be deterministic.
