"""Acquire only public geodata near the mapped Terlingua station for GIS processing."""
from osgeo import gdal, osr
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.parse import urlencode, urlparse
import json, math, io, time
from PIL import Image
import numpy as np

gdal.UseExceptions()
osr.UseExceptions()
folder=Path('sources/terlingua')
folder.mkdir(parents=True,exist_ok=True)
info=json.loads((folder/"sources.json").read_text()) if (folder/"sources.json").is_file() else {}
ring=json.load(open('dist/data/terlingua.geojson'))['geometry']['coordinates'][0]
def crs(code):
    s=osr.SpatialReference()
    s.ImportFromEPSG(code)
    s.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    return s
def project(coords,code):
    return osr.CoordinateTransformation(crs(4326),crs(code)).TransformPoints(coords)
def extent(points,pad):
    x,y=zip(*(pt[:2] for pt in points))
    return min(x)-pad,min(y)-pad,max(x)+pad,max(y)+pad
def csv(numbers):
    return ','.join(str(x) for x in numbers)
def get(url, params=None):
    if params: url+='?'+urlencode(params)
    for i in range(3):
        try:
            with urlopen(Request(url,headers={'User-Agent':'JSG-Terlingua-Map/1.0'}),timeout=50) as f:
                return f.read()
        except OSError:
            if i==2: raise
            time.sleep(2)
def run(key,fn):
    try: info[key]=fn()
    except Exception as e: info[key]={'error':str(e)[:350]}
    (folder/'sources.json').write_text(json.dumps(info,indent=2)+'\n')
    print(key,str(info[key])[:250])

query=csv(extent(ring,0.002))
naip='https://imagery.geographic.texas.gov/server/rest/services/NAIP/NAIP22_NCCIR_60cm/ImageServer'
elev='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'
def catalog(url):
    data=json.loads(get(url+'/query',dict(f='json',geometry=query,inSR=4326,geometryType='esriGeometryEnvelope',spatialRel='esriSpatialRelIntersects',outFields='*',returnGeometry='false',where='1=1')))
    if 'error' in data: return data['error']
    return [v['attributes'] for v in data['features']][:24]
if 'naipSources' not in info: run('naipSources',lambda: catalog(naip))
if 'elevationSources' not in info: run('elevationSources',lambda: catalog(elev))
def aerial():
    # Web Mercator scale correction at the station latitude.
    scale=1/math.cos(math.radians(sum(p[1] for p in ring[:-1])/(len(ring)-1)))
    bbox=extent(project(ring,3857),350*scale)
    w,h=[math.ceil((bbox[i+2]-bbox[i])/(0.60*scale)) for i in (0,1)]
    params=dict(bbox=csv(bbox),bboxSR=3857,imageSR=3857,size=csv([w,h]),bandIds='0,1,2',format='png',f='image',interpolation='RSP_BilinearInterpolation',adjustAspectRatio='false')
    raw=get(naip+'/exportImage',params)
    im=Image.open(io.BytesIO(raw)).convert('RGBA')
    pixels=np.asarray(im)
    if im.size!=(w,h) or pixels[:,:,3].min()==0 or pixels[:,:,:3].std()<5: raise ValueError('Incomplete aerial imagery')
    im.convert('RGB').save(folder/'aerial.webp',quality=94)
    return dict(url=naip,params=params,bounds=bbox,width=w,height=h)
