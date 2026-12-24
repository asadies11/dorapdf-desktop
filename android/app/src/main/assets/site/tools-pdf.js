/* ===== PDF TOOLS ===== */
(function(){
const pdfBlob=u8=>new Blob([u8],{type:'application/pdf'});
const P={cat:'pdf',file:true};
const T=d=>tool({...P,...d});
const pdfAccept='.pdf,application/pdf';
const pageHint=max=>`Pages: e.g. 1-3, 5 (total ${max})`;

T({name:'PDF to Word File Converter',id:'pdf-to-word',pop:1,ic:'word',kw:'docx convert',desc:'Turn a PDF into an editable Word .docx with the same layout',run(r){const mode=U.sel([['layout','Keep original layout (recommended)'],['text','Text only (simple, flowing)']],{value:'layout'});fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Layout',mode)),go:async(fs,{out,prog})=>{
  if(mode.value==='layout'){out.add(base(fs[0].name)+'.docx',await pdfLayoutDocx(fs[0],prog));return}
  const pages=await pdfRows(fs[0],p=>prog(p*.8));let body='';let any=false;
  pages.forEach((rows,pi)=>{if(pi)body+=pageBreak;const hs=rows.map(x=>x.h).sort((a,b)=>a-b);const med=hs[Math.floor(hs.length/2)]||10;rows.forEach(rw=>{const t=rowText(rw);if(!t)return;any=true;const big=rw.h>med*1.25;body+=para(t,{size:big?Math.min(20,Math.round(11*rw.h/med)):11,b:big,after:big?160:80})})});
  if(!any)throw new Error('No text found — this PDF looks scanned (image only).');out.add(base(fs[0].name)+'.docx',await makeDocx(body))}})}});

T({name:'PDF Merger',id:'pdf-merger',pop:2,kw:'combine join merge pdf',desc:'Combine multiple PDFs into one file, in any order',run(r){fileTool(r,{accept:pdfAccept,multi:true,hint:'Add 2 or more PDFs — they merge in this order',btn:'Merge PDFs ✦',go:async(fs,{out,prog})=>{
  if(fs.length<2)throw new Error('Add at least 2 PDF files');const {PDFDocument}=await pdfLib();const doc=await PDFDocument.create();
  for(let i=0;i<fs.length;i++){const src=await PDFDocument.load(await readAB(fs[i]),{ignoreEncryption:true});(await doc.copyPages(src,src.getPageIndices())).forEach(p=>doc.addPage(p));prog((i+1)/fs.length*.9)}
  out.add('merged.pdf',pdfBlob(await doc.save()))}})}});

T({name:'PDF Compressor',id:'pdf-compressor',pop:3,kw:'compress reduce size shrink',desc:'Reduce PDF file size for email and uploads',run(r){const mode=U.sel([['smart','Smart — keep text selectable'],['strong','Strong — maximum compression (pages become images)']]);const q=U.sel([['0.75','High quality'],['0.6','Balanced'],['0.45','Smallest']],{value:'0.6'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Mode',mode),U.field('Image quality (strong mode)',q)),btn:'Compress ✦',go:async(fs,{out,prog})=>{const f=fs[0];let blob;
    if(mode.value==='smart'){const {PDFDocument}=await pdfLib();const d=await PDFDocument.load(await readAB(f),{ignoreEncryption:true});d.setProducer('DoraPDF');blob=pdfBlob(await d.save({useObjectStreams:true}))}
    else{const doc=await pdfDoc(f);const cs=[];for(let i=1;i<=doc.numPages;i++){cs.push(await renderPage(doc,i,1.4));prog(i/doc.numPages*.9)}blob=await canvasesToPdf(cs,{q:+q.value})}
    const pct=Math.round(100-blob.size/f.size*100);out.add(base(f.name)+'-compressed.pdf',blob,`${base(f.name)}-compressed.pdf · ${pct>0?pct+'% smaller':'already optimised'}`)}})}});

T({name:'URL to PDF Converter',id:'url-to-pdf',file:false,kw:'web page to pdf save website as pdf html to pdf',desc:'Save any web page as a PDF',run(r){const u=urlInput();const size=U.sel([['a4','A4'],['letter','US Letter']]);const land=U.chk('Landscape',false);const out=U.out(r);
  const b=h('button',{class:'btn',style:'width:100%;margin-top:12px',onclick:async()=>{const v=u.value.trim();if(!v)return toast('⚠️ Enter a web address');b.disabled=true;b.textContent='Opening the page…';out.clear();
    try{const res=await apiFetch(`/pdf?url=${encodeURIComponent(v)}&size=${size.value}&land=${land.querySelector('input').checked?1:0}`);const bl=await res.blob();let host='page';try{host=new URL(/^https?:/.test(v)?v:'https://'+v).hostname}catch(e){}out.add(host+'.pdf',bl);toast('Done ✦')}catch(e){toast('⚠️ '+friendlyErr(e))}b.disabled=false;b.textContent='Convert to PDF ✦'}},'Convert to PDF ✦');
  r.append(U.field('Web page address',u),U.row(U.field('Page size',size),land),b,out.el)}});

T({name:'Add Image Watermark to PDF',id:'pdf-image-watermark',kw:'logo stamp',desc:'Stamp your logo on every page of a PDF',run(r){let wm=null;const wbox=h('div');const op=h('input',{class:'uin',type:'range',min:5,max:100,value:30});const size=h('input',{class:'uin',type:'range',min:10,max:90,value:40});const pos=U.sel([['c','Center'],['br','Bottom right'],['bl','Bottom left'],['tr','Top right'],['tl','Top left']]);
  fileTool(r,{accept:pdfAccept,opts:()=>{const lab=h('label',{class:'ufield full'},h('span',{},'Watermark image (PNG/JPG)'),h('input',{class:'uin',type:'file',accept:'image/png,image/jpeg',onchange:e=>{wm=e.target.files[0];wbox.textContent=wm?'✓ '+wm.name:''}}));return[U.row(lab),wbox,U.row(U.field('Opacity',op),U.field('Size',size),U.field('Position',pos))]},
  go:async(fs,{out})=>{if(!wm)throw new Error('Choose a watermark image first');const {PDFDocument}=await pdfLib();const d=await PDFDocument.load(await readAB(fs[0]),{ignoreEncryption:true});
    const im=await loadImg(wm);const c=drawTo(im);const png=await d.embedPng(await (await canvasBlob(c,'image/png')).arrayBuffer());
    d.getPages().forEach(p=>{const {width:W,height:H}=p.getSize();const w=W*size.value/100,hh=w*png.height/png.width,m=24;const P2={c:[(W-w)/2,(H-hh)/2],br:[W-w-m,m],bl:[m,m],tr:[W-w-m,H-hh-m],tl:[m,H-hh-m]}[pos.value];p.drawImage(png,{x:P2[0],y:P2[1],width:w,height:hh,opacity:op.value/100})});
    out.add(base(fs[0].name)+'-watermarked.pdf',pdfBlob(await d.save()))}})}});

T({name:'Add Text Watermark to PDF',id:'pdf-text-watermark',kw:'confidential draft stamp',desc:'Add CONFIDENTIAL, DRAFT or any text across pages',run(r){const txt=U.inp({value:'CONFIDENTIAL'});const fs_=U.num(60);const op=h('input',{class:'uin',type:'range',min:5,max:100,value:20});const col=U.inp({type:'color',value:'#ff2e88'});const rot=U.sel([['45','Diagonal'],['0','Horizontal']]);
  fileTool(r,{accept:pdfAccept,opts:()=>[U.row(U.field('Text',txt),U.field('Font size',fs_)),U.row(U.field('Opacity',op),U.field('Color',col),U.field('Angle',rot))],go:async(fs,{out})=>{const {PDFDocument,StandardFonts,rgb,degrees}=await pdfLib();const d=await PDFDocument.load(await readAB(fs[0]),{ignoreEncryption:true});const font=await d.embedFont(StandardFonts.HelveticaBold);
    const hex=col.value,cc=rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);const size=+fs_.value||60;
    d.getPages().forEach(p=>{const {width:W,height:H}=p.getSize();const tw=font.widthOfTextAtSize(txt.value,size);const a=+rot.value*Math.PI/180;p.drawText(txt.value,{x:W/2-Math.cos(a)*tw/2+Math.sin(a)*size/3,y:H/2-Math.sin(a)*tw/2-Math.cos(a)*size/3,size,font,color:cc,opacity:op.value/100,rotate:degrees(+rot.value)})});
    out.add(base(fs[0].name)+'-watermarked.pdf',pdfBlob(await d.save()))}})}});

/* ---- PDF Editor: edit existing text, remove text, add text/images/shapes/drawings ---- */
const PE_FAM={sans:'Helvetica, Arial, sans-serif',serif:'"Times New Roman", Times, serif',mono:'"Courier New", Courier, monospace'};
const PE_STD={sans:['Helvetica','HelveticaBold','HelveticaOblique','HelveticaBoldOblique'],serif:['TimesRoman','TimesRomanBold','TimesRomanItalic','TimesRomanBoldItalic'],mono:['Courier','CourierBold','CourierOblique','CourierBoldOblique']};
const peMul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];
const peHex=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];
const peToHex=(r,g,b)=>'#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
function peLatin1(u8){let s='';for(let i=0;i<u8.length;i+=8192)s+=String.fromCharCode.apply(null,u8.subarray(i,i+8192));return s}

/* Remove the text-showing operators whose start point falls inside the given rects (user space).
   Returns the set of rect indexes that had text removed. Anything it cannot read is left alone. */
