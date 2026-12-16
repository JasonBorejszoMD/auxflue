import fs from 'node:fs';
fs.writeFileSync('/workspace/chunk-output.txt', 'chunk ran');
console.log('hello from inside the sandbox, pid', process.pid);
