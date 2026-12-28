#!/usr/bin/env python3
"""Downloads harddrop wiki articles (CC BY-SA 4.0) used by the offline manual.
Usage: python3 -I tools/fetch_harddrop.py <cache.json> <image dir>"""
import json, os, re, sys, time, urllib.parse, urllib.request

API = 'https://harddrop.com/w/api.php'
GUIDES = ['Opener', 'T-Spin', 'T-Spin Guide', 'T-Spin Methods', 'List of twists', 'SRS', 'Perfect Clear',
          'Perfect Clear Opener', 'Perfect Clear Setups', 'ST Stacking', 'LST stacking', 'Combo Setups', 'Combo',
          '4-Wide', 'Back-to-Back', 'Hold', 'Random Generator', 'Finesse', 'Downstacking', 'Stacking',
          'Donating', 'Skimming', 'DAS', 'Lock delay', 'Multiplayer Techniques', 'Stacking Techniques',
          'Tetris Guideline', 'Glossary', 'Parity', 'Mid-game PC', 'DT Cannon', 'C-Spin', 'BT Cannon',
          'MKO Stacking', 'Imperial Cross', 'STSD', 'STMB Cave', 'Hachispin']

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'generic-fetch'})
    return urllib.request.urlopen(req, timeout=60).read()

def api(**p):
    p['format'] = 'json'
    return json.loads(get(API + '?' + urllib.parse.urlencode(p)))

def main(cache, imgdir):
    titles = {}
    def walk(cat, seen):
        if cat in seen: return
        seen.add(cat)
        for m in api(action='query', list='categorymembers', cmtitle=cat, cmlimit=500)['query']['categorymembers']:
            if m['ns'] == 14: walk(m['title'], seen)
            elif m['ns'] == 0: titles.setdefault(m['title'], []).append(cat.replace('Category:', ''))
    walk('Category:Openers', set())
    for g in GUIDES: titles.setdefault(g, []).append('Guides')

    pages, redirects = {}, {}
    names = list(titles)
    for i in range(0, len(names), 40):
        r = api(action='query', prop='revisions', rvprop='content', rvslots='main', redirects=1,
                titles='|'.join(names[i:i + 40]))['query']
        for x in r.get('normalized', []) + r.get('redirects', []): redirects[x['from']] = x['to']
        for p in r['pages'].values():
            if 'revisions' in p:
                pages[p['title']] = {'text': p['revisions'][0]['slots']['main']['*'], 'cats': []}
        time.sleep(0.5)
    for name, cats in titles.items():
        target = name
        for _ in range(3): target = redirects.get(target, target)
        if target in pages:
            pages[target]['cats'] = sorted(set(pages[target]['cats'] + cats))

    # pictures referenced by the articles
    files = sorted({'File:' + m.strip() for p in pages.values()
                    for m in re.findall(r'\[\[(?:File|Image):([^|\]]+)', p['text'])})
    images = {}
    os.makedirs(imgdir, exist_ok=True)
    for i in range(0, len(files), 40):
        r = api(action='query', prop='imageinfo', iiprop='url|size', titles='|'.join(files[i:i + 40]))['query']
        norm = {x['to']: x['from'] for x in r.get('normalized', [])}
        for p in r['pages'].values():
            if 'imageinfo' not in p: continue
            info = p['imageinfo'][0]
            ext = os.path.splitext(urllib.parse.urlparse(info['url']).path)[1].lower()
            if ext not in ('.png', '.gif', '.jpg', '.jpeg') or info['size'] > 3_000_000: continue
            local = 'i%d%s' % (len(images), ext)
            try: data = get(info['url'])
            except Exception as e: print('skip', p['title'], e); continue
            with open(os.path.join(imgdir, local), 'wb') as f: f.write(data)
            images[norm.get(p['title'], p['title'])[5:]] = local
    with open(cache, 'w') as f: json.dump({'pages': pages, 'images': images, 'redirects': redirects}, f)
    print(len(pages), 'articles,', len(images), 'images')

main(sys.argv[1], sys.argv[2])