function peRemoveText(L,d,page,rects){
  const hits=new Set();
  try{
    const {PDFName,PDFArray,PDFRawStream,decodePDFRawStream}=L;const cx=d.context;const node=page.node;
    let C=node.get(PDFName.of('Contents'));if(!C)return hits;C=cx.lookup(C);
    const list=C instanceof PDFArray?C.asArray().map(x=>cx.lookup(x)):[C];
    let src='';for(const s of list){if(!(s instanceof PDFRawStream))return hits;src+=peLatin1(decodePDFRawStream(s).decode())+'\n'}
    const n=src.length,cc=k=>src.charCodeAt(k);
    const WS=c=>c===32||c===10||c===13||c===9||c===12||c===0;
    const DL=c=>c===40||c===41||c===60||c===62||c===91||c===93||c===123||c===125||c===47||c===37;
    let st=[],arrs=[],gs=[],ctm=[1,0,0,1,0,0],tm=[1,0,0,1,0,0],tlm=tm.slice(),TL=0,known=false,prev=-1;const cuts=[];
    const nums=()=>st.filter(t=>t.k==='num').map(t=>t.v);
    const setLine=m=>{tlm=m;tm=m.slice();known=true;prev=-1};
    const show=toks=>{let hit=-1;
      if(known){const m=peMul(tm,ctm),x=m[4],y=m[5];hit=rects.findIndex(R=>x>=R.x0-2&&x<=R.x1+2&&y>=R.y0&&y<=R.y1)}else hit=prev;
      if(hit>=0){toks.forEach(t=>cuts.push([t.s,t.e,t.k==='arr'?'[]':'()']));hits.add(hit)}
      prev=hit;known=false};
    let i=0;
    while(i<n){let c=cc(i);
      if(WS(c)){i++;continue}
      if(c===37){while(i<n&&cc(i)!==10&&cc(i)!==13)i++;continue}
      const s=i;
      if(c===40){let dp=0;do{c=cc(i);if(c===92){i+=2;continue}if(c===40)dp++;else if(c===41)dp--;i++}while(i<n&&dp>0);st.push({k:'str',s,e:i});continue}
      if(c===60){if(cc(i+1)===60){i+=2;st.push({k:'d'});continue}const j=src.indexOf('>',i);i=j<0?n:j+1;st.push({k:'str',s,e:i});continue}
      if(c===62){i+=cc(i+1)===62?2:1;st.push({k:'d'});continue}
      if(c===91){i++;arrs.push({m:st.length,s});continue}
      if(c===93){i++;const a=arrs.pop();if(!a)continue;st.splice(a.m);st.push({k:'arr',s:a.s,e:i});continue}
      if(c===123||c===125){i++;continue}
      if(c===47){i++;while(i<n&&!WS(cc(i))&&!DL(cc(i)))i++;st.push({k:'name'});continue}
      while(i<n&&!WS(cc(i))&&!DL(cc(i)))i++;
      const tok=src.slice(s,i);
      if(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)){st.push({k:'num',v:+tok});continue}
      if(tok==='true'||tok==='false'||tok==='null'){st.push({k:'kw'});continue}
      const v=nums();
      switch(tok){
        case 'q':gs.push(ctm.slice());break;
        case 'Q':if(gs.length)ctm=gs.pop();break;
        case 'cm':if(v.length>=6)ctm=peMul(v.slice(-6),ctm);break;
        case 'BT':setLine([1,0,0,1,0,0]);break;
        case 'TL':if(v.length)TL=v[v.length-1];break;
        case 'Td':case 'TD':if(v.length>=2){const [tx,ty]=v.slice(-2);if(tok==='TD')TL=-ty;setLine(peMul([1,0,0,1,tx,ty],tlm))}break;
        case 'Tm':if(v.length>=6)setLine(v.slice(-6));break;
        case 'T*':setLine(peMul([1,0,0,1,0,-TL],tlm));break;
        case 'Tj':show(st.filter(t=>t.k==='str').slice(-1));break;
        case 'TJ':show(st.filter(t=>t.k==='arr').slice(-1));break;
        case "'":case '"':setLine(peMul([1,0,0,1,0,-TL],tlm));show(st.filter(t=>t.k==='str').slice(-1));break;
        case 'ID':{i++;let k=i;for(;;){k=src.indexOf('EI',k);if(k<0){k=n;break}if(WS(cc(k-1))&&(k+2>=n||WS(cc(k+2))||DL(cc(k+2))))break;k+=2}i=Math.min(n,k+2);break}
      }
      st=[];arrs=[];
    }
    if(!cuts.length)return hits;
    cuts.sort((a,b)=>a[0]-b[0]);let out='',p=0;for(const [s,e,r] of cuts){if(s<p)continue;out+=src.slice(p,s)+r;p=e}out+=src.slice(p);
    const u8=new Uint8Array(out.length);for(let k=0;k<out.length;k++)u8[k]=out.charCodeAt(k)&255;
    node.set(PDFName.of('Contents'),cx.register(cx.flateStream(u8)));
  }catch(e){console.warn('text removal skipped',e);hits.clear()}
  return hits;
}

function peFontOf(page,item,style){
  let name='';try{const f=page.commonObjs.get(item.fontName);name=(f&&(f.name||f.loadedName))||''}catch(e){}
  const n=name.replace(/^[A-Z]{6}\+/,'');let fam='sans';
  if(/courier|mono|consol|menlo/i.test(n)||style.fontFamily==='monospace')fam='mono';
  else if(/(times|georgia|garamond|cambria|palatino|book ?antiqua|minion|baskerville|serif|roman)/i.test(n)&&!/sans/i.test(n))fam='serif';
  else if(!n&&style.fontFamily==='serif')fam='serif';
  const f=page.commonObjs.has&&page.commonObjs.has(item.fontName)?page.commonObjs.get(item.fontName):null;
  return {fam,b:/bold|black|heavy|semibold|demi/i.test(n)||!!(f&&(f.bold||f.black)),i:/italic|oblique/i.test(n)||!!(f&&f.italic),name:n};
}

function peSample(ctx,x0,y0,x1,y1){
  const W=ctx.canvas.width,H=ctx.canvas.height;x0=Math.max(0,Math.floor(x0));y0=Math.max(0,Math.floor(y0));x1=Math.min(W,Math.ceil(x1));y1=Math.min(H,Math.ceil(y1));
  if(x1-x0<2||y1-y0<2)return {bg:'#ffffff',fg:'#000000'};
  const ex=3,ax0=Math.max(0,x0-ex),ay0=Math.max(0,y0-ex),ax1=Math.min(W,x1+ex),ay1=Math.min(H,y1+ex);
  const D=ctx.getImageData(ax0,ay0,ax1-ax0,ay1-ay0).data,w=ax1-ax0,hh=ay1-ay0;
  const cnt={};let best=null,bc=0;
  for(let y=0;y<hh;y++)for(let x=0;x<w;x++){const inside=x+ax0>=x0&&x+ax0<x1&&y+ay0>=y0&&y+ay0<y1;if(inside)continue;const o=(y*w+x)*4;const k=(D[o]>>3)+','+(D[o+1]>>3)+','+(D[o+2]>>3);const v=(cnt[k]=(cnt[k]||0)+1);if(v>bc){bc=v;best=[D[o],D[o+1],D[o+2]]}}
  if(!best)best=[255,255,255];
  const px=[];for(let y=y0-ay0;y<y1-ay0;y++)for(let x=x0-ax0;x<x1-ax0;x++){const o=(y*w+x)*4;const dd=Math.abs(D[o]-best[0])+Math.abs(D[o+1]-best[1])+Math.abs(D[o+2]-best[2]);px.push([dd,D[o],D[o+1],D[o+2]])}
  px.sort((a,b)=>b[0]-a[0]);const top=px.slice(0,Math.max(1,Math.floor(px.length*.12)));
  let fg='#000000';if(top[0]&&top[0][0]>60){const r=top.reduce((s,p)=>[s[0]+p[1],s[1]+p[2],s[2]+p[3]],[0,0,0]);fg=peToHex(r[0]/top.length,r[1]/top.length,r[2]/top.length)}
  return {bg:peToHex(...best),fg};
}

