import * as THREE from 'three';

// These are navigation links between independently defined structures. There is no
// anatomical transform, joint registration or mass transfer across this map.
export const correspondence = {
  skull:['head'], neck:['neck'], trunk:['trunk'], ribs:['trunk'], pelvis:['pelvis_frame'],
  arm:['left_upper_arm','right_upper_arm','left_forearm','right_forearm'],
  thigh:['left_thigh','right_thigh'], shank:['left_shank','right_shank'],
  metatarsus:['left_foot','right_foot'], tail:['tail_base','tail_end']
};
function quat(wxyz) { return new THREE.Quaternion(wxyz[1],wxyz[2],wxyz[3],wxyz[0]); }
function vec(xyz) { return new THREE.Vector3(...xyz); }
function material(color) { return new THREE.MeshStandardMaterial({color,roughness:.8}); }
function line(root, a, b, color, radius) {
  const d=vec(b).sub(vec(a)); if(!d.lengthSq())return;
  const obj=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,d.length(),7),material(color));
  obj.position.copy(vec(a)).lerp(vec(b),.5);obj.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());root.add(obj);
}
export function drawFixture(group,data,f,settings) {
  const selected=new Set(settings.body?[settings.body]:correspondence[settings.region]??[]);
  for(const g of data.geoms){
    const pose=f.pose[g.body], name=data.bodies[g.body].name;
    const q=quat(pose.slice(3)), local=quat(g.quat_wxyz);
    const r=g.size_m[0];
    let geometry;
    switch(g.kind){
      case 'capsule': geometry=new THREE.CapsuleGeometry(r,2*g.size_m[1],5,12);geometry.rotateX(Math.PI/2);break;
      case 'box': geometry=new THREE.BoxGeometry(...g.size_m.map(x=>2*x));break;
      case 'sphere': geometry=new THREE.SphereGeometry(r,14,10);break;
      default: throw Error('Unknown fixture geometry '+g.kind);
    }
    const color=selected.has(name)?0xa76631:name.startsWith('left')?0x457767:name.startsWith('right')?0x526b85:0x768373;
    const mesh=new THREE.Mesh(geometry,material(color));
    mesh.position.copy(vec(g.pos_m).applyQuaternion(q).add(vec(pose.slice(0,3))));
    mesh.quaternion.copy(q.multiply(local));mesh.userData.body=name;group.add(mesh);
  }
  const floor=new THREE.GridHelper(1,20,0x85978a,0xc1ccbb);
  floor.rotation.x=Math.PI/2;group.add(floor);
  if(settings.axes)for(const a of f.axes){
    const start=vec(a.slice(0,3)),dir=vec(a.slice(3));
    line(group,start.clone().addScaledVector(dir,-.038).toArray(),start.addScaledVector(dir,.038).toArray(),0xa05233,.002);
  }
  if(settings.cables)for(const route of f.cables){
    for(let i=1;i<route.length;i++)line(group,route[i-1],route[i],0xa9632d,.003);
  }
  if(settings.forces)for(const c of f.contacts){
    const pos=vec(c.pos_m),force=vec(c.force_N),length=force.length()*.0007;
    const dot=new THREE.Mesh(new THREE.SphereGeometry(.006,8,7),material(0xc46830));dot.position.copy(pos);group.add(dot);
    if(length>1e-8)group.add(new THREE.ArrowHelper(force.normalize(),pos,length,0x9f4a23,Math.min(.023,length*.26),Math.min(.012,length*.15)));
  }
  const center=new THREE.Mesh(new THREE.SphereGeometry(.012,12,8),material(0x292922));center.position.copy(vec(f.com_m));group.add(center);
}