if 'aerial' not in info: run('aerial',aerial)
def dem():
    url='https://tnmaccess.nationalmap.gov/api/v1/products'
    result=json.loads(get(url,dict(datasets='Digital Elevation Model (DEM) 1 meter',bbox=query,outputFormat='JSON',max=50)))
    records=[{k:r.get(k) for k in ('title','downloadURL','publicationDate','sourceId','metaUrl','boundingBox')} for r in result['items']]
    info['tnm']=records[:15]
    bbox=extent(project(ring,26913),130)
    xmin,ymin,xmax,ymax=[f(x) for x,f in zip(bbox,[math.floor,math.floor,math.ceil,math.ceil])]
    errors=[]
    for item in sorted(records,key=lambda i:i['publicationDate'] or '',reverse=True):
        link=item['downloadURL']
        if not link or urlparse(link).hostname not in ('prd-tnm.s3.amazonaws.com','prd-tnm.s3.us-west-2.amazonaws.com') or not link.endswith('.tif'):continue
        try:
            src=gdal.Open('/vsicurl/'+link)
            gt=src.GetGeoTransform()
            if abs(gt[1]-1)>0.01 or abs(gt[5]+1)>0.01 or not src.GetSpatialRef().IsSame(crs(26913)): raise ValueError(str(gt)+' '+src.GetProjection()[:200])
            out=gdal.Translate('',src,format='MEM',projWin=[xmin,ymax,xmax,ymin])
            a=out.ReadAsArray()
            if not np.isfinite(a).all() or a.min()<100 or a.max()>2600 or a.std()<0.1: raise ValueError('Incomplete elevation coverage')
            gdal.Translate(str(folder/'dem.tif'),out,creationOptions=['COMPRESS=DEFLATE','PREDICTOR=3'])
            return dict(source=link,minimum=float(a.min()),maximum=float(a.max()),transform=out.GetGeoTransform())
        except Exception as e: errors.append(str(e)[:450])
    return dict(errors=errors)
if 'dem' not in info: run('dem',dem)

def lidar_tiles():
    import struct
    result=json.loads(get('https://tnmaccess.nationalmap.gov/api/v1/products',dict(datasets='Lidar Point Cloud (LPC)',bbox=csv(extent(ring,0.00001)),outputFormat='JSON',max=50)))
    tiles={}
    for item in result['items']:
        link=item.get('downloadURL')
        if not link or link in tiles: continue
        entry={k:item.get(k) for k in ('title','downloadURL','metaUrl','sizeInBytes','boundingBox')}
        tiles[link]=entry
        u=urlparse(link)
        if u.scheme=='https' and u.hostname and u.hostname.endswith('.amazonaws.com') and len(tiles)<=10:
            try:
                with urlopen(Request(link,headers={'Range':'bytes=0-374'}),timeout=20) as f: header=f.read(375)
                if header[:4]==b'LASF':
                    entry['lasVersion']='%s.%s'%(header[24],header[25])
                    entry['pointCount']=struct.unpack_from('<I',header,107)[0] or struct.unpack_from('<Q',header,247)[0]
                    entry['boundsMaxMinXYZ']=struct.unpack_from('<6d',header,179)
            except Exception as e: entry['error']=str(e)[:100]
    return list(tiles.values())
run('lidarTiles',lidar_tiles)

def geotiff():
    p=info['aerial']['params']
    w,h=map(int,p['size'].split(','))
    raw=get(naip+'/exportImage',p)
    im=Image.open(io.BytesIO(raw)).convert('RGBA')
    if im.size!=(w,h) or np.asarray(im)[:,:,3].min()==0: raise ValueError('Invalid image coverage')
    x1,y1,x2,y2=info['aerial']['bounds']
    ds=gdal.GetDriverByName('GTiff').Create(str(folder/'naip-2022.tif'),w,h,3,gdal.GDT_Byte,options=['TILED=YES','COMPRESS=DEFLATE','PREDICTOR=2','PHOTOMETRIC=RGB'])
    ds.SetGeoTransform((x1,(x2-x1)/w,0,y2,0,(y1-y2)/h))
    ds.SetSpatialRef(crs(3857))
    ds.SetMetadata({'SOURCE':'USDA NAIP 2022, Texas Geographic Information Office','SERVICE':naip})
    for i in range(3): ds.GetRasterBand(i+1).WriteArray(np.asarray(im)[:,:,i])
    ds=None
    return dict(shape=[w,h],epsg=3857,checksums=[gdal.Open(str(folder/'naip-2022.tif')).ReadAsArray()[i].sum().item() for i in range(3)])
run('naipGeoTIFF',geotiff)