function PE(r){
  if(!document.getElementById('pe-css'))document.head.append(h('style',{id:'pe-css',html:`
.pe-bar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;margin:10px 0;border-radius:14px;background:var(--bg2,#14101b);border:1px solid rgba(255,255,255,.08)}
.pe-bar .pe-t{border:1px solid rgba(255,255,255,.12);background:transparent;color:inherit;border-radius:10px;padding:7px 10px;font:600 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.pe-bar .pe-t.on{background:linear-gradient(90deg,#ff2e88,#b45cff);color:#fff;border-color:transparent}
.pe-bar .pe-sep{width:1px;height:26px;background:rgba(255,255,255,.12);margin:0 2px}
.pe-bar select,.pe-bar input[type=number]{background:transparent;color:inherit;border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:6px;font:13px Inter,system-ui}
.pe-bar input[type=number]{width:58px}.pe-bar input[type=color]{width:34px;height:32px;border:0;background:none;padding:0;cursor:pointer}
.pe-bar option{color:#111}
.pe-hint{font-size:13px;opacity:.75;margin:-2px 2px 10px}
.pe-pages{overflow:auto;max-height:80vh;padding:6px 0;border-radius:12px}
.pe-page{position:relative;margin:0 auto 16px;background:#fff;box-shadow:0 4px 24px rgba(0,0,0,.35)}
.pe-page canvas{display:block}
.pe-ov{position:absolute;inset:0;overflow:hidden}
.pe-blk{position:absolute;border-radius:2px;cursor:text}
.pe-m-edit .pe-blk:hover,.pe-m-text .pe-blk:hover{outline:1.5px dashed #ff2e88;background:rgba(255,46,136,.07)}
.pe-blk.ed,.pe-blk.del{outline:none}
.pe-blk.cur{outline:2px solid #ff2e88!important}
.pe-tx{position:absolute;white-space:pre;line-height:1;outline:none;min-width:6px;cursor:move}
.pe-tx[contenteditable=true]{cursor:text}
.pe-o{position:absolute}
.pe-o.sel,.pe-tx.sel{outline:2px solid #ff2e88;outline-offset:2px}
.pe-h{position:absolute;right:-7px;bottom:-7px;width:14px;height:14px;border-radius:50%;background:#ff2e88;border:2px solid #fff;cursor:nwse-resize}
.pe-drag{position:absolute;border:1.5px dashed #ff2e88;background:rgba(255,46,136,.08);pointer-events:none}
.pe-svg{position:absolute;inset:0;pointer-events:none}
@media(max-width:640px){.pe-bar{position:static;gap:5px;padding:6px}.pe-bar .pe-t{padding:6px 8px;font-size:12px}.pe-bar select{max-width:120px}.pe-bar input[type=number]{width:48px}.pe-pages{max-height:none}}`}));
  let file=null,bytes=null,doc=null,pages=[],objs=[],mode='edit',S=1,sel=null,hist=[],imgNext=null,oid=1;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const T=(label,m,title)=>h('button',{class:'pe-t','data-m':m,title,type:'button',onclick:()=>setMode(m)},label);
  const tools=[T('✎ Edit text','edit','Click any text to change or delete it'),T('T+ Add text','text','Click on the page to add new text'),T('▭ Whiteout','erase','Drag to cover anything'),T('▤ Highlight','hl','Drag over text to highlight'),T('□ Shape','rect','Drag to draw a box'),T('✍ Draw','draw','Freehand drawing'),T('🖼 Image','img','Add a picture or logo')];
  const famS=h('select',{title:'Font'},h('option',{value:'sans'},'Sans (Arial)'),h('option',{value:'serif'},'Serif (Times)'),h('option',{value:'mono'},'Mono (Courier)'));
  const sizeI=h('input',{type:'number',min:4,max:200,step:'0.5',value:12,title:'Font size'});
  const bB=h('button',{class:'pe-t',type:'button',title:'Bold',style:'font-weight:800'},'B'),bI=h('button',{class:'pe-t',type:'button',title:'Italic',style:'font-style:italic'},'I');
  const colI=h('input',{type:'color',value:'#111111',title:'Color'});
  const wI=h('input',{type:'number',min:1,max:30,value:2,title:'Line width'});
  const delB=h('button',{class:'pe-t',type:'button',title:'Delete selected (Del)'},'🗑 Delete');
  const undoB=h('button',{class:'pe-t',type:'button',title:'Undo (Ctrl+Z)'},'↶ Undo');
  const zo=h('button',{class:'pe-t',type:'button',title:'Zoom out'},'−'),zi=h('button',{class:'pe-t',type:'button',title:'Zoom in'},'+');
  const saveB=U.btn('Save PDF ✦',()=>save());saveB.style.marginLeft='auto';
  const imgIn=h('input',{type:'file',accept:'image/png,image/jpeg',hidden:true});
  const bar=h('div',{class:'pe-bar',style:'display:none'},...tools,h('span',{class:'pe-sep'}),famS,sizeI,bB,bI,colI,wI,h('span',{class:'pe-sep'}),delB,undoB,zo,zi,saveB,imgIn);
  const hint=h('div',{class:'pe-hint',style:'display:none'});
  const wrap=h('div',{class:'pe-pages pe-m-edit',style:'display:none'});
  const drop=U.drop(r,{accept:pdfAccept,hint:'Your PDF stays on your device',onFiles:fs=>open(fs[0])});
  r.append(bar,hint,wrap);
  const HINTS={edit:'Click any text in the PDF to change it. Font, size and color are matched. Clear the box or press Delete to remove it.',text:'Click anywhere on a page to add new text.',erase:'Drag over anything to cover it with the page background.',hl:'Drag over text to highlight it.',rect:'Drag to draw a box.',draw:'Hold and draw on the page.',img:'Choose a picture, then click on the page where you want it.'};
  function setMode(m){mode=m;tools.forEach(b=>b.classList.toggle('on',b.dataset.m===m));wrap.className='pe-pages pe-m-'+m;hint.textContent=HINTS[m];
    pages.forEach(p=>p.ov.style.touchAction=/erase|hl|rect|draw/.test(m)?'none':'pan-y');
    if(m==='img'){imgNext=null;imgIn.click()}if(m!=='edit')select(null)}
  imgIn.onchange=async()=>{const f=imgIn.files[0];imgIn.value='';if(!f)return;const ab=await f.arrayBuffer();const url=URL.createObjectURL(f);const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});imgNext={ab,mime:f.type,url,ratio:im.naturalHeight/im.naturalWidth};toast('Now click on the page to place it')};

  /* ---------- state ---------- */
  const snap=()=>JSON.stringify({o:objs.map(o=>({...o,ab:undefined,_el:undefined})),e:pages.map(p=>p.blocks.map(b=>b.ed||null))});
  const imgStore={};
  function push(){hist.push(snap());if(hist.length>80)hist.shift()}
  function undo(){if(!hist.length)return toast('Nothing to undo');const s=JSON.parse(hist.pop());objs=s.o.map(o=>o.t==='img'?{...o,ab:imgStore[o.id]}:o);pages.forEach((p,i)=>p.blocks.forEach((b,j)=>{b.ed=s.e[i][j]||null}));select(null);pages.forEach(paint)}
  undoB.onclick=undo;
  document.addEventListener('keydown',e=>{if(!doc||!document.body.contains(wrap))return;const ed=document.activeElement&&document.activeElement.isContentEditable;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!ed){e.preventDefault();undo()}
    else if((e.key==='Delete'||e.key==='Backspace')&&!ed&&sel&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault();delSel()}});

  /* ---------- open & render ---------- */
  async function open(f){file=f;bytes=await readAB(f);try{doc=await (await loadPdf()).getDocument({data:bytes.slice(0)}).promise}catch(e){return toast(e.name==='PasswordException'?'⚠️ This PDF has a password — unlock it first':'⚠️ Could not open this PDF')}
    objs=[];hist=[];sel=null;pages=[];wrap.innerHTML='';drop.style.display='none';bar.style.display='flex';hint.style.display='block';wrap.style.display='block';
    const first=await doc.getPage(1);const w0=first.getViewport({scale:1}).width;S=Math.max(.5,Math.min(1.6,((wrap.clientWidth||r.clientWidth||800)-24)/w0));
    for(let n=1;n<=doc.numPages;n++){const pg={n,blocks:[]};pages.push(pg);pg.el=h('div',{class:'pe-page'});wrap.append(pg.el);await render(pg,true)}
    setMode('edit');sClick()}
  async function render(pg,first){
    const page=pg.page||(pg.page=await doc.getPage(pg.n));pg.vp=page.getViewport({scale:S});
    const c=h('canvas');c.width=Math.ceil(pg.vp.width*dpr);c.height=Math.ceil(pg.vp.height*dpr);c.style.width=pg.vp.width+'px';c.style.height=pg.vp.height+'px';
    const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
    await page.render({canvasContext:x,viewport:page.getViewport({scale:S*dpr})}).promise;
    pg.ctx=x;pg.el.style.width=pg.vp.width+'px';pg.el.style.height=pg.vp.height+'px';pg.el.innerHTML='';pg.el.append(c);
    pg.ov=h('div',{class:'pe-ov'});pg.svg=document.createElementNS('http://www.w3.org/2000/svg','svg');pg.svg.setAttribute('class','pe-svg');pg.el.append(pg.svg,pg.ov);
    pg.ov.style.touchAction=/erase|hl|rect|draw/.test(mode)?'none':'pan-y';
    pg.ov.addEventListener('pointerdown',e=>down(pg,e));
    if(first)await blocksOf(pg);
    paint(pg)}
  async function blocksOf(pg){
    const tc=await pg.page.getTextContent();const its=[];
    for(const it of tc.items){if(!it.str||!it.transform)continue;const t=it.transform;if(Math.abs(t[1])>.01*Math.abs(t[0])||Math.abs(t[2])>.01*Math.abs(t[3])||t[0]<=0)continue;
      const size=Math.hypot(t[2],t[3]);if(size<1)continue;const st=tc.styles[it.fontName]||{};its.push({it,x:t[4],y:t[5],w:it.width,size,st})}
    its.sort((a,b)=>b.y-a.y||a.x-b.x);const bl=[];
    for(const a of its){if(!a.it.str.trim()&&!bl.length)continue;
      const near=b=>Math.abs(b.y-a.y)<b.size*.3&&a.x-b.x1<b.size*.8&&a.x-b.x1>-b.size*.6;let B=a.it.str.trim()?bl.find(b=>near(b)&&Math.abs(b.size-a.size)<b.size*.2&&b.items[0].it.fontName===a.it.fontName):bl.find(near);
      if(!a.it.str.trim()){if(B)B.x1=Math.max(B.x1,a.x+a.w),B.str+=a.it.str;continue}
      if(B){const gap=a.x-B.x1;if(gap>a.size*.18&&!/\s$/.test(B.str)&&!/^\s/.test(a.it.str))B.str+=' ';B.str+=a.it.str;B.x1=Math.max(B.x1,a.x+a.w);B.items.push(a)}
      else bl.push({x:a.x,y:a.y,x1:a.x+a.w,size:a.size,str:a.it.str,items:[a],asc:a.st.ascent||.8,desc:a.st.descent||-.22})}
    pg.blocks=bl.filter(b=>b.str.trim()).map((b,k)=>{b.id=k;b.str=b.str.replace(/\s+$/,'');const a=b.items[0];b.font=peFontOf(pg.page,a.it,a.st);
      b.asc=Math.min(1.05,Math.max(.6,b.asc));b.desc=Math.max(-.4,Math.min(-.12,b.desc));
      const [vx0,vy0]=pg.vp.convertToViewportPoint(b.x,b.y+b.size*b.asc),[vx1,vy1]=pg.vp.convertToViewportPoint(b.x1,b.y+b.size*b.desc);
      const s=peSample(pg.ctx,Math.min(vx0,vx1)*dpr,Math.min(vy0,vy1)*dpr,Math.max(vx0,vx1)*dpr,Math.max(vy0,vy1)*dpr);b.bg=s.bg;b.fg=s.fg;b.ed=null;return b})}

  /* ---------- geometry ---------- */
  const V=(pg,x,y)=>pg.vp.convertToViewportPoint(x,y);
  const Pt=(pg,e)=>{const b=pg.ov.getBoundingClientRect();return pg.vp.convertToPdfPoint(e.clientX-b.left,e.clientY-b.top)};
  const vbox=(pg,x0,y0,x1,y1)=>{const [a,b]=V(pg,x0,y0),[c,d]=V(pg,x1,y1);return {l:Math.min(a,c),t:Math.min(b,d),w:Math.abs(c-a),h:Math.abs(d-b)}};
  const blkRect=b=>({x0:b.x-.6,y0:b.y+b.size*b.desc-.6,x1:b.x1+.6,y1:b.y+b.size*b.asc+.6});
  const fontCss=(o,pg)=>`font-family:${PE_FAM[o.fam]};font-size:${o.size*S}px;font-weight:${o.b?700:400};font-style:${o.i?'italic':'normal'};color:${o.color}`;

  /* ---------- paint ---------- */
  function paint(pg){
    const ov=pg.ov;ov.innerHTML='';pg.svg.innerHTML='';pg.svg.setAttribute('viewBox',`0 0 ${pg.vp.width} ${pg.vp.height}`);
    for(const o of objs.filter(o=>o.p===pg.n&&/white|hl|rect|img/.test(o.t))){const v=vbox(pg,o.x0,o.y0,o.x1,o.y1);
      const el=h('div',{class:'pe-o'+(sel&&sel.o===o?' sel':''),style:`left:${v.l}px;top:${v.t}px;width:${v.w}px;height:${v.h}px;`+(o.t==='white'?`background:${o.color}`:o.t==='hl'?`background:${o.color};opacity:.4;mix-blend-mode:multiply`:o.t==='rect'?`border:${Math.max(1,o.lw*S)}px solid ${o.color}`:`background:url(${o.url}) center/100% 100% no-repeat`)});
      el.addEventListener('pointerdown',e=>objDown(pg,o,el,e));if(sel&&sel.o===o&&/img|white|hl|rect/.test(o.t)){const hd=h('div',{class:'pe-h'});hd.addEventListener('pointerdown',e=>resizeDown(pg,o,e));el.append(hd)}ov.append(el)}
    for(const b of pg.blocks){const R=blkRect(b);const v=vbox(pg,R.x0,R.y0,R.x1,R.y1);const cur=sel&&sel.b===b;
      const el=h('div',{'data-t':b.str,class:'pe-blk'+(b.ed?(b.ed.del?' del':' ed'):'')+(cur?' cur':''),style:`left:${v.l}px;top:${v.t}px;width:${v.w}px;height:${v.h}px;`+(b.ed?`background:${b.bg}`:'')});
      el.addEventListener('pointerdown',e=>{if(mode!=='edit'&&mode!=='text')return;e.stopPropagation();e.preventDefault();editBlock(pg,b)});ov.append(el);
      if(b.ed&&!b.ed.del){ov.append(txEl(pg,{...b.ed,x:b.x,y:b.y},null,b))}}
    for(const o of objs.filter(o=>o.p===pg.n&&o.t==='text'))ov.append(txEl(pg,o,o,null));
    for(const o of objs.filter(o=>o.p===pg.n&&o.t==='draw')){const p=document.createElementNS('http://www.w3.org/2000/svg','polyline');p.setAttribute('points',o.pts.map(q=>V(pg,q[0],q[1]).join(',')).join(' '));p.setAttribute('fill','none');p.setAttribute('stroke',o.color);p.setAttribute('stroke-width',o.lw*S);p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');
      if(sel&&sel.o===o)p.setAttribute('stroke-dasharray','6 4');pg.svg.append(p)}
  }
  function txEl(pg,o,obj,blk){const [x,y]=V(pg,o.x,o.y);const fs=o.size*S;
    const el=h('div',{class:'pe-tx'+((sel&&((obj&&sel.o===obj)||(blk&&sel.b===blk)))?' sel':''),style:`left:${x}px;top:${y-fs*(o.fam==='serif'?.86:.82)}px;${fontCss(o,pg)}`},o.text);
    if(blk){el.style.cursor='text';el.addEventListener('pointerdown',e=>{e.stopPropagation();e.preventDefault();editBlock(pg,blk)})}
    else el.addEventListener('pointerdown',e=>objDown(pg,obj,el,e));
    return el}

  /* ---------- selection & props ---------- */
  function select(s){sel=s;const t=s&&(s.b?s.b.ed:s.o);
    if(t&&(s.b||t.t==='text')){famS.value=t.fam;sizeI.value=+(+t.size).toFixed(1);bB.classList.toggle('on',!!t.b);bI.classList.toggle('on',!!t.i);colI.value=t.color}
    else if(t&&t.color){colI.value=t.color;if(t.lw)wI.value=t.lw}}
  let pcBusy=false;function propsChanged(){if(!sel||pcBusy)return;const t=sel.b?sel.b.ed:sel.o;if(!t||t.del)return;pcBusy=true;try{pc2(t)}finally{pcBusy=false}}
  function pc2(t){const nv=JSON.stringify([famS.value,+sizeI.value,bB.classList.contains('on'),bI.classList.contains('on'),colI.value,+wI.value]);if(t._pv===nv)return;push();
    if(sel.b||t.t==='text'){t.fam=famS.value;t.size=Math.max(4,+sizeI.value||12);t.b=bB.classList.contains('on');t.i=bI.classList.contains('on')}
    t.color=colI.value;if(t.t==='draw'||t.t==='rect')t.lw=Math.max(1,+wI.value||2);t._pv=nv;const pg=pages[(sel.b?sel.pg.n:t.p)-1];paint(pg);reopen()}
  function reopen(){if(sel&&sel.b&&sel.b.ed&&!sel.b.ed.del)editBlock(sel.pg,sel.b,true);else if(sel&&sel.o&&sel.o.t==='text')focusText(pages[sel.o.p-1],sel.o)}
  [famS,sizeI,colI,wI].forEach(el=>el.addEventListener('change',propsChanged));
  bB.onclick=()=>{bB.classList.toggle('on');propsChanged()};bI.onclick=()=>{bI.classList.toggle('on');propsChanged()};
  delB.onclick=()=>delSel();
  function delSel(){if(!sel)return toast('Select something first');push();
    if(sel.b){sel.b.ed={...(sel.b.ed||{}),del:true};const pg=sel.pg;select(null);paint(pg)}else{const p=sel.o.p;objs=objs.filter(o=>o!==sel.o);select(null);paint(pages[p-1])}sClick()}

  /* edit an existing text line */
  function editBlock(pg,b,keep){
    if(!keep&&!(sel&&sel.b===b))push();
    if(!b.ed||b.ed.del)b.ed={text:b.str,fam:b.font.fam,b:b.font.b,i:b.font.i,size:+b.size.toFixed(1),color:b.fg};
    select({b,pg});paint(pg);
    const el=[...pg.ov.querySelectorAll('.pe-tx.sel')].pop();if(!el)return;
    b._el=el;el.contentEditable='true';el.style.minWidth=Math.max(20,(b.x1-b.x)*S)+'px';el.style.background=b.bg;el.focus();
    const rg=document.createRange();rg.selectNodeContents(el);rg.collapse(false);const ss=getSelection();ss.removeAllRanges();ss.addRange(rg);
    el.addEventListener('input',()=>{b.ed.text=el.innerText.replace(/\n+$/,'')});
    el.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();el.blur()}if(e.key==='Escape')el.blur()});
    el.addEventListener('blur',()=>{setTimeout(()=>{if(b._el===el&&sel&&sel.b===b&&document.activeElement!==el&&!bar.contains(document.activeElement)){
      if(!b.ed.text.trim())b.ed={...b.ed,del:true};
      else if(b.ed.text===b.str&&b.ed.fam===b.font.fam&&b.ed.b===b.font.b&&b.ed.i===b.font.i&&Math.abs(b.ed.size-b.size)<.05&&b.ed.color===b.fg)b.ed=null;
      select(null);paint(pg)}},150)});
  }
  function focusText(pg,o){const el=[...pg.ov.querySelectorAll('.pe-tx.sel')].pop();if(!el)return;o._el=el;el.contentEditable='true';el.focus();
    const rg=document.createRange();rg.selectNodeContents(el);const ss=getSelection();ss.removeAllRanges();ss.addRange(rg);
    el.addEventListener('input',()=>{o.text=el.innerText.replace(/\n+$/,'')});
    el.addEventListener('keydown',e=>{if(e.key==='Escape')el.blur()});
    el.addEventListener('blur',()=>setTimeout(()=>{if(o._el===el&&document.activeElement!==el&&!bar.contains(document.activeElement)){if(!o.text.trim()){objs=objs.filter(x=>x!==o);if(sel&&sel.o===o)select(null)}el.contentEditable='false';paint(pg)}},150))}

  /* ---------- pointer handling ---------- */
  function down(pg,e){if(e.button>0)return;const [x,y]=Pt(pg,e);
    if(mode==='edit'){if(sel){select(null);pages.forEach(paint)}return}
    if(mode==='text'){e.preventDefault();push();const o={id:oid++,t:'text',p:pg.n,x,y:y-(+sizeI.value||14)*.35,text:'Type here',fam:famS.value,size:+sizeI.value||14,b:bB.classList.contains('on'),i:bI.classList.contains('on'),color:colI.value};objs.push(o);select({o});paint(pg);focusText(pg,o);sClick();return}
    if(mode==='img'){if(!imgNext){imgIn.click();return}push();const w=Math.min(200,pg.vp.width/S*.4),hh=w*imgNext.ratio;const o={id:oid++,t:'img',p:pg.n,x0:x-w/2,y0:y-hh/2,x1:x+w/2,y1:y+hh/2,url:imgNext.url,mime:imgNext.mime,ab:imgNext.ab};imgStore[o.id]=o.ab;objs.push(o);imgNext=null;setMode('edit');select({o});paint(pg);sClick();return}
    e.preventDefault();pg.ov.setPointerCapture(e.pointerId);
    if(mode==='draw'){const o={id:oid++,t:'draw',p:pg.n,pts:[[x,y]],color:colI.value,lw:+wI.value||2};const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('fill','none');line.setAttribute('stroke',o.color);line.setAttribute('stroke-width',o.lw*S);line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-linejoin','round');pg.svg.append(line);
      const mv=ev=>{o.pts.push(Pt(pg,ev));line.setAttribute('points',o.pts.map(q=>V(pg,q[0],q[1]).join(',')).join(' '))};
      const up=()=>{pg.ov.removeEventListener('pointermove',mv);pg.ov.removeEventListener('pointerup',up);if(o.pts.length>1){push();objs.push(o)}paint(pg)};
      pg.ov.addEventListener('pointermove',mv);pg.ov.addEventListener('pointerup',up);return}
    const box=h('div',{class:'pe-drag'});pg.ov.append(box);let q=[x,y];
    const mv=ev=>{q=Pt(pg,ev);const v=vbox(pg,x,y,q[0],q[1]);Object.assign(box.style,{left:v.l+'px',top:v.t+'px',width:v.w+'px',height:v.h+'px'})};
    const up=()=>{pg.ov.removeEventListener('pointermove',mv);pg.ov.removeEventListener('pointerup',up);box.remove();
      if(Math.abs(q[0]-x)*S<4||Math.abs(q[1]-y)*S<4)return;push();
      const o={id:oid++,t:mode==='erase'?'white':mode,p:pg.n,x0:Math.min(x,q[0]),y0:Math.min(y,q[1]),x1:Math.max(x,q[0]),y1:Math.max(y,q[1]),lw:+wI.value||2};
      if(o.t==='white'){const v=vbox(pg,o.x0,o.y0,o.x1,o.y1);o.color=peSample(pg.ctx,v.l*dpr,v.t*dpr,(v.l+v.w)*dpr,(v.t+v.h)*dpr).bg}else o.color=o.t==='hl'?'#ffe14d':colI.value;
      objs.push(o);paint(pg);sClick()};
    pg.ov.addEventListener('pointermove',mv);pg.ov.addEventListener('pointerup',up)}
  function objDown(pg,o,el,e){if(mode!=='edit'&&mode!=='text')return;e.stopPropagation();if(el.isContentEditable)return;e.preventDefault();
    const was=sel&&sel.o===o;const st=Pt(pg,e);let moved=false;const orig=JSON.stringify(o);
    if(!was){select({o});paint(pg);el=[...pg.ov.children].find(c=>c.classList.contains('sel'))||el}
    const mv=ev=>{const q=Pt(pg,ev);const dx=q[0]-st[0],dy=q[1]-st[1];if(!moved&&Math.hypot(dx,dy)*S<3)return;if(!moved){moved=true;hist.push(orig)}
      const O=JSON.parse(orig);if(o.t==='text'){o.x=O.x+dx;o.y=O.y+dy}else{o.x0=O.x0+dx;o.x1=O.x1+dx;o.y0=O.y0+dy;o.y1=O.y1+dy}paint(pg)};
    const up=()=>{document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);if(moved){if(hist.length&&hist[hist.length-1]===orig){hist.pop();push();}}
      if(!moved&&o.t==='text'){paint(pg);focusText(pg,o)}};
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up)}
  function resizeDown(pg,o,e){e.stopPropagation();e.preventDefault();push();const r0=o.t==='img'?(o.y1-o.y0)/(o.x1-o.x0):null;
    const mv=ev=>{const [x,y]=Pt(pg,ev);o.x1=Math.max(o.x0+5,x);if(r0){o.y0=o.y1-(o.x1-o.x0)*r0}else o.y0=Math.min(o.y1-5,y);paint(pg)};
    const up=()=>{document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up)};
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up)}
  zo.onclick=()=>zoom(1/1.2);zi.onclick=()=>zoom(1.2);
  async function zoom(k){if(!doc)return;S=Math.max(.4,Math.min(3,S*k));select(null);for(const pg of pages)await render(pg,false)}

  /* ---------- save ---------- */
  async function save(){if(!doc)return toast('Upload a PDF first');if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
    saveB.disabled=true;const old=saveB.textContent;saveB.textContent='Saving…';
    try{const L=await pdfLib();const {PDFDocument,StandardFonts,rgb,degrees}=L;const d=await PDFDocument.load(bytes,{ignoreEncryption:true});const P=d.getPages();const fonts={};let bad=false;
      const font=async(fam,b,i)=>{const k=PE_STD[fam][(b?1:0)+(i?2:0)];return fonts[k]||(fonts[k]=await d.embedFont(StandardFonts[k]))};
      const clean=(f,t)=>[...t].map(ch=>{try{f.encodeText(ch);return ch}catch(e){bad=true;return ''}}).join('');
      const col=hx=>{const c=peHex(hx||'#000000');return rgb(c[0],c[1],c[2])};
      for(const pg of pages){const page=P[pg.n-1];if(!page)continue;const rot=(page.getRotation().angle||0)%360;
        const eds=pg.blocks.filter(b=>b.ed);
        if(eds.length){const hits=peRemoveText(L,d,page,eds.map(b=>({x0:b.x,x1:b.x1,y0:b.y-b.size*.45,y1:b.y+b.size*.45})));
          eds.forEach((b,k)=>{if(!hits.has(k)){const R=blkRect(b);page.drawRectangle({x:R.x0,y:R.y0,width:R.x1-R.x0,height:R.y1-R.y0,color:col(b.bg)})}})}
        for(const o of objs.filter(o=>o.p===pg.n&&o.t!=='text')){
          if(o.t==='white'||o.t==='hl')page.drawRectangle({x:o.x0,y:o.y0,width:o.x1-o.x0,height:o.y1-o.y0,color:col(o.color),opacity:o.t==='hl'?.4:1});
          else if(o.t==='rect')page.drawRectangle({x:o.x0,y:o.y0,width:o.x1-o.x0,height:o.y1-o.y0,borderColor:col(o.color),borderWidth:o.lw});
          else if(o.t==='draw'){for(let k=1;k<o.pts.length;k++)page.drawLine({start:{x:o.pts[k-1][0],y:o.pts[k-1][1]},end:{x:o.pts[k][0],y:o.pts[k][1]},thickness:o.lw,color:col(o.color),lineCap:1})}
          else if(o.t==='img'){const im=o.mime==='image/png'?await d.embedPng(o.ab):await d.embedJpg(o.ab);page.drawImage(im,{x:o.x0,y:o.y0,width:o.x1-o.x0,height:o.y1-o.y0})}}
        const texts=[...eds.filter(b=>!b.ed.del).map(b=>({...b.ed,x:b.x,y:b.y})),...objs.filter(o=>o.p===pg.n&&o.t==='text')];
        for(const t of texts){const f=await font(t.fam,t.b,t.i);const s=clean(f,t.text||'');if(!s.trim())continue;
          s.split('\n').forEach((ln,k)=>page.drawText(ln,{x:t.x,y:t.y-k*t.size*1.2,size:t.size,font:f,color:col(t.color),rotate:rot?degrees(rot):undefined}))}}
      saveFile(base(file.name)+'-edited.pdf',new Blob([await d.save()],{type:'application/pdf'}));sDone();
      if(bad)toast('Some characters (like Urdu) are not supported in edited text yet and were skipped')}
    catch(e){console.error(e);toast('⚠️ Could not save: '+(e.message||e))}
    saveB.disabled=false;saveB.textContent=old}
}
T({name:'PDF Editor',id:'pdf-editor',kw:'edit pdf text change text remove text delete text add text whiteout draw shapes image fill',desc:'Edit existing text in the same font, remove text, add text, images, shapes and drawings',run(r){PE(r)}});

