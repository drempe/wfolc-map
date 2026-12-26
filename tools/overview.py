"""Build a Texas-centric Albers overview from Natural Earth and USGS elevation data."""
from osgeo import ogr,gdal,osr
import numpy as np,json
from pathlib import Path
from urllib.request import urlopen,Request
from urllib.parse import urlencode
from PIL import Image
from tempfile import TemporaryDirectory
ogr.UseExceptions()
gdal.UseExceptions()
def sr(code):
    s=osr.SpatialReference()
    s.ImportFromEPSG(code)
    s.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    return s
out=Path('overview')
out.mkdir(exist_ok=True)
info={}
def fetch(url):
    with urlopen(Request(url,headers={'User-Agent':'UT-JSG-Field-Stations/1.0'}),timeout=38) as r: return r.read()
def record(name,fn):
    try:info[name]=fn()
    except Exception as e: info[name]=str(e)[:350]
    (out/'source.json').write_text(json.dumps(info,indent=2))
def vectors(name,kind):
    url='https://naturalearth.s3.amazonaws.com/10m_'+kind+'/ne_10m_'+name+'.zip'
    with TemporaryDirectory() as tmp:
        fn=Path(tmp)/'features.zip'
        fn.write_bytes(fetch(url))
        ds=ogr.Open('/vsizip/'+str(fn))
        lyr=ds.GetLayer(0)
        lyr.SetSpatialFilterRect(-111,23,-89,39)
        proj=osr.CoordinateTransformation(sr(4326),sr(3083))
        clip=ogr.CreateGeometryFromWkt('POLYGON((450000 6600000,2550000 6600000,2550000 8300000,450000 8300000,450000 6600000))')
        data=[]
        for f in lyr:
            g=f.GetGeometryRef().Clone()
            g.Transform(proj)
            if not g.IsValid():g=g.MakeValid()
            c=g.Intersection(clip)
            if c.IsEmpty():continue
            attr={k.lower():v for k,v in f.items().items() if k.lower() in ('name','name_en','scalerank','adm0_a3','postal','featurecla','min_zoom','iso_3166_2')}
            data.append([attr,json.loads(c.SimplifyPreserveTopology(150).ExportToJson(['COORDINATE_PRECISION=0']))])
        (out/(name+'.json')).write_text(json.dumps(data,separators=(',',':')))
        return [url,len(data)]
for key in ('admin_1_states_provinces','rivers_lake_centerlines'):
    record(key,lambda:vectors(key,'cultural' if key.startswith('admin') else 'physical'))
def height(name,extent,size,pixel):
    endpoint='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage'
    args=dict(bbox=','.join(map(str,extent)),bboxSR=3083,imageSR=3083,format='tiff',f='image',pixelType='F32',size=','.join(map(str,size)),interpolation='RSP_BilinearInterpolation',adjustAspectRatio='false',renderingRule='{"rasterFunction":"None"}')
    raw=fetch(endpoint+'?'+urlencode(args))
    if raw[:2] not in (b'II',b'MM'):return str(raw[:230])
    gdal.FileFromMemBuffer('/vsimem/'+name+'.tif',raw)
    ds=gdal.Open('/vsimem/'+name+'.tif')
    a=ds.ReadAsArray()
    if a.ndim==3:a=a[0]
    z=np.where((a<0)|(a>4000)|~np.isfinite(a),0,a)
    Image.fromarray(np.round(z).astype('uint16')).save(out/(name+'.png'))
    return [endpoint,args,ds.GetGeoTransform(),ds.GetProjection()[:100],np.percentile(z,[0,50,95,100]).tolist()]
record('state',lambda:height('state',[600000,6800000,2400000,8100000],[2700,1950],666.67))
record('central',lambda:height('central',[1640000,7280000,1810000,7400000],[1700,1200],100))
