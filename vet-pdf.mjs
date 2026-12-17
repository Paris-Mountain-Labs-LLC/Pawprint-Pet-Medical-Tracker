import {PDFDocument,rgb,degrees} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import regular from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff';
import bold from '@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff';
import model from './vet-records.cjs';

const ink=rgb(.18,.17,.15),green=rgb(.12,.34,.26),light=rgb(.91,.95,.93);
const widths={1:[524],2:[160,364],3:[140,222,162],4:[108,105,165,146],5:[120,100,102,86,116]};
async function load(url,signal){
  const res=await fetch(url,{signal,cache:'no-store',redirect:'error'});
  if(!res.ok)throw Error('File unavailable');
  return new Uint8Array(await res.arrayBuffer());
}
async function thumbnail(bytes){
  const img=await createImageBitmap(new Blob([bytes]));
  const c=document.createElement('canvas');
  c.width=c.height=180;
  const side=Math.min(img.width,img.height);
  c.getContext('2d').drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,180,180);
  img.close();
  return new Uint8Array(await (await new Promise(resolve=>c.toBlob(resolve))).arrayBuffer());
}
function wrap(value,font,size,max){
  const lines=[];
  let line='';
  for(const word of String(value??'').normalize('NFC').trim().split(/\s+/)){
    const candidate=line?line+' '+word:word;
    if(font.widthOfTextAtSize(candidate,size)<=max){line=candidate;continue}
    if(line)lines.push(line);
    line='';
    for(const ch of word){
      if(font.widthOfTextAtSize(line+ch,size)>max){lines.push(line);line=''}
      line+=ch;
    }
  }
  return [...lines,line];
}
export async function generate(packet,signal,read=load){
  const pdf=await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [normal,strong]=await Promise.all([regular,bold].map(b=>pdf.embedFont(b,{subset:true,features:{liga:false,clig:false}})));
  const alphabet=new Set(normal.getCharacterSet());
  const pages=[];
  let page,y,pet,portrait;
  function text(value,x,top,size=11,font=normal,color=ink){
    if([...value].some(ch=>!alphabet.has(ch.codePointAt(0))))throw Error('This record contains characters the PDF font cannot display. Review the selected fields.');
    page.drawText(value,{x,y:792-top,size,font,color});
  }
  function band(top,h){page.drawRectangle({x:44,y:792-top-h,width:524,height:h,color:light})}
  function begin(label,first=false){
    signal?.throwIfAborted();
    page=pdf.addPage([612,792]);
    pages.push(label);
    text('Pawprint   /   Vet records',44,48,12,strong,green);
    text('Generated '+model.date(packet.today),410,48,10);
    band(59,3);
    y=first?96:84;
    const size=first?23:14;
    const lines=wrap(pet.name,strong,size,first&&portrait?452:524);
    if(lines.length>5)throw Error('Pet name exceeds the space available in the page header.');
    for(const line of lines){text(line,44,y,size,strong);y+=size+5}
    if(first){
      if(portrait)page.drawImage(portrait,{x:508,y:660,width:58,height:58});
      for(const s of wrap(pet.identity,normal,11,450)){text(s,44,y);y+=15}
    }
    if(y>300)throw Error('Pet details are too long. Try removing optional details.');
    y+=16;
  }
  function section(t){
    const columns=widths[t.cols.length],single=columns.length===1;
    const heading=continued=>{
      text(t.title+(continued?' (continued)':''),44,y,14,strong,green);
      y+=10;
      if(!single&&t.rows.length){
        band(y,24);
        let x=49;
        t.cols.forEach((c,i)=>{text(c,x,y+16,10,strong);x+=columns[i]});
        y+=24;
      }
    };
    if(y+80>710)begin(pet.name+' / '+t.title);
    heading(false);
    const rows=t.rows.length?t.rows:[[t.empty]];
    for(const row of rows){
      const lines=row.map((v,i)=>wrap(v,normal,11,row.length===1?510:columns[i]-10));
      const count=Math.max(...lines.map(a=>a.length));
      let offset=0;
      while(offset<count){
        let capacity=Math.floor((710-y-12)/16);
        if(capacity<1||(offset===0&&count<=20&&count>capacity)){
          begin(pet.name+' / '+t.title);
          heading(true);
          capacity=Math.floor((710-y-12)/16);
        }
        const n=Math.min(capacity,count-offset);
        let x=49;
        lines.forEach((cell,i)=>{
          cell.slice(offset,offset+n).forEach((s,j)=>text(s,x,y+17+j*16));
          x+=columns[i];
        });
        offset+=n;y+=n*16+12;
        band(y,1);
      }
    }
    y+=26;
  }
  for(pet of packet.pets){
    portrait=null;
    if(pet.photo){
      try{portrait=await pdf.embedPng(await thumbnail(await read(pet.photo,signal)))}
      catch{throw Error('Could not read the photo for '+pet.name+'. Uncheck the photo to continue.')}
    }
    begin(pet.name+' / Summary',true);
    for(const t of pet.tables)section(t);
  }
  portrait=null;
  if(packet.files.length>1){
    pet={name:'Included documents'};
    begin('Document list');
    section({title:'Original files in order',cols:['Pet','Document'],rows:packet.files.map(f=>[f.pet,f.name])});
  }
  let total=0;
  for(const [index,f] of packet.files.entries()){
    pet={name:f.pet};
    try{
      const bytes=await read(f.url,signal);
      total+=bytes.length;
      if(total>50*1024*1024)throw Error();
      const kind=bytes[0]===137?'png':bytes[0]===255?'jpg':'pdf';
      const source=kind==='pdf'?await PDFDocument.load(bytes,{updateMetadata:false}):null;
      if(source&&(!source.getPageCount()||source.getPageCount()>100))throw Error();
      const originals=source?source.getPages():[null];
      for(const original of originals){
        begin(f.pet+' / '+f.name);
        for(const s of wrap(f.name,strong,12,520)){text(s,44,y,12,strong,green);y+=16}
        if(y>310)throw Error();
        const image=original?await pdf.embedPage(original):kind==='png'?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
        const angle=original?((original.getRotation().angle%360)+360)%360:0;
        const scale=Math.min(524/(angle%180?image.height:image.width),(705-y)/(angle%180?image.width:image.height));
        const w=image.width*scale,h=image.height*scale;
        const [dx,dy]=({0:[0,h],90:[0,0],180:[w,0],270:[h,w]})[angle];
        page[original?'drawPage':'drawImage'](image,{x:44+dx,y:792-y-dy,width:w,height:h,rotate:degrees(-angle)});
      }
      // Retain the byte-exact original (including signatures) separately from its page view.
      await pdf.attach(bytes,'Original-'+(index+1)+'.'+kind,{mimeType:source?'application/pdf':kind==='png'?'image/png':'image/jpeg',description:f.pet+' - '+f.name});
    }catch{throw Error('Cannot preview '+f.name+'. Check the file or deselect it. Use unlocked PDF, JPEG or PNG files, up to 100 pages each and 50 MB combined.')}
  }
  pdf.getPages().forEach((p,i)=>{
    page=p;
    band(724,2);
    text('Owner-provided Pawprint summary. This is not a veterinarian-issued certificate.',44,744,10);
    text('Check proof requirements with the recipient.',44,759,10);
    text('Page '+(i+1)+' of '+pages.length,458,759,10,strong,green);
  });
  return {bytes:await pdf.save(),pages};
}
