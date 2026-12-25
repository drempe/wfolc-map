import re,json,html,io,zipfile,concurrent.futures
from osgeo import gdal,ogr,osr
from urllib.request import Request,urlopen
from urllib.parse import urlencode,urljoin
from pathlib import Path
gdal.UseExceptions()
ogr.UseExceptions()
out=Path('sources/geology')
out.mkdir(parents=True,exist_ok=True)
meta={}
def fetch(url,params=None):
    if params: url+='?'+urlencode(params)
    with urlopen(Request(url,headers={'User-Agent':'UT-JSG-geologic-map/1.0'}),timeout=20) as r:
        return r.read()
def query(url):
    h=fetch(url).decode('utf8','ignore')
    return sorted(set(urljoin(url,html.unescape(link)) for link in re.findall(r'(?:href|src)=["\x27]([^"\x27]+)',h,re.I) if re.search('map|3142|download|geol|plate|zip|tif|0183|69173|\.pdf|\.jpg|\.sid',link,re.I) and len(link)<270))[:80]
def check(name,fn):
    try:meta[name]=fn()
    except Exception as e:meta[name]=str(e)[:250]
base='https://feature.geographic.texas.gov/arcgis/rest/services/Geologic_Database/GeologicDatabaseofTexas_250k/MapServer'
def tx(n):
    p=dict(geometry='-103.57,29.358,-103.41,29.49',geometryType='esriGeometryEnvelope',inSR=4326,spatialRel='esriSpatialRelIntersects',outFields='*',outSR=4326,f='geojson',returnGeometry='true',geometryPrecision=6)
    data=json.loads(fetch(base+'/'+str(n)+'/query',p))
    if 'features' not in data:return data.get('error','missing')
    (out/('texas'+str(n)+'.geojson')).write_text(json.dumps(data,separators=(',',':')))
    return [len(data['features']),data['features'][0]['properties'] if data['features'] else {}]
import tempfile,shutil
def table():
    codes=sorted(set(x['properties']['rockunit_id'] for x in json.loads((out/'texas9.geojson').read_text())['features']))
    where="rockunit_id IN ("+', '.join("'"+i+"'" for i in codes)+")"
    result=json.loads(fetch(base+'/11/query',dict(f='json',where=where,outFields='*',returnGeometry='false')))
    if 'features' not in result:return result
    fs=[{k:v for k,v in f['attributes'].items() if len(str(v))<160} for f in result['features']]
    (out/'units.json').write_text(json.dumps(fs,indent=2))
    return [len(fs),fs[:1]]
def sim():
    url='https://pubs.usgs.gov/sim/3142/downloads/3142.tar.gz'
    with tempfile.TemporaryDirectory() as tmp:
        fn=Path(tmp)/'sim.tar.gz'
        with urlopen(url,timeout=65) as r,fn.open('wb') as w:shutil.copyfileobj(r,w)
        import tarfile
        z=tarfile.open(fn)
        names=z.getnames()
        meta['zip']=[f for f in names if re.search(r'\.(?:shp|zip|mdb|gpkg|e00|gdb|gdbtable|xml)$',f,re.I)][:80]
        files=[f for f in names if f.lower().endswith(('.shp','.mdb','.gpkg','.e00'))]
        files+=sorted(set(f[:f.lower().index('.gdb/')+4] for f in names if '.gdb/' in f.lower()))
        if not files:meta['first']=names[:40]
        geo=osr.SpatialReference()
        geo.ImportFromEPSG(4326);geo.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
        poly=ogr.CreateGeometryFromJson(json.dumps(json.load(open('dist/data/terlingua.geojson'))['geometry']))
        area=ogr.CreateGeometryFromWkt('POLYGON ((-103.57 29.358,-103.41 29.358,-103.41 29.49,-103.57 29.49,-103.57 29.358))')
        summary={}
        meta['layers']=summary
        for i,name in enumerate(files):
            try:ds=ogr.Open('/vsitar/'+str(fn)+'/'+name)
            except Exception:continue
            for lyr in ds:
                key=str(i)+'_'+re.sub('[^a-zA-Z0-9_]','',lyr.GetName())
                try:
                    s=lyr.GetSpatialRef()
                    if not s:continue
                    a=area.Clone();a.Transform(osr.CoordinateTransformation(geo,s))
                    back=osr.CoordinateTransformation(s,geo)
                    lyr.SetSpatialFilter(a)
                    found=[];hits=0
                    for f in lyr:
                        g=f.GetGeometryRef().Clone().Intersection(a)
                        if g.IsEmpty():continue
                        g.Transform(back)
                        if g.Intersects(poly):hits+=1
                        attr={k:v for k,v in f.items().items() if len(str(v))<130}
                        found.append(dict(type='Feature',geometry=json.loads(g.ExportToJson()),properties=attr))
                    summary[key]=[len(found),hits,found[0]['properties'] if found else None]
                    if found and len(found)<3000:
                        (out/(key+'.geojson')).write_text(json.dumps(dict(type='FeatureCollection',features=found),separators=(',',':'),default=str))
                except Exception as e:summary[key]=str(e)[:180]
        return len(names)
def pdf():
    import subprocess
    with tempfile.TemporaryDirectory() as tmp:
        p=Path(tmp)/'map.pdf'
        p.write_bytes(fetch('https://pubs.usgs.gov/sim/3142/downloads/pdf/SIM3142map_low-res.pdf'))
        subprocess.run(['pdftoppm','-singlefile','-scale-to','2400','-png',str(p),tmp+'/map'],check=True)
        from PIL import Image
        im=Image.open(tmp+'/map.png')
        im.thumbnail((1800,1400))
        im.convert('RGB').save(out/'coverage.jpg',quality=85)
        return list(im.size)
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    pool.submit(check,'pdf',pdf)
    pool.submit(check,'sim',sim)
(out/'extent.json').write_text(json.dumps(meta,indent=2,default=str))
