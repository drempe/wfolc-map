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
      style:{color:'#af4c00',weight:4,dashArray:'11 7',fillColor:'#ffbb48',fillOpacity:0.09}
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
    function showView(regional = false) {
      if (compact.matches) card.open = false;
      const short = innerHeight <= 500;
      const options = {
        paddingTopLeft:compact.matches ? [24, short ? 70 : 110] : [380,50],
        paddingBottomRight:compact.matches ? [24, short ? 65 : 100] : [86,70],
        animate:false
      };
      map.fitBounds(regional ? bounds.pad(48) : bounds, options);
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
    showView();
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
    let background;
    function selectBackground(name) {
      if (background) background.remove();
      notice.hidden = true;
      const aerial = name === 'aerial';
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
      tiles.addTo(map);
      buttons.forEach(b => b.setAttribute('aria-pressed',String(b.dataset.basemap === name)));
    }
    buttons.forEach(button => button.addEventListener('click', () => selectBackground(button.dataset.basemap)));
    selectBackground('aerial');
    status.hidden = true;
  } catch (error) {
    status.classList.add('error');
    status.textContent = 'The Terlingua map could not load. Please refresh to try again.';
    console.error(error);
  }
})();
