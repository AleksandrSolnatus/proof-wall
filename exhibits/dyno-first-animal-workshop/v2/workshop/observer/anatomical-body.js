// Illustrative surface assembly in the original three-view scaffold frame.
// This module receives display state only. Metric surfaces use their own registration.
import * as THREE from 'three';

const V = xyz => new THREE.Vector3(...xyz);
const shift = (point, x, y, z) => point.clone().add(new THREE.Vector3(x, y, z));
const mix = (a, b, t) => a.clone().lerp(b, t);
const taper = [[0, .56], [.06, .98], [.17, .76], [.42, .53], [.66, .54], [.85, .67], [.95, 1], [1, .72]];
const smooth = [[0, .25], [.12, .73], [.35, 1], [.61, .96], [.85, .54], [1, .15]];
const boneColor = {axial: 0xb39d79, L: 0xc5b18e, R: 0x9c8969};
const tissueColor = {muscles: 0x9e574b, exterior: 0x53776c, joints: 0x35877e};
const tissueAlpha = {bones: 1, joints: .92, muscles: .65, exterior: .17};
const axialRegions = new Set(['skull','jaw','neck','trunk','ribs','sacrum','tail']);

function crossSections(centers, widths, depths, segments = 10) {
  const vertices = [], indices = [];
  for (let i = 0; i < centers.length; i++) {
    const center = centers[i];
    const tangent = centers[Math.min(i + 1, centers.length - 1)].clone()
      .sub(centers[Math.max(0, i - 1)]).normalize();
    const ref = Math.abs(tangent.y) > .96 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const lateral = ref.clone().addScaledVector(tangent, -ref.dot(tangent)).normalize();
    const vertical = tangent.clone().cross(lateral).normalize();
    for (let j = 0; j < segments; j++) {
      const angle = j * Math.PI * 2 / segments;
      const surface = center.clone().addScaledVector(lateral, widths[i] * Math.cos(angle))
        .addScaledVector(vertical, depths[i] * Math.sin(angle));
      vertices.push(...surface.toArray());
      if (i + 1 === centers.length) continue;
      const a = i * segments + j, b = i * segments + (j + 1) % segments;
      indices.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }
  const end = (centers.length - 1) * segments;
  for (let j = 1; j < segments - 1; j++) indices.push(0, j + 1, j, end, end + j, end + j + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function drawAnatomy(group, scaffold, catalog, options = {}) {
  const layers = {bones:true, joints:false, muscles:false, exterior:false, axial:true,
    L:true, R:true, ...options.layers};
  const materialCache = new Map();
  const regionIds = new Set(catalog.regions.map(r => r.id));
  const named = id => V(scaffold.points[id]);
  const hipVariant = ['inward', 'outward'].includes(options.variant) ? ' ' + options.variant : '';
  const body = (id, side) => named(side + ' ' + id + (id === 'hip' ? hipVariant : ''));

  function add(geometry, region, side, layer, part) {
    if (!regionIds.has(region)) throw Error('Uncatalogued anatomy region ' + region);
    const selected = options.selected === region;
    const key = [side, layer, selected].join('/');
    if (!materialCache.has(key)) {
      const color = selected && layer !== 'exterior' ? (layer === 'muscles' ? 0xa14234 : 0xe09c42)
        : (tissueColor[layer] ?? boneColor[side]);
      materialCache.set(key, new THREE.MeshStandardMaterial({color, roughness:.82,
        side:THREE.DoubleSide, opacity:tissueAlpha[layer], transparent: tissueAlpha[layer] < 1,
        depthWrite:layer !== 'exterior' && layer !== 'muscles'}));
    }
    const mesh = new THREE.Mesh(geometry, materialCache.get(key));
    mesh.name = part;
    mesh.userData = {region, side, layer, part, geometryStatus:'illustrative'};
    mesh.renderOrder = layer === 'exterior' ? 2 : layer === 'muscles' ? 1 : 0;
    group.add(mesh);
    return mesh;
  }
  const visible = (region, side, layer) => layers[layer] && layers[side] && (layers.axial || !axialRegions.has(region));
  function loft(region, side, layer, name, points, widths, depths = widths, segments = 10) {
    if (!visible(region, side, layer)) return;
    return add(crossSections(points, widths, depths, segments), region, side, layer, name);
  }
  function segment(region, side, layer, name, a, b, radius, profile=taper, depthRatio=1, bow=0) {
    if (!visible(region, side, layer)) return;
    const points = profile.map(([t]) => shift(mix(a,b,t), 0, 0, bow * Math.sin(Math.PI*t)));
    const widths = profile.map(([,r]) => r*radius);
    return loft(region,side,layer,name,points,widths,widths.map(r=>r*depthRatio));
  }
  function arc(region, side, name, knots, radius, endRadius = .35) {
    if (!visible(region, side, 'bones')) return;
    const points = new THREE.CatmullRomCurve3(knots).getPoints(7);
    const radii = points.map((_,i) => radius * THREE.MathUtils.lerp(1, endRadius, i/(points.length-1)));
    return loft(region, side, 'bones', name, points, radii);
  }
  function ball(region,side,layer,name,point,radii) {
    if (!visible(region, side, layer)) return;
    const item = add(new THREE.SphereGeometry(1,12,8),region,side,layer,name);
    item.position.copy(point);
    item.scale.set(...radii);
  }
  function joint(region,side,name,point,r) {
    ball(region,side,'joints',name,point,[r,r,r]);
  }
  function leaf(region,side,name,points,holes,thickness,widthAt) {
    if (!visible(region, side, 'bones')) return;
    const contour = pts => pts.map(([x,z]) => new THREE.Vector2(x,z));
    const shape = new THREE.Shape(contour(points));
    shape.holes.push(...holes.map(loop => new THREE.Path(contour(loop))));
    const geo = new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,steps:1});
    const pos = geo.getAttribute('position');
    const sign = side === 'L' ? 1 : -1;
    for (let i=0;i<pos.count;i++) {
      const x=pos.getX(i), z=pos.getY(i), away=pos.getZ(i);
      pos.setXYZ(i,x,sign*(widthAt(x,z)+away),z);
    }
    // x,z,-y is right-handed. Reverse the reflected mesh to preserve exterior normals.
    if (sign === 1) {
      for (let i=0; i<pos.count; i+=3) {
        const p = new THREE.Vector3().fromBufferAttribute(pos,i+1);
        pos.setXYZ(i+1, pos.getX(i+2), pos.getY(i+2), pos.getZ(i+2));
        pos.setXYZ(i+2, p.x, p.y, p.z);
      }
    }
    geo.computeVertexNormals();
    add(geo,region,side,'bones',name);
  }

  const sacrum=named('sacrum'), neckBase=named('neck base'), occiput=named('occiput');
  const snout=named('snout'), roof=named('skull roof'), jaw=named('lower jaw');
  const spine = (keys, n, region, widthA, widthB, heightA, heightB) => {
    const curve = new THREE.CatmullRomCurve3(keys.map(named));
    for (let i=0;i<n;i++) {
      const u=(i+.5)/n;
      const r=THREE.MathUtils.lerp(widthA,widthB,u), h=THREE.MathUtils.lerp(heightA,heightB,u);
      const a=curve.getPointAt((i+.04)/n), b=curve.getPointAt((i+.97)/n);
      const c=mix(a,b,.55);
      segment(region,'axial','bones','Centrum',a,b,r,[[0,.89],[.18,1],[.53,.74],[.86,1],[1,.89]], .83);
      segment(region,'axial','bones','Neural spine',shift(c,0,0,.2*r),shift(c,-.5*r,0,h),r*.58,
        [[0,1],[.46,.8],[1,.30]],1);
      if (region !== 'tail' || u>.55) {
        for(const sign of [-1,1]) segment(region,'axial','bones','Transverse process',shift(c,0,0,r*.44),
          shift(c,-.7*r,sign*r*1.95,r*.65),r*.34,[[0,1],[.65,.75],[1,.36]]);
      }
      if(i>0) joint(region,'axial','Series interval',curve.getPointAt(i/n),r*.37);
    }
  };
  // Counts below provide visual intervals for regional articulation.
  spine(['tail tip','distal tail','middle tail','tail root','sacrum'],24,'tail',.023,.122,.025,.23);
  spine(['sacrum','trunk middle','thorax','neck base'],11,'trunk',.128,.094,.265,.165);
  spine(['neck base','mid neck','upper neck','occiput'],8,'neck',.093,.071,.145,.095);
  const tailPath = new THREE.CatmullRomCurve3(['tail tip','distal tail','middle tail','tail root','sacrum'].map(named));
  const tailShell = tailPath.getSpacedPoints(18);
  for(const [layer,w,d] of [['muscles',.29,.23],['exterior',.41,.37]]) {
    const widths=tailShell.map((_,i)=>.018+w*(i/(tailShell.length-1))**1.35);
    const depths=tailShell.map((_,i)=>.018+d*(i/(tailShell.length-1))**1.35);
    loft('tail','axial',layer,'Tapered tail envelope',tailShell,widths,depths,16);
  }
  for (const layer of ['muscles','exterior']) {
    const neckLine=[neckBase,named('mid neck'),named('upper neck'),occiput];
    const widths=(layer==='exterior' ? [.36,.29,.21,.22] : [.24,.19,.14,.16]);
    loft('neck','axial',layer,'Cervical envelope',neckLine,widths,widths.map(w=>w*1.10),16);
  }
  loft('trunk','axial','exterior','Thoracoabdominal envelope',
    [shift(sacrum,-.85,0,-.12),shift(sacrum,-.18,0,-.26),shift(sacrum,.55,0,-.37),
      shift(named('trunk middle'),.18,0,-.39),shift(named('thorax'),-.15,0,-.32),shift(neckBase,-.02,0,-.04)],
    [.33,.69,.79,.80,.67,.36],[.35,.61,.65,.66,.57,.36],20);
  segment('sacrum','axial','bones','Sacral bar',shift(sacrum,-.66,0,0),shift(sacrum,.53,0,-.015),.14,
    [[0,.62],[.18,1],[.62,1],[.88,.9],[1,.64]],.79);
  joint('sacrum','axial','Scaffold midline landmark',sacrum,.10);

  // Bridge the dorsal lateral plates across the cranial midline at the braincase and muzzle.
  // Openings in the side walls remain visible in three dimensions.
  loft('skull','axial','bones','Occipital and braincase proxy',
    [shift(occiput,-.035,0,0),shift(occiput,.08,0,-.032),shift(occiput,.21,0,-.025),
      shift(occiput,.28,0,.006)], [.058,.142,.184,.145],[.056,.118,.12,.070],12);
  loft('skull','axial','bones','Nasal roof proxy',
    [shift(roof,-.025,0,-.026),shift(roof,.24,0,-.074),shift(snout,-.33,0,.134),shift(snout,-.09,0,.076),shift(snout,0,0,.035)],
    [.197,.168,.132,.103,.076],[.031,.037,.034,.034,.025],12);
  ball('jaw','axial','bones','Mandibular symphysis proxy',shift(snout,-.065,0,-.147),[.065,.096,.023]);

  for (const [side,sign] of [['L',1],['R',-1]]) {
    const at = id=>body(id,side);
    const hip=at('hip'), knee=at('knee'), ankle=at('ankle'), mt=at('metatarsus');
    const shoulder=at('shoulder'), elbow=at('elbow'), wrist=at('wrist'), hand=at('hand');
    const ilium=at('iliac reference');
    const cheek=at('cheek');
    // Side wall of the cranium with open temporal, orbital and antorbital spaces.
    const headLen=snout.x-occiput.x, z0=jaw.z+.12;
    const skullPoint=([u,dz])=>[occiput.x+u*headLen,z0+dz];
    const skullWidth=x=>THREE.MathUtils.lerp(Math.abs(cheek.y)*.88,.068,THREE.MathUtils.clamp((x-occiput.x)/headLen,0,1)**1.5);
    const skullEdge=[[0,.10],[.05,.27],[.19,.365],[(roof.x-occiput.x)/headLen,roof.z-z0],
      [.58,.315],[.79,.235],[.966,.170],[1,.095],[.98,.023],[.72,.012],[.53,.033],[.38,.025],[.24,-.013],[.10,.012]];
    const fenestra=[
      [[.068,.115],[.13,.263],[.208,.292],[.186,.142],[.139,.095]],
      [[.246,.125],[.241,.30],[.295,.341],[.38,.32],[.395,.233],[.340,.113],[.291,.084]],
      [[.447,.100],[.493,.245],[.570,.256],[.736,.168],[.752,.119],[.650,.087]],
      [[.814,.120],[.850,.163],[.936,.141],[.928,.107],[.87,.098]]];
    leaf('skull',side,'Schematic cranial wall',skullEdge.map(skullPoint),fenestra.map(loop=>loop.map(skullPoint)),.028,skullWidth);
    const hinge=shift(occiput,.043,sign*.20,-.258);
    const jawPath=[hinge,shift(cheek,-.05,sign*-.01,-.165),shift(jaw,.03,sign*.18,-.002),
      shift(snout,-.28,sign*.14,-.185),shift(snout,-.035,sign*.077,-.138)];
    loft('jaw',side,'bones','Mandibular ramus',jawPath,[.045,.044,.052,.048,.036],[.067,.088,.065,.056,.019],10);
    joint('jaw',side,'Jaw landmark',hinge,.055);
    for(let i=0;i<7;i++) {
      const u=.51+i*.065, x=occiput.x+u*headLen;
      const a=new THREE.Vector3(x,sign*(skullWidth(x)+.010),z0+.024);
      segment('skull',side,'bones','Indicative tooth',a,shift(a,-.015,0,-.058),.014,[[0,1],[.55,.68],[1,.04]],1.2);
    }

    for(let i=0;i<8;i++) {
      const t=i/7, x=.31+1.69*t;
      const curve=Math.sin(Math.PI*(.10+.80*t));
      const w=Math.abs(scaffold.points['L rib anterior'][1])*(.61+.39*curve);
      const depth=(named('trunk middle').z-named('L rib ventral').z)*(.59+.43*curve);
      const z=THREE.MathUtils.lerp(named('trunk middle').z,named('thorax').z,t);
      const ribs=[[x,sign*.14,z+.04],[x-.025,sign*.70*w,z-.06],[x-.09,sign*w,z-depth*.42],
        [x-.20,sign*.83*w,z-depth*.81],[x-.31,sign*.42*w,z-depth]];
      arc('ribs',side,'Costal arc',ribs.map(V),.038,.39);
    }
    // Narrow elongated iliac blade; the ventral edge arches above the unresolved socket.
    const pelvicEdge=[[-.88,.04],[-.68,.26],[-.29,.37],[.12,.36],[.53,.31],[.94,.19],[1.02,.075],
      [.66,.08],[.32,.069],[.17,-.06],[.10,.014],[.025,.065],[-.09,.04],[-.20,-.08],[-.44,-.014],[-.68,-.055]];
    leaf('pelvis',side,'Iliac blade and acetabular border',pelvicEdge.map(([x,z])=>[hip.x+x,hip.z+.15+z]),[],
      .058,x=>Math.abs(ilium.y)*.80+.045*Math.sin(2*(x-hip.x)));
    const dorsalIlium=shift(ilium,.03,0,.04);
    segment('sacrum',side,'bones','Sacral attachment proxy',sacrum,dorsalIlium,.086,[[0,.84],[.55,.62],[1,.8]],.68);
    const pubic=shift(hip,-.53,-sign*.11,-.86), ischial=shift(hip,-.77,-sign*.075,-.62);
    segment('pelvis',side,'bones','Pubic ramus hypothesis',shift(hip,.22,0,.10),pubic,.095,[[0,1],[.28,.60],[.79,.40],[1,.68]],1.2);
    segment('pelvis',side,'bones','Ischial ramus hypothesis',shift(hip,-.19,0,.065),ischial,.10,[[0,1],[.35,.74],[.82,.45],[1,.38]],1.2);
    joint('pelvis',side,'Candidate hip center',hip,.095);
    // Shaft width, heads and condyles are display contours; these lengths are uncalibrated.
    const head=shift(hip,.025,sign*.135,-.032);
    segment('thigh',side,'bones','Femoral neck',hip,head,.11,[[0,1],[.4,.8],[1,1]]);
    ball('thigh',side,'bones','Femoral head proxy',hip,[.089,.07,.092]);
    segment('thigh',side,'bones','Femoral shaft',head,knee,.149,taper,1.18,.04);
    for(const k of [-1,1]) ball('thigh',side,'bones','Distal femoral condyle',shift(knee,0,k*.062,.02),[.116,.074,.105]);
    joint('thigh',side,'Knee landmark',knee,.094);
    segment('shank',side,'bones','Tibia',knee,ankle,.114,taper,1.17,-.01);
    segment('shank',side,'bones','Fibula',shift(knee,-.09,sign*.085,-.035),shift(ankle,.025,sign*.068,.045),
      .053,[[0,1],[.12,.95],[.40,.57],[.82,.35],[1,.42]]);
    joint('shank',side,'Ankle landmark',ankle,.072);
    const endpoints={};
    for(const [j,n] of ['II','III','IV'].entries()) {
      const offset=(j-1)*.054;
      const start=shift(ankle,0,sign*offset,.012), end=shift(mt,0,sign*offset*1.13,0);
      segment('metatarsus',side,'bones','Metatarsal '+n,start,end,.050,taper,1.05);
      endpoints[n]=end;
    }
    const halluxBase=mix(ankle,mt,.72);
    const halluxMid=shift(halluxBase,-.12,-sign*.105,-.028),halluxTip=shift(halluxMid,-.075,-sign*.05,-.085);
    segment('hallux',side,'bones','Digit I',halluxBase,halluxMid,.031);
    arc('hallux',side,'Digit I ungual',[halluxMid,shift(halluxMid,-.045,-sign*.02,.004),halluxTip],.031,.07);
    for(const [n,region,count] of [['II','digit2',2],['III','digit3',3],['IV','digit4',4]]) {
      const start=endpoints[n], middle=at(n+' joint'), tip=at(n+' tip');
      const clawBase=n==='II'?mix(middle,tip,.14):mix(middle,tip,.68);
      const line=new THREE.CatmullRomCurve3([start,mix(start,middle,.50),middle,clawBase]);
      for(let i=0;i<count;i++) {
        const p=line.getPointAt(i/count),q=line.getPointAt((i+1)/count);
        segment(region,side,'bones','Digit '+n+' phalanx',p,q,n==='II'?.047:.041);
        joint(region,side,'Digit '+n+' landmark',p,.033);
      }
      const apex=n==='II'?shift(mix(clawBase,tip,.50),.045,0,.105):shift(mix(clawBase,tip,.55),0,0,.023);
      arc(region,side,'Digit '+n+' ungual proxy',[clawBase,apex,tip],n==='II'?.063:.032,.045);
    }
    const bladeEnd=shift(shoulder,-.94,sign*.005,.48);
    segment('shoulder',side,'bones','Scapular blade',shoulder,bladeEnd,.09,
      [[0,1],[.2,.67],[.55,.54],[.84,.80],[1,.49]],1.52);
    ball('shoulder',side,'bones','Coracoid proxy',shift(shoulder,.075,-sign*.03,-.02),[.125,.060,.158]);
    joint('shoulder',side,'Glenoid landmark',shoulder,.066);
    segment('arm',side,'bones','Humerus',shoulder,elbow,.072,taper,1.22,.015);
    segment('arm',side,'bones','Ulna',shift(elbow,-.028,0,.012),shift(wrist,-.014,sign*.034,0),.052,taper,1.06,-.018);
    segment('arm',side,'bones','Radius',shift(elbow,.046,-sign*.032,.004),shift(wrist,.017,-sign*.043,0),.038);
    joint('arm',side,'Elbow landmark',elbow,.053);
    joint('hand',side,'Wrist landmark',wrist,.046);
    for(let i=0;i<3;i++) {
      const base=shift(wrist,.018,sign*.01,(1-i)*.043);
      const knuckle=shift(mix(wrist,hand,.64),.045*(1-i),sign*.014*i,(1-i)*.065);
      const distal=shift(hand,i===1?.12:i===2?-.035:0,-sign*.055,(1-i)*.105-.06);
      segment('hand',side,'bones','Metacarpal',base,knuckle,.033);
      const segments=i+1;
      for(let j=0;j<segments;j++) segment('hand',side,'bones','Manual phalanx',mix(knuckle,distal,j/segments),
        mix(knuckle,distal,(j+1)/segments),.025);
      arc('hand',side,'Manual ungual proxy',[distal,shift(distal,.09,-sign*.022,-.016),shift(distal,.135,-sign*.04,-.112)],.034,.055);
    }
    // These independent display envelopes span possible tissue occupation only.
    segment('thigh',side,'muscles','Anterior thigh envelope',shift(hip,.30,sign*.075,.19),shift(knee,.04,sign*.05,.065),
      .235,smooth,1.18,.05);
    segment('thigh',side,'muscles','Caudofemoral envelope',shift(sacrum,-1.03,sign*.19,-.20),
      shift(mix(hip,knee,.41),-.055,sign*.05,.01),.21,smooth,1.16,-.055);
    segment('shank',side,'muscles','Calf envelope',shift(knee,-.075,sign*.07,-.06),shift(ankle,-.06,sign*.02,.05),
      .154,smooth,1.18,-.04);
    segment('arm',side,'muscles','Arm envelope',shoulder,elbow,.105,smooth,1.20);
    segment('thigh',side,'exterior','Thigh exterior',shift(hip,-.24,0,.14),shift(knee,.08,0,-.02),.32,
      [[0,.69],[.23,1.04],[.50,1.01],[.75,.85],[1,.44]],1.22,.04);
    segment('shank',side,'exterior','Shank exterior',knee,ankle,.19,[[0,.60],[.23,1],[.62,.70],[1,.41]],1.2);
    segment('arm',side,'exterior','Forelimb exterior',shoulder,elbow,.13,smooth,1.12);
    segment('arm',side,'exterior','Forearm exterior',elbow,wrist,.095,smooth,1.1);
  }
  loft('skull','axial','exterior','Cranial exterior',
    [shift(occiput,-.13,0,-.065),shift(occiput,.14,0,-.11),shift(roof,.03,0,-.20),
      shift(snout,-.45,0,.055),shift(snout,.035,0,-.018)],
    [.15,.257,.265,.175,.096],[.15,.27,.265,.186,.094],16);
}
