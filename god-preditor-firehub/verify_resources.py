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
