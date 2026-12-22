"""Import the curated AMRG Word atlas as website data and optimized exhibits."""
from collections import Counter
from io import BytesIO
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

from docx import Document
from docx.oxml.ns import qn
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets'
IMG = DEST / 'images'
IMG.mkdir(parents=True, exist_ok=True)
doc = Document(sys.argv[1])
body = list(doc.element.body)

def text(el):
    return ''.join(el.xpath('.//w:t/text()')).strip()

def links(nodes):
    found = {}
    for el in nodes:
        for a in el.xpath('.//w:hyperlink'):
            rel = doc.part.rels.get(a.get(qn('r:id')))
            if rel and rel.is_external and urlsplit(rel.target_ref).scheme in ('https','http'):
                found.setdefault(rel.target_ref, {'title': text(a), 'url': rel.target_ref})
    return list(found.values())

def style(el):
    return next(iter(el.xpath('./w:pPr/w:pStyle/@w:val')), '')

def asset(el, label, cap, quality):
    b, = el.xpath('.//a:blip')
    rel = b.get(qn('r:embed'))
    data = doc.part.related_parts[rel].blob
    path = IMG / f'{label}.webp'
    with Image.open(BytesIO(data)).convert('RGB') as pic:
        pic.thumbnail((cap, cap), Image.Resampling.LANCZOS)
        pic.save(path, 'WEBP', quality=quality, method=6)
    return f'/images/{path.name}'

def pos(title, start=0):
    return next(i for i, el in enumerate(body) if i >= start and text(el) == title)

start = pos('College Station, Texas')
noise_start = pos('Residential noise exposure',start)
exhibit_start = pos('Residential overlap',noise_start)
columbus_start = pos('Columbus, Ohio · Ackerman Distribution Center')
annex_start = pos('Verification of the companion report',columbus_start)

def split_details(elements):
    labels = ('Milestone','Zoning','Vicinity','¼-mile housing','Housing within ¼ mile','Facility and zoning','Community and approvals')
    out={}
    for paragraph in elements:
        value=text(paragraph)
        for label in labels:
            if value.startswith(label+'.'):
                k = '¼-mile housing' if label == 'Housing within ¼ mile' else label
                out[k]=value[len(label)+1:].strip()
                break
    return out

cases=[
 ('CST','TX','Inside'),('NAMPA','ID','Outside'),('TOL','AZ','Inside'),('PEARIDGE','AR','Inside'),
 ('WYLIE','TX','Inside'),('FORTWORTH','TX','Inside'),('DENVERNC','NC','Inside'),
]
records=[]
for idx,(site,state,housing) in enumerate(cases):
    block=body[start+8*idx:start+8*(idx+1)]
    assert style(block[0])=='Heading1'
    detail=split_details(block)
    caption=text(block[3]).split('Unmarked aerial')[0].strip()
    site_meta=[text(el) for el in block[1].xpath('./w:r') if text(el)]
    full_meta=re.split(r'Mapped launch center',text(block[1]),maxsplit=1)
    coords=('Mapped launch center '+full_meta[1]) if len(full_meta)>1 else ''
    op,address,*rest = map(str.strip,full_meta[0].split(' · '))
    if rest: detail={'Milestone':' · '.join(rest),**detail}
    records.append({'id':site,'title':text(block[0]),'state':state,'operator':op,'location':address,'category':'Case study',
                    'housing':housing,'detail':detail,'coordinates':coords,'caption':caption,
                    'image':asset(block[2],site.lower(),920,72),'sources':links(block)})

categories={'Amazon warehouse delivery centers':'Amazon center','Retail nests and other local projects':'Retail & local project',
 'Atlanta metropolitan FAA siting exhibits':'Wing Atlanta FAA site','Texas Zipline construction registrations':'Zipline construction filing',
 'Medical and regional logistics':'Medical & regional logistics'}
cat=''
for i in range(start+56,noise_start):
    p=body[i]
    t=text(p)
    if '  ·  ' in t and t.split('  ·  ')[0] in categories:
        cat=categories[t.split('  ·  ')[0]]
    if style(p)!='Heading2':continue
    site,title=re.split(r'\s{2,}',t,maxsplit=1)
    assert re.fullmatch(r'[A-Z0-9a-z]+',site),site
    state=title[-2:]
    tblock=body[i+1]
    assert tblock.tag == qn('w:tbl'),site
    ps=tblock.xpath('.//w:p')
    caption=text(ps[1])
    meta=text(ps[2])
    op,_,address=meta.partition(' · ')
    assert address, (site,meta)
    detail=split_details(ps)
    q=detail['¼-mile housing']
    housing='Inside' if q.startswith('Inside') else 'Outside' if q.startswith(('Outside','None evident')) else 'Unresolved'
    coords=next((text(p) for p in ps if '°' in text(p)),'')
    records.append({'id':site,'title':title,'state':state,'operator':op,'location':address,'category':cat,
                    'detail':detail,'housing':housing,'coordinates':coords,'caption':caption,
                    'image':asset(tblock,site.lower(),610,60),'sources':links([tblock])})
