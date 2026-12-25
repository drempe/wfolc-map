'use strict';
(async () => {
  const status = document.querySelector('#load-status');
  try {
    const map = L.map('map', {
      minZoom: 8, maxZoom: 20, zoomSnap: 0.25, zoomControl: false,
      maxBounds: [[27,-107],[32,-100]], attributionControl: false
    });
    L.control.zoom({position:'bottomright'}).addTo(map);
    L.control.scale({imperial:false}).addTo(map);
    L.control.attribution({prefix:false}).addTo(map);

    // Regional reference points only. Sources are listed in the README.
    const landmarks = [
      {name:'Terlingua', location:[29.321586,-103.6160191]},
      {name:'Christmas Mountains', location:[29.43325,-103.4424]}
    ];
    const card = document.querySelector('.station-card');
    const compact = matchMedia('(max-width:850px), (max-height:560px)');
    card.open = !compact.matches;
    const markers = landmarks.map(({name,location}) => {
      const marker = L.marker(location, {
        title:'Zoom to '+name, alt:'Zoom to '+name,
        icon:L.divIcon({className:'landmark',iconSize:[16,16]})
      }).bindTooltip(name, {
        permanent:true, direction:'top', offset:[0,-10], className:'landmark-label'
      }).addTo(map);
      marker.on('click', () => {
        card.open = false;
        map.setView(location,13,{animate:false});
      });
      return marker;
    });
    const bounds = L.featureGroup(markers).getBounds();
    function showView() {
      if (compact.matches) card.open = false;
      const short = innerHeight <= 500;
      map.fitBounds(bounds, {
        paddingTopLeft:compact.matches ? [70,short ? 110 : 145] : [420,105],
        paddingBottomRight:compact.matches ? [105,short ? 55 : 125] : [125,115],
        maxZoom:12, animate:false
      });
    }
    document.querySelector('#recenter').addEventListener('click',showView);
    showView();
    compact.addEventListener('change', () => {
      card.open = !compact.matches;
      map.invalidateSize();
      showView();
    });

    // Keep geographic context behind missing tiles without a second remote service.
    const grid = L.layerGroup().addTo(map);
    map.createPane('grid').style.zIndex = 150;
    map.getPane('grid').style.pointerEvents = 'none';
    function drawGrid() {
      grid.clearLayers();
      const view = map.getBounds();
      const span = view.getEast() - view.getWest();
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
    selectBackground('topo');
    status.hidden = true;
  } catch (error) {
    status.classList.add('error');
    status.textContent = 'The Terlingua map could not load. Please refresh to try again.';
    console.error(error);
  }
})();
