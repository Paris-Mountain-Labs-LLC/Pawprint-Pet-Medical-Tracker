// Project only explicitly selected fields. The PDF renderer never receives the household.
const missing='Not recorded';
const fmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
function valid(d){
  return /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0,10)===d;
}
const date=d=>valid(d)?fmt.format(new Date(d)):missing;
const joined=(...values)=>values.filter(Boolean).join(' · ')||missing;
const order=(a,b)=>(b.date||'').localeCompare(a.date||'')||b.id-a.id;
const sections={vaccines:'Vaccinations',last:'Last completed vet visit',visits:'Appointment history',
  tests:'Tests and lab records',meds:'Active medications and doses',allergies:'Allergies and reactions',
  clinic:'Clinic contact',future:'Upcoming appointments',breed:'Breed',age:'Age'};
const defaults=mode=>Object.fromEntries(Object.keys(sections).map(k=>[k,
  ['vaccines','last'].includes(k)||(mode==='vet'&&['visits','tests','meds','allergies','clinic'].includes(k))]));
function choices(id){
  return {ids:[id],mode:'board',show:defaults('board'),start:'',end:'',latest:true,options:new Map()};
}
function select(state,ids){
  return {...state,ids,options:new Map([...state.options].filter(([id])=>ids.includes(id)))};
}
function eligible(data,id){
  return data.visits.filter(v=>v.petId===id&&valid(v.date)&&v.date<=data.today&&
    !/^grooming$/i.test(v.kind)).sort(order);
}
function project(data,state){
  const {show,start,end,latest,ids,options}=state;
  const pets=data.pets.filter(p=>ids.includes(p.id));
  if(!pets.length)throw Error('Select at least one pet.');
  if(start&&end&&start>end)throw Error('Choose an end date on or after the start date.');
  if(!Object.keys(sections).some(k=>show[k]&&!['breed','age'].includes(k)))
    throw Error('Select at least one medical section.');
  const within=d=>!start&&!end||valid(d)&&(!start||d>=start)&&(!end||d<=end);
  const packet={today:data.today,pets:[],files:[]};
  for(const p of pets){
    const id=p.id,o=options.get(id)||{},tables=[];
    const records=data.records[id]||[],visits=eligible(data,id).filter(v=>o.confirm?.includes(v.id));
    const exams=records.filter(r=>/^(wellness|exam|dental|illness|surgery|visit|follow-up|vet visit)$/i.test(r.type)&&valid(r.date)&&r.date<=data.today);
    const history=[...exams,...visits].sort(order);
    const visit=v=>[date(v.date),v.kind||v.type||missing,v.title||missing,v.place||v.with||v.by||missing];
    const table=(title,cols,rows,empty='Not recorded')=>tables.push({title,cols,rows,empty});
    const detail=(title,text)=>table(title,['Details'],[[text||missing]]);
    if(show.last){
      const v=history[0];
      detail('Last completed vet visit',v?joined(...visit(v)):missing);
    }
    if(show.vaccines){
      const all=[...(data.vaccines[id]||[])].sort((a,b)=>(b.given||'').localeCompare(a.given||'')||b.id-a.id);
      const seen=new Set(),rows=[];
      for(const v of all){
        const name=v.name.trim().toLowerCase().replace(/\s+/g,' ');
        if(end&&valid(v.given)&&v.given>end)continue;
        const first=valid(v.given)&&!seen.has(name);
        if(first)seen.add(name);
        const older=!within(v.given);
        if(older&&!(latest&&first&&start&&v.given<start))continue;
        const status=valid(v.due)&&valid(v.given)&&v.given<=data.today&&v.due>=v.given?
          ({current:'Current',overdue:'Overdue',due:'Due today','due-soon':'Due soon',history:'History'})[v.status]:null;
        rows.push([v.name,date(v.given)+(older?' (before range)':''),date(v.due),status||'Unknown',v.by||missing]);
      }
      table('Vaccinations',['Vaccine','Given','Due / expires','Schedule','Clinic / provider'],rows,
        all.length?'No vaccinations in this date range.':'No vaccinations recorded.');
    }
    if(show.clinic){
      const vet=data.vets.find(v=>v.id===p.vetId);
      detail('Clinic contact',vet&&joined(vet.name,vet.contact,vet.phone,vet.email,vet.address));
    }
    if(o.note?.trim())detail('Care instructions from the owner',o.note.trim());
    if(o.contact?.trim())detail('Owner contact',o.contact.trim());
    if(o.chip&&p.microchip)detail('Microchip ID',p.microchip);
    if(show.allergies)detail('Allergies and reactions',joined(...records.filter(r=>/^(allergy|allergies|reaction)$/i.test(r.type)).map(r=>r.title),o.reactions?.trim()));
    if(show.meds)table('Active medications',['Medication','Recorded dose','Frequency'],
      (data.meds[id]||[]).map(m=>[m.name,m.dose||missing,m.freq||missing]));
    if(show.visits)table('Completed visits',['Date','Visit type','Reason','Clinic / provider'],history.filter(v=>within(v.date)).map(visit),'No completed visits in this range.');
    if(show.tests)table('Tests and lab records',['Date','Test / recorded title','Clinic / provider'],
      records.filter(r=>/^(lab|test|lab test|imaging|diagnostic)$/i.test(r.type)&&within(r.date)).sort(order)
        .map(r=>[date(r.date),r.title,joined(r.place,r.by)]),'No tests in this range.');
    if(show.future)table('Upcoming appointments',['Date','Type','Reason','Clinic / provider'],
      data.visits.filter(v=>v.petId===id&&v.upcoming&&valid(v.date)&&v.date>=data.today&&within(v.date)&&!visits.includes(v)).sort(order).map(visit),'No upcoming appointments in this range.');
    if(o.costs||o.notes){
      const rows=[...records.filter(r=>/^(wellness|exam|dental|illness|surgery|visit|follow-up|vet visit|lab|test|lab test|imaging|diagnostic|vaccine|medication|allergy|reaction)$/i.test(r.type)),...visits]
        .filter(r=>within(r.date)&&((o.costs&&r.totalCost)||(o.notes&&r.note))).sort(order);
      if(rows.length)table('Additional details',['Date','Record',...(o.costs?['Cost']:[]),...(o.notes?['Internal note']:[])],
        rows.map(r=>[date(r.date),r.title,...(o.costs?[r.totalCost||missing]:[]),...(o.notes?[r.note||missing]:[])]));
    }
    const name=p.name;
    const photo=o.photo&&p.photo?.startsWith('/api/uploads/')?p.photo:null;
    packet.pets.push({name,photo,identity:joined(p.species,show.breed&&p.breed,show.age&&p.ageText),tables});
    for(const d of data.documents[id]||[])if(d.filePath&&o.docs?.includes(d.id)){
      packet.files.push({pet:name,name:d.name,url:'/api/documents/'+Number(d.id)+'/file?pet='+encodeURIComponent(id)});
    }
  }
  const stem=pets.length>1?'Pawprint':pets[0].name.replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,80)||'Pet';
  packet.filename=stem+'-Vet-Records-'+data.today+'.pdf';
  return packet;
}
module.exports={sections,defaults,choices,select,eligible,project,date};