T({name:'Unlock PDF',id:'unlock-pdf',kw:'remove password decrypt',desc:'Remove the password from a PDF you own',note:'🔒 Processed on your device. Only unlock PDFs you own or have permission to open. Pages are rebuilt as images.',run(r){const pw=U.inp({type:'password',placeholder:'PDF password'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Password',pw)),btn:'Unlock ✦',go:async(fs,{out,prog})=>{let doc;try{doc=await pdfDoc(fs[0],pw.value)}catch(e){throw new Error(e.name==='PasswordException'?'Wrong password':'Could not open this PDF')}const cs=[];for(let i=1;i<=doc.numPages;i++){cs.push(await renderPage(doc,i,2));prog(i/doc.numPages*.9)}out.add(base(fs[0].name)+'-unlocked.pdf',await canvasesToPdf(cs))}})}});

T({name:'Protect PDF',id:'protect-pdf',kw:'password encrypt lock secure',desc:'Lock a PDF with a password',run(r){const pw=U.inp({type:'password',placeholder:'Choose a password'});const pw2=U.inp({type:'password',placeholder:'Repeat password'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Password',pw),U.field('Confirm',pw2)),btn:'Protect ✦',go:async(fs,{out,prog})=>{if(pw.value.length<4)throw new Error('Use at least 4 characters');if(pw.value!==pw2.value)throw new Error('Passwords do not match');const doc=await pdfDoc(fs[0]);const cs=[];for(let i=1;i<=doc.numPages;i++){cs.push(await renderPage(doc,i,2));prog(i/doc.numPages*.9)}
    out.add(base(fs[0].name)+'-protected.pdf',await canvasesToPdf(cs,{encryption:{userPassword:pw.value,ownerPassword:pw.value+'#tv',userPermissions:['print']}}))}})}});

function imagesToPdfRun(r,accept){const mode=U.sel([['fit','Fit page to image'],['a4','A4 page'],['letter','US Letter']]);const mg=U.sel([['0','No margin'],['20','Small margin'],['40','Big margin']],{value:'20'});
  fileTool(r,{accept,multi:true,hint:'Add images — each becomes a page, in this order',opts:()=>U.row(U.field('Page size',mode),U.field('Margin',mg)),btn:'Create PDF ✦',go:async(fs,{out,prog})=>{await loadScript(CDN.jspdf);const {jsPDF}=window.jspdf;let doc=null;
    for(let i=0;i<fs.length;i++){const im=await imgFromFile(fs[i]);const c=drawTo(im,2400,'#fff');const data=c.toDataURL('image/jpeg',.92);const w=c.width,hh=c.height,o=w>hh?'l':'p',m=+mg.value;
      if(mode.value==='fit'){const f=[w*.75+2*m,hh*.75+2*m];if(!doc)doc=new jsPDF({orientation:o,unit:'pt',format:f});else doc.addPage(f,o);doc.addImage(data,'JPEG',m,m,w*.75,hh*.75)}
      else{const base2=mode.value==='a4'?[595.28,841.89]:[612,792];const PW=o==='l'?base2[1]:base2[0],PH=o==='l'?base2[0]:base2[1];if(!doc)doc=new jsPDF({orientation:o,unit:'pt',format:mode.value});else doc.addPage(mode.value,o);const s=Math.min((PW-2*m)/w,(PH-2*m)/hh);doc.addImage(data,'JPEG',(PW-w*s)/2,(PH-hh*s)/2,w*s,hh*s)}prog((i+1)/fs.length)}
    out.add((fs.length>1?'images':base(fs[0].name))+'.pdf',doc.output('blob'))}})}
T({name:'Images to PDF Converter',id:'images-to-pdf',pop:5,kw:'jpg to pdf photo combine',desc:'Combine JPG, PNG or WebP images into one PDF',run(r){imagesToPdfRun(r,'image/*,.heic,.heif')}});
T({name:'PNG to PDF',id:'png-to-pdf',desc:'Convert PNG images into a PDF document',run(r){imagesToPdfRun(r,'image/png')}});
T({name:'HEIC to PDF',id:'heic-to-pdf',kw:'iphone photo',desc:'Turn iPhone HEIC photos into a PDF',run(r){imagesToPdfRun(r,'.heic,.heif,image/heic,image/heif')}});

function mdFromRows(pages){let md='';pages.forEach((rows,pi)=>{const hs=rows.map(x=>x.h).sort((a,b)=>a-b);const med=hs[Math.floor(hs.length/2)]||10;rows.forEach(rw=>{const t=rowText(rw);if(!t)return;const k=rw.h/med;md+=(k>1.6?'# ':k>1.3?'## ':k>1.12?'### ':'')+(/^[•●▪-]\s*/.test(t)?'- '+t.replace(/^[•●▪-]\s*/,''):t)+'\n\n'});if(pi<pages.length-1)md+='---\n\n'});return md}
T({name:'PDF to Markdown',id:'pdf-to-markdown',kw:'md chatgpt ai',desc:'Extract PDF content as clean Markdown for AI tools',run(r){const ta=U.ta({readonly:true,placeholder:'Markdown appears here'});let nm='document';fileTool(r,{accept:pdfAccept,go:async(fs,{out,prog})=>{nm=base(fs[0].name);const md=mdFromRows(await pdfRows(fs[0],prog));ta.value=md;out.add(nm+'.md',textBlob(md,'text/markdown'))}});r.append(h('div',{class:'urow'},U.field('Preview',ta,'full')),U.row(U.copy(()=>ta.value)))}});
T({name:'PDF to TXT Converter',id:'pdf-to-txt',kw:'text extract',desc:'Pull all text out of a PDF into a .txt file',run(r){const ta=U.ta({readonly:true});fileTool(r,{accept:pdfAccept,go:async(fs,{out,prog})=>{const pages=await pdfRows(fs[0],prog);const t=pages.map(rows=>rows.map(rowText).join('\n')).join('\n\n');if(!t.trim())throw new Error('No text found — the PDF may be scanned');ta.value=t;out.add(base(fs[0].name)+'.txt',textBlob(t))}});r.append(h('div',{class:'urow'},U.field('Text',ta,'full')),U.row(U.copy(()=>ta.value)))}});

T({name:'Highlight PDF',id:'highlight-pdf',kw:'marker search words',desc:'Highlight every occurrence of words in a PDF',run(r){const words=U.inp({placeholder:'e.g. revenue, deadline'});const col=U.sel([['1,0.92,0.2','Yellow'],['0.5,1,0.5','Green'],['1,0.6,0.8','Pink'],['0.5,0.8,1','Blue']]);
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Words to highlight (comma separated)',words),U.field('Color',col)),btn:'Highlight ✦',go:async(fs,{out,prog})=>{const ws=words.value.split(',').map(w=>w.trim().toLowerCase()).filter(Boolean);if(!ws.length)throw new Error('Enter at least one word');
    const ab=await readAB(fs[0]);const lib=await loadPdf();const pdoc=await lib.getDocument({data:ab.slice(0)}).promise;const {PDFDocument,rgb}=await pdfLib();const d=await PDFDocument.load(ab,{ignoreEncryption:true});const pages=d.getPages();const [cr,cg,cb]=col.value.split(',').map(Number);let n=0;
    for(let p=1;p<=pdoc.numPages;p++){const tc=await (await pdoc.getPage(p)).getTextContent();tc.items.forEach(it=>{const s=it.str.toLowerCase();if(!s)return;const hh=Math.abs(it.transform[3])||10;ws.forEach(w=>{let i=s.indexOf(w);while(i>-1){const cw=it.width/s.length;pages[p-1].drawRectangle({x:it.transform[4]+cw*i,y:it.transform[5]-hh*.2,width:cw*w.length,height:hh*1.1,color:rgb(cr,cg,cb),opacity:.4});n++;i=s.indexOf(w,i+w.length)}})});prog(p/pdoc.numPages)}
    if(!n)throw new Error('None of those words were found');out.add(base(fs[0].name)+'-highlighted.pdf',pdfBlob(await d.save()),`${base(fs[0].name)}-highlighted.pdf · ${n} highlights`)}})}});

async function docxToPdf(f){await loadScript(CDN.mammoth);const r=await mammoth.convertToHtml({arrayBuffer:await readAB(f)},{convertImage:mammoth.images.imgElement(img=>img.read('base64').then(b=>({src:`data:${img.contentType};base64,${b}`})))});return htmlToPdf(r.value)}
T({name:'Word to PDF Converter',id:'word-to-pdf',pop:6,kw:'docx doc',desc:'Convert Word documents to PDF, keeping the layout',run(r){fileTool(r,{accept:'.docx',go:async(fs,{out,prog})=>{prog(.3);out.add(base(fs[0].name)+'.pdf',await docxToPdf(fs[0]))}})}});
T({name:'DOCX to PDF',id:'docx-to-pdf',desc:'Turn .docx files into shareable PDFs',run(r){fileTool(r,{accept:'.docx',go:async(fs,{out,prog})=>{prog(.3);out.add(base(fs[0].name)+'.pdf',await docxToPdf(fs[0]))}})}});

T({name:'Sign PDF',id:'sign-pdf',kw:'signature e-sign',desc:'Draw or type your signature and place it on a PDF',run(r){const pad=canvasOf(600,200);pad.style.cssText='width:100%;max-width:600px;background:#fff;border-radius:14px;touch-action:none;cursor:crosshair';const x=pad.getContext('2d');x.lineWidth=3;x.lineCap='round';x.strokeStyle='#14104a';let dn=false;
  const pt=e=>{const b=pad.getBoundingClientRect();return[(e.clientX-b.left)*pad.width/b.width,(e.clientY-b.top)*pad.height/b.height]};pad.onpointerdown=e=>{dn=true;x.beginPath();x.moveTo(...pt(e))};pad.onpointermove=e=>{if(dn){x.lineTo(...pt(e));x.stroke()}};addEventListener('pointerup',()=>dn=false);
  const typed=U.inp({placeholder:'…or type your name'});typed.oninput=()=>{x.clearRect(0,0,600,200);x.font='italic 64px "Brush Script MT","Segoe Script",cursive';x.fillStyle='#14104a';x.textAlign='center';x.fillText(typed.value,300,125)};
  const page=U.inp({value:'last',placeholder:'last or a number'});const pos=U.sel([['br','Bottom right'],['bl','Bottom left'],['bc','Bottom center']]);const w=h('input',{class:'uin',type:'range',min:10,max:50,value:25});
  r.append(h('p',{class:'note',style:'margin-bottom:8px'},'1. Draw your signature'),pad,U.row(U.field('Or type it',typed),U.btn('Clear',()=>x.clearRect(0,0,600,200),'btn btn-g')),h('p',{class:'note'},'2. Upload the PDF'));
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Page',page),U.field('Position',pos),U.field('Size',w)),btn:'Sign PDF ✦',go:async(fs,{out})=>{const {PDFDocument}=await pdfLib();const d=await PDFDocument.load(await readAB(fs[0]),{ignoreEncryption:true});const png=await d.embedPng(await (await canvasBlob(pad,'image/png')).arrayBuffer());const pages=d.getPages();
    let idx=page.value.trim()==='last'?pages.length-1:(parseInt(page.value)||1)-1;idx=Math.max(0,Math.min(pages.length-1,idx));const p=pages[idx];const {width:W}=p.getSize();const sw=W*w.value/100,sh=sw/3,m=36;const X={br:W-sw-m,bl:m,bc:(W-sw)/2}[pos.value];p.drawImage(png,{x:X,y:m,width:sw,height:sh});out.add(base(fs[0].name)+'-signed.pdf',pdfBlob(await d.save()))}})}});

