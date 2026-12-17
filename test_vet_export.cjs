// Run after node build.cjs. Requires Node 22+ and Poppler command line utilities.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:run}=require('node:child_process');
const {PDFDocument}=require('pdf-lib');
const M=require('./vet-records.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vet-test-'));
const data={
  today:'2026-12-16',pets:[{id:'a',name:'Zoë',species:'Dog',microchip:'SECRET-ID',breed:'SECRET-BREED',vetId:'v'},
    {id:'b',name:'Pip',species:'Cat'}],vets:[{id:'v',name:'Hill Clinic',phone:'555-0111'}],
  visits:[{id:2,petId:'a',date:'2026-12-15',title:'Unconfirmed'},{id:3,petId:'a',date:'2027-01-18',upcoming:true,title:'Future'},
    {id:4,petId:'a',date:'2026-11-01',title:'Completed',place:'Oak',kind:'Dental'}],
  records:{a:[{id:1,date:'2026-10-15',type:'Wellness',title:'Exam',place:'Hill',note:'SECRET-NOTE',totalCost:'SECRET-COST'},
    {id:2,date:'2026-11-16',type:'Lab',title:'Blood panel',note:'SECRET-LAB'},
    {id:3,date:'2026-10-01',type:'Allergy',title:'Tape reaction'},
    {id:4,date:'2026-12-01',type:'Training',title:'UNRELATED',note:'UNRELATED'}]},
  vaccines:{a:[{id:1,name:'Rabies',given:'2025-01-01',due:'2028-01-01',status:'current',by:'Main Clinic'},
    {id:2,name:'Bordetella',given:'2026-10-10',due:'',status:'current'},
    {id:3,name:'Rabies',given:'2024-01-01',due:'2025-01-01',status:'history'}]},
  meds:{a:[{name:'Example',dose:'½ tablet',freq:'daily'}]},
  documents:{a:[{id:1,filePath:'a',name:'Signed proof'},{id:2,filePath:'b',name:'Private original'}],
    b:[{id:3,filePath:'c',name:'Other file'}]}
};
async function tests(){
  const {generate}=await import('./vet-pdf.js');
  async function render(packet,reader){
    const {bytes,pages}=await generate(packet,null,reader);
    const file=path.join(dir,packet.filename);
    fs.writeFileSync(file,bytes);
    const out=run('pdftotext',['-layout',file,'-'],{encoding:'utf8'});
    const info=run('pdfinfo',[file],{encoding:'utf8'});
    assert.match(info,/612 x 792 pts/);
    const sheets=out.split('\f').filter(t=>t.trim());
    assert.equal(sheets.length,pages.length);
    sheets.forEach((s,i)=>assert.ok(s.includes('Page '+(i+1)+' of '+pages.length)));
    for(const m of run('pdftotext',['-bbox',file,'-'],{encoding:'utf8'}).matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)){
      assert(+m[1]>=35&&+m[2]>=25&&+m[3]<=580&&+m[4]<=775,'outside safe margins '+m[0]);
    }
    return {out,sheets,file,info};
  }
  let state=M.choices('a');
  const project=()=>M.project(data,state);
  assert.throws(()=>M.project(data,M.select(state,[])),/Select/);
  assert.equal(project().filename,'Zoë-Vet-Records-2026-12-16.pdf');
  const one=await render(project());
  assert.equal(one.sheets.length,1);
  for(const t of ['Zoë','Jan 1, 2028','Bordetella','Not recorded','Unknown','Exam','Oct 15, 2026','veterinarian-issued','Dec 16, 2026'])assert(one.out.includes(t),t);
  assert.doesNotMatch(one.out+one.info,/SECRET|Pip|Future|Unconfirmed|Signed proof|UNRELATED|Tape reaction|Blood panel/);
  assert.match(run('pdfdetach',['-list',one.file],{encoding:'utf8'}),/^0 embedded/);
  const noVaccines=M.choices('a');
  noVaccines.show.vaccines=false;
  const onlyVisit=await render(M.project(data,noVaccines));
  assert.doesNotMatch(onlyVisit.out,/Rabies|Vaccinations|Bordetella/);
  assert.match(onlyVisit.out,/Exam/);
  const onlyVaccines=M.choices('a');
  onlyVaccines.show.last=false;
  assert.doesNotMatch((await render(M.project(data,onlyVaccines))).out,/Exam|Last completed/);
  console.log('PASS single Letter, missing date, text, privacy, filenames and footer');
  state=M.select(state,['a','b']);
  state.options.set('a',{confirm:[3,4],contact:'Private owner',docs:[1],chip:true});
  const source=await PDFDocument.create();
  source.addPage([240,360]).drawText('ORIGINAL', {x:24,y:150,size:12});
  const bytes=await source.save();
  const packet=project();
  assert.equal(packet.filename,'Pawprint-Vet-Records-2026-12-16.pdf');
  const result=await render(packet,async url=>{assert.equal(url,'/api/documents/1/file?pet=a');return bytes});
  assert.equal(result.sheets.length,3);
  assert.match(result.sheets[0],/Completed/);
  assert.match(result.sheets[0],/SECRET-ID/);
  assert.doesNotMatch(result.out,/Future|Private original|SECRET-NOTE/);
  assert.match(result.sheets[1],/No vaccinations recorded/);
  assert.doesNotMatch(result.sheets[1],/Zoë|Private owner|SECRET/);
  assert.match(result.sheets[2],/ORIGINAL/);
  const original=path.join(dir,'proof.pdf');
  run('pdfdetach',['-save','1','-o',original,result.file]);
  assert.deepEqual(fs.readFileSync(original),Buffer.from(bytes));
  await assert.rejects(generate(packet,null,async()=>new Uint8Array([1])),/Cannot preview/);
  const mixed=await render({...packet,files:[...packet.files,{name:'Sample scan',pet:'Pip',url:'sample'}]},
    async url=>url==='sample'?new Uint8Array(fs.readFileSync('illustration.png')):bytes);
  assert.match(mixed.sheets[2],/Original files in order/);
  assert.match(mixed.sheets[4],/Sample scan/);
  assert.match(run('pdfdetach',['-list',mixed.file],{encoding:'utf8'}),/^2 embedded/);
  state=M.select(state,['b']);
  const removed=await render(project());
  assert.match(run('pdfdetach',['-list',removed.file],{encoding:'utf8'}),/^0 embedded/);
  assert.doesNotMatch(removed.out+removed.info,/Zoë|SECRET|Private owner|ORIGINAL/);
  state=M.select(state,['a','b']);
  assert.equal(project().files.length,0);
  const same=M.project({...data,pets:data.pets.map(p=>({...p,name:'Sam'}))},state);
  assert.notDeepEqual(same.pets[0].tables,same.pets[1].tables);
  console.log('PASS multi-pet separation, confirmation, byte-exact original, invalid file, deselection, identical names');
  state=M.choices('a');
  state.start='2026-01-01';
  let v=()=>project().pets[0].tables.find(t=>t.title==='Vaccinations').rows;
  assert.equal(v().length,2);
  assert.match(v()[1][1],/before range/);
  state.latest=false;assert.equal(v().length,1);
  state.end='2025-12-31';assert.throws(project,/end date/);
  state=M.choices('a');state.show=M.defaults('vet');
  Object.assign(state.show,{future:true});
  state.options.set('a',{note:'Quiet crate',reactions:'Example reaction'});
  const handoff=await render(project());
  for(const term of ['Blood panel','½ tablet','Tape reaction','Example reaction','Quiet crate','Upcoming appointments','Future','Hill Clinic'])assert(handoff.out.includes(term),term);
  assert.doesNotMatch(handoff.out,/SECRET|UNRELATED|Unconfirmed/);
  state.options.set('a',{costs:true,notes:true});
  const opt=await render(project());
  assert.match(opt.out,/SECRET-COST/);assert.match(opt.out,/SECRET-NOTE/);assert.doesNotMatch(opt.out,/UNRELATED/);
  console.log('PASS history, current care, privacy opt-in and date range');
  data.records.a=Array.from({length:115},(_,i)=>({type:'Lab',id:i,date:'2026-06-01',title:'Sample'+String(i).padStart(3,'0')+' '+(i===9?'W'.repeat(1000):'Test')}));
  const long=await render(project());
  assert(long.sheets.length>4);
  assert.equal((long.out.match(/Sample\d{3}/g)||[]).length,115);
  for(const sheet of long.sheets.filter(s=>s.includes('Sample')))assert.match(sheet,/Test \/ recorded title/);
  assert(long.out.indexOf('Sample114')<long.out.indexOf('Sample000'));
  console.log('PASS long history and repeated headers across',long.sheets.length,'pages');
}
tests().catch(e=>{console.error(e.message,e.stack.split('\n').slice(1,4));process.exitCode=1}).finally(()=>fs.rmSync(dir,{force:true,recursive:true}));
