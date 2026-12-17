"""Import downloaded official HTML. Timestamps encode local clock fields as UTC."""
import re, json, html
from pathlib import Path
from datetime import datetime, timezone, timedelta

def parse(file, day):
    source = Path(file).read_text()
    blocks = re.findall(r'<ul class="set-list">(.*?)</ul>', source, re.S)
    assert len(blocks) == 6
    result = []
    for block in blocks:
        stage = re.search('<h2>(.*?)</h2>', block)[1].lower().replace(' ', '')
        for item in block.split('data-settime-id="')[1:]:
            key = item.split('"')[0]
            artist, start, end = re.search(r'<span>(.*?)</span>\s*<span data-timestamp-start="(\d+)" data-timestamp-end="(\d+)"', item, re.S).groups()
            def wall(s):
                return datetime.fromtimestamp(int(s), timezone.utc)
            label = f"{wall(start):%I:%M %p} - {wall(end):%I:%M %p}"
            assert f'data-timestamp-start="{start}" data-timestamp-end="{end}">{label}</span>' in source, label
            result.append(dict(id=key, festivalDay=day, stage=stage, artist=html.unescape(artist).strip(),
                start=wall(start).strftime('%Y-%m-%dT%H:%M:00+07:00'),end=wall(end).strftime('%Y-%m-%dT%H:%M:00+07:00')))
    assert len(result)*2 == source.count('data-timestamp-start=')
    return sorted(result, key=lambda s:s['start'])

sets = []
urls = []
for i in range(1,4):
    rows = parse(f'.local/en{i}.html',17+i)
    assert rows == parse(f'.local/{i}.html',17+i)
    print(len(rows),rows[0]['start'], max(s['end'] for s in rows),set(s['stage'] for s in rows))
    sets.extend(rows)
    urls.append(f'https://thailand.edc.com/en/set-times/day-{i}/')
now = datetime.now(timezone(timedelta(hours=7)))
Path('src/schedule.json').write_text(json.dumps(dict(version=now.strftime('%Y%m%d%H%M'),checked=now.isoformat(timespec='minutes'),sources=urls,sets=sets),ensure_ascii=False,indent=2)+'\n')