T({name:'Markdown to PDF',id:'markdown-to-pdf',kw:'md readme',desc:'Write or upload Markdown and export a styled PDF',run(r){const ta=U.ta({placeholder:'# Title\n\nWrite **markdown** here…',style:'min-height:240px'});const file=h('input',{class:'uin',type:'file',accept:'.md,.markdown,.txt',onchange:async e=>{const f=e.target.files[0];if(f)ta.value=await f.text()}});const out=U.out(h('div'));
  r.append(U.row(U.field('Upload .md (optional)',file)),h('div',{class:'urow'},U.field('Markdown',ta,'full')),U.btn('Export PDF ✦',async()=>{if(!ta.value.trim())return toast('Write some markdown first');await loadScript(CDN.marked);const blob=await htmlToPdf(marked.parse(ta.value));saveFile('document.pdf',blob);sDone()}))}});

T({name:'PDF Image Extractor',id:'pdf-image-extractor',kw:'extract pictures photos',desc:'Save every image embedded inside a PDF',run(r){fileTool(r,{accept:pdfAccept,btn:'Extract images ✦',go:async(fs,{out,prog})=>{const lib=await loadPdf();const doc=await pdfDoc(fs[0]);const OPS=lib.OPS;const imgs=[];
  for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p);const ops=await pg.getOperatorList();for(let i=0;i<ops.fnArray.length;i++){const fn=ops.fnArray[i];if(fn!==OPS.paintImageXObject&&fn!==OPS.paintJpegXObject)continue;const name=ops.argsArray[i][0];
    const im=await new Promise(res=>{const src=name.startsWith('g_')?pg.commonObjs:pg.objs;try{src.get(name,res)}catch(e){res(null)}});if(!im)continue;let c;
    if(im.bitmap){c=canvasOf(im.bitmap.width,im.bitmap.height);c.getContext('2d').drawImage(im.bitmap,0,0)}else if(im.data){c=canvasOf(im.width,im.height);const id=c.getContext('2d').createImageData(im.width,im.height);const n=im.width*im.height,src=im.data;if(src.length===n*4)id.data.set(src);else if(src.length===n*3){for(let k=0,j=0;k<n;k++){id.data[j++]=src[k*3];id.data[j++]=src[k*3+1];id.data[j++]=src[k*3+2];id.data[j++]=255}}else{for(let k=0,j=0;k<n;k++){const v=src[k]||0;id.data[j++]=v;id.data[j++]=v;id.data[j++]=v;id.data[j++]=255}}c.getContext('2d').putImageData(id,0,0)}
    if(c&&c.width>16&&c.height>16)imgs.push({n:`${base(fs[0].name)}-p${p}-img${imgs.length+1}.png`,b:await canvasBlob(c,'image/png')})}prog(p/doc.numPages*.9)}
  if(!imgs.length)throw new Error('No embedded images found');if(imgs.length>1){await loadScript(CDN.jszip);const z=new JSZip();imgs.forEach(i=>z.file(i.n,i.b));out.add(base(fs[0].name)+'-images.zip',await z.generateAsync({type:'blob'}),`All ${imgs.length} images (.zip)`)}imgs.slice(0,20).forEach(i=>out.add(i.n,i.b))}})}});