ack='Columbus, Ohio · Ackerman Distribution Center'
bus='Columbus, Ohio · Bus Depot Distribution Center'
for title,site in [(ack,'UPSACK'),(bus,'UPSBUS')]:
    i=pos(title,columbus_start)
    j=next(j for j in range(i+1,len(body)) if style(body[j])=='Heading1')
    block=body[i:j]
    op,_,address=text(block[1]).partition('  •  ')
    assert address
    records.append({'id':site,'title':title,'state':'OH','operator':op,'location':address,'category':'Medical & regional logistics',
      'housing':'Inside','detail':{'Facility and zoning':text(block[2]),'¼-mile housing':text(block[6])},
      'caption':text(block[7]),'coordinates':'','image':asset(block[5],site.lower(),750,66),'sources':links(block)})
assert len(records)==len({r['id'] for r in records})==171
assert Counter(r['housing'] for r in records)=={'Inside':98,'Outside':38,'Unresolved':35}
assert len({r['state'] for r in records})==21
ids={r['id'] for r in records}
lookup={'College Station, TX':['CST'],'Tolleson, AZ':['TOL'],'Lockeford, CA':['LOCK'],ack:['UPSACK'],bus:['UPSBUS'],
        'Christiansburg, Virginia · Wing':['VAN'],'Frisco Station and Little Elm, Texas · Wing':['TXWF','TXWL']}
exhibits=[]
for i in range(exhibit_start,annex_start):
    p=body[i]
    t=text(p)
    s=style(p)
    if s!='Heading2' and t not in lookup:continue
    j=next(j for j in range(i+1,len(body)) if style(body[j]) in ('Heading1','Heading2'))
    block=body[i:j]
    figures=[el for el in block if el.xpath('.//a:blip')]
    if not figures:continue
    code=t.split(' ',1)[0]
    matches=lookup.get(t) or ([code] if code in ids else [])
    assert matches, t
    notes=[text(el) for el in block[1:] if text(el) and (len(text(el))>50 or not links([el]))]
    idx=len(exhibits)+1
    exhibits.append({'id':f'fig-{idx}', 'title':t if not t.startswith(code+'  ') else t[len(code):].strip(),
                     'sites':matches,'notes':notes,'sources':links(block),
                     'image':asset(figures[0],f'fig-{idx}',880,67)})
assert len({site for e in exhibits for site in e['sites']})==61
assert len(exhibits)==64
# Serialize prose and table appendices as structured blocks so the site can preserve reference links.
def runs(element):
    result=[]
    for item in element:
        if item.tag == qn('w:hyperlink'):
            label=text(item)
            rel=doc.part.rels.get(item.get(qn('r:id')))
            if rel and rel.is_external and urlsplit(rel.target_ref).scheme in ('https','http'):
                result.append({'text':label,'url':rel.target_ref})
            elif label:result.append({'text':label})
        elif item.tag == qn('w:r'):
            raw=''.join(item.xpath('.//w:t/text()'))
            if raw:result.append({'text':raw})
    return result

def section_range(start,end):
    sections=[]
    current=None
    for p in body[start:end]:
        t=text(p)
        if not t: continue
        st=style(p)
        if st=='Heading1':
            current={'title':t,'blocks':[]}
            sections.append(current)
        elif current and p.tag==qn('w:tbl'):
            rows=[]
            for row in p.xpath('./w:tr'):
                rows.append([[runs(x) for x in cell.xpath('./w:p') if text(x)]
                             for cell in row.xpath('./w:tc')])
            current['blocks'].append({'type':'table','rows':rows})
        elif current:
            is_heading=st=='Heading2' or bool(p.xpath('./w:r/w:rPr/w:b')) and len(t)<100 and not links([p])
            current['blocks'].append({'type':'subhead' if is_heading else 'paragraph','runs':runs(p)})
    return sections

asset(body[3],'hero',1280,78)
asset(body[0],'amrg-mark',520,83)
# Trim only the large outer margin of the supplied logo for web display.
brand=next((IMG/'amrg-mark.webp').open('rb') for _ in range(1))
with Image.open(brand) as im:
    w,h=im.size
    im.crop((round(w*263/1536),round(h*171/1024),round(w*1300/1536),round(h*865/1024))).save(IMG/'amrg-mark.webp','WEBP',quality=88)
brand.close()
data={'edition':'2026-12-18','reportVersion':5,'sites':records,'exhibits':exhibits,
      'sources':section_range(pos('Reading the atlas'),start),
      'noiseMethods':section_range(noise_start,exhibit_start),
      'companion':section_range(annex_start,len(body)-1)}
(DEST/'atlas.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print(len(records),'records,',len(exhibits),'exhibit images covering',len({x for e in exhibits for x in e['sites']}),'sites,',
      round(sum(f.stat().st_size for f in IMG.glob('*.webp'))/1024/1024,2),'MiB of images')
