'use strict';

// Evidence-first parser for clearly labeled English vet documents. No inference or writes.
function extract(pages, { today = new Date().toLocaleDateString('sv-SE') } = {}) {
  const suggestions = [], warnings = [], lines = [];
  for (const item of Array.isArray(pages) ? pages.slice(0,6) : []) {
    if (!Number.isInteger(item.page) || item.page<1 || typeof item.text!=='string') continue;
    const sections = item.text.slice(0,12000).split(/\r?\n/);
    sections.forEach((raw,i)=>{
      const text=raw.trim().slice(0,500);
      if(text)lines.push({page:item.page,text,index:i});
    });
  }
  const src=({page,text})=>({page,text});
  const field=(value,line)=>({value,source:src(line)});
  const matches=(rx,list=lines)=>list.flatMap(line=>{
    const hit=line.text.match(rx);return hit?[[hit[1].trim(),line]]:[];
  }).filter(([value])=>value);
  const add=(kind,fields,issues=[])=>suggestions.push({kind,fields,issues});
  const single=(key,candidates,fields,issues,label)=>{
    const unique=new Set(candidates.map(([v])=>v.toLowerCase().replace(/\s+/g,' ')));
    if(unique.size>1)issues.push('More than one '+label+' was found. Check the document.');
    else if(unique.size===1)fields[key]=field(...candidates[0]);
  };
  const top=lines.filter(line=>line.page===1).slice(0,12);
  const clinic=[];
  const vet={};
  const labeledClinics=matches(/^(?:clinic(?: name)?|vet clinic|veterinary clinic|animal hospital)\s*:\s*(.{1,160})$/i);
  const clinicHeaders=matches(/^([\p{L}][\p{L}\p{M}\d &'’.()-]{1,120}(?:Veterinary|Vet|Animal|Pet) (?:Hospital|Clinic|Center|Centre|Care))$/iu,top)
    .filter(([s])=>!/^\s*(?:to|from|near|call|contact|visit|return|at|referred)\b/i.test(s));
  single('name',labeledClinics.length?labeledClinics:clinicHeaders,vet,clinic,'clinic');
  if (vet.name) {
    const page=lines.filter(l=>l.page===vet.name.source.page);
    for (const [key,rx] of Object.entries({
      contact:/^(?:doctor|provider|veterinarian|vet)\s*:\s*(.{1,160})$/i,
      phone:/^(?:clinic )?(?:phone|tel)\s*:\s*([\d (+).\-]{7,32}(?:\s*x\d{1,6})?)$/i,
      email:/^(?:clinic )?e-?mail\s*:\s*([^\s@]+@[^\s@]+\.[^\s@]+)$/i,
      address:/^(?:clinic address|address)\s*:\s*(.{1,200})$/i
    }))single(key,matches(rx,page),vet,clinic,key);
    if(!vet.address&&clinicHeaders.length===1) {
      const start=page.findIndex(x=>x.text===vet.name.source.text);
      const one=page[start+1], two=page[start+2];
      if(one&&two&&/^\d{1,7}\s+[\p{L}\d .#'’-]{2,80}$/u.test(one.text)&&
        /^[\p{L} .’'-]+,?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?$/u.test(two.text))
        vet.address=field(one.text+', '+two.text,{page:one.page,text:one.text+' / '+two.text});
    }
    add('vet',vet,clinic);
  } else warnings.push(...clinic);
  const patient={};
  const examSummaries=matches(/^([\p{L}][\p{L}\p{M} .’'\-]{0,80})[’']s (?:Health )?Exam Summary for (?:\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})$/iu,top);
  const names=matches(/^(?:[=|]\s*(?:J\s+)?)?(?:patient(?: name)?|pet(?:[’']s)?(?: name)?)\s*:\s*(.{1,100})$/i);
  single('name',[...names,...examSummaries],patient,warnings,'patient');
  if(!patient.name&&warnings.some(w=>w.includes('one patient')))return {
    version:1,status:'ready',suggestions:[],warnings:['More than one patient is named. Upload a document for one pet to review suggestions.']
  };
  const date=(text)=>{
    const iso=[...text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)];
    const slash=[...text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)];
    if(iso.length+slash.length>1)return '';
    let hit=iso[0];
    if(slash.length) {
      const us=slash[0];
      hit=[us[0],us[3],us[1].padStart(2,'0'),us[2].padStart(2,'0')];
    }
    if(!hit) {
      const months='January February March April May June July August September October November December'.toLowerCase().split(' ');
      const written=text.trim().match(/^([a-z]+)\s+(\d{1,2}),\s*(\d{4})$/i);
      const index=written ? months.indexOf(written[1].toLowerCase()) : -1;
      if(index>=0)hit=[written[0],written[3],String(index+1).padStart(2,'0'),written[2].padStart(2,'0')];
    }
    if(!hit)return '';
    const value=hit.slice(1).join('-'), stamp=new Date(value+'T00:00:00Z');
    return !Number.isNaN(+stamp)&&stamp.toISOString().slice(0,10)===value?value:'';
  };
  const serviceDates=matches(/^(?:service date|visit date|date of (?:visit|service)|exam date)\s*:\s*(.+)$/i)
    .map(([value,source])=>[date(value),source]).filter(([value])=>value&&value<=today);
  serviceDates.push(...examSummaries.map(([,source])=>[date(source.text),source]).filter(([value])=>value&&value<=today));
  const receipt=top.some(({text})=>/\b(?:veterinary (?:receipt|invoice)|invoice number|patient invoice)\b/i.test(text));
  const items=[];
  if(receipt) {
    const names=(patient.name?.value||'').split(/\s+/).filter(Boolean);
    for(const line of lines) {
      const row=line.text.match(/^(.{2,180}?)\s+(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})\s+(\d+(?:\.\d+)?)\s+\$?\s*\d+[.,]\d{2}(?:\s|$)/);
      if(!row)continue;
      const when=date(row[2]);
      if(!when||when>today)continue;
      // Require the named patient to match the row when one is printed.
      const cells=row[1].trim().split(/\s+/);
      if(names.length&&(cells.length<=names.length||names.some((name,i)=>name.toLowerCase()!==cells[i]?.toLowerCase())))continue;
      const title=cells.slice(names.length).join(' ').trim();
      if(!/^[\p{L}\d][\p{L}\d .,'’()&/+\-]{1,119}$/u.test(title)||
        /\b(?:payment|subtotal|balance|service date|invoice number)\b/i.test(title))continue;
      serviceDates.push([when,line]);
      if(/\b(?:test|panel|screen(?:ing)?|culture|assay|titer|titre|urinalysis|bloodwork|blood work|cytology|radiographs?)\b/i.test(title))
        items.push({kind:'test',fields:{name:field(title,line),date:field(when,line)},issues:[]});
      else if(/\b(?:tablets?|tabs?|capsules?|caps?|chewables?|oral (?:solution|suspension)|ointment|medication)\b/i.test(title))
        items.push({kind:'receiptMedication',fields:{name:field(title,line),date:field(when,line)},issues:['The receipt lists a charge, not dosing instructions. Verify the prescription label before marking it ongoing.']});
    }
  }
  // A completed chart entry needs a single past or current treatment date;
  // invoice, payment and issue dates are not acceptable evidence by themselves.
  const visit={}, visitIssues=[];
  single('date',serviceDates,visit,visitIssues,'service date');
  if(visit.date) {
    visit.title=field('Vet visit',visit.date.source);
    if(vet.name)visit.place=vet.name;
    single('reason',matches(/^(?:reason for (?:visit|exam)|visit reason|chief complaint)\s*:\s*(.{1,220})$/i),visit,visitIssues,'visit reason');
    add('historicalVisit',visit,visitIssues);
  }else if(serviceDates.length>1)warnings.push('The receipt lists several service dates. No completed visit was filled in.');
  for(const item of items)if(!suggestions.some(s=>s.kind===item.kind&&s.fields.name?.value.toLowerCase()===item.fields.name.value.toLowerCase()&&s.fields.date?.value===item.fields.date.value))
    suggestions.push(item);
  const weight=[];
  const labeledWeights=matches(/^(?:DOB:\s*)?(?:current |body )?weight\s*:\s*(.+)$/i);
  const narrativeWeights=matches(/(?:^|[.!?]\s+)(?:(?:his|her|their|the patient's|the pet's) )?weight today (?:is|was)\s+(\d{1,4}(?:\.\d{1,3})?\s*(?:kg|kgs|kilograms?|lbs?|pounds?))\b/i);
  const rawWeights=[...labeledWeights,...narrativeWeights], imperial=0.45359237;
  const unit=s=>/^k/i.test(s)?'kg':'lb';
  const toKg=(v,u)=>u==='kg'?v:v*imperial;
  for(const [s,line] of rawWeights) {
    const ocrPounds=/\bIbs?\b/.test(s);
    const raw=s.replace(/\bIbs?\b/g,'lbs');
    const m=raw.match(/^(\d{1,4}(?:\.\d{1,3})?)\s*(kg|kgs|kilograms?|lb|lbs|pounds?)(?:\s*\(\s*(\d{1,4}(?:\.\d{1,3})?)\s*(kg|kgs|kilograms?|lb|lbs|pounds?)\s*\))?\.?$/i);
    if(m&&Number(m[1])>0&&(!ocrPounds||m[3])) {
      if(m[3]&&(unit(m[2])===unit(m[4])||Math.abs(toKg(+m[1],unit(m[2]))-toKg(+m[3],unit(m[4])))>0.035))continue;
      weight.push([Number(m[1]),unit(m[2]),line]);
    }
  }
  if(weight.length&&weight.every(([v,u])=>Math.abs(toKg(v,u)-toKg(weight[0][0],weight[0][1]))<=0.035)&&weight.length===rawWeights.length) {
    const [value,u,l]=weight[0], f={weight:field(value,l),weightUnit:field(u,l)}, issues=[];
    const dates=matches(/^(?:visit date|date of (?:visit|service)|weigh(?:t|ing) date)\s*:\s*(.+)$/i,lines.filter(x=>x.page===l.page))
      .map(([v,source])=>[date(v),source]).filter(([v])=>v);
    if(l.page===1) {
      dates.push(...examSummaries.map(([,source])=>[date(source.text),source]).filter(([v])=>v));
      if(!dates.length&&narrativeWeights.some(([,source])=>source===l)) {
        const standalone=matches(/^([a-z]+\s+\d{1,2},\s*\d{4})$/i,top)
          .map(([v,source])=>[date(v),source]).filter(([v])=>v);
        dates.push(...standalone);
      }
    }
    single('date',dates,f,issues,'measurement date');
    if(!f.date)issues.push('Confirm the measurement date.');
    add('weight',f,issues);
  } else if(rawWeights.length)warnings.push('The current weight or unit is unclear. No weight was filled in.');
  const meds=matches(/^(?:prescribed medication|medication|prescription|drug)\s*:\s*([\p{L}\d][^;]{0,120})$/iu);
  for(const [v,l] of meds.slice(0,10)) {
    if(/^(?:none|n\/a|not applicable|see below)$/i.test(v)||
      /\b(?:discontinued|stop|stopped|declined|discussed|historical|previous|administered|invoiced|expired|completed)\b/i.test(v))continue;
    const nearby=lines.filter(x=>x.page===l.page&&x.index>l.index&&x.index<=l.index+4&&
      !meds.some(([,m])=>m.page===l.page&&m.index>l.index&&m.index<=x.index));
    const labelBlock=lines.filter(x=>x.page===l.page&&x.index>l.index&&x.index<=l.index+12&&
      !meds.some(([,m])=>m.page===l.page&&m.index>l.index&&m.index<=x.index));
    const expired=matches(/^(?:prescription status|medication status)\s*:\s*((?:expired|completed|discontinued|historical|administered)[\w .-]*)$/i,labelBlock).length||
      labelBlock.some(({text})=>{
        const expiry=text.match(/^(?:prescription expir(?:es|y|ation date)|expires)\s*:\s*(.*)$/i);
        if(!expiry)return false;
        const normalized=expiry[1].replace(/^(\d{1,2}\/\d{1,2}\/)(\d{2})$/,(_,prefix,year)=>prefix+'20'+year);
        const when=date(normalized);return !when||when<today;
      });
    const given=nearby.some(({text})=>/^(?:(?:directions|instructions|note|treatment)\s*:\s*)?(?:we (?:successfully )?)?(?:already )?(?:administered|gave|injected)\b/i.test(text));
    if(expired||given){warnings.push('An expired or historical prescription was not suggested as an active medication.');continue;}
    const f={name:field(v,l)}, issues=[];
    const printedDates=matches(/^(?:prescribed(?: date)?|dispensed(?: date)?|prescription date)\s*:\s*(.+)$/i,labelBlock)
      .map(([value,source])=>[date(value),source]).filter(([value])=>value&&value<=today);
    single('date',printedDates,f,issues,'prescription date');
    for(const [key,rx] of Object.entries({next:/^(?:next dose(?: date)?|dose due)\s*:\s*(.+)$/i,refill:/^(?:next refill(?: date)?|refill due)\s*:\s*(.+)$/i}))
      single(key,matches(rx,labelBlock).map(([value,source])=>[date(value),source]).filter(([value])=>value&&value>=today),f,issues,key);

    single('dose',matches(/^dose\s*:\s*(.{1,150})$/i,nearby),f,issues,'dose');
    single('freq',matches(/^(?:frequency|schedule)\s*:\s*(.{1,150})$/i,nearby),f,issues,'frequency');
    const direction=matches(/^(?:directions|instructions|sig)\s*:\s*(.{1,220})$/i,nearby);
    if(direction.length===1) {
      const [words,dl]=direction[0];
      const dose=words.match(/^Give\s+(\d+(?:\.\d+)?\s+(?:tablet|capsule|mL|mg)s?)\b/i);
      const freq=words.match(/\b(every\s+\d+\s+(?:hours?|days?|weeks?|months?)|(?:once|twice)\s+daily|monthly)\b/i);
      if(dose&&!f.dose&&!issues.some(v=>v.includes('dose')))f.dose=field(dose[1],dl);
      if(freq&&!f.freq&&!issues.some(v=>v.includes('frequency')))f.freq=field(freq[1],dl);
    }
    if(!f.dose||!f.freq)issues.push('Check the original instructions. Drug strength is not the dose.');
    add('medication',f,issues);
  }
  const booked=matches(/^(?:(?:next )?appointment (?:scheduled|booked|confirmed)|(?:scheduled|booked|confirmed) appointment)\s*:\s*(.+)$/i);
  for (const [v,l] of booked.slice(0,6)) {
    if(/\b(?:cancelled|canceled|tentative|pending|not confirmed)\b/i.test(v))continue;
    const when=date(v);
    if(!when){warnings.push('A booked appointment was mentioned without a clear date.');continue;}
    const f={title:field('Vet appointment',l),date:field(when,l)};
    const clock=v.match(/\b(\d{1,2}):([0-5]\d)\s*(AM|PM)?\b/i);
    if(clock) {
      let hour=+clock[1];
      if(clock[3]&&hour>=1&&hour<=12)hour=hour%12+(clock[3].toUpperCase()==='PM'?12:0);
      else if(clock[3]||hour>23||hour<13)hour=null; // ambiguous without AM/PM before 13:00
      if(hour!==null)f.time=field(String(hour).padStart(2,'0')+':'+clock[2],l);
    }
    if(vet.name?.source.page===l.page)f.place=vet.name;
    add('appointment',f,f.time?[]:['Check the appointment time before saving.']);
  }
  for (const [detail,l] of matches(/^(?:follow[ -]?up|recheck|recommended follow[ -]?up)\s*:\s*(.{1,220})$/i).slice(0,6)) {
    const f={title:field('Vet follow-up',l),detail:field(detail,l)};
    const when=date(detail);
    if(when)f.due=field(when,l);
    add('reminder',f,f.due?[]:['Choose a reminder date. This is not a booked appointment.']);
  }
  return {version:1,status:lines.length?'ready':'no_text',suggestions:suggestions.slice(0,20),warnings:[...new Set(warnings)],patient:patient.name};
}
module.exports={extract};
