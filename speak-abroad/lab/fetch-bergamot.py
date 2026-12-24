# Firefox 번역 모델과 실행기를 받아 크기와 SHA-256을 확인하고 .models/bergamot에 둔다. 실행: python3 lab/fetch-bergamot.py
import hashlib, json, pathlib, urllib.request
OUT = pathlib.Path(__file__).parent.parent / '.models/bergamot'
API = 'https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/%s/records'
CDN = 'https://firefox-settings-attachments.cdn.mozilla.net/'
get = lambda url: urllib.request.urlopen(url, timeout=60).read()
records = [r for r in json.loads(get(API % 'translations-models-v2'))['data']
           if (r['sourceLanguage'], r['targetLanguage'], r['version']) in (('ko', 'en', '3.1'), ('en', 'ja', '3.0'))]
records += [r for r in json.loads(get(API % 'translations-wasm'))['data'] if r['name'] == 'bergamot-translator' and r['version'] == '3.0']
total = sum(r['attachment']['size'] for r in records)
assert len(records) == 8 and total == 75_023_769, (len(records), total)  # 사용자가 승인한 크기
for r in records:
    a = r['attachment']
    data = get(CDN + a['location'])
    assert len(data) == a['size'] and hashlib.sha256(data).hexdigest() == a['hash'], a['filename']
    (OUT / a['filename']).write_bytes(data)
    print(r['version'], a['filename'], a['size'], a['hash'], CDN + a['location'])
