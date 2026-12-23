import json
from pathlib import Path
ROOT=Path(__file__).resolve().parent
PUB=ROOT/'public'
def build():
    html=(PUB/'index.template.html').read_text(encoding='utf-8')
    files={'CSS':'style.css','PACKING':'packing.js','APP':'app.js','SNAPSHOT':'data/genrank-snapshot.json','SPECS':'data/specs.json','TRAVEL':'data/travel-snapshot.json','TRAVEL_SPECS':'data/travel-specs.json'}
    for k,f in files.items():
        data=(PUB/f).read_text(encoding='utf-8')
        if k in ('SNAPSHOT','SPECS','TRAVEL','TRAVEL_SPECS'):
            data=json.dumps(json.loads(data),ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
        html=html.replace('/*__'+k+'__*/',data)
    (PUB/'index.html').write_text(html,encoding='utf-8')
if __name__=='__main__':build()
