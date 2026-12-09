// Load a user-selected, already registered surface into a separate metric view.
import * as THREE from 'three';
export function validateSurface(s) {
  if(s?.schema!=='dyno.registered-surface.v1'||s.units!=='m')throw Error('Select a dyno.registered-surface.v1 file in metres.');
  for(const key of ['taxon','catalog','element','frame','geometry_status']){
    if(typeof s[key]!=='string'||!s[key].trim())throw Error('Missing surface field: '+key);
  }
  if(!['left','right','midline','unknown'].includes(s.native_side)||typeof s.mirrored!=='boolean')throw Error('Missing native side or reflection record.');
  const p=s.provenance,r=s.registration;
  const text=v=>typeof v==='string'&&v.trim().length>0;
  const xyz=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  const digest=v=>typeof v==='string'&&/^[0-9a-f]{64}$/i.test(v);
  if(!p||!text(p.source)||!text(p.permission)||p.local_use_authorized!==true||!digest(p.source_sha256)||!digest(p.manifest_sha256))throw Error('Missing acquisition, permission or hash record.');
  if(!r||!text(r.datum)||!text(r.native_frame)||!['m','cm','mm'].includes(r.native_unit)||!xyz(r.origin_native)||!Array.isArray(r.basis)||r.basis.length!==3||!r.basis.every(xyz)
    ||!['as-supplied','outward-reviewed'].includes(r.input_winding)||r.triangle_order!==(s.mirrored?'reversed':'preserved'))throw Error('Incomplete registration frame or winding record.');
  const basis=new THREE.Matrix3().set(...r.basis.flat());
  const orthogonal=basis.clone().multiply(basis.clone().transpose()).elements;
  if(Math.abs(basis.determinant()-(s.mirrored?-1:1))>1e-7||orthogonal.some((n,i)=>Math.abs(n-(i%4===0?1:0))>1e-7))throw Error('Registration basis conflicts with the declared handedness.');
  if(!Array.isArray(r.landmarks)||!r.landmarks.length||!r.landmarks.every(k=>text(k.label)&&xyz(k.native)&&xyz(k.target_m)&&Number.isFinite(k.tolerance_m)&&k.tolerance_m>=0&&Number.isFinite(k.residual_m)&&k.residual_m>=0&&k.residual_m<=k.tolerance_m))throw Error('Missing registration control points or failed residual.');
  if(!['specimen surface','comparative specimen surface','reconstructed surface','synthetic test surface'].includes(s.geometry_status))throw Error('Unknown surface status.');
  if(!Array.isArray(s.vertices)||s.vertices.length<3||!s.vertices.every(row=>Array.isArray(row)&&row.length===3&&row.every(Number.isFinite)))throw Error('Invalid vertex coordinates.');
  if(!Array.isArray(s.faces)||!s.faces.length||!s.faces.every(row=>Array.isArray(row)&&row.length===3&&new Set(row).size===3&&row.every(i=>Number.isSafeInteger(i)&&i>=0&&i<s.vertices.length)))throw Error('Invalid surface triangles.');
  return s;
}
export function surfaceBounds(points){
  const bounds=new THREE.Box3();
  for(const p of points)bounds.expandByPoint(new THREE.Vector3(...p));
  const center=bounds.getCenter(new THREE.Vector3()),extent=bounds.getSize(new THREE.Vector3());
  return {origin:center.toArray(),scale:Math.max(extent.length()*1.95,.0001)};
}
export function drawSurface(group,s){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(s.vertices.flat(),3));
  geo.setIndex(s.faces.flat());geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x8b7958,roughness:.85,side:THREE.DoubleSide})));
}