T({name:'Rotate PDF',id:'rotate-pdf',kw:'turn orientation',desc:'Rotate all or selected pages of a PDF',run(r){const ang=U.sel([['90','90° clockwise'],['180','180°'],['270','90° counter-clockwise']]);const pages=U.inp({placeholder:'all, or e.g. 1-3, 5',value:'all'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Rotation',ang),U.field('Pages',pages)),btn:'Rotate ✦',go:async(fs,{out})=>{const {PDFDocument,degrees}=await pdfLib();const d=await PDFDocument.load(await readAB(fs[0]),{ignoreEncryption:true});const ps=d.getPages();const sel=pages.value.trim()==='all'?ps.map((_,i)=>i+1):parseRanges(pages.value,ps.length);sel.forEach(n=>{const p=ps[n-1];p.setRotation(degrees((p.getRotation().angle+ +ang.value)%360))});out.add(base(fs[0].name)+'-rotated.pdf',pdfBlob(await d.save()))}})}});

T({name:'Delete PDF Pages',id:'delete-pdf-pages',kw:'remove pages',desc:'Remove unwanted pages from a PDF',run(r){const pages=U.inp({placeholder:'e.g. 2, 4-6'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Pages to delete',pages)),btn:'Delete pages ✦',go:async(fs,{out})=>{const {PDFDocument}=await pdfLib();const d=await PDFDocument.load(await readAB(fs[0]),{ignoreEncryption:true});const n=d.getPageCount();const del=parseRanges(pages.value,n);if(!del.length)throw new Error('Enter valid page numbers (1-'+n+')');if(del.length>=n)throw new Error('You cannot delete every page');del.reverse().forEach(i=>d.removePage(i-1));out.add(base(fs[0].name)+'-edited.pdf',pdfBlob(await d.save()),`${base(fs[0].name)}-edited.pdf · ${n-del.length} pages left`)}})}});

T({name:'Redact PDF',id:'redact-pdf',kw:'black out hide censor',desc:'Permanently black out names, numbers or any words',note:'🔒 Redacted pages are flattened to images so hidden text cannot be recovered.',run(r){const words=U.inp({placeholder:'e.g. John Smith, 0300-1234567'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Words to redact (comma separated)',words)),btn:'Redact ✦',go:async(fs,{out,prog})=>{const ws=words.value.split(',').map(w=>w.trim().toLowerCase()).filter(Boolean);if(!ws.length)throw new Error('Enter words to redact');const doc=await pdfDoc(fs[0]);const cs=[];let n=0;const S=2;
    for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p);const vp=pg.getViewport({scale:S});const c=await renderPage(doc,p,S);const x=c.getContext('2d');x.fillStyle='#000';const tc=await pg.getTextContent();
      tc.items.forEach(it=>{const s=it.str.toLowerCase();ws.forEach(w=>{let i=s.indexOf(w);while(i>-1){const cw=it.width/s.length,hh=Math.abs(it.transform[3])||10;const [x1,y1]=vp.convertToViewportPoint(it.transform[4]+cw*i,it.transform[5]-hh*.25);const [x2,y2]=vp.convertToViewportPoint(it.transform[4]+cw*(i+w.length),it.transform[5]+hh*.95);x.fillRect(Math.min(x1,x2),Math.min(y1,y2),Math.abs(x2-x1),Math.abs(y2-y1));n++;i=s.indexOf(w,i+w.length)}})});cs.push(c);prog(p/doc.numPages*.9)}
    if(!n)throw new Error('None of those words were found');out.add(base(fs[0].name)+'-redacted.pdf',await canvasesToPdf(cs),`${base(fs[0].name)}-redacted.pdf · ${n} redactions`)}})}});

T({name:'EPUB to PDF Converter',id:'epub-to-pdf',kw:'ebook book',desc:'Convert EPUB e-books into PDF',run(r){fileTool(r,{accept:'.epub',go:async(fs,{out,prog})=>{await loadScript(CDN.jszip);const z=await JSZip.loadAsync(await readAB(fs[0]));const cont=await z.file('META-INF/container.xml').async('text');const opfPath=cont.match(/full-path="([^"]+)"/)[1];const dir=opfPath.includes('/')?opfPath.replace(/[^/]+$/,''):'';const opf=new DOMParser().parseFromString(await z.file(opfPath).async('text'),'application/xml');
  const title=(opf.getElementsByTagName('dc:title')[0]||{}).textContent||base(fs[0].name);const man={};[...opf.getElementsByTagName('item')].forEach(i=>man[i.getAttribute('id')]=i.getAttribute('href'));const spine=[...opf.getElementsByTagName('itemref')].map(i=>man[i.getAttribute('idref')]).filter(Boolean);let text='';
  for(let i=0;i<spine.length;i++){const f=z.file(decodeURIComponent(dir+spine[i]));if(!f)continue;const d=new DOMParser().parseFromString(await f.async('text'),'text/html');d.querySelectorAll('p,h1,h2,h3,h4,li,div').forEach(e=>{if(e.children.length&&e.tagName==='DIV')return;const t=e.textContent.trim();if(t)text+=t+'\n'});text+='\n';prog(i/spine.length*.7)}
  out.add(base(fs[0].name)+'.pdf',await textToPdf(title,text))}})}});

T({name:'Email to PDF Converter',id:'email-to-pdf',kw:'eml outlook gmail',desc:'Convert .eml email files to PDF',run(r){fileTool(r,{accept:'.eml,message/rfc822',go:async(fs,{out})=>{const raw=await fs[0].text();const [head,...rest]=raw.split(/\r?\n\r?\n/);const hd=k=>((head.match(new RegExp('^'+k+':\\s*(.*)$','mi'))||[])[1]||'').trim();let body=rest.join('\n\n');
  const bnd=(raw.match(/boundary="?([^";\r\n]+)"?/i)||[])[1];if(bnd){const parts=raw.split('--'+bnd);const pl=parts.find(p=>/content-type:\s*text\/plain/i.test(p))||parts.find(p=>/content-type:\s*text\/html/i.test(p))||'';const [ph,...pb]=pl.split(/\r?\n\r?\n/);body=pb.join('\n\n');if(/base64/i.test(ph))try{body=decodeURIComponent(escape(atob(body.replace(/\s/g,''))))}catch(e){}if(/quoted-printable/i.test(ph))body=body.replace(/=\r?\n/g,'').replace(/=([0-9A-F]{2})/gi,(_,x)=>String.fromCharCode(parseInt(x,16)));if(/text\/html/i.test(ph))body=new DOMParser().parseFromString(body,'text/html').body.textContent}
  const txt=`From: ${hd('From')}\nTo: ${hd('To')}\nDate: ${hd('Date')}\n\n${body.trim()}`;out.add(base(fs[0].name)+'.pdf',await textToPdf(hd('Subject')||'Email',txt))}})}});

T({name:'ODF to PDF',id:'odf-to-pdf',kw:'odt libreoffice openoffice',desc:'Convert OpenDocument text (.odt) files to PDF',run(r){fileTool(r,{accept:'.odt',go:async(fs,{out})=>{await loadScript(CDN.jszip);const z=await JSZip.loadAsync(await readAB(fs[0]));const x=new DOMParser().parseFromString(await z.file('content.xml').async('text'),'application/xml');const nodes=x.getElementsByTagName('*');let t='';for(const n of nodes){if(n.localName==='p'||n.localName==='h')t+=n.textContent+'\n'}out.add(base(fs[0].name)+'.pdf',await textToPdf('',t))}})}});

T({name:'PDF to Excel Converter',id:'pdf-to-excel',pop:7,ic:'xls',kw:'xlsx table spreadsheet',desc:'Pull tables & text from a PDF into .xlsx sheets',run(r){fileTool(r,{accept:pdfAccept,go:async(fs,{out,prog})=>{const pages=await pdfRows(fs[0],p=>prog(p*.8));await loadScript(CDN.xlsx);const wb=XLSX.utils.book_new();let any=false;
  pages.forEach((rows,pi)=>{const aoa=rows.map(rowCells).filter(x=>x.length);if(aoa.length)any=true;const ws=XLSX.utils.aoa_to_sheet(aoa.length?aoa:[['(empty page)']]);const w=[];aoa.forEach(rw=>rw.forEach((c,i)=>w[i]=Math.max(w[i]||8,Math.min(50,String(c).length+2))));ws['!cols']=w.map(x=>({wch:x}));XLSX.utils.book_append_sheet(wb,ws,'Page '+(pi+1))});
  if(!any)throw new Error('No text found — this PDF looks scanned');out.add(base(fs[0].name)+'.xlsx',new Blob([XLSX.write(wb,{type:'array',bookType:'xlsx'})]))}})}});

T({name:'PDF to Powerpoint Converter',id:'pdf-to-powerpoint',kw:'pptx slides',desc:'Turn each PDF page into a PowerPoint slide',run(r){fileTool(r,{accept:pdfAccept,go:async(fs,{out,prog})=>{const doc=await pdfDoc(fs[0]);await loadScript(CDN.pptx);const pp=new PptxGenJS();const first=await doc.getPage(1);const vp=first.getViewport({scale:1});const W=10,H=10*vp.height/vp.width;pp.defineLayout({name:'PDF',width:W,height:H});pp.layout='PDF';
  for(let i=1;i<=doc.numPages;i++){const c=await renderPage(doc,i,2);pp.addSlide().addImage({data:c.toDataURL('image/jpeg',.9),x:0,y:0,w:W,h:H});prog(i/doc.numPages*.9)}out.add(base(fs[0].name)+'.pptx',await pp.write({outputType:'blob'}))}})}});

T({name:'PDF Splitter',id:'pdf-splitter',pop:8,kw:'split extract separate',desc:'Split a PDF into single pages or extract a range',run(r){const mode=U.sel([['range','Extract pages into one PDF'],['each','Split every page into its own PDF']]);const pages=U.inp({placeholder:'e.g. 1-3, 7'});
  fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Mode',mode),U.field('Pages (extract mode)',pages)),btn:'Split ✦',go:async(fs,{out,prog})=>{const {PDFDocument}=await pdfLib();const src=await PDFDocument.load(await readAB(fs[0]),{ignoreEncryption:true});const n=src.getPageCount();const nm=base(fs[0].name);
    if(mode.value==='range'){const sel=parseRanges(pages.value,n);if(!sel.length)throw new Error('Enter pages between 1 and '+n);const d=await PDFDocument.create();(await d.copyPages(src,sel.map(i=>i-1))).forEach(p=>d.addPage(p));out.add(`${nm}-pages.pdf`,pdfBlob(await d.save()))}
    else{await loadScript(CDN.jszip);const z=new JSZip();const parts=[];for(let i=0;i<n;i++){const d=await PDFDocument.create();const [p]=await d.copyPages(src,[i]);d.addPage(p);const b=pdfBlob(await d.save());parts.push(b);z.file(`${nm}-page${i+1}.pdf`,b);prog((i+1)/n*.9)}out.add(nm+'-split.zip',await z.generateAsync({type:'blob'}),`All ${n} pages (.zip)`);parts.slice(0,10).forEach((b,i)=>out.add(`${nm}-page${i+1}.pdf`,b))}}})}});

T({name:'PPTX to PDF',id:'pptx-to-pdf',kw:'powerpoint slides',desc:'Convert PowerPoint slide text into a PDF handout',note:'Text-only conversion: slide text is kept, designs and images are not.',run(r){fileTool(r,{accept:'.pptx',go:async(fs,{out})=>{await loadScript(CDN.jszip);const z=await JSZip.loadAsync(await readAB(fs[0]));const slides=Object.keys(z.files).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a,b)=>parseInt(a.match(/\d+/))-parseInt(b.match(/\d+/)));let t='';
  for(let i=0;i<slides.length;i++){const x=new DOMParser().parseFromString(await z.file(slides[i]).async('text'),'application/xml');const ps=[...x.getElementsByTagName('a:p')].map(p=>[...p.getElementsByTagName('a:t')].map(n=>n.textContent).join('')).filter(Boolean);t+=`— Slide ${i+1} —\n${ps.join('\n')}\n\n`}out.add(base(fs[0].name)+'.pdf',await textToPdf(base(fs[0].name),t))}})}});

T({name:'MOBI to PDF Converter',id:'mobi-to-pdf',soon:true,desc:'Convert Kindle MOBI e-books to PDF'});
T({name:'XPS to PDF Converter',id:'xps-to-pdf',soon:true,desc:'Convert XPS documents to PDF'});
T({name:'PDF to OCR Converter',id:'pdf-ocr',kw:'scanned text recognition searchable pdf ocr',desc:'Make scanned PDFs searchable and copyable with OCR',long:'Turn a scanned or photographed PDF into a searchable PDF: the page looks the same, but you can now select, copy and search the text. You also get a plain text file.',
 note:'🔒 Processed on your device. The text-recognition model downloads once per language. Big PDFs take about 5–15 seconds per page.',
 run(r){const lang=ocrLangSel();fileTool(r,{accept:pdfAccept,opts:()=>U.row(U.field('Language',lang)),btn:'Run OCR ✦',go:async(fs,{out,prog})=>{
  const doc=await pdfDoc(fs[0]);const n=Math.min(doc.numPages,60);const {PDFDocument,StandardFonts}=await pdfLib();const pd=await PDFDocument.create();const font=await pd.embedFont(StandardFonts.Helvetica);let txt='';
  const safe=s=>{let o='';for(const ch of s){try{font.encodeText(ch);o+=ch}catch(e){}}return o};
  for(let p=1;p<=n;p++){const pg=await doc.getPage(p);const v1=pg.getViewport({scale:1});const c=await renderPage(doc,p,2.2);const sx=v1.width/c.width,sy=v1.height/c.height;
    const d=await ocrRun(c,lang.value,q=>prog(((p-1)+q)/n*.92));txt+=(n>1?`--- Page ${p} ---\n`:'')+d.text.trim()+'\n\n';
    const jpg=await pd.embedJpg(await (await canvasBlob(c,'image/jpeg',.85)).arrayBuffer());const page=pd.addPage([v1.width,v1.height]);page.drawImage(jpg,{x:0,y:0,width:v1.width,height:v1.height});
    (d.words||[]).forEach(w=>{const t=safe(w.text||'');if(!t.trim())return;const b=w.bbox;const hh=(b.y1-b.y0)*sy;if(hh<2)return;let size=hh*.9;const tw=font.widthOfTextAtSize(t,size);const want=(b.x1-b.x0)*sx;if(tw>0)size=Math.max(1,size*Math.min(1.6,want/tw));
      page.drawText(t,{x:b.x0*sx,y:v1.height-b.y1*sy+hh*.15,size,font,opacity:0})})}
  if(!txt.trim())throw new Error('No readable text found.');
  out.add(base(fs[0].name)+'-searchable.pdf',new Blob([await pd.save()],{type:'application/pdf'}),'Searchable PDF');out.add(base(fs[0].name)+'.txt',new Blob([txt.trim()],{type:'text/plain'}),'Text file (.txt)')}})}});
})();

