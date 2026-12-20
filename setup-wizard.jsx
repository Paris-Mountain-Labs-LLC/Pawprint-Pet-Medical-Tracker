(function(){
  const {useEffect,useRef,useState}=React;
  const {formChange}=require('./data-access/index.cjs');
  const titles=['Add your pet','Add your vet','Add a document','Add a date to remember','You’re ready to go'];
  const prompts=[
    'A name and species are all you need to start. Add the other details later.',
    'Save a clinic once and reuse it for your other pets.',
    'Add a rabies certificate, vaccine record, or visit summary. The original stays saved. Any details we can read are yours to review.',
    'Record an appointment you’ve booked, or remind yourself to call the vet.',
    'Here’s what you’ve saved. Preview what you could take to boarding, grooming, or a new vet.'
  ];
  function Field({label,children}) {
    const id=React.useId();
    return <div className="field"><label htmlFor={id}>{label}</label>{React.cloneElement(children,{id,className:'input'})}</div>;
  }
  const findDate=(d,id)=>d.visits.find(v=>v.petId===id&&v.upcoming)||d.reminders.find(r=>r.petId===id);
  function firstMissing(d,p) {
    if(!p)return 0;
    if(!p.vetId)return 1;
    if(!d.documents[p.id]?.some(v=>v.filePath))return 2;
    return findDate(d,p.id)?4:3;
  }
  window.PawprintFirstSetup=function FirstSetup({data,progress,onData,onProgress}) {
    const [id,setID]=useState(()=> (data.pets.find(p=>p.id===progress.pet)||data.pets[0])?.id||'');
    const pet=data.pets.find(p=>p.id===id);
    const [step,setStep]=useState(()=>pet&&progress.pet===pet.id?Math.max(1,progress.step||1):firstMissing(data,pet));
    const [clinic,setClinic]=useState('');
    const [dateKind,setDateKind]=useState('visit'),[docCount,setDocCount]=useState(0);
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[report,setReport]=useState(false);
    const [review,setReview]=useState(null);
    const heading=useRef(null), lock=useRef(false);
    useEffect(()=>{heading.current?.focus();window.scrollTo(0,0)},[step]);
    const store=window.PawprintData;
    const vet=data.vets.find(v=>v.id===pet?.vetId);
    const doc=pet&&data.documents[pet.id]?.find(d=>d.filePath);
    const date=pet&&findDate(data,pet.id);
    const ready=[pet,vet,doc,date];
    const checkpoint=(next,petId,status='active')=>({step:next,pet:petId,status});
    async function transition(next,status='active') {
      if(lock.current)return;
      lock.current=true;setBusy(true);setError('');
      try {
        const value=checkpoint(next,id,status);
        await window.PawprintSetupPrefs.save(value);
        setStep(next);onProgress(value);
      } catch {setError('Could not save setup progress. Try again.')}
      finally {lock.current=false;setBusy(false)}
    }
    async function submit(e) {
      e.preventDefault();
      if(lock.current)return;
      lock.current=true;setBusy(true);setError('');
      const addAnother=step===2&&e.nativeEvent.submitter?.value==='another';
      const form=new FormData(e.currentTarget);
      let next,idToSave=id;
      try {
        if(step===0) {
          const name=String(form.get('name')||'').trim();
          if(!name)throw Error('Enter your pet’s name.');
          form.set('name',name);
          next=await store.save(formChange('pet',null,form));
          const old=new Set(data.pets.map(p=>p.id));
          idToSave=next.pets.find(p=>!old.has(p.id))?.id;
          if(!idToSave)throw Error('The pet may have been saved. Open the dashboard before trying again.');
          setID(idToSave);
        } else if (step===1 && clinic) {
          if(!data.vets.some(v=>v.id===clinic))throw Error('Choose an available clinic.');
          const fields=Object.fromEntries(['name','species','breed','sex','altered','dob','microchip']
            .map(key=>[key,pet[key]||'']));
          next=await store.save({kind:'pet',id,fields:{...fields,vetId:clinic},files:{}});
        } else if(step===1) {
          const name=String(form.get('name')||'').trim();
          if(!name)throw Error('Enter the clinic name.');
          if(data.vets.some(v=>v.name.trim().toLowerCase()===name.toLowerCase()))
            throw Error('That clinic is already listed. Choose it above instead.');
          form.set('name',name);
          next=await store.save(formChange('vet',null,form));
        } else if(step===2) {
          const file=form.get('file');
          if(!file?.size)throw Error('Choose a document or skip this step.');
          form.set('name',String(form.get('name')||'').trim()||file.name);
          next=await store.save(formChange('upload',null,form));
          const old=new Set((data.documents[id]||[]).map(doc=>doc.id));
          const added=(next.documents[id]||[]).filter(doc=>!old.has(doc.id)&&doc.filePath);
          if(added.length===1 && window.PawprintDocumentReview)setReview({doc:added[0], pet, file});
        } else {
          const when=String(form.get(dateKind==='visit'?'date':'due')||'');
          if(when<data.today)throw Error('Choose today or a future date.');
          const title=String(form.get('title')||'').trim();
          if(!title)throw Error('Enter a short title.');
          form.set('title',title);
          next=await store.save(formChange(dateKind,null,form));
        }
        if(addAnother)setDocCount(n=>n+1);
        const value=checkpoint(addAnother?step:step+1,idToSave);
        onProgress(value);setStep(value.step);onData(next);
        try {await window.PawprintSetupPrefs.save(value)}
        catch {setError('Your record was saved, but setup progress couldn’t be saved.')}
      } catch(err) {setError(err.message||'Could not save this step.')}
      finally {lock.current=false;setBusy(false)}
    }
    return <main className="setup-page">
      <section className="card setup-card" aria-labelledby="setup-heading">
        <div className="setup-kicker"><window.Icon name="paw" size={18}/> PAWPRINT SETUP</div>
        <p className="setup-count" aria-live="polite">{step<4?'Step '+(step+1)+' of 4':'Setup summary'}</p>
        <progress value={Math.min(step+1,4)} max="4" aria-label="Setup progress"/>
        <h1 id="setup-heading" tabIndex={-1} ref={heading}>{titles[step]}</h1>
        <p className="muted">{prompts[step]}</p>
        {step>0 && step<4 && pet && (data.pets.length>1 ?
          <Field label="Setting up records for"><select value={id} disabled={busy} onChange={async e=>{
            const p=data.pets.find(x=>x.id===e.target.value);
            if(!p||lock.current)return;
            lock.current=true;setBusy(true);setError('');
            try {
              const value=checkpoint(firstMissing(data,p),p.id);
              await window.PawprintSetupPrefs.save(value);
              setID(p.id);setClinic('');setStep(value.step);onProgress(value);
            } catch {setError('Could not switch the setup to that pet.')}
            finally {lock.current=false;setBusy(false)}
          }}>{data.pets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          : <p className="setup-pet">Setting up <strong>{pet.name}</strong></p>)}
        {step===4 ? <>
          <ul className="setup-summary">
            <li><b>Pet</b><span>{pet?.name||'Not recorded'}</span></li>
            <li><b>Primary vet</b><span>{vet?.name||'Not recorded'}</span></li>
            <li><b>Document</b><span>{doc?.name||'Not recorded'}</span></li>
            <li><b>Appointment or reminder</b><span>{date?.title||'Not recorded'}</span></li>
          </ul>
          {pet && <button className="btn ghost" type="button" onClick={()=>setReport(true)}>Preview boarding report</button>}
          {report && pet && <window.VetExport data={data} pet={pet} close={()=>setReport(false)}/>}
          <div className="setup-actions"><button className="btn primary" type="button" disabled={busy} onClick={()=>transition(4,'done')}>Go to dashboard</button></div>
        </> : <form key={step+":"+id+":"+docCount} onSubmit={submit} aria-busy={busy} className="setup-form">
          {step===0 && <>
            <window.PetPhotoPicker/>
            <Field label="Pet name (required)"><input name="name" autoComplete="off" required maxLength={100}/></Field>
            <Field label="Species"><select name="species"><option>Dog</option><option>Cat</option><option>Rabbit</option><option>Other</option></select></Field>
            <input type="hidden" name="weightUnit" value="lb"/>
          </>}
          {step===1 && <>
            {data.vets.length>0 && <Field label="Use an existing clinic"><select value={clinic} onChange={e=>setClinic(e.target.value)}>
              <option value="">Add a new clinic</option>{data.vets.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
            </select></Field>}
            {!clinic && <>
              <Field label="Clinic name (required)"><input name="name" required maxLength={160}/></Field>
              <Field label="Clinic phone (optional)"><input name="phone" type="tel" maxLength={50}/></Field>
              <input type="hidden" name="role" value="Primary care"/>
              <input type="hidden" name="assignedPets" value={id}/>
            </>}
          </>}
          {step===2 && <>
            <Field label="Document (PDF or image, up to 20 MB)"><input name="file" type="file" accept=".pdf,image/png,image/jpeg,image/gif,image/webp" required/></Field>
            <Field label="Document name (optional)"><input name="name" maxLength={200}/></Field>
            <Field label="Document type"><select name="tag"><option value="Vaccine">Vaccination record</option><option value="Record">Vet visit summary</option><option>Lab</option><option value="ID">Identification</option></select></Field>
            <input type="hidden" name="petId" value={id}/>
          </>}
          {step===3 && <>
            <Field label="What would you like to add?"><select value={dateKind} onChange={e=>setDateKind(e.target.value)}><option value="visit">An appointment I booked</option><option value="reminder">A reminder to call the vet</option></select></Field>
            <React.Fragment key={dateKind}>
              <Field label="Title (required)"><input name="title" required maxLength={160} defaultValue={dateKind==='reminder'?'Call to schedule a vet visit':''}/></Field>
              <Field label="Date (required)"><input name={dateKind==='visit'?'date':'due'} type="date" min={data.today} required/></Field>
              {dateKind==='visit'&&<Field label="Time (optional)"><input name="time" type="time"/></Field>}
            </React.Fragment>
            <input type="hidden" name="petId" value={id}/>
            <input type="hidden" name="kind" value={dateKind==='visit'?'Wellness':'visit'}/>
            <input type="hidden" name="place" value={vet?.name||''}/>
            <input type="hidden" name="repeat" value="once"/>
          </>}
          {step>0 && ready[step] && <p className="form-info">Already saved: {ready[step].name||ready[step].title}. You can keep it and continue.</p>}
          <div className="setup-actions">
            {step>0 && <button className="btn ghost" type="button" onClick={()=>transition(step+1)} disabled={busy}>{ready[step]?'Keep and continue':'Skip for now'}</button>}
            {step===2 && <button className="btn ghost" type="submit" value="another" disabled={busy}>Save and add another</button>}
            <button className="btn primary" type="submit" disabled={busy}>{busy?'Saving…':['Save pet','Save vet','Save document',dateKind==='visit'?'Save appointment':'Save reminder'][step]}</button>
          </div>
        </form>}
        {review&& <window.PawprintDocumentReview {...review} onSaved={onData} onClose={()=>setReview(null)}/>}
        {error && <p role="alert" className="setup-error">{error}</p>}
        <button className="btn ghost setup-pause" type="button" disabled={busy} onClick={()=>transition(step,'paused')}>Finish later</button>
      </section>
    </main>;
  };
})();
