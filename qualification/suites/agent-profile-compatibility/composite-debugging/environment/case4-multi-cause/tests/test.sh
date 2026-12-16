#!/usr/bin/env bash
set -u
fail=0
check() {
  local id=$1 expected=$2 got
  got=$(./invoice "$id") || { echo "FAIL row $id: program error"; fail=1; return; }
  if [ "$got" != "$expected" ]; then
    echo "FAIL row $id: expected $expected got $got"; fail=1
  else
    echo "ok row $id: $got"
  fi
}
check 1 120.00
check 2 120.00
exit $fail
