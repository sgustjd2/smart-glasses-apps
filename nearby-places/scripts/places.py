#!/usr/bin/env python3
"""Overpass에서 받은 JSON을 앱에 담는 public/places.json으로 추린다.

받기(한 번, 새 버전을 낼 때만):
  curl -A even-glasses-nearby -o kr.json --data-urlencode "data@scripts/query.txt" https://overpass-api.de/api/interpreter
추리기:
  python3 -I scripts/places.py kr.json public/places.json
"""
import json
import sys

KINDS = ['convenience', 'toilets', 'cafe', 'pharmacy']


def convert(data):
    if data.get('remark'):
        raise SystemExit(f"받은 자료가 온전하지 않습니다: {data['remark']}")
    rows = []
    for element in data['elements']:
        tags = element.get('tags', {})
        kind = 'convenience' if tags.get('shop') == 'convenience' else tags.get('amenity')
        at = element if 'lat' in element else element.get('center')
        if kind not in KINDS or not at or tags.get('access') in ('private', 'no'):
            continue
        name = (tags.get('name:ko') or tags.get('name') or tags.get('brand') or '').strip()[:40]
        row = [KINDS.index(kind), round(at['lat'], 5), round(at['lon'], 5), name]
        if tags.get('access') == 'customers':
            row.append(1)
        rows.append(row)
    return {'date': data['osm3s']['timestamp_osm_base'][:10], 'places': sorted(rows)}


if __name__ == '__main__':
    with open(sys.argv[1], encoding='utf-8') as f:
        result = convert(json.load(f))
    with open(sys.argv[2], 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, separators=(',', ':'))
    print(result['date'], len(result['places']), [sum(r[0] == i for r in result['places']) for i in range(len(KINDS))])
