"""Clip the public USGS source point cloud to the station DEM window."""
from pathlib import Path
import laspy, numpy as np, json, hashlib
from urllib.request import urlopen
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from pyproj import CRS, Transformer

folder=Path('sources/terlingua')
info=json.loads((folder/'sources.json').read_text())
tile=info['lidarTiles'][0]
assert tile['title']=='USGS Lidar Point Cloud TX_WestTexas_2018_D19 13RFN455550'
report={'tile':tile}
def crop(tmp):
    src=Path(tmp)/'source.laz'
    for url in (tile['downloadURL'],tile['downloadURL'].replace('rockyweb.usgs.gov/vdelivery/Datasets/Staged','prd-tnm.s3.amazonaws.com/StagedProducts')):
        assert url.startswith(('https://rockyweb.usgs.gov/vdelivery/','https://prd-tnm.s3.amazonaws.com/StagedProducts/'))
        try:
            with urlopen(url,timeout=80) as r,src.open('wb') as f:
                copyfileobj(r,f)
            if src.stat().st_size>1000000:break
        except OSError as e: report['download_error']=str(e)
    report['sourceBytes']=src.stat().st_size
    report['sourceSHA256']=hashlib.sha256(src.read_bytes()).hexdigest()
    report['url']=url
    with laspy.open(src) as r:
        hdr=r.header
        report['sourcePoints']=hdr.point_count
        report['bounds']=[hdr.mins.tolist(),hdr.maxs.tolist()]
        crs=hdr.parse_crs()
        report['crs']=str(crs)
        if crs is not None:
            assert '13N' in crs.name or '13N' in crs.to_wkt()
        x0,y0,x1,y1=646051,3255515,646730,3256222
        assert hdr.mins[0]<=x0 and hdr.mins[1]<=y0 and hdr.maxs[0]>=x1 and hdr.maxs[1]>=y1
        out=Path(tmp)/'station.laz'
        with laspy.open(out,mode='w',header=hdr) as w:
            for points in r.chunk_iterator(500000):
                sel=(points.x>=x0)&(points.y>=y0)&(points.x<x1)&(points.y<y1)
                if sel.any(): w.write_points(points[sel])
    data=laspy.read(out)
    report['points']=len(data)
    report['clipExtent']=[x0,y0,x1,y1]
    report['pointBounds']=[data.header.mins.tolist(),data.header.maxs.tolist()]
    report['classes']={str(int(k)):int(v) for k,v in zip(*np.unique(np.asarray(data.classification),return_counts=True))}
    assert report['classes']['2']>100000 and data.header.point_count==len(data)
    assert 0<out.stat().st_size<45000000
    report['clipBytes']=out.stat().st_size
    report['clipSHA256']=hashlib.sha256(out.read_bytes()).hexdigest()
    (folder/'station.laz').write_bytes(out.read_bytes())
try:
    with TemporaryDirectory() as temp: crop(temp)
except Exception as e: report['error']=str(type(e))+' '+str(e)[:500]
(folder/'point-cloud.json').write_text(json.dumps(report,indent=2)+'\n')
