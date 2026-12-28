import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';
const topo = JSON.parse(readFileSync('node_modules/world-atlas/land-110m.json','utf8'));
const land = feature(topo, topo.objects.land);
const out = [];
const N = 16000;
for (let i=0;i<N;i++){ // fibonacci sphere
  const y = 1 - (i/(N-1))*2; const lat = Math.asin(y)*180/Math.PI;
  const lon = ((i*137.50776405)%360)-180;
  if (geoContains(land,[lon,lat])) out.push(+lat.toFixed(2),+lon.toFixed(2));
}
writeFileSync('src/lib/land-dots.json', JSON.stringify(out));
console.log(out.length/2);