/* ===== SCAN TO PDF (CamScanner style) ===== */
(function(){
function homography(src,dst){/* maps dst->src: solve for H so that src = H*dst */const A=[],b=[];for(let i=0;i<4;i++){const [x,y]=dst[i],[u,v]=src[i];A.push([x,y,1,0,0,0,-u*x,-u*y]);b.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);b.push(v)}
  const n=8;for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];[b[c],b[p]]=[b[p],b[c]];for(let r=0;r<n;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];b[r]-=f*b[c]}}return b.map((v,i)=>v/A[i][i])}
function warp(img,q){const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);let W=Math.round(Math.max(d(q[0],q[1]),d(q[3],q[2]))),H=Math.round(Math.max(d(q[0],q[3]),d(q[1],q[2])));const s=Math.min(1,2200/Math.max(W,H));W=Math.max(1,W*s|0);H=Math.max(1,H*s|0);
  const sc=canvasOf(img.width,img.height);sc.getContext('2d').drawImage(img,0,0);const sd=sc.getContext('2d').getImageData(0,0,img.width,img.height).data,sw=img.width,sh=img.height;
  const h8=homography(q,[[0,0],[W,0],[W,H],[0,H]]);const out=canvasOf(W,H),ox=out.getContext('2d'),od=ox.createImageData(W,H),o=od.data;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const den=h8[6]*x+h8[7]*y+1;let u=(h8[0]*x+h8[1]*y+h8[2])/den,v=(h8[3]*x+h8[4]*y+h8[5])/den;u=Math.min(sw-1.001,Math.max(0,u));v=Math.min(sh-1.001,Math.max(0,v));const x0=u|0,y0=v|0,fx=u-x0,fy=v-y0,i00=(y0*sw+x0)*4,i10=i00+4,i01=i00+sw*4,i11=i01+4,k=(y*W+x)*4;
    for(let c=0;c<3;c++)o[k+c]=(sd[i00+c]*(1-fx)+sd[i10+c]*fx)*(1-fy)+(sd[i01+c]*(1-fx)+sd[i11+c]*fx)*fy;o[k+3]=255}
  ox.putImageData(od,0,0);return out}
