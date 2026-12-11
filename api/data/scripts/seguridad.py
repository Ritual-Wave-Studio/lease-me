import json,glob,os,sys,unicodedata
src=sys.argv[1]
def plain(text):
    # Quita acentos: la Fiscalía escribe a veces EXTORSIÓN y a veces EXTORSION.
    return ''.join(ch for ch in unicodedata.normalize('NFD', text) if unicodedata.category(ch) != 'Mn')

def street(d):
    # Solo delitos violentos contra personas: los robos sin violencia y a negocios inflan la tasa
    # en zonas de comercio y gente de paso aunque vivir ahí no sea más riesgoso.
    d=plain(d.upper())
    if 'CULPOS' in d or 'VIOLENCIA FAMILIAR' in d: return False
    if 'CON VIOLENCIA' in d and 'NEGOCIO' not in d: return True
    return any(k in d for k in ['HOMICIDIO','FEMINICIDIO','LESIONES INTENCIONALES','VIOLACION','ABUSO SEXUAL','SECUESTRO'])
mx=(0,0)
files=glob.glob(os.path.join(src,'data','*','*.json'))
agg={}
for f in files:
    alc=os.path.basename(os.path.dirname(f)); col=os.path.basename(f)[:-5]
    rows=json.load(open(f))['agregados']
    agg[(alc,col)]=rows
    for r in rows:
        if 1 <= r[1] <= 4: mx=max(mx,(r[0],r[1]))
print('latest',mx,file=sys.stderr)
y,q=mx
quarters=[]
for i in range(4):
    quarters.append((y,q)); q-=1
    if q==0: y-=1;q=4
qs=set(quarters)
pop=json.load(open(os.path.join(src,'data','colonia_population.json')))
out={}
for (alc,col),rows in agg.items():
    n=sum(r[3] for r in rows if (r[0],r[1]) in qs and street(r[2]))
    p=(pop.get(f'{alc}||{col}') or {}).get('population') or 0
    out[(alc,col)]=(n,p)
rates=sorted(n/p*10000 for n,p in out.values() if p>=500)
# baja: la mitad más tranquila; alta: el 10 % más violento de la ciudad.
t1=rates[len(rates)//2]; t2=rates[int(len(rates)*0.9)]
print('cortes p50 p90',round(t1,1),round(t2,1),len(rates),file=sys.stderr)
geo=json.load(open(os.path.join(src,'colonias_geo.json')))
feats=[]
miss=0
for f in geo['features']:
    k=(f['properties']['alcaldia'],f['properties']['colonia'])
    if k not in out: miss+=1; continue
    n,p=out[k]
    rate=n/p*10000 if p>=500 else None
    level=None if rate is None else ('baja' if rate<=t1 else 'media' if rate<=t2 else 'alta')
    g=f['geometry']
    polys=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
    # todos los anillos (exterior y huecos), 4 decimales
    polys=[[[[round(x,4),round(yv,4)] for x,yv in ring] for ring in poly] for poly in polys]
    feats.append({'c':k[1],'a':k[0],'n':n,'p':p,'r':None if rate is None else round(rate,1),'l':level,'g':polys})
print('features',len(feats),'sin datos',miss,file=sys.stderr)
json.dump({'fuente':'Carpetas de investigación FGJ CDMX (datos.cdmx.gob.mx), agregadas por colonia en github.com/jjsantos01/delitos-colonias; población IECM 2022',
 'periodo':[f'{a}-T{b}' for a,b in sorted(quarters)],'delitos':'delitos violentos contra personas: robos con violencia (sin negocios), homicidios, lesiones intencionales, violación, abuso sexual y secuestro',
 'cortes':{'media':round(t1,1),'alta':round(t2,1)},'colonias':feats},open(sys.argv[2],'w'),ensure_ascii=False,separators=(',',':'))
