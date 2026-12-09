import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {drawAnatomy} from './anatomical-body.js';
import {correspondence,drawFixture} from './fixture.js';
import {measurements} from './measurements.js';
import {validateSurface,surfaceBounds,drawSurface} from './surface.js';

const el = id => document.getElementById(id);
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(36, 1, .0001, 400);
camera.up.set(0,0,1);
const renderer = new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setClearColor(0,0);
el('stage').prepend(renderer.domElement);
const controls = new OrbitControls(camera,renderer.domElement);
const ambient=new THREE.HemisphereLight(0xfff8e8,0x91a294,1.9);
ambient.position.set(0,0,1);scene.add(ambient);
const sun = new THREE.DirectionalLight(0xfffdf4,2.2);
sun.position.set(-2,-4,6);scene.add(sun);
const rim=new THREE.DirectionalLight(0xfff5db,.95);rim.position.set(4,3,3);scene.add(rim);
const world = new THREE.Group(); scene.add(world);
const palette = {axial:0x50645c,L:0x288278,R:0x405f83,mark:0xc87a2f,tendon:0xa05433};
const cache = new Map();
let mode, data, active, frame=0, running=false, ticket=0, scale=1, origin=[0,0,0];
let localSurface=null,surfaceTicket=0,selectedEvent=-1,pickedPart;
let catalog, correspondenceRegion='', ready=false, lastStart=0, playOrigin=0;
const cfg = {
  animal:['Utahraptor ostrommaysorum','The axial skeleton and limbs share the original three-view landmark frame. Bone contours and soft-tissue volumes are construction hypotheses. The pelvic midline and functional hip centers remain unresolved.','Anatomical reconstruction'],
  registered:['Registered surface','Inspect the declared metric frame and native anatomical side of a locally prepared mesh. The whole-animal assembly has its own frame.','Geometry intake'],
  scale:['Specimen measurements','Each line represents one published measurement. The full-body drawing has its own dimensionless frame.','Utahraptor osteology'],
  adaptive:['Bilateral load transfer','A 20-body generic mechanism falls under gravity. Compare the passive release and a 60 ms left cable command from identical initial conditions. Ground arrows originate at actual contacts; the black point marks system center of mass.','Mechanical experiment'],
  assembly:['Anatomical assembly','Illustrative 3D landmarks from the filed scaffold. Specimen measurements are linked to their anatomical regions.','Schematic · dimensionless'],
  toe:['Digit II articulation','Two CT-derived phalanges from the right foot of Deinonychus MOR 747, at sampled poses in the published model frame.','Comparative fossil surfaces · metres'],
  tail:['Series-elastic tail','An unconstrained trunk, two joint axes and a contracting carriage. A routed elastic tendon couples both joints.','Generic mechanism · SI'],
  biped:['Bilateral load frame','A fabricated free-body mechanism with paired hips, legs, toes and arms, an articulated neck and a two-link tail.','Generic integrated fixture · SI'],
  contact:['Four-pad contact','One free rigid body carries four spherical pads. The recording follows its fall, loading and slip on a level plane.','Generic contact fixture · SI']
};
const presets={
  registered:[],
  animal:[['reference','Scaffold reference'],['inward','Medial and elevated'],['outward','Lateral and lowered']],
  scale:Object.entries(measurements).map(([key,m])=>[key,m.label]),
  adaptive:[['pulse','60 ms left cable pulse'],['passive','Matched passive release']],
  assembly:[['reference','Scaffold reference'],['inward','Inward and higher'],['outward','Outward and lower']],
  toe:[['0','Model zero'],['1','Rotation only'],['2','Best sampled'],['3','Rejected offset']],
  tail:[['pulse','Open-loop pulse'],['passive','Passive control'],['feedback','Delayed load feedback'],['soft','Softer tendon'],['stiff','Stiffer tendon'],['coarse','Coarser timestep'],['fine','Finer timestep'],['rk4','RK4 integrator']],
  biped:[['release','Passive release'],['push','Lateral push'],['fine','Push at finer timestep'],['cable-rest','Cables at rest'],['cable-pulse','Left cable pulse'],['cable-fine','Cable pulse at finer step']],
  contact:[['1','1.0 ms'],['0','2.0 ms'],['2','0.5 ms']]
};
const V = a => new THREE.Vector3(...a);
const str = (n,d=3) => Number(n).toFixed(d);
function options(select, list){
  select.replaceChildren(...list.map(([value,title])=>new Option(title,value)));
}
async function read(url){
  if(!cache.has(url)){
    const response=await fetch(url);
    if(!response.ok) throw Error('Cannot load '+url+' ('+response.status+')');
    cache.set(url,await response.json());
  }
  return cache.get(url);
}
function clear(){
  world.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  world.clear();
}
function mesh(geom,color){
  const item=new THREE.Mesh(geom,new THREE.MeshStandardMaterial({color,roughness:.82}));
  world.add(item); return item;
}
function dot(p,r,c){
  const item=mesh(new THREE.SphereGeometry(r,12,9),c);item.position.copy(V(p));return item;
}
function rod(a,b,r,c){
  const delta=V(b).sub(V(a)),length=delta.length();
  if(length<1e-10) return;
  const item=mesh(new THREE.CylinderGeometry(r,r,length,10),c);
  item.position.copy(V(a)).lerp(V(b),.5);
  item.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
}
function axis(start,dir,size,color){
  rod(V(start).addScaledVector(V(dir),-size).toArray(),V(start).addScaledVector(V(dir),size).toArray(),size*.035,color);
}
function readout(items,note){
  el('measures').replaceChildren(...Object.entries(items).flatMap(([key,value])=>{
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=key;dd.textContent=value;return [dt,dd];
  }));
  el('note').textContent=note;
}
function setCamera(view){
  const dirs={orbit:mode==='toe'?[-2.8,-.7,1.1]:[1.23,-3,.76],side:[0,-3,0],top:[.00001,0,3],front:[3,0,0]};
  controls.target.copy(V(origin));
  const whole=mode==='animal'||mode==='assembly';
  let distance=scale*Math.max(1,1.25/camera.aspect);
  if(whole){
    const width=view==='front'?3:12.9, height=view==='top'?3.1:5.45;
    distance=Math.max(height,width/camera.aspect)/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))+1.25;
  }
  camera.position.copy(V(origin)).addScaledVector(V(dirs[view]).normalize(),distance);
  controls.update();
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
}
function ruler(){
  const height=el('stage').clientHeight;
  const metresPerPx=2*camera.position.distanceTo(controls.target)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/Math.max(1,height);
  const desired=metresPerPx*70,base=10**Math.floor(Math.log10(desired));
  const units=([1,2,5,10].filter(v=>v*base<=desired).pop()??1)*base;
  const isDrawing=mode==='animal'||mode==='assembly';
  el('rulerText').textContent=isDrawing?units+' drawing '+(units===1?'unit':'units'):units>=1?units+' m':Number((units*1000).toPrecision(4))+' mm';
  document.querySelector('.ruler i').style.width=(units/metresPerPx)+'px';
}
function sourceLink(label,url){
  const a=el('recordSource');a.hidden=!url;
  if(url){a.href=url;a.textContent=label;}
}
function showAnimal(){
  const r=catalog.regions.find(item=>item.id===el('region').value)??catalog.regions[0];
  const layers=Object.fromEntries(['bones','joints','muscles','exterior','axial','L','R'].map(id=>[id,el(id).checked]));
  drawAnatomy(world,data,catalog,{variant:el('variant').value,layers,selected:r.id});
  el('inspectName').textContent=r.label;
  const detail={'Fossil or comparative evidence':r.evidence,'Shape in this view':r.geometry};
  if(pickedPart?.region===r.id&&layers[pickedPart.layer]&&layers[pickedPart.side]){
    detail['Selected structure']=pickedPart.part+' · '+({L:'left',R:'right',axial:'axial'}[pickedPart.side]);
  }
  if(r.id==='thigh'||r.id==='shank'){
    const p=data.points,h=el('variant').value,hip=p[h==='reference'?'R hip':'R hip '+h];
    const thigh=V(hip).distanceTo(V(p['R knee'])),shank=V(p['R knee']).distanceTo(V(p['R ankle']));
    detail['Hip–knee / knee–ankle in drawing']=str(thigh,2)+' / '+str(shank,2)+' units · ratio '+str(thigh/shank,2);
  }
  readout(detail,r.uncertainty);
  sourceLink(r.source,r.sourceUrl);
  el('counterpart').hidden=!correspondence[r.id];
}
function showScale(){
  const m=measurements[el('variant').value],half=m.metres/2;
  const p=[-half,0,0],q=[half,0,0];rod(p,q,.0028,palette.L);
  for(const x of [-half,half])rod([x,0,-.018],[x,0,.018],.002,palette.mark);
  for(let i=0;i<=Math.floor(m.metres*100);i++){
    const x=-half+i*.01;rod([x,0,-.03],[x,0,i%10===0?-.05:-.037],.0006,0x647267);
  }
  el('inspectName').textContent=m.specimen;
  readout({'Reported dimension':m.dimension,'Metric span':str(m.metres*1000,1)+' mm','Geometry':'Measurement line · 10 mm divisions'},m.note);
  sourceLink(m.source,m.url);
}
function showAdaptive(f){
  const selectedBody=el('fixtureBody').value;
  drawFixture(world,data,f,{body:selectedBody,axes:el('jointAxes').checked,cables:el('tendons').checked,forces:el('forceVectors').checked,region:correspondenceRegion});
  const sides=f.ground_N.map(n=>n[2]),diff=Math.abs(sides[1]-sides[0]);
  el('inspectName').textContent=f.id;
  if(data.events[selectedEvent]?.frame!==frame)
    selectedEvent=data.events.findIndex(e=>e.frame===frame && e.kind==='peak');
  if(selectedEvent<0)selectedEvent=data.events.findIndex(e=>e.frame===frame);
  const event=data.events[selectedEvent];
  const pickedBody=data.bodies.find(b=>b.name===selectedBody);
  const bodyNames=correspondence[correspondenceRegion];
  readout({'Left / right vertical force':sides.map(n=>str(n,3)).join(' / ')+' N',
    'Absolute load difference':str(diff,5)+' N','Left tension / cable work':str(f.left_tension_N,3)+' N / '+str(f.left_cable_work_J,5)+' J',
    'Cable command / activation':f.command+' / '+str(f.activation,3),
    'Contacting pads':f.contacts.map(c=>data.pads[c.pad].replaceAll('_',' ')).join(', ')||'None',
    ...(pickedBody?{'Fixture segment':pickedBody.name,'Segment mass':str(pickedBody.mass_kg,3)+' kg','Principal inertias':pickedBody.principal_inertia_kg_m2.map(n=>Number(n.toPrecision(4))).join(' / ')+' kg·m²'}:bodyNames?{'Fixture region':bodyNames.join(', ')}:{}),
    ...(event?{'Observed event':event.label,'Event kind':event.kind,...(event.analytic_bracket_s?{'Analytic first touch':str(event.analytic_bracket_s[0]*1000,6)+' ms'}:{}),'Observation interval':str(event.before_s*1000,6)+' – '+str(event.after_s*1000,6)+' ms'}:{})},
    (data.condition==='passive'?'The symmetric passive loads differ at roundoff scale. ':'')+'Arrows use 0.7 mm of display length per newton. The 10 ms archive gives a peak load difference of '+str(data.coarse_peak_N,3)+' N in this run.');
}
function showAssembly(){
  const s=data.points,variant=el('variant').value;
  function pt(n){return variant!=='reference' && /^[LR] hip$/.test(n)?s[n+' '+variant]:s[n];}
  const visible=new Set();
  for(const chain of data.chains){
    if(!el(chain.layer).checked) continue;
    chain.nodes.forEach((n,i)=>{visible.add(n);if(i)rod(pt(chain.nodes[i-1]),pt(n),.042,palette[chain.layer]);});
  }
  const n=el('landmark').value;
  visible.forEach(k=>dot(pt(k),k===n?.115:.063,k===n?palette.mark:palette.axial));
  if(visible.has(n))axis(pt(n),[0,0,1],.22,palette.mark);
  let note='Position is authored in the scaffold frame. Joint orientation is unresolved.';
  if(/hip|iliac/.test(n))note='BYU 7510-10073 preserves a right acetabular margin. The 202.1 mm comparison belongs to scaled Velociraptor. Both Utahraptor functional centers are open.';
  if(/knee/.test(n))note='BYUVP 7510-18078 is a 530.8 mm right femur. Its measured bone length does not calibrate this pivot distance.';
  if(/II (tip|joint)/.test(n))note='The comparative digit study has its own accession and joint frame. The scaffold foot uses illustrative positions.';
  readout({'Landmark':n,'X, Y, Z (illustrative)':pt(n).map(v=>str(v,2)).join(' · '),
    'Marker axis':'Frame +Z, dorsal'},note);
}
function showToe(){
  const pose=data.poses[Number(el('variant').value)];
  for(const [i,b] of data.bones.entries()){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(b.vertices.flat(),3));
    geometry.setIndex(b.faces.flat());geometry.computeVertexNormals();
    const item=mesh(geometry,i?0xb58b5c:0x457e73);
    if(i){
      item.rotation.set(...pose.rotation_deg.map(THREE.MathUtils.degToRad),'XYZ');
      item.position.copy(V(pose.translation_mm).multiplyScalar(.001));
    }
  }
  [[1,0,0],[0,1,0],[0,0,1]].forEach((d,i)=>axis([0,0,0],d,.008,[0xba5341,0x548759,0x497aaf][i]));
  readout({'Surface pair':'MOR 747 · II-1 and II-2','Rotation (XYZ degrees)':pose.rotation_deg.join(' · '),
    'Translation (mm)':pose.translation_mm.join(' · '),'Raw articulation score (0–5)':pose.raw_score===null?'Unscored · penetration':str(pose.raw_score,4),'Vertex penetration':str(pose.max_vertex_penetration_mm,3)+' mm'},
    'Axes mark the published model joint frame. These are static samples. The best sampled pose lies on several search boundaries.');
}
function showTail(f){
  const s=f.sites, senses=f.sensors;
  for(const [a,b,r] of [['trunk_tip','yaw_center',.042],['yaw_center','pitch_center',.026],['pitch_center','tip',.018]])rod(s[a],s[b],r,palette.axial);
  for(const [a,b] of [['fiber_end','guide'],['guide','insertion']])rod(s[a],s[b],.004,palette.tendon);
  for(const n of ['fiber_end','guide','insertion'])dot(s[n],.008,palette.tendon);
  for(const key of ['yaw','pitch'])axis(s[key+'_center'],f.axes[key],.07,palette.mark);
  readout({'Yaw / pitch':senses.q.map(v=>str(THREE.MathUtils.radToDeg(v),1)+'°').join(' / '),'Activation':str(senses.activation),
    'Tendon tension':str(senses.tension)+' N','Mechanical energy':str(senses.energy,5)+' J','Actuator work':str(senses.work,5)+' J'},
    'Ochre shows the series tendon. The two joint axes follow the recorded bodies.');
}
function showContact(row){
  const fields=Object.fromEntries(active.trace_fields.map((k,i)=>[k,row[i]])),p=V([fields.x_m,fields.pad_y_m,fields.pad_z_m]);
  const q=new THREE.Quaternion(fields.pad_qx,fields.pad_qy,fields.pad_qz,fields.pad_qw);
  const body=mesh(new THREE.BoxGeometry(.21,.15,.012),palette.axial);body.position.copy(p);body.quaternion.copy(q);
  for(const x of [-.10,.10])for(const y of [-.07,.07]){
    dot(V([x,y,-.020]).applyQuaternion(q).add(p).toArray(),.020,palette.L);
  }
  const floor=mesh(new THREE.BoxGeometry(.85,.40,.004),0xd1d6c4);floor.position.set(.15,0,-.002);
  readout({'Total normal reaction':str(fields.reaction_z_N,2)+' N','Total shear reaction':str(fields.reaction_x_N,2)+' N',
    'Horizontal displacement':str(fields.x_m*1000,2)+' mm','Deepest sampled overlap':str(fields.max_sampled_penetration_m*1000,2)+' mm'},
    'The four pads share one rigid body. Contact compliance permits a finite overlap.');
}
function showBiped(f){
  for(const b of f.bodies){
    const n=b.name, parent=active.parents[n];
    const color=n.startsWith('left')?palette.L:n.startsWith('right')?palette.R:palette.axial;
    dot(f.origins[n],.011,color);
    if(parent!=='world')rod(f.origins[parent],f.origins[n],.009,color);
    rod(f.origins[n],b.com,.013,color);
  }
  const floor=mesh(new THREE.BoxGeometry(.9,.75,.006),0xd1d6c4);floor.position.z=-.003;
  for(const route of Object.values(f.actuator?.routes??{})){
    rod(route[0],route[1],.004,palette.tendon);
    rod(route[1],route[2],.004,palette.tendon);
  }
  dot(f.com,.022,palette.mark);
  readout({'Total mass':str(active.mass_kg,2)+' kg','Left / right normal load':
    [f.reaction.left[2],f.reaction.right[2]].map(x=>str(x,1)).join(' / ')+' N',
    'Lateral applied force':str(f.push_N,0)+' N',...(f.actuator?.force_N?{'Left cable tension':str(-f.actuator.force_N[0],2)+' N'}:{}),'Deepest pad overlap':str(f.overlap_m*1000,2)+' mm'},
    'Orange marks whole-body center of mass. Sticks connect joint origins and segment mass centers. Only the pads interact with the plane.');
}
function moving(){return ['tail','contact','biped','adaptive'].includes(mode);}
function frameTime(i){
  if(mode==='contact')return active.trace[i][0];
  if(mode==='adaptive')return active.frames[i].t;
  return active.frames[i].time;
}
function drawTrace(){
  const canvas=el('trace'),ctx=canvas.getContext('2d');
  let series;
  if(mode==='adaptive')series=active.trace;
  if(mode==='biped')series=active.frames.map(f=>[f.time,f.reaction.left[2],f.reaction.right[2]]);
  if(mode==='tail')series=active.frames.map(f=>[f.time,f.sensors.tension]);
  if(mode==='contact'){
    const index=active.trace_fields.indexOf('reaction_z_N');
    series=active.trace.map(row=>[row[0],row[index]]);
  }
  const max=Math.max(1,...series.map(row=>Math.max(...row.slice(1))));
  const last=series.at(-1)[0];
  const x=t=>3+t/last*(canvas.width-6),y=v=>canvas.height-3-v/max*(canvas.height-8);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for(let k=1;k<series[0].length;k++){
    ctx.strokeStyle=k===1?'#39765b':'#526e96';ctx.lineWidth=2;ctx.beginPath();
    series.forEach((row,i)=>i?ctx.lineTo(x(row[0]),y(row[k])):ctx.moveTo(x(row[0]),y(row[k])));
    ctx.stroke();
  }
  ctx.strokeStyle='#9b5126';ctx.beginPath();ctx.moveTo(x(frameTime(frame)),0);ctx.lineTo(x(frameTime(frame)),canvas.height);ctx.stroke();
  const title=series[0].length===3?'Ground reaction · left (green) / right (blue)':mode==='tail'?'Series tendon tension':'Total normal reaction';
  el('traceLabel').textContent=title+' · 0–'+str(max,1)+' N · '+str(last,2)+' s';
}
function draw(){
  clear();sourceLink('','');el('counterpart').hidden=true;el('inspectName').textContent='';
  if(mode==='animal')showAnimal();
  if(mode==='registered'){
    if(localSurface){
      const s=localSurface;drawSurface(world,s);el('inspectName').textContent=s.catalog;
      readout({'Taxon / element':s.taxon+' · '+s.element,'Native side':s.native_side,'Reflection applied':s.mirrored?'Yes':'No','Registration frame':s.frame,'Surface status':s.geometry_status,'Triangles':String(s.faces.length)},
        'Source: '+s.provenance.source+'. Permission record: '+s.provenance.permission+'.');
    }else{
      el('inspectName').textContent='Open a surface';
      readout({},'Choose a registered surface file prepared with the local intake tool.');
      sourceLink('Surface preparation','../Specimen-intake.md');
    }
  }
  if(mode==='scale')showScale();
  if(mode==='assembly')showAssembly();
  if(mode==='toe')showToe();
  if(mode==='biped')showBiped(active.frames[frame]);
  if(mode==='tail')showTail(active.frames[frame]);
  if(mode==='contact')showContact(active.trace[frame]);
  if(mode==='adaptive'){
    showAdaptive(active.frames[frame]);
    el('event').value=selectedEvent>=0?String(selectedEvent):'';
  }
  if(moving()){
    drawTrace();
    const t=frameTime(frame);
    el('clock').textContent=mode==='adaptive'?str(t*1000,3)+' ms':str(t,2)+' s';el('time').value=frame;
    el('stage').dataset.stateId=mode==='adaptive'?active.frames[frame].id:mode+'/'+el('variant').value+'/'+frame;
  }else{el('stage').dataset.stateId=mode+'/'+el('variant').value;}
}
function stop(){running=false;el('play').textContent='Play';}
async function loadStudy(changeMode){
  const id=++ticket;
  stop();ready=false;mode=el('mode').value;
  const m=mode;
  const previousTime=m==='adaptive'&&!changeMode&&active?frameTime(frame):null;
  document.body.dataset.mode=m;
  if(changeMode){frame=0;options(el('variant'),presets[m]);}
  const variant=el('variant').value;
  const url={animal:'../assets/assembly.json',assembly:'../assets/assembly.json',toe:'../assets/toe.json',
    adaptive:'../assets/workshop-physics-'+variant+'.json',tail:'../records/tail-'+variant+'.json',
    biped:'../records/biped-'+variant+'.json',contact:'../records/mechanical-verification.json'}[m];
  el('status').textContent='Loading…';el('stageError').hidden=true;
  try{
    const [source,atlas]=await Promise.all([url?read(url):null,m==='animal'?read('../assets/workshop-anatomy.json'):null]);
    if(id!==ticket)return;
    data=source;if(atlas)catalog=atlas;
    active=m==='contact'?source.contact[Number(variant)]:source;
    el('surfaceInput').hidden=m!=='registered';el('choices').hidden=m==='registered';
    el('layers').hidden=!['animal','assembly'].includes(m);
    el('bodyLayers').hidden=el('regions').hidden=m!=='animal';el('landmarks').hidden=m!=='assembly';
    el('mechanicalLayers').hidden=el('events').hidden=m!=='adaptive';
    el('playback').hidden=el('traceBox').hidden=!moving();
    [el('title').textContent,el('description').textContent,el('discipline').textContent]=cfg[m];
    el('viewName').textContent={animal:'Whole-animal view',assembly:'Landmark geometry',scale:'Metric bench',registered:'Local surface',toe:'Joint surfaces',adaptive:'Accepted-state replay',tail:'Tail recording',biped:'Load-frame recording',contact:'Contact recording'}[m];
    el('frameLabel').textContent=['animal','assembly'].includes(m)?'Drawing frame · +X anterior / +Y left / +Z dorsal':m==='toe'?'MOR 747 · local joint frame · m':m==='scale'?'Measurement span · m':m==='registered'?'Standalone surface · m':'World frame · m · +Z up';
    el('variantLabel').textContent={animal:'Hip placement hypothesis',assembly:'Hip placement',scale:'Specimen dimension',toe:'Joint configuration',tail:'Trial',biped:'Trial',adaptive:'Experiment',contact:'Integration step'}[m];
    el('measureTitle').textContent=moving()?'Recorded measurements':m==='animal'?'Anatomical record':m==='toe'?'Joint record':m==='scale'?'Specimen record':'Landmark record';
    if(m==='animal'&&changeMode){
      pickedPart=null;
      options(el('region'),catalog.regions.map(r=>[r.id,r.label]));el('region').value='pelvis';
    }
    if(m==='assembly'&&changeMode){
      const names=Object.keys(data.points).filter(n=>!/(inward|outward)$/.test(n));
      options(el('landmark'),names.map(n=>[n,n]));el('landmark').value='R hip';
    }
    if(m==='adaptive'){
      const prevBody=changeMode?'':el('fixtureBody').value;
      options(el('fixtureBody'),[['',correspondenceRegion?'Linked region':'Whole fixture'],...data.bodies.map(b=>[b.name,b.name.replaceAll('_',' ')])]);
      el('fixtureBody').value=prevBody;selectedEvent=-1;
      options(el('event'),[['','Choose event…'],...data.events.map((e,i)=>[String(i),str(e.after_s*1000,3)+' ms · '+e.label])]);
      frame=previousTime===null?0:Math.max(0,data.frames.findLastIndex(f=>f.t<=previousTime));
    }
    if(moving()){const last=(active.frames??active.trace).length-1;el('time').max=last;frame=Math.min(frame,last);}
    draw();ready=true;
    if(changeMode){
      [origin,scale]={animal:[[-.88,0,2.38],13],assembly:[[-.88,0,2.38],13],scale:[[0,0,-.012],.78],
        toe:[[0,-.005,0],.145],tail:[[-.22,0,0],1.35],contact:[[.15,0,.04],1.06],biped:[[0,0,.46],1.66],adaptive:[[0,0,.5],1.85],registered:[[0,0,0],1]}[m];
      if(m==='registered'&&localSurface)({origin,scale}=surfaceBounds(localSurface.vertices));
      resize();setCamera(m==='scale'?'side':'orbit');
    }
    ruler();
    el('status').textContent=m==='adaptive'&&previousTime!==null?'Recorded states · at or before prior clock '+str(previousTime*1000,3)+' ms':moving()?'Recorded states · drag the timeline to inspect':m==='animal'?'Static reference · select a structure':'Static reference · orbit to inspect';
  }catch(error){
    if(id!==ticket)return;
    clear();el('stageError').hidden=false;el('stageError').textContent='Study unavailable. '+error.message;
    el('status').textContent=String(error);
  }
}
el('mode').onchange=()=>{correspondenceRegion='';loadStudy(true);};
el('variant').onchange=()=>{if(ready)loadStudy(false);};
for(const id of ['landmark','region','axial','L','R','bones','joints','muscles','exterior','jointAxes','forceVectors','tendons','fixtureBody']){
  el(id).onchange=()=>{if(ready)draw();};
}
el('counterpart').onclick=()=>{
  correspondenceRegion=el('region').value;el('mode').value='adaptive';loadStudy(true);
};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(ready)setCamera(b.dataset.view);});
el('event').onchange=()=>{
  if(!ready||el('event').value==='')return;
  stop();selectedEvent=Number(el('event').value);frame=data.events[selectedEvent].frame;draw();
};
el('time').oninput=e=>{if(ready){stop();frame=Number(e.target.value);draw();}};
el('play').onclick=()=>{
  if(!ready)return;if(running){stop();return;}
  if(frame===Number(el('time').max)){frame=0;draw();}
  running=true;el('play').textContent='Pause';lastStart=performance.now();playOrigin=frameTime(frame);
};
function animate(now){
  if(running&&ready){
    const t=playOrigin+(now-lastStart)/1000*(mode==='adaptive'?0.2:1);
    const last=Number(el('time').max);let next=frame;
    while(next<last&&frameTime(next+1)<=t)next++;
    if(next!==frame){frame=next;draw();}
    if(frame===last)stop();
  }
  renderer.render(scene,camera);requestAnimationFrame(animate);
}
const stage=el('stage');
function resize(){
  const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();if(ready)ruler();
}
controls.addEventListener('change',()=>{if(ready)ruler();});
el('surfaceFile').onchange=async()=>{
  const ticket=++surfaceTicket,file=el('surfaceFile').files[0];if(!file)return;
  try{
    const s=validateSurface(JSON.parse(await file.text()));
    if(ticket!==surfaceTicket)return;
    localSurface=s;
    if(mode==='registered'){
      ({origin,scale}=surfaceBounds(s.vertices));el('stageError').hidden=true;draw();setCamera('orbit');ruler();
      el('status').textContent='Static reference · file opened locally';
    }
  }catch(error){
    if(ticket===surfaceTicket&&mode==='registered'){
      el('stageError').textContent=error.message;el('stageError').hidden=false;
      el('status').textContent='File rejected · previous view retained';
    }
  }
};
let pointerStart;
renderer.domElement.addEventListener('pointerdown',e=>{pointerStart=[e.clientX,e.clientY];});
renderer.domElement.addEventListener('pointerup',e=>{
  if(!ready||mode!=='animal'||!pointerStart||Math.hypot(e.clientX-pointerStart[0],e.clientY-pointerStart[1])>4)return;
  const box=renderer.domElement.getBoundingClientRect(),pick=new THREE.Raycaster();
  pick.setFromCamera(new THREE.Vector2(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height),camera);
  const hit=pick.intersectObjects(world.children,true).find(h=>h.object.userData.region);
  if(hit){pickedPart=hit.object.userData;el('region').value=pickedPart.region;draw();}
});
el('openEvidence').onclick=async()=>{
  const dialog=el('evidenceDesk');dialog.showModal();
  el('evidenceList').setAttribute('aria-busy','true');el('evidenceList').textContent='Loading records…';
  try{
    const desk=await read('../assets/workshop-evidence.json');
    const sections=desk.records.map(r=>{
      const s=document.createElement('section'),h=document.createElement('h3'),p=document.createElement('p'),a=document.createElement('a');
      h.textContent=r.title;p.textContent=r.detail;a.textContent=r.source;a.href=r.url;a.target='_blank';a.rel='noopener';s.append(h,p,a);return s;
    });
    el('evidenceList').replaceChildren(...sections);
  }catch(error){el('evidenceList').textContent=error.message;}
  finally{el('evidenceList').setAttribute('aria-busy','false');}
};
el('closeEvidence').onclick=()=>el('evidenceDesk').close();
new ResizeObserver(resize).observe(stage);resize();loadStudy(true);requestAnimationFrame(animate);
