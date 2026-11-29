from pathlib import Path
import hashlib,json
root=Path(__file__).parent
expected=json.loads((root/'original-webroot-sha256.json').read_text(encoding='utf-8'))
for rel,sha in expected.items():
 p=root/'native/WebRoot/sites'/rel
 assert p.is_file(),rel
 assert hashlib.sha256(p.read_bytes()).hexdigest()==sha,rel
assert len(expected)==45
print('Verified45 unchanged original web/timing files')
premium=json.loads((root/'premium2-webroot-sha256.json').read_text(encoding='utf-8'))
for rel,sha in premium.items():
 p=root/'native/WebRoot/sites/premium2'/rel
 assert p.is_file(),rel
 assert hashlib.sha256(p.read_bytes()).hexdigest()==sha,rel
assert len(premium)==15
print('Verified15 current one-minute2x site files')
