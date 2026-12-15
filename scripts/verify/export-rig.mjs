import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
class FileReaderPolyfill {
  result = null; onloadend = null; onerror = null;
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(v => { this.result=v; this.onloadend?.({target:this}); }).catch(e=>this.onerror?.(e)); }
  readAsDataURL(blob) { blob.arrayBuffer().then(v => { this.result=`data:${blob.type||'application/octet-stream'};base64,${Buffer.from(v).toString('base64')}`; this.onloadend?.({target:this}); }).catch(e=>this.onerror?.(e)); }
}
globalThis.FileReader = FileReaderPolyfill;
const scene = new THREE.Group(); scene.name='RigRoot';
const root = new THREE.Bone(); root.name='Root';
const spine = new THREE.Bone(); spine.name='Spine'; spine.position.y=1; root.add(spine);
const head = new THREE.Bone(); head.name='Head'; head.position.y=1; spine.add(head);
const socket = new THREE.Object3D(); socket.name='SOCKET_Head'; head.add(socket);
const trail = new THREE.Object3D(); trail.name='SOCKET_Trail'; trail.position.set(.3, .4, .2); spine.add(trail);
const geo = new THREE.BoxGeometry(.8,2,.5,1,4,1); geo.translate(0,1,0);
const pos=geo.attributes.position, indices=[], weights=[];
for(let i=0;i<pos.count;i++) { const y=pos.getY(i); if(y<.65){indices.push(0,0,0,0);weights.push(1,0,0,0);} else if(y<1.45){indices.push(1,0,0,0);weights.push(1,0,0,0);} else {indices.push(2,0,0,0);weights.push(1,0,0,0);} }
geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4)); geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
const morph=new Float32Array(pos.array); for(let i=0;i<pos.count;i++) if(pos.getY(i)>1.5) morph[i*3+1]+=.35;
geo.morphAttributes.position=[new THREE.Float32BufferAttribute(morph,3)];
const mat=new THREE.MeshStandardMaterial({color:'#b82745'}); mat.name='Suit';
const mesh=new THREE.SkinnedMesh(geo,mat); mesh.name='Body'; mesh.morphTargetDictionary={Demon:0}; mesh.morphTargetInfluences=[0];
scene.add(root,mesh); mesh.bind(new THREE.Skeleton([root,spine,head]));
const demon=new THREE.Mesh(new THREE.ConeGeometry(.2,.5,8),new THREE.MeshStandardMaterial({color:'#72ff99'})); demon.name='DemonCrown'; demon.position.set(0,2.5,0); scene.add(demon);
const times=[0,.5,1], values=[0,0,0,1, 0,0,.12,.99, 0,0,0,1];
const names=['Idle','Run','Sprint','Fall','Light1','Light2','Light3','Light4','Light5','Branch1','Branch2','Branch3','Heavy','Skill','Defense','Ultimate','Hurt','Dead'];
const clips=names.map(name=>new THREE.AnimationClip(name,1,[new THREE.QuaternionKeyframeTrack('Spine.quaternion',times,values)]));
const out=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips});
const outDir = resolve(process.argv[2] ?? '.arena');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'test-rig.glb'),Buffer.from(out));
const legacyOut=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips.filter(clip=>!['Light5','Branch1','Branch2','Branch3'].includes(clip.name))});
writeFileSync(join(outDir, 'test-rig-legacy.glb'),Buffer.from(legacyOut));
const prop=new THREE.Mesh(new THREE.ConeGeometry(.12,.5,8),new THREE.MeshStandardMaterial({color:'#e8ba69'})); prop.name='Horn';
const propOut=await new GLTFExporter().parseAsync(prop,{binary:true}); writeFileSync(join(outDir, 'test-prop.glb'),Buffer.from(propOut));
console.log('exported',out.byteLength,propOut.byteLength);
