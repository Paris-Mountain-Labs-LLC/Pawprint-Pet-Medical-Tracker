(function(){
  const {extract}=require('./document-suggestions.cjs');
  const {useEffect,useState,useRef,useId}=React;
  const specs={
    vet:['Vet contact','vet',[['name','Clinic','text',true],['contact','Doctor'],['phone','Phone','tel'],['email','Email','email'],['address','Address']]],
    weight:['Weight','weight',[['weight','Weight','number',true],['weightUnit','Unit','unit',true],['date','Measurement date','date',true]]],
    appointment:['Booked appointment','visit',[['title','Title','text',true],['date','Appointment date','date',true],['time','Time','time'],['place','Clinic']]],
    reminder:['Follow-up reminder (not booked)','reminder',[['title','Title','text',true],['due','Reminder date','date',true],['detail','Details']]],
    historicalVisit:['Completed visit','record',[['title','Visit title','text',true],['date','Service date','date',true],['place','Clinic'],['reason','Reason for visit']]],
    test:['Test listed on receipt','record',[['name','Test name','text',true],['date','Service date','date',true]]],
    receiptMedication:['Medication','record',[]],
    medication:['Medication','record',[]]
  };
  const isMed=kind=>kind==='medication'||kind==='receiptMedication';
  const medicationFields=mode=>mode==='ongoing'?
    [['name','Medication','text',true],['dose','Dose','text',true],['freq','Frequency','text',true],['next','Next dose date','date'],['refill','Refill date','date']]:
    [['name','Medication','text',true],['date','History date','date',true],['dose','Dose (if known)'],['freq','Frequency (if known)']];
  const chartTypes={historicalVisit:'Wellness',test:'Lab',medicationHistory:'Medication'};
  const receiptLabels={vet:'Vet contacts',weight:'Weight readings',historicalVisit:'Completed visits',
    test:'Tests listed on receipt',medicationHistory:'Dated medication history',medication:'Ongoing medications',
    appointment:'Appointments',reminder:'Follow-up reminders'};
  const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
  function duplicate(d,pet,kind,f) {
    if(chartTypes[kind])return (d.records?.[pet.id]||[]).some(v=>v.type===f.type&&v.date===f.date&&norm(v.title)===norm(f.title)&&
      (kind!=='historicalVisit'||!v.place||!f.place||norm(v.place)===norm(f.place)));
    if(kind==='vet')return d.vets.some(v=>norm(v.name)===norm(f.name));
    if(kind==='medication')return (d.meds?.[pet.id]||d.medications?.[pet.id]||[]).some(v=>norm(v.name)===norm(f.name));
    if(kind==='weight') {
      const v=Number(f.weight)*(f.weightUnit===pet.weightUnit?1:(f.weightUnit==='lb'?0.45359237:1/0.45359237));
      return (d.weight?.[pet.id]||[]).some(w=>w.date===f.date&&Math.abs(Number(w.v)-v)<0.06);
    }
    if(kind==='appointment')return (d.visits||[]).some(v=>v.petId===pet.id&&v.date===f.date&&(String(v.time||'')===f.time||!v.time||!f.time));
    if(kind==='reminder')return (d.reminders||[]).some(v=>v.petId===pet.id&&v.due===f.due&&norm(v.title)===norm(f.title));
    return false;
  }
  function rows(d,pet,kind) {
    if(chartTypes[kind])return d.records?.[pet.id]||[];
    if(kind==='vet')return d.vets||[];
    if(kind==='medication')return d.meds?.[pet.id]||d.medications?.[pet.id]||[];
    if(kind==='weight')return d.weight?.[pet.id]||[];
    if(kind==='appointment')return (d.visits||[]).filter(v=>v.petId===pet.id);
    if(kind==='reminder')return (d.reminders||[]).filter(v=>v.petId===pet.id);
    return [];
  }
  function verifiedNew(before,after,pet,kind,values) {
    const old=new Set(rows(before,pet,kind).map(r=>r.id));
    const newRows=rows(after,pet,kind).filter(r=>r.id!=null&&!old.has(r.id));
    const match=(r,keys)=>keys.every(k=>norm(r[k])===norm(values[k]));
    const matches=newRows.filter(r=>{
      if(chartTypes[kind])return match(r,['type','title','date','place','note'])&&r.documentIds?.some(id=>String(id)===String(values.documentIds[0]));
      if(kind==='vet')return match(r,['name','phone','contact','email','address']);
      if(kind==='medication')return match(r,['name','dose','freq','next','refill'])&&(r.dateAlerts===0||r.dateAlerts===false);
      if(kind==='appointment')return r.upcoming&&match(r,['title','date','time','place']);
      if(kind==='reminder')return match(r,['title','due','detail']);
      if(kind==='weight') {
        const adjusted=Number(values.weight)*(values.weightUnit===pet.weightUnit?1:(values.weightUnit==='lb'?0.45359237:1/0.45359237));
        return values.date===r.date&&Math.abs(Number(r.v)-adjusted)<0.011;
      }
      return false;
    });
    return matches.length===1 ? matches[0] : null;
  }
  const fieldName=(index,field)=>'draft-'+index+'-'+field;
  const draftPrefix='pawprint:receipt-review:v1:';
  const draftAge=7*24*60*60*1000;
  const sourceVersion=doc=>JSON.stringify([doc.filePath,doc.sourceRevision,doc.size,doc.originalName,doc.mimeType]);
  const draftKey=(doc,pet)=>draftPrefix+encodeURIComponent(JSON.stringify([String(pet.id),String(doc.id)]));
  const emptyReview=()=>({selected:{},edits:{},manual:[],shape:null,blocked:false});
  const blankDrafts=kinds=>kinds.map(kind=>({kind,fields:{},issues:[],manual:true}));
  const shapeOf=items=>JSON.stringify(items.map(({kind,fields})=>[kind,Object.entries(fields).map(([key,value])=>[key,value?.source?.page])]));
  const draftStorage=()=>window.PawprintDocumentDraftStorage||window.localStorage;
  function pruneDrafts(data) {
    if(data?.demo)return;
    try {
      const storage=draftStorage();
      const current=data?.documents&&new Map(Object.entries(data.documents).flatMap(([petId,docs])=>
        (docs||[]).filter(doc=>doc.filePath).map(doc=>[draftKey(doc,{id:petId}),sourceVersion(doc)])));
      for(let i=storage.length-1;i>=0;i--) {
        const item=storage.key(i);
        if(!item?.startsWith(draftPrefix))continue;
        let raw;try{raw=JSON.parse(storage.getItem(item));}catch {}
        if(!raw?.stamp||Date.now()-raw.stamp>draftAge||(current&&current.get(item)!==raw.version))storage.removeItem(item);
      }
    }catch {}
  }
  window.PawprintPruneDocumentReviewDrafts=data=>{
    const native=window.PawprintDocumentDraftStorage;
    if(native?.ready)Promise.resolve(native.ready).then(()=>pruneDrafts(data),()=>{});
    else pruneDrafts(data);
  };
  window.PawprintPruneDocumentReviewDrafts();
  function readDraft(key,version) {
    pruneDrafts();
    try {
      const storage=draftStorage(), prior=JSON.parse(storage.getItem(key));
      if(prior?.version===version)return {...emptyReview(),...prior.state};
      if(prior)storage.removeItem(key);
    }catch {}
    return emptyReview();
  }
  function keepDraft(key,version,state) {
    try {
      const storage=draftStorage();
      if(Object.values(state.selected).some(Boolean)||Object.keys(state.edits).length||state.manual.length||state.blocked)
        storage.setItem(key,JSON.stringify({version,stamp:Date.now(),state}));
      else storage.removeItem(key);
      return true;
    }catch {return false;}
  }
  function Draft({draft,index,pet,patient,selected,status,busy,onSelect,edits={},onEdit}) {
    const [label,,defaultFields]=specs[draft.kind], prefix=useId();
    const mode=edits.mode||'history';
    const med=isMed(draft.kind), fields=med?medicationFields(mode):defaultFields;
    const wrongPet=patient && norm(patient.value)!==norm(pet.name);
    const summary=(draft.fields.name||draft.fields.weight||draft.fields.detail||draft.fields.date)?.value;
    const isSaved=status?.state==='saved', uncertain=status?.state==='uncertain';
    return <section className="scan-draft form-options" data-review-index={index} aria-labelledby={prefix}>
      <h4 id={prefix}>{label}</h4>
      {!isSaved&&!uncertain&&<label className="scan-choice">
        <input type="checkbox" checked={selected} onChange={e=>onSelect(index,e.target.checked)} disabled={busy}/>
        <span>Keep {label.toLowerCase()}{summary!=null?' · '+String(summary)+(draft.kind==='weight'?' '+draft.fields.weightUnit.value:''):''}</span>
      </label>}
      {isSaved?<p role="status">Saved and verified.{status.recordName&&<> <b>{status.recordName}</b></>}</p>:<fieldset hidden={!selected||uncertain} disabled={!selected||busy||uncertain} className="scan-fields">
        <legend className="visually-hidden">Review {label.toLowerCase()}</legend>
        {med&&<div className="field">
          <label htmlFor={prefix+'-mode'}>Record medication as</label>
          <select className="input" id={prefix+'-mode'} name={fieldName(index,'mode')} value={mode} onChange={e=>onEdit(index,'mode',e.target.value)}>
            <option value="history">One-time dated history</option><option value="ongoing">Ongoing medication</option>
          </select>
        </div>}
        {draft.issues.map(issue=><p key={issue} className="muted">{issue}</p>)}
        {fields.map(([key,label,type='text',required])=>{
          const f=draft.fields[key], id=prefix+'-'+key, name=fieldName(index,key);
          return <div key={key} className="field"><label htmlFor={id}>{label}{required?' (required)':''}</label>
            {type==='unit'?<select className="input" id={id} name={name} value={edits[key]??f?.value??''} onChange={e=>onEdit(index,key,e.target.value,f?.value??'')} required={required}
              aria-describedby={f?id+'-source':undefined}><option value="">Choose unit</option><option>lb</option><option>kg</option></select>:
            <input className="input" id={id} name={name} type={type} value={edits[key]??f?.value??''} onChange={e=>onEdit(index,key,e.target.value,f?.value??'')} required={required} maxLength={250}
              min={type==='number'?'0.01':undefined} max={type==='number'?'9999':undefined} step={type==='number'?'0.001':undefined}
              aria-describedby={f?id+'-source':undefined}/>}
            {f&&<small id={id+'-source'} className="muted">Page {f.source.page}: {f.source.text}</small>}
          </div>;
        })}
        {draft.kind==='vet'&&<p className="muted">This adds a contact. It won’t replace the pet’s primary vet.</p>}
        {med&&mode==='history'&&<p className="muted">Adds a dated history entry, not a current medication or a dose given.</p>}
        {med&&mode==='ongoing'&&<>
          <p className="muted">Use the prescription label, not the receipt, for dose and frequency. Any dates are stored without alerts or a repeating schedule.</p>
          <label><input name={fieldName(index,'confirmPrescription')} type="checkbox" required/> I verified the ongoing dose and frequency against the prescription.</label>
        </>}
        {chartTypes[draft.kind]&&<p className="muted">Saved to Medical records with the original attached.</p>}
        {draft.kind==='test'&&<p className="muted">This is a billed item. The receipt does not confirm that the test was performed and has no result.</p>}
        {wrongPet&&<label><input name={fieldName(index,'confirmPet')} type="checkbox" required/> I checked that this document belongs to {pet.name}.</label>}
      </fieldset>}
      {status?.message&&<p role="alert">{status.message}</p>}
    </section>;
  }
  async function read(doc,pet,file,signal) {
    const store=window.PawprintData;
    if(window.PawprintDocumentOCR?.recognize) {
      if(!file) {
        const ref=store.documentURL(doc.id,{petId:pet.id});
        const bytes=await store.readFile(ref,signal);
        file=new File([bytes],doc.originalName||doc.name,{type:doc.mimeType||(doc.kind==='PDF'?'application/pdf':'')});
      }
      return {status:'ready',pages:await window.PawprintDocumentOCR.recognize(file)};
    }
    return store.recognizeDocument({documentId:doc.id,petId:pet.id});
  }
  window.PawprintDocumentReview=function Review({doc,pet,file,onClose,onSaved}) {
    const ref=useRef(null), heading=useRef(null), summaryRef=useRef(null), busyRef=useRef(false), closeRef=useRef(onClose);
    closeRef.current=onClose;
    const [result,setResult]=useState(null),[busy,setBusy]=useState(false);
    const key=draftKey(doc,pet), version=sourceVersion(doc);
    const nativeDrafts=window.PawprintDocumentDraftStorage;
    const [restoring,setRestoring]=useState(!!nativeDrafts?.ready);
    const [pending,setPending]=useState(()=>nativeDrafts?.ready?emptyReview():readDraft(key,version)), pendingRef=useRef(pending);
    useEffect(()=>{
      if(!nativeDrafts?.ready)return;
      let mounted=true;
      Promise.resolve(nativeDrafts.ready).then(()=>{
        if(!mounted)return;
        const next=readDraft(key,version);
        pendingRef.current=next;setPending(next);setRestoring(false);
      },()=>{if(mounted){setDraftUnavailable(true);setRestoring(false);}});
      return()=>{mounted=false};
    },[]);
    const [draftUnavailable,setDraftUnavailable]=useState(false);
    const [statuses,setStatuses]=useState({}), [pages,setPages]=useState([]), [manualKind,setManualKind]=useState('');
    const [discarding,setDiscarding]=useState(false), [attempt,setAttempt]=useState(0), [sourceOpen,setSourceOpen]=useState(false);
    const discardCancel=useRef(null), discardButton=useRef(null), sourceToggle=useRef(null), sourceText=useRef(null);
    const originalHeading=useRef(null), originalToggle=useRef(null), objectURL=useRef(null);
    const [preview,setPreview]=useState(null);
    const {selected,blocked}=pending;
    const [summary,setSummary]=useState('');
    const [reviewedAt,setReviewedAt]=useState(doc.reviewedAt||'');
    const [receipt,setReceipt]=useState(Array.isArray(doc.reviewedEntries)?doc.reviewedEntries:[]);
    const groupedReceipt=Object.entries(receiptLabels).map(([kind,label])=>[label,receipt.filter(entry=>entry.kind===kind)]).filter(([,entries])=>entries.length);
    const [controller]=useState(()=>new AbortController());
    const id=useId();
    async function close() {
      if(busyRef.current)return;
      if(nativeDrafts?.flush&&!restoring) {
        busyRef.current=true;setBusy(true);
        try{await nativeDrafts.flush();}
        catch{
          setDraftUnavailable(true);setSummary('This device could not keep your draft. Save or discard the changes before closing to avoid losing them.');
          if(Object.values(pendingRef.current.selected).some(Boolean)||Object.keys(pendingRef.current.edits).length||pendingRef.current.blocked)return;
        }
        finally{busyRef.current=false;setBusy(false);}
      }
      closeRef.current();
    }
    function updateDraft(update) {
      const next=update(pendingRef.current);
      pendingRef.current=next;setPending(next);
      const kept=keepDraft(key,version,next);
      if(!kept)setDraftUnavailable(true);
      return kept;
    }
    function choose(index,value){updateDraft(state=>({...state,selected:{...state.selected,[index]:value}}));}
    function edit(index,field,value,original) {
      updateDraft(state=>{
        const fields={...state.edits[index]};
        if(value===String(original??''))delete fields[field]; else fields[field]=value;
        const edits={...state.edits};
        if(Object.keys(fields).length)edits[index]=fields; else delete edits[index];
        return {...state,edits};
      });
    }
    const suggestions=[...(result?.suggestions||[]),...blankDrafts(pending.manual)];
    function addManual() {
      if(!manualKind||blocked||busyRef.current)return;
      updateDraft(state=>({...state,manual:[...state.manual,manualKind],selected:{...state.selected,[suggestions.length]:true}}));
      setManualKind('');
      requestAnimationFrame(()=>ref.current?.querySelector('[data-review-index="'+suggestions.length+'"] .scan-choice input')?.focus());
    }
    function clearChoice(index, keepBlocked=false) {
      updateDraft(state=>{
        const edits={...state.edits};delete edits[index];
        return {...state,edits,blocked:keepBlocked,selected:{...state.selected,[index]:false}};
      });
    }
    function discard() {
      updateDraft(()=>({...emptyReview(),shape:shapeOf(result?.suggestions||[])}));
      setDiscarding(false);setStatuses({});setSummary('Unsaved review changes discarded. The original is still in Documents.');
      requestAnimationFrame(()=>summaryRef.current?.focus());
    }
    const hasChanges=Object.values(selected).some(Boolean)||Object.keys(pending.edits).length||pending.manual.length;
    const selectedIndexes=suggestions.map((_,i)=>i).filter(i=>selected[i]&&statuses[i]?.state!=='saved');
    async function saveSelected(e) {
      e.preventDefault();
      if(busyRef.current||restoring||blocked||!selectedIndexes.length)return;
      const form=new FormData(e.currentTarget);
      const setStatus=(i,state,message,recordName)=>setStatuses(current=>({...current,[i]:{state,message,recordName}}));
      let saved=0, skipped=0, duplicateCount=0, halted=false, statusUnknown=false;
      const entries=[];
      busyRef.current=true;setBusy(true);setSummary('');
      try {
        for(const index of selectedIndexes) {
          if(controller.signal.aborted)break;
          const draft=suggestions[index], med=isMed(draft.kind);
          const mode=med?form.get(fieldName(index,'mode')):null;
          const actualKind=med?(mode==='ongoing'?'medication':'medicationHistory'):draft.kind;
          const fields=med?medicationFields(mode):specs[draft.kind][2];
          const endpoint=med&&mode==='ongoing'?'medication':specs[draft.kind][1];
          const values=Object.fromEntries(fields.map(([key])=>[key,String(form.get(fieldName(index,key))||'').trim()]));
          let sent=false;
          try {
            if(fields.some(([key,,,required])=>required&&!values[key]))throw Error('Fill in the required fields.');
            const store=window.PawprintData, before=await store.load();
            const target=before.pets.find(p=>p.id===pet.id);
            if(!target||!before.documents?.[pet.id]?.some(d=>d.id===doc.id&&d.filePath&&sourceVersion(d)===version)) {
              updateDraft(()=>emptyReview());throw Error('The source has changed or is no longer available. Close and reopen the document.');
            }
            if(result.patient&&norm(result.patient.value)!==norm(target.name)&&!form.get(fieldName(index,'confirmPet')))
              throw Error('Check that the document belongs to the selected pet.');
            if((draft.kind==='reminder'&&values.due<before.today)||(draft.kind==='appointment'&&values.date<before.today))
              throw Error('Choose today or a future date.');
            if((draft.kind==='weight'||chartTypes[actualKind])&&values.date>before.today)throw Error('Choose today or a past date.');
            if(med&&mode==='ongoing'&&(!form.get(fieldName(index,'confirmPrescription'))||!values.dose||!values.freq))
              throw Error('Check and confirm the prescription dose and frequency.');
            if(actualKind==='medication'&&[values.next,values.refill].some(value=>value&&value<before.today))
              throw Error('Use today or a future date for upcoming medication dates.');
            const chartType=chartTypes[actualKind];
            const payload=chartType?{
              title:values.title||values.name,type:chartType,date:values.date,place:values.place||'',
              note:actualKind==='medicationHistory'?[
                draft.kind==='receiptMedication'?'Listed on receipt; administration not confirmed.':'Dated prescription history.',
                values.dose?'Dose: '+values.dose:'',values.freq?'Frequency: '+values.freq:''
              ].filter(Boolean).join(' '):actualKind==='test'?
                'Billed item on the receipt. The receipt does not establish that the test was performed and provides no result.':
                values.reason||'',
              documentIds:[doc.id]
            }:{...values};
            if(duplicate(before,target,actualKind,payload)){
              duplicateCount++;skipped++;
              setStatus(index,'skipped','A similar entry already exists. Review the existing record instead.');clearChoice(index);
              continue;
            }
            if(controller.signal.aborted)break;
            try {
              if(!updateDraft(state=>({...state,blocked:true})))throw Error();
              if(nativeDrafts?.flush)await nativeDrafts.flush();
            }catch {
              updateDraft(state=>({...state,blocked:false}));
              setDraftUnavailable(true);
              throw Error('This device could not secure the draft before saving. Nothing was sent for this entry.');
            }
            if(controller.signal.aborted)break;
            sent=true;
            await store.save({kind:endpoint,id:null,fields:{...payload,petId:target.id,
              ...(draft.kind==='appointment'?{kind:'Follow-up'}:{}),
              ...(draft.kind==='reminder'?{kind:'visit',repeat:'once'}:{}),
              ...(draft.kind==='vet'?{role:'Primary care',assignedPets:[]}:{}),
              ...(actualKind==='medication'?{dateAlerts:false}:{}),
            },files:{}});
            const after=await store.load();
            const record=verifiedNew(before,after,target,actualKind,payload);
            if(!record)throw Error('Save did not match readback.');
            onSaved(after,{kind:actualKind,record});
            const verified={kind:actualKind,id:String(record.id),label:String(record.title||record.name||
              (actualKind==='weight'?record.v+' '+target.weightUnit:'Saved entry')).slice(0,180)};
            entries.push(verified);
            setReceipt(prior=>prior.some(item=>item.kind===verified.kind&&item.id===verified.id)?prior:[...prior,verified]);
            setStatus(index,'saved',null,record.title||record.name||'');
            clearChoice(index);saved++;
          }catch(err) {
            if(sent) {
              setStatus(index,'uncertain','Could not verify this save. Check the records before trying again.');
              halted=true;updateDraft(state=>({...state,blocked:true}));break;
            }
            setStatus(index,'skipped',err.message||'Could not check existing records. Nothing was sent for this entry.');
            skipped++;
          }
        }
        if(!halted&&!controller.signal.aborted&&saved+duplicateCount===selectedIndexes.length) {
          try {
            const store=window.PawprintData;
            await store.save({kind:'documentReview',id:doc.id,fields:{petId:pet.id,entries},files:{}});
            const latest=await store.load();
            const reviewed=latest.documents?.[pet.id]?.find(d=>d.id===doc.id);
            if(!reviewed?.reviewedAt||entries.some(item=>!reviewed.reviewedEntries?.some(e=>e.kind===item.kind&&e.id===item.id)))
              throw Error('Review marker was not verified.');
            setReviewedAt(reviewed.reviewedAt);setReceipt(reviewed.reviewedEntries||[]);onSaved(latest);
            if(!Object.values(pendingRef.current.selected).some(Boolean)&&!Object.keys(pendingRef.current.edits).length)
              updateDraft(state=>({...emptyReview(),shape:state.shape}));
          }catch {statusUnknown=true;}
        }
      }finally {
        busyRef.current=false;setBusy(false);
        if(!controller.signal.aborted) {
          setSummary(halted?('Verified '+saved+' saved. Stopped at an unverified save; remaining entries were not sent.'):
            (saved+' saved and verified'+(skipped?'; '+skipped+' not saved. Review the messages below.':'.')+
             (statusUnknown?' Could not verify the document’s reviewed status.':'')));
          requestAnimationFrame(()=>summaryRef.current?.focus());
        }
      }
    }
    useEffect(()=>{
      const active=document.activeElement, dialog=ref.current;
      dialog.showModal();heading.current?.focus();
      return()=>{controller.abort();if(objectURL.current)URL.revokeObjectURL(objectURL.current);dialog.close();
        requestAnimationFrame(()=>{
          const trigger=Array.from(document.querySelectorAll('button')).find(b=>b.dataset.documentReview===String(doc.id)&&b.getClientRects().length);
          const target=trigger||(active?.isConnected&&active!==document.body?active:document.querySelector('main h1, main h2, main'));
          if(target&&!target.matches('button,a,[tabindex]'))target.tabIndex=-1;
          target?.focus();
        });
      };
    },[]);
    useEffect(()=>{
      if(restoring)return;
      let here=true;
      read(doc,pet,file,controller.signal).then(response=>{
        if(!here)return;
        const parsed=extract(response?.pages);
        const outcome=response?.status==='ready'?parsed.status:response?.status||'unavailable';
        if(response?.status==='ready') {
          const shape=shapeOf(parsed.suggestions);
          if(pendingRef.current.shape&&pendingRef.current.shape!==shape) {
            updateDraft(state=>({...emptyReview(),shape,blocked:state.blocked}));
            setSummary('The detected details changed. Previous selections were not reused.');
          }else updateDraft(state=>({...state,shape}));
        }
        setPages((response?.pages||[]).filter(p=>typeof p.text==='string'&&p.text.trim()));
        setResult({...parsed,status:outcome,partial:response?.partial});
      }).catch(()=>{if(here)setResult({status:'unavailable',suggestions:[]});});
      return()=>{here=false};
    },[attempt,restoring]);
    function retry(){
      setResult(null);setSummary('');setPages([]);
      requestAnimationFrame(()=>summaryRef.current?.focus());
      setAttempt(n=>n+1);
    }
    const originalURL=window.PawprintData.documentURL(doc.id,{petId:pet.id});
    const nativePreview=window.PawprintPreviewOriginal;
    const nativeViewer=!!nativePreview||window.PawprintEdition?.openInTab===false;
    const [previewOpening,setPreviewOpening]=useState(false);
    async function openOriginal(){
      try {
        if(nativePreview) {
          setPreviewOpening(true);
          await nativePreview({id:doc.id,petId:pet.id});
          if(!controller.signal.aborted)requestAnimationFrame(()=>originalToggle.current?.focus());
          return;
        }
        setPreview({loading:true});
        const mime=doc.mimeType||(doc.kind==='PDF'?'application/pdf':'');
        if(!['application/pdf','image/png','image/jpeg','image/gif','image/webp'].includes(mime))
          throw Error('This file type cannot be previewed here.');
        const bytes=await window.PawprintData.readFile(originalURL,controller.signal);
        if(controller.signal.aborted)return;
        objectURL.current=URL.createObjectURL(new Blob([bytes],{type:mime}));
        setPreview({url:objectURL.current,mime});
      }catch(e){
        if(controller.signal.aborted)return;
        setPreview({error:e.message||'The original could not be opened. Check Documents.'});
      } finally {
        if(!controller.signal.aborted)setPreviewOpening(false);
      }
      requestAnimationFrame(()=>originalHeading.current?.focus());
    }
    function hideOriginal(){
      if(objectURL.current)URL.revokeObjectURL(objectURL.current);
      objectURL.current=null;setPreview(null);originalToggle.current?.focus();
    }
    const sameShape=!!result&&pending.shape===shapeOf(result.suggestions);
    const canManual=!restoring&&!!result&&(sameShape||!pending.shape);
    const closeReview=()=>{
      if(discarding){setDiscarding(false);requestAnimationFrame(()=>discardButton.current?.focus());}
      else close();
    };
    const noRead={
      busy:'The reader is busy. Try again or enter details manually.',
      no_text:'No readable text was found. You can enter the details manually.',
      unsupported:'This file type isn’t supported for extraction. Try a PDF, PNG or JPEG.',
      unavailable:'The local reader couldn’t read this file. You can enter the details manually.'
    };
    return <dialog ref={ref} className="form-dialog document-review-dialog" aria-labelledby={id} onCancel={e=>{e.preventDefault();closeReview()}}>
      <section className="modal">
        <div className="scan-review">
          <h3 id={id} ref={heading} tabIndex={-1}>Review document details</h3>
          <p><b>{doc.name}</b> · {pet.name}{reviewedAt&&<> · <span className="pill sage">Reviewed</span></>}</p>
          <div className="scan-source-actions">
            {nativeViewer?<button type="button" ref={originalToggle} className="btn ghost" aria-label={'View original: '+doc.name}
              aria-expanded={!!preview} aria-controls={id+'-original'} disabled={preview?.loading||previewOpening} onClick={preview?hideOriginal:openOriginal}>View original</button>:
              <a className="btn ghost" href={originalURL} target="_blank" rel="noopener" aria-label={'View original: '+doc.name+' (opens separately)'}>View original</a>}
            {!!pages.length&&<button type="button" ref={sourceToggle} className="btn ghost" aria-expanded={sourceOpen} aria-controls={id+'-source-text'}
              onClick={()=>{setSourceOpen(open=>!open);if(!sourceOpen)requestAnimationFrame(()=>sourceText.current?.focus());}}>
              {sourceOpen?'Hide extracted text':'Read extracted text'}</button>}
          </div>
          {nativeViewer&&<section hidden={!preview} id={id+'-original'} className="scan-draft scan-preview">
            <h4 ref={originalHeading} tabIndex={-1}>Original document</h4>
            {preview?.loading&&<p role="status">Opening locally…</p>}
            {preview?.error&&<p role="status">{preview.error}</p>}
            {preview?.url&&(preview.mime==='application/pdf'?<iframe title={'Original PDF: '+doc.name} src={preview.url}/>:
              <img src={preview.url} alt={'Original scan: '+doc.name}/>)}
            {preview&&!preview.loading&&<button type="button" className="btn ghost" onClick={hideOriginal}>Hide original</button>}
          </section>}
          {!!pages.length&&<section hidden={!sourceOpen} id={id+'-source-text'} className="scan-draft scan-source-text">
            <h4 ref={sourceText} tabIndex={-1}>Extracted text</h4>
            <p>Text may be incomplete or contain recognition errors. Check the original before saving.</p>
            {pages.map((page,i)=><section key={i}><h5>Page {page.page||i+1}</h5><pre>{page.text}</pre></section>)}
            <button type="button" className="btn ghost" onClick={()=>{setSourceOpen(false);sourceToggle.current?.focus();}}>Hide extracted text</button>
          </section>}
          <div ref={summaryRef} tabIndex={-1} role="status">
            {summary&&<p>{summary}</p>}
            {!!groupedReceipt.length&&<section className="scan-draft" aria-label="Saved review receipt">
              <h4>Saved from this document</h4>
              {groupedReceipt.map(([label,items])=><div key={label}><b>{label} ({items.length})</b>
                <ul>{items.map(item=><li key={item.id}>{item.label}</li>)}</ul>
              </div>)}
            </section>}
          </div>
          {blocked&&<p role="alert">A previous save could not be verified. Check the pet’s records before trying again. Discard this draft only after reviewing them.</p>}
          <p className="muted">The original is saved in Documents. Choose which details to keep, review them, then save only those selected.</p>
          {hasChanges&&<p className="muted">{draftUnavailable?'This device could not keep your draft after closing.':'Unfinished reviews stay on this device for up to seven days.'} No medical records change until you save.</p>}
          {discarding?<div className="scan-draft scan-discard" role="group" aria-label="Discard unsaved changes?">
            <p>Discard unsaved changes? The original and any saved records will stay.</p>
            <button type="button" className="btn ghost" ref={discardCancel} onClick={closeReview}>Keep editing</button>
            <button type="button" className="btn ghost" onClick={discard}>Discard draft</button>
          </div>:
            (hasChanges||blocked)&&<button type="button" ref={discardButton} className="btn ghost" disabled={busy}
              onClick={()=>{setDiscarding(true);requestAnimationFrame(()=>discardCancel.current?.focus());}}>Discard changes</button>}
          {!result?<p role="status">{restoring?'Opening unfinished review…':'Reading the document locally…'}</p>:<>
            {noRead[result.status]?<><p role="status">{noRead[result.status]}</p>
              {result.status!=='unsupported'&&<button type="button" onClick={retry} className="btn ghost" disabled={busy}>Retry reading document</button>}</>:
              !result.suggestions.length&&<p role="status">No clear chart details were found.</p>}
            {!sameShape&&pending.shape&&hasChanges&&<p>Your previous draft is still here. Retry reading to restore it, or discard the draft to start manual entry.</p>}
            {result.partial&&<p className="muted">Only part of the document was readable or within the scan limit. Check the original.</p>}
            {result.patient&&<p>Patient on page {result.patient.source.page}: <b>{result.patient.value}</b></p>}
            {result.warnings?.map(w=><p key={w} className="muted">{w}</p>)}
            {canManual&&!blocked&&<div className="scan-add-manual">
              <label htmlFor={id+'-manual'}>Enter a detail manually</label>
              <div><select id={id+'-manual'} className="input" value={manualKind} onChange={e=>setManualKind(e.target.value)} disabled={busy}>
                <option value="">Choose a detail</option>
                {Object.entries(specs).filter(([kind])=>kind!=='receiptMedication').map(([kind,[label]])=><option key={kind} value={kind}>{label}</option>)}
              </select><button type="button" className="btn ghost" disabled={!manualKind||busy} onClick={addManual}>Add to review</button></div>
            </div>}
            {canManual&&!!suggestions.length&&<form id={id+'-form'} onSubmit={saveSelected} aria-busy={busy}>
              <p className="visually-hidden" role="status">{selectedIndexes.length?'Selected entries: '+selectedIndexes.length:''}</p>
              {suggestions.map((draft,i)=>statuses[i]?.state!=='saved'&&<Draft key={i+'-'+draft.kind} draft={draft} index={i} pet={pet} patient={result.patient}
                selected={!!selected[i]} status={statuses[i]} busy={busy||blocked} onSelect={choose} edits={pending.edits[i]} onEdit={edit}/>)}
            </form>}
          </>}
        </div>
        <footer className="scan-review-actions">
          <div>
            <button type="button" className="btn ghost" disabled={busy} onClick={closeReview}>Done</button>
            {result&&canManual&&!discarding&&suggestions.some((_,index)=>statuses[index]?.state!=='saved')&&!blocked&&
              (!summary||selectedIndexes.length>0)&&<button className="btn primary" form={id+'-form'} type="submit" disabled={busy||!selectedIndexes.length}>{busy?'Saving…':'Save selected'}</button>}
          </div>
        </footer>
      </section>
    </dialog>;
  };
})();
