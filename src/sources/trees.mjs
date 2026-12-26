import fs from 'fs';import {build} from 'esbuild';
await build({entryPoints:['/home/claude/assets/node_modules/@dgreenheck/ez-tree/src/lib/tree.js'],bundle:true,format:'esm',outfile:'tree.bundle.mjs',external:['three'],loader:{'.jpg':'empty','.png':'empty','.json':'json'},logLevel:'error'});
globalThis.document={createElementNS:()=>({addEventListener(){},removeEventListener(){},set src(v){}})};
const {Tree}=await import('./tree.bundle.mjs');const P=n=>JSON.parse(fs.readFileSync(`/home/claude/assets/node_modules/@dgreenheck/ez-tree/src/lib/presets/${n}.json`));
const mod=(n,f)=>{const o=P(n);f(o);return o};
const L={
 fir0:mod('pine_medium',o=>{o.branch.children[0]=95;o.branch.sections[0]=7;o.branch.segments[0]=6;o.branch.sections[1]=3;o.branch.segments[1]=3;o.branch.start[1]=.1;o.branch.angle[1]=104;o.branch.length[1]=20;o.leaves.count=11;o.leaves.size=4.6;o.leaves.start=.05;o.leaves.angle=34}),
 fir1:mod('pine_large',o=>{o.seed=91;o.branch.children[0]=100;o.branch.sections[0]=7;o.branch.segments[0]=6;o.branch.sections[1]=3;o.branch.segments[1]=3;o.branch.start[1]=.14;o.branch.angle[1]=112;o.leaves.count=11;o.leaves.start=.05}),
 larch0:mod('pine_medium',o=>{o.seed=5;o.branch.children[0]=78;o.branch.sections[0]=7;o.branch.segments[0]=6;o.branch.sections[1]=3;o.branch.segments[1]=3;o.branch.start[1]=.16;o.branch.angle[1]=94;o.branch.length[1]=17;o.leaves.count=11;o.leaves.size=3.9;o.leaves.start=.08;o.leaves.angle=50}),
 larch1:mod('pine_medium',o=>{o.seed=77;o.branch.children[0]=84;o.branch.sections[0]=7;o.branch.segments[0]=6;o.branch.sections[1]=3;o.branch.segments[1]=3;o.branch.start[1]=.1;o.branch.angle[1]=98;o.branch.length[1]=21;o.leaves.count=11;o.leaves.size=4.2;o.leaves.angle=48}),
 cypress0:mod('pine_medium',o=>{o.seed=9;o.branch.children[0]=120;o.branch.sections[0]=6;o.branch.segments[0]=5;o.branch.sections[1]=2;o.branch.segments[1]=3;o.branch.start[1]=.03;o.branch.angle[1]=38;o.branch.length[1]=9;o.leaves.count=9;o.leaves.size=4.2;o.leaves.angle=22;o.leaves.start=.05}),
 aspen0:P('aspen_medium'),oak0:P('oak_medium'),olive0:mod('ash_small',o=>{o.seed=21}),bush0:P('bush_1')};
const out={};
for(const[k,o]of Object.entries(L)){const t=new Tree();t.loadFromJson(o);const G=m=>({p:Array.from(m.geometry.attributes.position.array),n:Array.from(m.geometry.attributes.normal.array),u:Array.from(m.geometry.attributes.uv.array),i:Array.from(m.geometry.index.array)});out[k]={b:G(t.branchesMesh),l:G(t.leavesMesh)};console.log(k,out[k].b.i.length/3,out[k].l.i.length/3)}
fs.writeFileSync('trees_raw.json',JSON.stringify(out));