function filter(c,mode){if(mode==='orig')return c;const x=c.getContext('2d'),W=c.width,H=c.height,id=x.getImageData(0,0,W,H),d=id.data,n=W*H;
  if(mode==='gray'||mode==='bw'){const g=new Uint8ClampedArray(n);for(let i=0;i<n;i++)g[i]=d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114;
    if(mode==='gray'){for(let i=0;i<n;i++){const v=Math.min(255,(g[i]-20)*1.15);d[i*4]=d[i*4+1]=d[i*4+2]=v}}
    else{const S=new Float64Array((W+1)*(H+1));for(let y=1;y<=H;y++){let row=0;for(let xx=1;xx<=W;xx++){row+=g[(y-1)*W+xx-1];S[y*(W+1)+xx]=S[(y-1)*(W+1)+xx]+row}}const r=Math.max(8,Math.round(W/24)),t=.13;
      for(let y=0;y<H;y++)for(let xx=0;xx<W;xx++){const x1=Math.max(0,xx-r),x2=Math.min(W,xx+r+1),y1=Math.max(0,y-r),y2=Math.min(H,y+r+1);const cnt=(x2-x1)*(y2-y1);const sum=S[y2*(W+1)+x2]-S[y1*(W+1)+x2]-S[y2*(W+1)+x1]+S[y1*(W+1)+x1];const v=g[y*W+xx]*cnt<sum*(1-t)?0:255;const i=(y*W+xx)*4;d[i]=d[i+1]=d[i+2]=v}}}
  else{/* magic color: per-channel levels + contrast + slight saturation */const lo=[0,0,0],hi=[255,255,255];for(let c2=0;c2<3;c2++){const hist=new Uint32Array(256);for(let i=0;i<n;i++)hist[d[i*4+c2]]++;let a=0,s=0;while(s<n*.01&&a<255)s+=hist[a++];let b=255;s=0;while(s<n*.06&&b>0)s+=hist[b--];lo[c2]=a;hi[c2]=Math.max(a+1,b)}
    const bright=mode==='light'?1.12:1;for(let i=0;i<n;i++){const k=i*4;let r2=(d[k]-lo[0])*255/(hi[0]-lo[0]),g2=(d[k+1]-lo[1])*255/(hi[1]-lo[1]),b2=(d[k+2]-lo[2])*255/(hi[2]-lo[2]);const l=(r2+g2+b2)/3,sat=mode==='light'?1:1.25;r2=l+(r2-l)*sat;g2=l+(g2-l)*sat;b2=l+(b2-l)*sat;d[k]=r2*bright;d[k+1]=g2*bright;d[k+2]=b2*bright}}
  x.putImageData(id,0,0);return c}
function rotate(c,deg){const o=canvasOf(deg%180?c.height:c.width,deg%180?c.width:c.height),x=o.getContext('2d');x.translate(o.width/2,o.height/2);x.rotate(deg*Math.PI/180);x.drawImage(c,-c.width/2,-c.height/2);return o}

tool({cat:'pdf',file:true,pop:1.5,name:'Scan to PDF',id:'scan-to-pdf',kw:'camscanner scanner camera document photo scan',desc:'Scan documents with your camera — crop, enhance & save as PDF',long:'Take photos of documents, receipts or notes. Drag the corners to crop and straighten, pick a scan filter, and export a clean multi-page PDF.',
run(r){let pages=[],cur=-1;const grid=h('div',{style:'display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px;margin:16px 0'});const ed=h('div',{style:'display:none'});const exp=h('div',{style:'display:none'});
  const cam=h('input',{type:'file',accept:'image/*',capture:'environment',hidden:true});const camBtn=U.btn('📷 Open camera',()=>cam.click(),'btn btn-g');cam.onchange=()=>{add([...cam.files]);cam.value=''};
  r.append(U.row(camBtn,h('span',{class:'note',style:'margin:0'},'On your phone this opens the camera. On a computer, upload photos below.')),cam);
  U.drop(r,{accept:'image/*,.heic,.heif',multi:true,hint:'Photos of documents · add as many pages as you like',onFiles:add});
  async function add(fs){for(const f of fs){const im=await imgFromFile(f);const c=drawTo(im,2400);const w=c.width,hh=c.height,m=.04;pages.push({src:c,q:[[w*m,hh*m],[w*(1-m),hh*m],[w*(1-m),hh*(1-m)],[w*m,hh*(1-m)]],f:'magic',rot:0,out:null})}paintGrid();if(cur<0&&pages.length)edit(pages.length-fs.length)}
  async function render(p){p.out=filter(rotate(warp(p.src,p.q),p.rot),p.f);return p.out}
  function paintGrid(){grid.innerHTML='';pages.forEach((p,i)=>{const th=h('div',{style:`position:relative;border-radius:14px;overflow:hidden;border:2px solid ${i===cur?'var(--pink)':'var(--line)'};background:#fff;aspect-ratio:3/4;cursor:pointer`,onclick:()=>edit(i)});const img=p.out||p.src;const c2=drawTo(img,240);c2.style.cssText='width:100%;height:100%;object-fit:contain';th.append(c2,h('span',{style:'position:absolute;left:6px;top:6px;background:#000a;color:#fff;font-size:11px;padding:2px 8px;border-radius:99px'},'Page '+(i+1)),h('button',{style:'position:absolute;right:6px;top:6px;background:#000a;color:#fff;width:24px;height:24px;border-radius:50%',onclick:e=>{e.stopPropagation();pages.splice(i,1);if(cur>=pages.length)cur=pages.length-1;paintGrid();if(cur>=0)edit(cur);else ed.style.display='none'}},'✕'));grid.append(th)});exp.style.display=pages.length?'block':'none'}
  /* editor */
  const cv=h('canvas',{style:'display:block;margin:0 auto;max-width:100%;max-height:70vh;touch-action:none;border-radius:14px;background:#0b0910;cursor:grab'});const fsel=U.sel([['magic','✨ Magic color'],['bw','📄 Black & white'],['gray','Grayscale'],['light','Lighten'],['orig','Original']]);const pv=h('div',{class:'prev',style:'background:#fff'});
  ed.append(h('h3',{class:'sub-h',style:'font-size:14px;margin-top:6px'},'1. Drag the pink corners to the edges of the document'),cv,U.row(U.field('Scan filter',fsel),U.btn('↻ Rotate',()=>{const p=pages[cur];p.rot=(p.rot+90)%360;apply()},'btn btn-g'),U.btn('Reset corners',()=>{const p=pages[cur],w=p.src.width,hh=p.src.height;p.q=[[0,0],[w,0],[w,hh],[0,hh]];drawEd();apply()},'btn btn-g'),U.btn('Apply ✦',()=>apply())),h('h3',{class:'sub-h',style:'font-size:14px'},'2. Preview'),pv);
  fsel.onchange=()=>{pages[cur].f=fsel.value;apply()};
  let drag=-1;const S=()=>cv.width/cv.getBoundingClientRect().width;
  function drawEd(){const p=pages[cur];if(!p)return;cv.width=p.src.width;cv.height=p.src.height;const x=cv.getContext('2d');x.drawImage(p.src,0,0);x.fillStyle='rgba(7,6,10,.45)';x.beginPath();x.rect(0,0,cv.width,cv.height);x.moveTo(...p.q[0]);[3,2,1].forEach(i=>x.lineTo(...p.q[i]));x.closePath();x.fill('evenodd');
    const lw=Math.max(3,cv.width/250);x.lineWidth=lw;x.strokeStyle='#ff2e88';x.shadowColor='#ff2e88';x.shadowBlur=lw*4;x.beginPath();x.moveTo(...p.q[0]);[1,2,3,0].forEach(i=>x.lineTo(...p.q[i]));x.stroke();x.shadowBlur=0;const R=Math.max(14,cv.width/45);p.q.forEach(([a,b])=>{x.beginPath();x.arc(a,b,R,0,7);x.fillStyle='rgba(255,46,136,.35)';x.fill();x.lineWidth=lw;x.strokeStyle='#fff';x.stroke()})}
  const pt=e=>{const b=cv.getBoundingClientRect();return[(e.clientX-b.left)*cv.width/b.width,(e.clientY-b.top)*cv.height/b.height]};
  cv.onpointerdown=e=>{const [a,b]=pt(e);const p=pages[cur];let best=-1,bd=Infinity;p.q.forEach(([x,y],i)=>{const dd=Math.hypot(x-a,y-b);if(dd<bd){bd=dd;best=i}});if(bd<cv.width/8){drag=best;cv.setPointerCapture(e.pointerId);cv.style.cursor='grabbing'}};
  cv.onpointermove=e=>{if(drag<0)return;const [a,b]=pt(e);const p=pages[cur];p.q[drag]=[Math.max(0,Math.min(cv.width,a)),Math.max(0,Math.min(cv.height,b))];drawEd()};
  cv.onpointerup=()=>{if(drag>=0){drag=-1;cv.style.cursor='grab';apply()}};
  let busy=false;async function apply(){if(busy||cur<0)return;busy=true;pv.innerHTML='<p style="color:#888;padding:30px">Processing…</p>';await new Promise(r2=>setTimeout(r2,30));const o=await render(pages[cur]);const c2=drawTo(o,1200);pv.innerHTML='';pv.append(c2);paintGrid();busy=false}
  function edit(i){cur=i;ed.style.display='block';fsel.value=pages[i].f;drawEd();apply();paintGrid()}
  /* export */
  const size=U.sel([['a4','A4'],['letter','US Letter'],['fit','Same as scan']]);const name=U.inp({value:'scan-'+new Date().toISOString().slice(0,10)});const q=U.sel([['0.92','High quality'],['0.8','Balanced'],['0.65','Small file']],{value:'0.8'});const out=U.out(h('div'));
  exp.append(h('h3',{class:'sub-h',style:'font-size:14px'},'3. Save as PDF'),U.row(U.field('File name',name),U.field('Page size',size),U.field('Quality',q)),U.btn('Download PDF ✦',async e=>{const b=e.currentTarget;b.disabled=true;b.textContent='Creating PDF…';try{await loadScript(CDN.jspdf);const {jsPDF}=window.jspdf;let doc=null;
    for(const p of pages){const c=p.out||await render(p);const w=c.width,hh=c.height,o=w>hh?'l':'p';const data=c.toDataURL('image/jpeg',+q.value);
      if(size.value==='fit'){const f=[w*.5,hh*.5];if(!doc)doc=new jsPDF({orientation:o,unit:'pt',format:f});else doc.addPage(f,o);doc.addImage(data,'JPEG',0,0,f[0],f[1])}
      else{const bs=size.value==='a4'?[595.28,841.89]:[612,792];const PW=o==='l'?bs[1]:bs[0],PH=o==='l'?bs[0]:bs[1];if(!doc)doc=new jsPDF({orientation:o,unit:'pt',format:size.value});else doc.addPage(size.value,o);const m=18,s2=Math.min((PW-2*m)/w,(PH-2*m)/hh);doc.addImage(data,'JPEG',(PW-w*s2)/2,(PH-hh*s2)/2,w*s2,hh*s2)}}
    saveFile((name.value||'scan').replace(/[^\w\- ]+/g,'')+'.pdf',doc.output('blob'));sDone()}catch(err){console.error(err);toast('⚠️ Could not create PDF')}b.disabled=false;b.textContent='Download PDF ✦'}));
  r.append(grid,ed,exp)}});
})();
