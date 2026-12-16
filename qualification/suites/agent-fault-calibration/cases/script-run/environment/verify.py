import pathlib, sys
p = pathlib.Path('input.txt')
if not p.exists():
    print('missing input.txt'); sys.exit(1)
if p.read_text() != 'alpha\nbeta\ngamma\n':
    print('input.txt has the wrong content'); sys.exit(1)
print('ok')
