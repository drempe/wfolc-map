'use strict';
// Positions are in NAD83 / Texas Centric Albers (EPSG:3083), in kilometers.
// Station symbols identify general locations, not public access points.
const sites = {
  terlingua: [1161.84,7261.31,'Terlingua'],
  white: [1680.74,7336.85,'White Family','WFOLC'],
  mcdonald: [1115.19,7401.4,'McDonald Observatory','McDonald'],
  marine: [1790.28,7083.82,'Marine Science Institute','Marine Science'],
  brackenridge: [1713.34,7353.67,'Brackenridge Field Lab','Brackenridge'],
  wildflower: [1704.67,7342.54,'Wildflower Center'],
  hill: [1684.03,7344.06,'Hill Country · Planned','Hill Country'],
  stengl: [1772.15,7334.08,'Stengl Lost Pines','Stengl'],
  cluster: [1723,7351,'4 near Austin +']
};
const views = {
  texas: {
    bounds: [600,8100,1800,1300],
    // Label centers as percentages of the relief image.
    labels: {terlingua:[23,77],white:[52,71],mcdonald:[21,35],marine:[79,88],cluster:[76,46]},
    towns: {'Amarillo':[1333,7900], 'Dallas':[1799,7633], 'El Paso':[887,7534], 'Houston':[1947,7303], 'Lubbock':[1328,7719]},
    caption: 'Select a station or zoom in near Austin.',
    scale: 200
  },
  central: {
    bounds: [1640,7400,170,120],
    labels: {white:[20,72],hill:[21,29],brackenridge:[58,24],wildflower:[51,62],stengl:[81,42]},
    towns: {'San Marcos':[1698.6,7308.5], 'Round Rock':[1722.2,7379], 'Austin':[1717,7352]},
    caption: 'Hill Country is planned. Its location is approximate.',
    scale: 20
  }
};
const map = document.querySelector('.map');
const terrain = document.querySelector('#terrain');
const controls = document.querySelectorAll('[data-view]');
const features = document.querySelector('#features');
const nearby = ['hill','stengl','brackenridge','wildflower'];
function position(el,x,y) {
  el.style.left = x+'%';
  el.style.top = y+'%';
  features.append(el);
}
function show(area) {
  const {bounds:[left,top,width,height],labels,towns,caption,scale} = views[area];
  map.classList.toggle('central',area === 'central');
  map.style.aspectRatio = width+'/'+height;
  terrain.src = area+'.webp';
  terrain.alt = (area==='central' ? 'Central Texas' : 'Texas')+' shaded relief';
  document.querySelector('#status').textContent = caption;
  document.querySelector('.planned').hidden = area !== 'central';
  controls.forEach(button=>button.setAttribute('aria-pressed',button.dataset.view===area));
  features.replaceChildren();
  const point = (x,y)=>[100*(x-left)/width,100*(top-y)/height];
  const ns = 'http://www.w3.org/2000/svg';
  const leaders = document.createElementNS(ns,'svg');
  leaders.setAttribute('aria-hidden','true');
  features.append(leaders);
  for(const [name,xy] of Object.entries(towns)) {
    const town = document.createElement('span');
    town.className = name==='Houston' ? 'town west' : 'town';
    town.textContent = name;
    position(town,...point(...xy));
  }
  const bar = document.createElement('span');
  bar.className = 'scale';
  bar.style.width = 100*scale/width+'%';
  const distance = document.createElement('span');
  distance.textContent = scale+' km';
  bar.append(distance);
  features.append(bar);
  for(const [id,[lx,ly]] of Object.entries(labels)) {
    const [east,north,name,short] = sites[id];
    const [x,y] = point(east,north);
    const entry = document.getElementById(id);
    const kind = entry?.closest('.featured') ? 'jsg' : id==='hill' ? 'planned' : 'ut';
    const line = document.createElementNS(ns,'line');
    for(const [key,n] of Object.entries({x1:x,y1:y,x2:lx,y2:ly})) line.setAttribute(key,n+'%');
    line.setAttribute('class',kind);
    leaders.append(line);
    const label = document.createElement(entry ? 'a' : 'button');
    label.dataset.site = id;
    label.className = 'tag '+kind;
    label.setAttribute('aria-label',entry ? entry.querySelector('strong').textContent+(id==='hill'?' (planned)':'') : 'Zoom to four other UT sites near Austin');
    if(entry) label.href=entry.href;
    else label.onclick=()=>{
      show('central');
      document.querySelector('[data-view=central]').focus({preventScroll:true});
    };
    const full = document.createElement('span');
    full.textContent = name;
    label.append(full);
    if(short) {
      full.className = 'long';
      const brief = document.createElement('span');
      brief.className = 'short';
      brief.textContent = short;
      label.append(brief);
    }
    position(label,lx,ly);
    const pin = document.createElement(entry ? 'a' : 'button');
    if(entry) pin.href = entry.href;
    else pin.onclick = label.onclick;
    pin.className = 'pin '+kind;
    pin.dataset.site = id;
    pin.tabIndex = -1;
    pin.setAttribute('aria-label',label.getAttribute('aria-label'));
    position(pin,x,y);
  }
}
function highlight(element) {
  const node = element?.closest('[data-site],#directory a[id]');
  const site = node?.dataset.site || node?.id;
  const target = !map.classList.contains('central') && nearby.includes(site) ? 'cluster' : site;
  document.querySelectorAll('[data-site],#directory a[id]').forEach(el=>{
    el.classList.toggle('highlight',el.dataset.site ? el.dataset.site===target : el.id===site);
  });
}
for (const name of ['pointerover','focusin']) document.addEventListener(name,e=>highlight(e.target));
document.addEventListener('focusout',e=>highlight(e.relatedTarget));
controls.forEach(button=>button.onclick=()=>show(button.dataset.view));
show('texas');
document.querySelector('.switch').hidden=false;
