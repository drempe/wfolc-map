'use strict';
(async () => {
  const status = document.querySelector('#load-status');
  try {
    const response = await fetch('data/terlingua.geojson');
    if (!response.ok) throw new Error('Missing station boundary');
    const station = await response.json();
    const map = L.map('map', {
      minZoom: 8, maxZoom: 20, zoomSnap: 0.25, zoomControl: false,
      maxBounds: [[27,-107],[32,-100]], attributionControl: false
    });
    L.control.zoom({position:'bottomright'}).addTo(map);
    L.control.scale({imperial:false}).addTo(map);
    L.control.attribution({prefix:false}).addTo(map);

    const outline = L.geoJSON(station, {
      interactive:false, style:{color:'#fffefa',weight:6,opacity:0.95,fill:false}
    }).addTo(map);
    const boundary = L.geoJSON(station, {
      className:'property-line',style:{color:'#af4c00',weight:4,dashArray:'11 7',fillColor:'#ffbb48',fillOpacity:0.09}
    }).addTo(map);
    const bounds = outline.getBounds();
    const center = bounds.getCenter();
    const card = document.querySelector('.station-card');
    const compact = matchMedia('(max-width:850px), (max-height:560px)');
    card.open = !compact.matches;
    boundary.on('click', () => {card.open = !card.open;});
    const pin = L.marker(center, {
      title:'Zoom to Terlingua Field Station',
      alt:'Zoom to Terlingua Field Station',
      icon:L.divIcon({className:'station-pin',iconSize:[20,20]})
    }).bindTooltip('Terlingua Field Station', {
      permanent:true, direction:'top', offset:[0,-12], className:'station-pin-label'
    });
    // Keep the two regional reference points distinct from the property pin.
    const landmarks = L.layerGroup();
    for (const [name,point] of [
      ['Terlingua',[29.321586,-103.6160191]],
      ['Christmas Mountains',[29.43325,-103.4424]]
    ]) {
      L.marker(point, {
        title:name, alt:name, icon:L.divIcon({className:'landmark',iconSize:[14,14]})
      }).bindTooltip(name, {direction:'bottom',offset:[0,8]})
        .bindPopup(name).addTo(landmarks);
    }
    const regionButton = document.querySelector('#region');
    function showView(regional = false, context = false) {
      if (compact.matches) card.open = false;
      const short = innerHeight <= 500;
      const options = {
        paddingTopLeft:compact.matches ? [24, short ? 70 : 110] : [380,50],
        paddingBottomRight:compact.matches ? [24, short ? 65 : 100] : [86,70],
        animate:false
      };
      map.fitBounds(regional ? bounds.pad(48) : context ? bounds.pad(1.15) : bounds, options);
    }
    function updateMarker() {
      const regional = map.getZoom() < 14;
      if (regional) {
        landmarks.addTo(map);
        pin.addTo(map);
      } else {
        landmarks.remove();
        pin.remove();
      }
      document.querySelector('.boundary-note').classList.toggle('regional',regional);
      document.querySelector('#legend-label').textContent = regional ? 'Field station' : 'Approximate boundary';
      regionButton.textContent = regional ? 'View property' : 'View Big Bend region';
    }
    pin.on('click', () => showView());
    regionButton.addEventListener('click', () => {
      const regional = map.getZoom() >= 14;
      if (regional) selectBackground('topo');
      showView(regional);
    });
    document.querySelector('#recenter').addEventListener('click', () => showView());
    map.on('zoomend',updateMarker);
    const initial = new URLSearchParams(location.search).get('view');
    showView(false,initial === 'geology');
    compact.addEventListener('change', () => {
      card.open = !compact.matches;
      map.invalidateSize();
      showView(map.getZoom() < 14);
    });

    // Keep geographic context behind missing tiles without a second remote service.
    const grid = L.layerGroup().addTo(map);
    map.createPane('grid').style.zIndex = 150;
    map.getPane('grid').style.pointerEvents = 'none';
    function drawGrid() {
      grid.clearLayers();
      const view = map.getBounds();
      const span = view.getEast() - view.getWest();
      if (!Number.isFinite(span) || span <= 0 || !map.getSize().x) return;
      const step = 10 ** Math.floor(Math.log10(span * 150 / map.getSize().x));
      const spacing = [1,2,5,10].map(n => n*step).find(s => s*map.getSize().x >= span*100) || step*10;
      const decimals = Math.max(0,-Math.floor(Math.log10(spacing)));
      const style = {pane:'grid',interactive:false,color:'#948975',weight:1,opacity:0.32};
      function label(point, value) {
        L.marker(point,{pane:'grid',interactive:false,keyboard:false,
          icon:L.divIcon({className:'grid-label',html:value,iconAnchor:[-4,-4]})}).addTo(grid);
      }
      for (let x = Math.ceil(view.getWest()/spacing)*spacing; x < view.getEast(); x+=spacing) {
        L.polyline([[view.getNorth(),x],[view.getSouth(),x]],style).addTo(grid);
        label([view.getNorth(),x],Math.abs(x).toFixed(decimals)+'° W');
      }
      for (let y = Math.ceil(view.getSouth()/spacing)*spacing; y < view.getNorth(); y+=spacing) {
        L.polyline([[y,view.getWest()],[y,view.getEast()]],style).addTo(grid);
        label([y,view.getWest()],y.toFixed(decimals)+'° N');
      }
    }
    map.on('moveend',drawGrid);
    drawGrid();

    const notice = document.querySelector('.tile-status');
    const buttons = document.querySelectorAll('[data-basemap]');
    const detailBounds = {"terrain": [[29.420401223596617, -103.49445852424886], [29.426855377387476, -103.48736894462475]], "aerial": [[29.41849315505709, -103.49668763365355], [29.428760665200173, -103.48511982215123]]};
    // Keep imagery below geology (380) and the property outline (Leaflet overlay pane, 400).
    map.createPane('stationImagery').style.zIndex = 350;
    const aerialDetail = L.imageOverlay('assets/terlingua-aerial.webp',detailBounds.aerial,{
      pane:'stationImagery', zIndex:2, attribution:'<a href="terlingua-data.html">USDA / TxGIO</a>'
    });
    const relief = L.imageOverlay('assets/terlingua-terrain.webp',detailBounds.terrain,{
      pane:'stationImagery', zIndex:3, attribution:'<a href="terlingua-data.html">USGS 3DEP</a>'
    });
    const detailStatus = document.querySelector('.detail-status');
    const checkbox = document.querySelector('#contours');
    const control = document.querySelector('#contour-control');
    const contourPrefs = {aerial:false, lidar:true};
    let background, current, contours, pending = false;
    for (const layer of [aerialDetail,relief]) {
      layer.on('error', () => {
        if (!map.hasLayer(layer)) return;
        detailStatus.hidden = false;
        detailStatus.textContent = 'Station image unavailable. Refresh to retry.';
      });
    }
    async function drawContours() {
      if (control.hidden || !checkbox.checked) {
        if (contours) contours.remove();
        return;
      }
      if (!contours) {
        if (pending) return;
        pending = true;
        try {
          const result = await fetch('data/terlingua-contours.geojson');
          if (!result.ok) throw new Error('Unavailable elevation contours');
          contours = L.geoJSON(await result.json(),{
            smoothFactor:0.5,
            onEachFeature(feature,layer) {
              layer.bindTooltip(feature.properties.elev_m.toLocaleString('en-US')+' m NAVD 88',
                {sticky:true,className:'elevation-label'});
            }
          });
        } catch (error) {
          detailStatus.textContent = 'Contours unavailable. Toggle to retry.';
          detailStatus.hidden = false;
          checkbox.checked = false;
          return;
        } finally { pending = false; }
      }
      if (control.hidden || !checkbox.checked) return;
      contours.setStyle(f => ({
        color:current==='lidar' ? (f.properties.index ? '#695434' : '#857555') :
          (f.properties.index ? '#ffe397' : '#fff9da'),
        weight:f.properties.index ? 1.25 : 0.6, opacity:f.properties.index ? 0.9 : 0.66
      }));
      contours.addTo(map);
      outline.bringToFront();
      boundary.bringToFront();
    }
    const units = {
  "Qal": [
    "Stream alluvium and low terraces",
    "Holocene",
    "#fff68c"
  ],
  "Qf": [
    "Colluvium and fan deposits",
    "Holocene, locally older",
    "#ffbb53"
  ],
  "Qao": [
    "Older Quaternary deposits",
    "Pleistocene",
    "#da9835"
  ],
  "Ti": [
    "Intrusive igneous rocks",
    "Tertiary, undivided",
    "#ce5082"
  ],
  "Tv": [
    "Extrusive igneous rocks",
    "Tertiary, undivided",
    "#ffa7b0"
  ],
  "Tc": [
    "Chisos Formation",
    "Eocene\u2013Oligocene",
    "#e4db51"
  ],
  "Kj": [
    "Javelina Formation",
    "Late Cretaceous",
    "#b8cd75"
  ],
  "Kag": [
    "Aguja Formation",
    "Late Cretaceous",
    "#8aca8c"
  ],
  "Kp": [
    "Pen Formation",
    "Late Cretaceous",
    "#82d5c9"
  ],
  "Kbse": [
    "Boquillas Formation",
    "Late Cretaceous",
    "#d1ee88"
  ],
  "Kbd": [
    "Buda Limestone and Del Rio Clay",
    "Cretaceous",
    "#538f41"
  ],
  "Ks-t": [
    "Santa Elena, Sue Peaks, Del Carmen and Telephone Canyon units",
    "Cretaceous",
    "#639e77"
  ]
};
    const geoControl = document.querySelector('.geology-opacity');
    const opacity = document.querySelector('#opacity');
    const panel = document.querySelector('#geology-key');
    const siteInfo = document.querySelector('#station-info');
    const geoExtent = L.latLngBounds([[29.365,-103.56],[29.482,-103.42]]);
    const geoPane = map.createPane('geologicUnits');
    geoPane.style.zIndex = 380;
    geoPane.style.opacity = opacity.value / 100;
    opacity.addEventListener('input', () => {geoPane.style.opacity = opacity.value / 100;});
    const unitKey = document.querySelector('#unit-key');
    for (const [id, [name,age,color]] of Object.entries(units)) {
      const row = document.createElement('div');
      row.innerHTML = '<i style="background:'+color+'"></i><b>'+id+'</b><span>'+name+'</span>';
      unitKey.appendChild(row);
    }
    let geology, loadingGeology = false;
    const geologyRenderer = L.svg({pane:'geologicUnits'});
    async function showGeology() {
      if (current !== 'geology') {
        if (geology) geology.remove();
        return;
      }
      if (geology) {geology.addTo(map);return;}
      if (loadingGeology) return;
      loadingGeology = true;
      try {
        const response = await fetch('data/terlingua-geology.geojson');
        if (!response.ok) throw new Error('Geology data unavailable');
        geology = L.geoJSON(await response.json(),{
          pane:'geologicUnits',renderer:geologyRenderer,smoothFactor:0.3,
          attribution:'<a href="terlingua-data.html#geology">UT BEG / TxGIO</a>',
          style:({properties:p}) => p.unit ?
            {color:'#423b32',weight:0.9,fillColor:units[p.unit][2],fillOpacity:1} :
            {color:'#75262d',weight:2.5},
          onEachFeature({properties:p},layer) {
            const info = p.unit ? units[p.unit] : null;
            const title = info ? p.unit+' · '+info[0] : p.fault === 2 ? 'Normal fault' : 'Mapped fault';
            layer.bindTooltip(title,{sticky:true,className:'elevation-label'});
            layer.bindPopup('<strong>'+title+'</strong>'+(info ? info[1]+'<br>' : '')+'BEG · 1:250,000',{className:'geology-popup'});
            layer.on('click',()=>{if(compact.matches) card.open=false;});
          }
        });
        if (current === 'geology') {geology.addTo(map); checkGeologyExtent();}
      } catch(error) {
        if (current === 'geology') {
          detailStatus.textContent = 'Geology unavailable. Reload to retry.';
          detailStatus.hidden = false;
        }
      } finally {loadingGeology=false;}
    }
    function checkGeologyExtent() {
      if (current !== 'geology' || !geology) return;
      detailStatus.hidden = geoExtent.intersects(map.getBounds());
      if (!detailStatus.hidden) detailStatus.textContent = 'Outside geology coverage. Use Recenter.';
    }
    map.on('moveend',checkGeologyExtent);
    function updateDetails() {
      const local = map.getZoom() >= 14 && current !== 'topo';
      const terrain = local && (current === 'lidar' || current === 'geology');
      if (local) aerialDetail.addTo(map);
      else aerialDetail.remove();
      if (terrain) relief.addTo(map);
      else relief.remove();
      control.hidden = !local || current === 'geology';
      checkbox.checked = !!contourPrefs[current];
      drawContours();
    }
    checkbox.addEventListener('change', () => {
      detailStatus.hidden = true;
      contourPrefs[current] = checkbox.checked;
      drawContours();
    });
    map.on('zoomend',updateDetails);

    function selectBackground(name) {
      detailStatus.hidden = true;
      if (current === 'geology' && name !== 'geology') map.closePopup();
      if (name === 'geology' && current !== 'geology' && !compact.matches) card.open=true;
      current = name;
      const geologic = name === 'geology';
      geoControl.hidden = panel.hidden = !geologic;
      siteInfo.hidden = geologic;
      document.querySelector('.region').textContent = geologic ? 'Geology · Map legend' : 'Big Bend  /  West Texas';
      showGeology();
      const address = new URL(location.href);
      if (name === 'aerial') address.searchParams.delete('view');
      else address.searchParams.set('view',name);
      history.replaceState(null,'',address);
      if ((name === 'lidar' || geologic) && (map.getZoom() < 14 || !map.getBounds().intersects(bounds))) showView();
      updateDetails();
      buttons.forEach(b => b.setAttribute('aria-pressed',String(b.dataset.basemap === name)));
      if (background && background.isAerial === (name !== 'topo')) return;
      if (background) background.remove();
      notice.hidden = true;
      const aerial = name !== 'topo';
      const service = aerial ? 'USGSImageryOnly' : 'USGSTopo';
      const source = 'https://basemap.nationalmap.gov/arcgis/rest/services/'+service+'/MapServer';
      const tiles = L.tileLayer(source+'/tile/{z}/{y}/{x}', {
        maxNativeZoom:16, maxZoom:20, noWrap:true,
        attribution:(aerial ? 'USDA, ' : '')+'<a href="'+source+'" target="_blank" rel="noopener">USGS The National Map</a>'
      });
      tiles.on('tileerror', () => {if (background === tiles) notice.hidden = false;});
      tiles.on('load', () => {
        if (background === tiles && !tiles.getContainer().querySelector('img:not(.leaflet-tile-loaded)')) notice.hidden = true;
      });
      background = tiles;
      tiles.isAerial = aerial;
      tiles.addTo(map);
    }
    buttons.forEach(button => button.addEventListener('click', () => selectBackground(button.dataset.basemap)));
    selectBackground(['lidar','geology','topo'].includes(initial) ? initial : 'aerial');
    status.hidden = true;
  } catch (error) {
    status.classList.add('error');
    status.textContent = 'The Terlingua map could not load. Please refresh to try again.';
    console.error(error);
  }
})();
