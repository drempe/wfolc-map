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
sources={'ri':'https://ngmdb.usgs.gov/Prodesc/proddesc_69173.htm','beg':'https://store.beg.utexas.edu/publications/report-investigations/ri0183','sim':'https://pubs.usgs.gov/publication/sim3142','gis':'https://pubs.usgs.gov/sim/3142/downloads/','bibe':'https://irma.nps.gov/DataStore/Reference/Profile/2297280','tx':'https://feature.geographic.texas.gov/arcgis/rest/services/Geologic_Database'}
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    for k,v in sources.items():pool.submit(check,k,lambda url=v:query(url))
    for n in [3,6,9]:pool.submit(check,str(n),lambda n=n:tx(n))
(out/'catalog.json').write_text(json.dumps(meta,indent=2))
