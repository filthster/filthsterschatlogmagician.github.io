let draftDatabasePromise;
function draftDatabase(){
 if(!draftDatabasePromise)draftDatabasePromise=new Promise((resolve,reject)=>{const req=indexedDB.open('filthlines-editor',1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
 return draftDatabasePromise;
}
async function readImageDraft(){const db=await draftDatabase();return new Promise((resolve,reject)=>{const req=db.transaction('drafts').objectStore('drafts').get('current');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function writeImageDraft(project){const db=await draftDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').put(project,'current');tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error);});}
const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
const sample=`[21:04:12] John Doe says: We got everyone? Good. Let's get to work.
[21:04:18] * John Doe folds the manifest, slipping it into his jacket.
[21:04:25] Jane Doe says: Everything's accounted for. Check it yourself.
[21:04:32] /do The dock lights flicker against the dark water.
[21:04:38] John Doe says (low): Keep an eye on that gate.
[21:04:44] [Radio] Jane Doe: Copy that. We're ready on this end.
[21:04:51] (( Jane Doe: Give me a second to grab a screenshot. ))`;
const colors={nearbyOoc:['Nearby OOC / player IDs','#408040'],equippedWeapons:['Equipped weapons heading','#56d64b'],messageFrom:['Message from','#ffff00'],messageSent:['Message sent to','#eda841'],callPickup:['Call picked up','#ffff00'],prisonPA:['Prison PA / intercom','#3896f3'],inventoryHeader:['Inventory header','#00d000'],inventoryItem:['Inventory items','#ffff00'],shownItem:['Shown items','#56d64b'],scamPhone:['Scam phone messages','#eda841'],takenItem:['Taken item','#56d64b'],shout:['Shouts','#f1f1f1'],propertyCash:['Property transfers','#eda841'],factionHeading:['Faction heading','#00aaff'],factionMember:['Faction members','#939799'],infoNotice:['Info notices','#f1f1f1'],infoLabel:['[INFO] label','#00aaff'],command:['Info commands','#ffba00'],whisper:['Whispers','#ffba00'],carWhisper:['Car whispers','#fbf724'],phone:['Phone · other caller','#fbf724'],pm:['Private messages','#fbf724'],megaphone:['Megaphone','#fbf724'],advert:['Advertisements','#80e500'],transaction:['Item transfers','#56d64b'],speech:['Normal text','#c6c4c4'],action:['/me · /ame','#c2a3da'],lower:['[lower]','#5a5a5b'],low:['[low]','#939799'],death:['Death / failure','#f00000'],important:['Important info','#fbf724'],success:['Success','#56d64b'],warning:['Warning','#eda841'],information:['Information','#3896f3'],white:['Default white','#f1f1f1'],radio:['Radio · light','#ffec8b'],radioDark:['Radio · dark','#a19558'],department:['Department','#ccca15'],vessel:['Vessel traffic','#33c1c9'],alert:['[!] messages','#ff00bc'],ooc:['OOC','#a8b8d8'],bg:['Background','#15181e']};
const palette=document.querySelector('.palette');palette.replaceChildren();
for(const [id,[label,color]] of Object.entries(colors)){const l=document.createElement('label'),i=document.createElement('input');i.type='color';i.id=id;i.value=color;l.append(document.createTextNode(label),i);palette.append(l)}
const ids=['quoteSpeech','textBelowImage','textBackdrop','censorMode','textAnchor','textOffset','wrapWidth','exportFormat','jpegQuality','jpegMatte','backgroundX','backgroundY','dragMode','backgroundZoom','character','phonePartner','text','timestamps','font','size','width','height','spacing','outline','padding','bold','transparent',...Object.keys(colors)];
let image=null,imageData=null,pos=null,hidden=new Set(),drawn=[],drag=null;
let jpegPreviewTimer=null,jpegPreviewRevision=0,jpegPreviewURL=null,jpegPreviewBusy=false,draftTimer=null,renderFrame=null;
const types=Object.keys(colors).filter(x=>x!=='bg');
for(const type of types){let l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.checked=true;i.addEventListener('change',()=>{i.checked?hidden.delete(type):hidden.add(type);render()});l.append(i,document.createTextNode(colors[type][0]));$('filters').append(l)}
function state(){return {...Object.fromEntries(ids.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value])),paletteVersion:2}}
function status(s){$('status').textContent=s}
function load(s){s={...s,quoteSpeech:s.quoteSpeech!==false,text:s.text==='John Doe says: Write your scene here.'?'':s.text,font:s.font==='SAMPBitmap'?'SAMP':s.font};$('textBackdrop').checked=!!s.textBackdrop;if(s.textBelowImage===undefined)$('textBelowImage').checked=false;$('phonePartner').value=s.phonePartner||'';$('censorMode').value=s.censorMode||'black';for(const id of ids)if(s[id]!==undefined){if($(id).type==='checkbox')$(id).checked=!!s[id];else $(id).value=s[id]}}
function restoreLiteralQuotes(text){return text.replace(/\uE000/g,'"').replace(/\uE001/g,'“').replace(/\uE002/g,'”')}
function rpFirstParts(text){
 if(!$('quoteSpeech').checked)return null;
 const clean=text.replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/,'');
 // /do descriptions end with an author marker; quoted labels are literal.
 if(/\(\([^\r\n]*\)\)\s*\*?\s*$/.test(clean))return null;
 if(!/^\*(?!\*)/.test(clean))return null;
 const body=clean.replace(/^\*\s*/,'').replace(/\\(["“”])/g,(_,q)=>q==='“'?'\uE001':q==='”'?'\uE002':'\uE000'),re=/"([^"\r\n]+)"|“([^”\r\n]+)”/g;
 const parts=[];let last=0,match;
 while((match=re.exec(body))){
  if(match.index>last)parts.push({action:true,text:restoreLiteralQuotes(body.slice(last,match.index))});
  parts.push({action:false,text:restoreLiteralQuotes(match[1]??match[2])});last=re.lastIndex;
 }
 if(!last)return null;
 if(last<body.length)parts.push({action:true,text:restoreLiteralQuotes(body.slice(last))});
 return {action:(parts.find(p=>p.action)?.text||'').trim().replace(/\*$/, '').trim(),speech:' '+parts.filter(p=>!p.action).map(p=>p.text).join(' '),parts};
}
function classify(text){
 text=text.replace(/\{[0-9a-f]{6}\}/gi,'').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,' ').trim();
 if(/^Use F3 to activate the cursor\./i.test(text))return 'important';
 if(/^.+? bought your vehicle for \$[\d,]+(?:\.\d{2})?[.!]?\s*$|^You have paid a total of [\d.]+% tax on the transaction, amounting to:|^To cancel the sale, use \/abortsale\b|^Use \/vbreakin\b/i.test(text))return 'white';
 if(/^Your heart is pounding and your body is struggling to keep up\./i.test(text))return 'warning';
 if(/^Your drug tolerance has increased by\b|^You opened the door using a handle[.!]?\s*$/i.test(text))return 'white';
 if(/^\(\(\s*\(\d+\)/.test(text))return 'nearbyOoc';
 if(/^\|?-{2,}\s*.+?['’]s Equipped Weapons\b/i.test(text))return 'equippedWeapons';
 if(/^\(Index:\s*\d+\)\s*Weapon:|^\s*(?:→|➜|->)?\s*\(Attachment:\s*\d+\)|^Attachments found on your Weapons\b|^\[attachmentIndex\]/i.test(text))return 'white';
 if(/^\[(?:RECEIVED|SENT)\]/i.test(text))return 'white';
 if(/^You are not masked anymore[.!]?\s*$|^You locked the property door[.!]?\s*$/i.test(text))return 'death';
 if(/^You found \$[\d,]+ in the cashbox[.!]?\s*$|^.+?:\s*Press Y to open store[.!]?\s*$/i.test(text))return 'white';
 if(/^(?:\([^\r\n)]*\)\s*)?Message from\b/i.test(text))return 'messageFrom';
 if(/^(?:\([^\r\n)]*\)\s*)?Message sent to\b/i.test(text))return 'messageSent';
 if(/^(?:You have picked up the call|Your call has been picked up)[.!]?\s*$/i.test(text))return 'callPickup';
 if(/^The other party has hung up the call[.!]?\s*$/i.test(text))return 'white';
 if(/^(?:\*{1,2}\s*)?\[(?:PRISON\s+PA\b[^\]]*|[^\]\r\n]*\bIntercom)\]\s*:?/i.test(text))return 'prisonPA';
 const openingAction=rpFirstParts(text);
 if(openingAction){const tailType=classify(openingAction.speech.trim());return ['speech','low','lower','phone','shout','whisper','carWhisper'].includes(tailType)?tailType:'speech';}
if(/^\|?-{2,}\s*.+?['’]s Items\b|^Money on hand\s*:/i.test(text))return 'inventoryHeader';
if(/^\d+:\s+.+?\s+x\d+\b|^Total weight\s*:/i.test(text))return 'inventoryItem';
if(/^[^:]+?\s+has shown you their\s+.+/i.test(text))return 'shownItem';
if(/^\(SCAM\s*PHONE\)\s*Message sent to\b/i.test(text))return 'scamPhone';
if(/^\[!\]/.test(text))return 'alert';
if(/^\{(?:[0-9a-f]{6})\}/i.test(text))text=text.replace(/\{[0-9a-f]{6}\}/gi,'');
if(/^\[!\]/.test(text))return 'alert';
if(/^\*\*\s*\[S:\s*\d+\s*\|\s*CH:/i.test(text))return 'radio';
if(/^\(Phone\)\s*\*|^\*|^\/(?:a?me|do)\b/i.test(text))return 'action';
if(/^\(\(\s*PM\s+(?:from|to)\b|^\[PM\b/i.test(text))return 'pm';
if(/^\[Advertisement\]/i.test(text))return 'advert';
if(/^You (?:placed\s+.+?\s+into|took\s+.+?\s+(?:out of|from))\s+(?:the )?property\b/i.test(text))return 'propertyCash';
if(/^You['’]ve just taken\s+/i.test(text))return 'takenItem';
if(/^You (?:gave|received|paid)\b|^[^:]+?\s+paid you\s+.+/i.test(text))return 'transaction';
if(/^Online faction members:/i.test(text))return 'factionHeading';
if(/^Faction Members (?:Online|On-Duty):/i.test(text))return 'white';
if(/^.+? Member .+?\(\/togf\)/i.test(text))return 'factionMember';
if(/^Info:/i.test(text))return 'infoNotice';
if(/^Make sure to always use a realistic name|^will result in a ban\./i.test(text))return 'death';
if(/\bsays\s*(?:\(\s*(?:phone|loud\s*speaker)\s*\)|\[\s*(?:phone|loud\s*speaker)\s*\])(?:\s|:|$)/i.test(text))return 'phone';
if(/^\(Car\)\s+.+?\s+whispers\s*:/i.test(text))return 'carWhisper';
if(/^.+?\s+whispers\s*:|^\/whisper\b/i.test(text))return 'whisper';
if(/\[Megaphone\]|^\/m\s/i.test(text))return 'megaphone';
if(/^.+?\s+(?:shouts|yells)\s*:|^\/(?:s|shout)\s/i.test(text))return 'shout';
if(/\[lower\]|says\s*\(lower\)|^\/lower\b/i.test(text))return 'lower';
if(/\[low\]|says\s*\(low\)|^\/low\b/i.test(text))return 'low';

if(/\(\(|^\/b\s|\[OOC\]/i.test(text))return 'ooc';
if(/^\[(?:vessel traffic|vts)\]|^\/vts\b/i.test(text))return 'vessel';
if(/^\[(?:department|dep)\]|^\/dep\b/i.test(text))return 'department';
if(/^\[radio(?:\s*[-:]?\s*(?:dark|low))\]|^\[radio\]\s*\[(?:dark|low)\]/i.test(text))return 'radioDark';
if(/^\[(?:radio(?:\s*[-:]?\s*light)?|r)\]/i.test(text))return 'radio';
if(/^\[(?:death|failure|failed|error)\]/i.test(text))return 'death';
if(/^\[(?:important|important info)\]/i.test(text))return 'important';
if(/^\[success\]/i.test(text))return 'success';
if(/^\[warning\]/i.test(text))return 'warning';
if(/^\[INFO\]\s*You have started to install a skimmer on this ATM[.!]?\s*$/i.test(text))return 'information';
if(/^\[(?:info|information)\]/i.test(text))return 'information';
if(/^\[white\]/i.test(text))return 'white';
if(/\(\d+(?:\.\d+)?\s*g\)\s*$/i.test(text))return 'inventoryItem';
if(/^.+?\s+(?:says|asks|replies)\b/i.test(text))return 'speech';
return 'white';
}
function parse(line){let stamp=line.match(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/)?.[0]||'';let text=line.slice(stamp.length).replace(/^\[CHAT\]\s*/,'');let type=classify(text);text=text.replace(/^\/(?:a?me|do)\s+/i,'* ').replace(/^\/b\s+(.+)$/i,'(( $1 ))');return {text:($('timestamps').checked?stamp:'')+text,type}}
function textSize(){return +$('size').value}
function font(){const choice=$('font').value,samp=choice==='SAMP',calibri=choice==='Calibri';return (samp||calibri||$('bold').checked?'bold ':'')+textSize()+'px '+(samp?'Arial':calibri?'"Calibri", Arial, sans-serif':choice)}
function lineGap(){return Math.max(0,+$('spacing').value||0)}
function outlineWidth(){return +$('outline').value*2}
function segments(text,color){text=text.replace(/\\(["“”])/g,'$1');let parts=[],re=/\{([0-9a-fA-F]{6})\}/g,last=0,m;while((m=re.exec(text))){parts.push({text:text.slice(last,m.index),color});color='#'+m[1];last=re.lastIndex}parts.push({text:text.slice(last),color});return parts}
function dialogueColor(line){
const base=$(line.type).value,name=$('character').value.trim().replace(/_/g,' ').replace(/\s+/g,' ').toLowerCase();
if(line.type==='phone'){
 const normalize=v=>v.trim().replace(/_/g,' ').replace(/\s+/g,' ').toLowerCase();
 const clean=line.text.replace(/\{[0-9a-f]{6}\}/gi,'').replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/,'');
 const lead=rpFirstParts(clean),match=clean.match(/^(.+?)\s+(?:says|shouts|whispers|asks|replies|yells)(?=\s|:|\[|\()/i);
 const actor=normalize(lead?lead.action:match?match[1]:''),partner=normalize($('phonePartner').value);
 const matches=n=>!!n&&(lead?(actor===n||actor.startsWith(n+' ')):actor===n);
 if(matches(name))return $('white').value;
 return matches(partner)?base:$('speech').value;
}
if(!name||!['speech','low','lower','phone'].includes(line.type))return base;
const clean=line.text.replace(/\{[0-9a-f]{6}\}/gi,'').replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/, '');
const lead=rpFirstParts(clean);
if(lead){const actor=lead.action.replace(/_/g,' ').replace(/\s+/g,' ').trim().toLowerCase();const own=actor===name||actor.startsWith(name+' ');return line.type==='phone'?own?$('white').value:base:line.type==='low'?own?$('speech').value:base:line.type==='lower'?own?$('low').value:base:own?$('white').value:base;}
const match=clean.match(/^(.+?)\s+(?:says|shouts|whispers|asks|replies|yells)(?=\s|:|\[|\()/i);
if(!match)return base;
const own=match[1].replace(/_/g,' ').replace(/\s+/g,' ').trim().toLowerCase()===name;
if(line.type==='phone')return own?$('white').value:base;
if(line.type==='speech')return own?$('white').value:base;
if(line.type==='low')return own?$('speech').value:base;
if(line.type==='lower')return own?$('low').value:base;
return base;
}
function styledSegments(line,color){
 {
 const text=line.text,stamp=text.match(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/)?.[0]||'',body=text.slice(stamp.length);
 const door=body.match(/^(You )(opened)( the door using a handle[.!]?\s*)$/i);
 if(door)return [{text:stamp+door[1],color:$('white').value},{text:door[2],color:$('information').value},{text:door[3],color:$('white').value}];
 const tolerance=body.match(/^(Your drug tolerance has increased by )(\d+(?:\.\d+)?\s+points?)([\s\S]*?Your health is now )(\d+(?:\.\d+)?)([.!]?\s*)$/i);
 if(tolerance)return [{text:stamp+tolerance[1],color:$('white').value},{text:tolerance[2],color:$('important').value},{text:tolerance[3],color:$('white').value},{text:tolerance[4],color:$('success').value},{text:tolerance[5],color:$('white').value}];
 const sale=body.match(/^(.+? bought your vehicle for )(\$[\d,]+(?:\.\d{2})?)([.!]?\s*)$/i);
 if(sale)return [{text:stamp+sale[1],color:$('white').value},{text:sale[2],color:$('success').value},{text:sale[3],color:$('white').value}];
 const tax=body.match(/^(You have paid a total of [\d.]+% tax on the transaction, amounting to:\s*)(approx\.\s*\$[\d,]+(?:\.\d{2})?)([.!]?\s*)$/i);
 if(tax)return [{text:stamp,color:$('white').value},{text:tax[1],color:$('death').value},{text:tax[2],color:$('important').value},{text:tax[3],color:$('death').value}];
 if(/^To cancel the sale, use \/abortsale\b|^Use \/vbreakin\b/i.test(body))return [{text:stamp,color:$('white').value},...body.split(/(\/(?:abortsale|vbreakin)\b)/gi).map(text=>({text,color:/^\/(?:abortsale|vbreakin)$/i.test(text)?$('information').value:$('white').value}))];
 const sms=body.match(/^(\[(?:RECEIVED|SENT)\])([\s\S]*)$/i);
 if(sms)return [{text:stamp,color:$('white').value},{text:sms[1],color:$('inventoryItem').value},{text:sms[2],color:$('white').value}];
 const error=body.match(/^(\[ERROR\])([\s\S]*)$/i);
 if(error&&/Command not found\b/i.test(error[2])){
 const out=[{text:stamp,color:$('white').value},{text:error[1],color:$('death').value}];
 for(const part of error[2].split(/(\/searchcmd\b)/i))out.push({text:part,color:/^\/searchcmd$/i.test(part)?$('inventoryItem').value:$('white').value});return out;
 }
 if(/^Attachments found on your Weapons\b|^\[attachmentIndex\]/i.test(body)){
 const out=[{text:stamp,color:$('white').value}];
 for(const part of body.split(/(\/detach\b|\[(?:weaponIndex|attachmentIndex)\])/gi))out.push({text:part,color:/^\/detach$|^\[(?:weaponIndex|attachmentIndex)\]$/i.test(part)?$('command').value:$('white').value});return out;
 }
 }

 {
 const notice=line.text.match(/^(\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(.+)$/);
 const stamp=notice?.[1]||'',body=notice?.[2]||line.text;
 const store=body.match(/^(.+?:)(\s*Press )(Y)( to open store[.!]?\s*)$/i);
 if(store)return [{text:stamp,color:$('white').value},{text:store[1],color:$('information').value},{text:store[2],color:$('white').value},{text:store[3],color:$('important').value},{text:store[4],color:$('white').value}];
 const cashbox=body.match(/^(You found )(\$[\d,]+)( in the cashbox[.!]?\s*)$/i);
 if(cashbox)return [{text:stamp+cashbox[1],color:$('white').value},{text:cashbox[2],color:$('success').value},{text:cashbox[3],color:$('white').value}];
 const unlocked=body.match(/^(\[SUCCESS\])(\s*You have unlocked\b.*)$/i);
 if(unlocked)return [{text:stamp,color:$('white').value},{text:unlocked[1],color:$('success').value},{text:unlocked[2],color:$('white').value}];
 if(line.type==='information'&&/\/pattributes\b|\/stashinfo\b/i.test(body)){
  const parts=body.split(/(\[INFO\]|\/pattributes\b|\/stashinfo\b)/gi);
  return [{text:stamp,color:$('white').value},...parts.map(text=>({text,color:/^\[INFO\]$/i.test(text)?$('information').value:/^\/(?:pattributes|stashinfo)$/i.test(text)?$('important').value:$('white').value}))];
 }

 }
 // Matching call participants keep their automatic phone color even when a
 // copied chatlog contains a grey GTA color code. Actions are split beforehand.
 if(line.type==='phone'){
  const clean=line.text.replace(/\{[0-9a-f]{6}\}/gi,'');
  const speaker=line.text.replace(/\{[0-9a-f]{6}\}/gi,'').replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/,'').match(/^(.+?)\s+says(?=\s|\(|\[|:)/i);
  const normalize=v=>v.trim().replace(/_/g,' ').replace(/\s+/g,' ').toLowerCase();
  const partner=normalize($('phonePartner').value);
  if(speaker&&partner&&normalize(speaker[1])===partner)return [{text:clean,color:$('phone').value}];
  if(color===$('phone').value)return [{text:clean,color}];
 }
 // Explicit GTA color codes always take priority over automatic formatting.
 if(/\{[0-9a-f]{6}\}/i.test(line.text))return segments(line.text,color);
 if(line.type==='alert'){
 const marker=line.text.match(/^(\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(\[!\])/);
 if(marker){const out=[];if(marker[1])out.push({text:marker[1],color:$('white').value});out.push({text:marker[2],color:$('alert').value});out.push({text:line.text.slice(marker[0].length),color:$('white').value});return out;}
 }
 if(line.type==='shownItem'){
 const match=line.text.match(/^((?:\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?[^:]+?\s+has shown you their\s+)([\s\S]+)$/i);
 if(match)return [{text:match[1],color:$('shownItem').value},{text:match[2],color:$('white').value}];
 }
 if(line.type==='takenItem'){
 const match=line.text.match(/^((?:\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?You['’]ve just taken\s+)(.+?)(!|\.(?=\s|$)|(?=\s+You will feel)|$)([\s\S]*)$/i);
 if(match)return [{text:match[1],color:$('white').value},{text:match[2],color:$('takenItem').value},{text:match[3]+match[4],color:$('white').value}];
 }
 if(line.type==='infoNotice'){
 const out=[{text:'Info:',color:$('warning').value}],body=line.text.slice(5);
 const re=/You (?:asked|targetted) (.+?) to pay (\$[\d,]+(?:\.\d{2})?)/i,match=re.exec(body);
 if(match){out.push({text:body.slice(0,match.index)+body.slice(match.index,match.index+match[0].indexOf(match[1])),color:$('white').value});out.push({text:match[1],color:$('important').value});out.push({text:' to pay ',color:$('white').value});out.push({text:match[2],color:$('success').value});out.push({text:body.slice(match.index+match[0].length),color:$('white').value});}
 else out.push({text:body,color:$('white').value});return out;
 }
 if(line.type!=='information')return segments(line.text,color);
 const label=line.text.match(/^(\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(\[(?:info|information)\])/i);
 if(!label)return segments(line.text,color);
 const out=[];if(label[1])out.push({text:label[1],color:$('white').value});
 out.push({text:label[2],color:$('infoLabel').value});
 const body=line.text.slice(label[0].length),re=/[/.](?:anim\s+stop|stop)\b|\/[a-z][a-z0-9_]*/gi;
 let last=0,match;while((match=re.exec(body))){out.push({text:restoreLiteralQuotes(body.slice(last,match.index)),color:$('white').value});out.push({text:match[0],color:$('command').value});last=re.lastIndex;}
 out.push({text:restoreLiteralQuotes(body.slice(last)),color:$('white').value});return out;
}
function inlineActionSegments(line,color){
 if(line.type==='radio'||line.type==='radioDark'){
  const match=line.text.match(/^((?:\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(?:\*\*\s*\[S:\s*\d+\s*\|\s*CH:[^\]\r\n]*\]|\[(?:radio(?:\s*[-:]?\s*(?:dark|low|light))?|r)\](?:\s*\[(?:dark|low)\])?)\s*)([\s\S]*)$/i);
  if(match){
   const prefix=segments(match[1],color),body=match[2];
   // A leading /me marker after the channel prefix makes the whole body RP.
   if(/^\*(?!\*)/.test(body))return [...prefix,...segments(body,$('action').value)];
   return [...prefix,...inlineActionSegments({...line,type:'speech',text:body},color)];
  }
 }

 if(line.type==='alert'){
  const marker=line.text.match(/^(\[\d{1,2}:\d{2}(?::\d{2})?\]\s*)?(\[!\])/);
  if(marker){const out=[];if(marker[1])out.push({text:marker[1],color:$('white').value});out.push({text:marker[2],color:$('alert').value});out.push(...inlineActionSegments({...line,type:'speech',text:line.text.slice(marker[0].length)},$('white').value));return out;}
 }
 const leading=rpFirstParts(line.text);
 if(leading){const out=[],stamp=line.text.match(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/);if(stamp)out.push({text:stamp[0],color});out.push(...segments('* ',$('action').value));for(const part of leading.parts)out.push(...segments(part.text,part.action?$('action').value:color));return out;}

 if(!['speech','low','lower','phone','shout','whisper','carWhisper'].includes(line.type))return styledSegments(line,color);
 const re=/(?<!\*)\*([^*]+?)\*(?!\*)/g,out=[];let last=0,match;
 while((match=re.exec(line.text))){
 out.push(...styledSegments({...line,text:line.text.slice(last,match.index)},color));
 out.push(...segments(match[1],$('action').value));last=re.lastIndex;
 }
 if(!last)return styledSegments(line,color);
 out.push(...styledSegments({...line,text:line.text.slice(last)},color));return out;
}
function redactSegments(parts,initial=false){
 let hidden=initial;const out=[];
 for(const part of parts){const chunks=part.text.split('÷');chunks.forEach((text,index)=>{if(index)hidden=!hidden;if(text)out.push({...part,text,redacted:hidden})});}
 return out;
}
const sampGlyphCache=new Map();
function italicSegments(parts){
 const out=[];
 for(const part of parts){
  const re=/(?<![\w/:])\/([^/\r\n]*?\S)\/(?![\w/])/g;let last=0,m;
  while((m=re.exec(part.text))){if(m.index>last)out.push({...part,text:part.text.slice(last,m.index)});out.push({...part,text:m[1],italic:true});last=re.lastIndex;}
  if(last<part.text.length)out.push({...part,text:part.text.slice(last)});
 }
 return out;
}
function chatTextWidth(c,text,italic=false){const original=c.font;if(italic)c.font='italic '+original;const width=c.measureText(text).width;c.font=original;return width}
function paintSampText(c,seg,x,y,size){
 const edge=c.lineWidth?Math.max(1,Math.round(c.lineWidth/2)):0,pad=edge+2,key=JSON.stringify([c.font,seg.text,seg.color,edge,$('font').value]);
 let glyph=sampGlyphCache.get(key);
 if(!glyph){
  const mask=document.createElement('canvas');mask.width=Math.max(1,Math.ceil(c.measureText(seg.text).width)+(seg.italic?Math.ceil(size*0.4):0)+pad*2);mask.height=Math.ceil(size*1.6)+pad*2;
  const m=mask.getContext('2d');m.font=c.font;m.textBaseline='top';m.fillStyle='#fff';m.fillText(seg.text,pad,pad);
  const pixels=m.getImageData(0,0,mask.width,mask.height);
  for(let i=3;i<pixels.data.length;i+=4){const alpha=sampEdgeAlpha(pixels.data[i]);pixels.data[i]=$('font').value==='SAMP'?sampHeavyAlpha(alpha):alpha;}
  m.putImageData(pixels,0,0);
  glyph=document.createElement('canvas');glyph.width=mask.width;glyph.height=mask.height;const g=glyph.getContext('2d');
  if(edge){for(let dy=-edge;dy<=edge;dy++)for(let dx=-edge;dx<=edge;dx++)if(Math.abs(dx)+Math.abs(dy)<=edge)g.drawImage(mask,dx,dy);g.globalCompositeOperation='source-in';g.fillStyle='#000';g.fillRect(0,0,glyph.width,glyph.height);g.globalCompositeOperation='source-over';}
  m.globalCompositeOperation='source-in';m.fillStyle=seg.color;m.fillRect(0,0,mask.width,mask.height);g.drawImage(mask,0,0);
  if(sampGlyphCache.size>=1500)sampGlyphCache.clear();sampGlyphCache.set(key,glyph);
 }
 c.save();c.drawImage(glyph,Math.round(x)-pad,Math.round(y)-pad);c.restore();
}
function sampHeavyAlpha(alpha){return alpha===0?0:Math.round(255*Math.pow(alpha/255,0.48))}
function sampEdgeAlpha(alpha){return Math.round(Math.max(0,Math.min(1,(alpha-25)/210))*255)}
function paintLineBackdrop(c,row,x,y,size){
 if(!row.length)return;
 const width=Math.max(...row.map(seg=>seg.x+chatTextWidth(c,seg.text,seg.italic)));
 if(!width)return;
 c.save();c.fillStyle='#000';c.fillRect(Math.floor(x)-3,Math.floor(y)-1,Math.ceil(width)+6,Math.ceil(size)+3);c.restore();
}
function sampDisplayColor(color){
 if($('font').value!=='SAMP'||!/^#[0-9a-f]{6}$/i.test(color))return color;
 return '#'+color.slice(1).match(/../g).map(part=>Math.round(parseInt(part,16)*0.94).toString(16).padStart(2,'0')).join('');
}
function paintChatSegment(c,seg,x,y,size){
 c.save();if(seg.italic)c.font='italic '+c.font;
 try{paintChatSegmentRaw(c,seg,x,y,size)}finally{c.restore()}
}
function paintChatSegmentRaw(c,seg,x,y,size){
 seg={...seg,color:sampDisplayColor(seg.color)};
 if(seg.redacted){
  const mode=$('censorMode').value,w=chatTextWidth(c,seg.text),h=size+3;
  if(mode==='invisible')return;
  c.save();
  if(mode==='mosaic'){
   const tile=Math.max(3,Math.round(size/3)),pad=Math.ceil(c.lineWidth/2)+1;
   const source=document.createElement('canvas');source.width=Math.max(1,Math.ceil(w)+pad*2);source.height=Math.ceil(h)+pad*2;
   const sc=source.getContext('2d');sc.font=c.font;sc.textBaseline=c.textBaseline;sc.lineJoin=c.lineJoin;sc.lineWidth=c.lineWidth;sc.strokeStyle=c.strokeStyle;sc.fillStyle=seg.color;
   if(sc.lineWidth)sc.strokeText(seg.text,pad,pad);sc.fillText(seg.text,pad,pad);
   const pixels=document.createElement('canvas');pixels.width=Math.max(1,Math.ceil(source.width/tile));pixels.height=Math.max(1,Math.ceil(source.height/tile));
   pixels.getContext('2d').drawImage(source,0,0,pixels.width,pixels.height);
   c.imageSmoothingEnabled=false;c.drawImage(pixels,x-pad,y-pad,source.width,source.height);
  }else if(mode==='blur'){
   c.filter=`blur(${Math.max(3,size*0.3)}px)`;c.fillStyle=seg.color;if(c.lineWidth)c.strokeText(seg.text,x,y);c.fillText(seg.text,x,y);
  }else{c.fillStyle='#000';c.fillRect(x-0.5,y-1,w+1,h);}
  c.restore();return;
 }
 if($('font').value==='SAMP'){paintSampText(c,seg,x,y,size);return;}

 if(c.lineWidth)c.strokeText(seg.text,x,y);c.fillStyle=seg.color;c.fillText(seg.text,x,y);
}
$('copyRedaction').onclick=async()=>{try{await navigator.clipboard.writeText('÷');status('Copied ÷ — wrap text in ÷…÷ to apply the selected censor style.')}catch{const input=$('redactionSymbol');input.hidden=false;input.select();status('Select and copy the ÷ symbol.')}};
function layout(lines,w){ctx.font=font();let rows=[];for(const line of lines){let color=dialogueColor(line);let row=[],x=0;for(const seg of redactSegments(italicSegments(inlineActionSegments(line,color)),line.redactStart)){ctx.font=(seg.italic?'italic ':'')+font();for(const word of seg.text.split(/(\s+)/)){let chunks=[word];if(chatTextWidth(ctx,word)>w){chunks=[];let chunk='';for(const char of word){if(chatTextWidth(ctx,chunk+char)>w&&chunk){chunks.push(chunk);chunk=''}chunk+=char}if(chunk)chunks.push(chunk)}for(const chunk of chunks){let width=chatTextWidth(ctx,chunk);if(x+width>w&&x){rows.push(row);row=[];x=0}row.push({text:chunk,color:seg.color,redacted:seg.redacted,italic:seg.italic,x});x+=width}}}rows.push(row)}return rows}
function chatOrigin(){
 if(pos)return pos;
 const size=textSize(),gap=lineGap();
 const blockHeight=drawn.length?drawn.length*size+(drawn.length-1)*gap:0;
 const offset=Math.max(0,+$('textOffset').value||0);
 return {x:offset,y:$('textAnchor').value==='bottom'?Math.max(0,canvas.height-offset-blockHeight):offset};
}
function renderSingle(){let w=Math.max(80,Math.min(6000,+$('width').value||1100)),pad=Math.max(0,+$('padding').value||0),size=textSize(),gap=lineGap();let raw=$('text').value,redacting=false;let lines=raw?raw.split(/\r?\n/).map(line=>{const parsed=parse(line.replace(/\t/g,'    '));parsed.redactStart=redacting;if((line.match(/÷/g)||[]).length%2)redacting=!redacting;return parsed;}).filter(line=>!line.text.trim()||!hidden.has(line.type)):[];const wrap=Math.max(10,Math.min(100,+$('wrapWidth').value||100));drawn=layout(lines,Math.max(1,(w-pad*2)*wrap/100));$('wrapOutput').textContent=wrap+'%';let h=Math.max(80,pad*2+drawn.length*(size+gap));let fixedHeight=+$('height').value;canvas.width=w;canvas.height=fixedHeight?Math.max(80,Math.min(6000,fixedHeight)):image?Math.round(image.height*w/image.width):h;ctx.clearRect(0,0,canvas.width,canvas.height);if(image){let fit=Math.max(canvas.width/image.width,canvas.height/image.height);let zoom=Math.max(0.1,Math.min(5,(+$('backgroundZoom').value||100)/100));let iw=image.width*fit*zoom,ih=image.height*fit*zoom;ctx.drawImage(image,(canvas.width-iw)/2+(+$('backgroundX').value||0),(canvas.height-ih)/2+(+$('backgroundY').value||0),iw,ih);}else if(!$('transparent').checked){ctx.fillStyle=$('bg').value;ctx.fillRect(0,0,canvas.width,canvas.height)}ctx.font=font();ctx.textBaseline='top';ctx.lineJoin='round';let origin=chatOrigin();ctx.lineWidth=outlineWidth();ctx.strokeStyle='#000';if($('textBackdrop').checked)drawn.forEach((row,i)=>paintLineBackdrop(ctx,row,origin.x,origin.y+i*(size+gap),size));drawn.forEach((row,i)=>row.forEach(seg=>{let x=origin.x+seg.x,y=origin.y+i*(size+gap);paintChatSegment(ctx,seg,x,y,size)}));$('count').textContent=lines.length+' lines';$('dimensions').textContent=canvas.width+' × '+canvas.height+' px';$('sizeout').textContent=size+' px';$('empty').hidden=lines.length>0||!!image;canvas.style.display=lines.length||image?'block':'none';if(!buildingLayers){saveDraft();updateChatOutline();queueJPEGPreview();}}
function saveDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(()=>{try{localStorage.setItem('chatlog-studio',JSON.stringify(state()))}catch{}},300)}
function scheduleRender(){if(renderFrame!==null)return;renderFrame=requestAnimationFrame(()=>{renderFrame=null;render()})}
ids.filter(id=>!['exportFormat','jpegQuality','jpegMatte'].includes(id)).forEach(id=>$(id).addEventListener('input',scheduleRender));
$('jpegMatte').addEventListener('input',()=>{queueJPEGPreview();saveDraft()});
for(const id of ['textAnchor','textOffset'])$(id).addEventListener('input',()=>{pos=null;scheduleRender()});
$('preset800').onclick=()=>{$('width').value=800;$('height').value=600;$('scale').value='1';render();status('Canvas set to 800 × 600. Export at 1× for exactly this size.')};
$('presetauto').onclick=()=>{$('height').value='';render()};
$('example').onclick=()=>{$('text').value=sample;render()};
function download(blob,name){let url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function exportCanvas(jpeg,preview=false){
 const out=document.createElement('canvas'),scale=preview?Math.min(1,1000/Math.max(canvas.width,canvas.height)):+$('scale').value;
 out.width=canvas.width*scale;out.height=canvas.height*scale;
 const output=out.getContext('2d');
 if(jpeg){output.fillStyle=$('jpegMatte').value;output.fillRect(0,0,out.width,out.height)}
 output.drawImage(canvas,0,0,out.width,out.height);return out;
}
function queueJPEGPreview(){
 clearTimeout(jpegPreviewTimer);++jpegPreviewRevision;
 $('jpegPreview').hidden=true;$('jpegPreview').removeAttribute('src');
 if(jpegPreviewURL){URL.revokeObjectURL(jpegPreviewURL);jpegPreviewURL=null}
}
$('scale').addEventListener('change',queueJPEGPreview);
function jpegLevel(value){return Math.max(0,Math.min(12,Math.round(Number(value)||0)))}
function exportUI(){
 const jpeg=$('exportFormat').value==='jpeg',q=jpegLevel($('jpegQuality').value);
 const tier=q<=4?'Low':q<=7?'Medium':q<=9?'High':'Maximum';
 $('jpegOptions').hidden=true;$('jpegMatteControl').hidden=!jpeg;$('exportChoice').value=jpeg?'jpeg-'+q:'png';$('jpegSlider').value=q;$('qualityLabel').textContent=q+' · '+tier.toUpperCase();
 $('jpegTier').value=q<=4?'4':q<=7?'7':q<=9?'9':'12';
 $('download').textContent=jpeg?'Export JPEG ↓':'Export PNG ↓';
 $('exportHint').textContent=jpeg?'JPEG · quality '+q+'/12 · '+tier:'Lossless PNG. No watermark.';
 queueJPEGPreview();saveDraft();
}
$('exportFormat').addEventListener('change',exportUI);
$('jpegQuality').addEventListener('input',exportUI);
$('jpegQuality').addEventListener('change',()=>{$('jpegQuality').value=jpegLevel($('jpegQuality').value);exportUI()});
$('jpegSlider').oninput=e=>{$('jpegQuality').value=e.target.value;exportUI()};
$('jpegTier').onchange=e=>{$('jpegQuality').value=e.target.value;exportUI()};
$('download').onclick=()=>{
 if(!sceneHasContent())return status('Add some chat lines first.');
 const jpeg=$('exportFormat').value==='jpeg',q=jpegLevel($('jpegQuality').value),out=exportCanvas(jpeg),historySnapshot=captureChatHistory();
 out.toBlob(b=>{if(!b)return status('Export failed. Please try again.');const filename='chatlog-'+Date.now()+(jpeg?'.jpg':'.png');download(b,filename);const historySaved=saveChatHistory(historySnapshot,filename);status((jpeg?'JPEG exported · quality '+q+'/12':'PNG exported')+(historySaved?' · Chatlogs saved to history':' · Could not save history: browser storage is full or unavailable. Recent text could not be saved.'))},jpeg?'image/jpeg':'image/png',jpeg?q/12:undefined);
};
$('save').onclick=()=>{download(new Blob([JSON.stringify({version:1,settings:state(),image:imageData,pos,hidden:[...hidden]})],{type:'application/json'}),'chatlog-project.json');status('Project downloaded')};$('open').onclick=()=>$('project').click();
function setImage(data){return new Promise((resolve,reject)=>{let img=new Image();img.onload=()=>{if(img.width>6000||img.height>6000){reject(Error('Please use a screenshot up to 6000 × 6000 pixels.'));return}image=img;imageData=data;render();resolve()};img.onerror=()=>reject(Error('Could not read this image.'));img.src=data})}
$('project').onchange=async e=>{try{let p=JSON.parse(await e.target.files[0].text());if(p.version!==1||!p.settings)throw Error('Please choose a Filthlines Chatlog Editor project.');load(p.settings);pos=p.pos||null;hidden=new Set(p.hidden||[]);[...$('filters').querySelectorAll('input')].forEach((x,i)=>x.checked=!hidden.has(types[i]));image=null;imageData=null;if(p.image)await setImage(p.image);render();exportUI();status('Project opened')}catch(err){status(err.message)}e.target.value=''};
async function importScreenshot(file){
 if(!file)return;
 if(!/^image\/(?:png|jpeg|webp|gif|bmp|avif)$/.test(file.type)){status('Choose an image file: PNG, JPG, WebP, GIF, BMP or AVIF.');return;}
 try{
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read this file.'));reader.readAsDataURL(file)});
 await setImage(data);pos=null;$('backgroundZoom').value=100;$('backgroundX').value=0;$('backgroundY').value=0;render();status('Screenshot added. Canvas dimensions preserved. Scroll on the focused preview to zoom the background.');
 }catch(err){status(err.message)}
}
$('image').onchange=e=>{importScreenshot(e.target.files[0]);e.target.value=''};
for(const zone of [$('stage'),document.querySelector('.upload')]){
 zone.addEventListener('dragover',e=>{if(![...e.dataTransfer.types].includes('Files'))return;e.preventDefault();e.dataTransfer.dropEffect='copy';zone.classList.add('dragover')});
 zone.addEventListener('dragleave',e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('dragover')});
 zone.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();zone.classList.remove('dragover');const files=[...e.dataTransfer.files];const file=files.find(f=>f.type.startsWith('image/'));if(file)importScreenshot(file);else status('Drop an image file here.');});
}
// Keep image drops from navigating away from the editor.
window.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault()});
window.addEventListener('drop',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault()});
$('remove').onclick=()=>{const currentHeight=canvas.height;image=null;imageData=null;if(!$('height').value)$('height').value=currentHeight;$('backgroundZoom').value=100;$('backgroundX').value=0;$('backgroundY').value=0;render();status('Background image removed')};$('reset').onclick=()=>{pos=null;render()};
function updateChatOutline(){
 const box=$('chatDragOutline');
 box.hidden=!(drag&&drag.mode==='text'&&drawn.length);
 if(box.hidden)return;
 ctx.font=font();
 const width=drawn.reduce((max,row)=>Math.max(max,...row.map(seg=>seg.x+chatTextWidth(ctx,seg.text,seg.italic))),0);
 const size=textSize(),step=size+lineGap(),margin=6;
 const origin=chatOrigin();
 box.style.left=((origin.x-margin)/canvas.width*100)+'%';
 box.style.top=((origin.y-margin)/canvas.height*100)+'%';
 box.style.width=((width+margin*2)/canvas.width*100)+'%';
 box.style.height=(((drawn.length-1)*step+size+margin*2)/canvas.height*100)+'%';
}
function hitChat(point){
 const origin=chatOrigin();
 const size=textSize(),step=size+lineGap(),margin=5;
 ctx.font=font();
 return drawn.some((row,i)=>{
 const width=row.reduce((max,seg)=>Math.max(max,seg.x+chatTextWidth(ctx,seg.text)),0);
 return width>0&&point.x>=origin.x-margin&&point.x<=origin.x+width+margin&&point.y>=origin.y+i*step-margin&&point.y<=origin.y+i*step+size+margin;
 });
}
$('resetBackground').onclick=()=>{$('backgroundX').value=0;$('backgroundY').value=0;render();status('Background centered')};

$('stage').addEventListener('wheel',e=>handleLayerWheel(e),{passive:false});
$('resetZoom').onclick=()=>{$('backgroundZoom').value=100;render();status('Background zoom reset to 100%')};

// LAYER_ENGINE
let layers=[],selectedLayerId=null,chatLayerId=null,imageLayerId=null,buildingLayers=false,layerCounter=0,pendingNewImage=false;
const chatKeys=['quoteSpeech','textBelowImage','textBackdrop','censorMode','textAnchor','textOffset','wrapWidth','character','phonePartner','text','timestamps','font','size','spacing','outline','padding','bold',...Object.keys(colors).filter(k=>k!=='bg')];
function uid(){return 'layer-'+Date.now().toString(36)+'-'+(++layerCounter)}
function selectedLayer(){return layers.find(l=>l.id===selectedLayerId)}
function chatLayer(){return layers.find(l=>l.id===chatLayerId&&l.type==='chat')}
function imageLayer(){return layers.find(l=>l.id===imageLayerId&&l.type==='image')}
function chatSettings(){const s=state();return Object.fromEntries(chatKeys.map(k=>[k,s[k]]))}
function syncLayers(){
 const chat=chatLayer();if(chat){chat.settings=chatSettings();chat.pos=pos?{...pos}:null;chat.hidden=[...hidden]}
 const img=imageLayer();if(img){img.x=+$('backgroundX').value||0;img.y=+$('backgroundY').value||0;img.zoom=+$('backgroundZoom').value||100;}
}
function serializeLayers(includeImages=true){syncLayers();return {version:2,settings:state(),selectedLayerId,chatLayerId,imageLayerId,layers:layers.map(l=>l.type==='chat'?{id:l.id,type:l.type,name:l.name,visible:l.visible,opacity:l.opacity,settings:l.settings,pos:l.pos,hidden:l.hidden}:{id:l.id,type:l.type,name:l.name,visible:l.visible,opacity:l.opacity,x:l.x,y:l.y,zoom:l.zoom,mosaic:l.mosaic||0,crop:l.crop||null,effects:{...l.effects},data:includeImages?l.data:null})}}
function sceneHasContent(){return layers.some(l=>l.visible&&(l.type==='image'?!!l.img:!!l.settings.text.trim()))}
function selectLayer(id,save=true){
 if(save)syncLayers();const layer=layers.find(l=>l.id===id);if(!layer)return;selectedLayerId=id;
 if(layer.type==='chat'){chatLayerId=id;load(layer.settings);pos=layer.pos?{...layer.pos}:null;hidden=new Set(layer.hidden||[]);[...$('filters').querySelectorAll('input')].forEach((input,i)=>input.checked=!hidden.has(types[i]));}
 else{imageLayerId=id;image=layer.img;imageData=layer.data;$('backgroundX').value=layer.x||0;$('backgroundY').value=layer.y||0;$('backgroundZoom').value=layer.zoom||100;}
 for(const key of chatKeys)$(key).disabled=layer.type!=='chat';
 $('text').disabled=false;$('text').readOnly=layer.type!=='chat';
 for(const key of ['backgroundX','backgroundY','backgroundZoom','resetZoom','resetBackground'])$(key).disabled=layer.type!=='image';
 $('imageEffectsControl').hidden=layer.type!=='image';syncImageEffectControl(layer);$('imageCropTools').hidden=layer.type!=='image';$('imageMosaicControl').hidden=layer.type!=='image';$('imageMosaic').disabled=layer.type!=='image';$('imageMosaic').value=layer.mosaic||0;$('imageMosaicOutput').textContent=layer.mosaic?layer.mosaic+' px':'Off';
 $('layerName').value=layer.name;$('layerOpacity').value=layer.opacity??100;$('opacityOutput').textContent=(layer.opacity??100)+'%';
 $('layerHint').textContent=layer.type==='chat'?'Editing this chat layer. Use the text and style controls below.':'Editing this image layer. Drag it, or use position and zoom controls below.';
 updateLayerList();render();
}
function updateLayerList(){
 const list=$('layerList');list.replaceChildren();
 [...layers].reverse().forEach(layer=>{const row=document.createElement('div');row.className='layer-row'+(layer.id===selectedLayerId?' selected':'');
 const eye=document.createElement('button');eye.className='visibility';eye.textContent=layer.visible?'Show':'Hidden';eye.setAttribute('aria-label',(layer.visible?'Hide ':'Show ')+layer.name);eye.onclick=()=>{layer.visible=!layer.visible;updateLayerList();render()};
 const select=document.createElement('button');select.className='layer-select';select.textContent=(layer.type==='chat'?'T · ':'▧ · ')+layer.name;select.setAttribute('aria-pressed',String(layer.id===selectedLayerId));select.onclick=()=>selectLayer(layer.id);
 row.append(eye,select);list.append(row);
 });
 const layer=selectedLayer(),i=layers.indexOf(layer);$('layerUp').disabled=i<0||i===layers.length-1;$('layerDown').disabled=i<=0;
}
function newChat(){syncLayers();const settings=chatSettings();settings.text='';const layer={id:uid(),type:'chat',name:'Chat '+(layers.filter(l=>l.type==='chat').length+1),visible:true,opacity:100,settings,pos:null,hidden:[]};layers.push(layer);selectLayer(layer.id,false)}
function removeLayer(id=selectedLayerId){
 syncLayers();const removed=layers.find(l=>l.id===id);if(!removed)return;layers=layers.filter(l=>l.id!==id);
 if(removed.type==='chat'&&chatLayerId===id){chatLayerId=null;pos=null;drawn=[];const other=layers.find(l=>l.type==='chat');if(other){chatLayerId=other.id;load(other.settings);pos=other.pos||null;hidden=new Set(other.hidden||[])}}
 if(removed.type==='image'&&imageLayerId===id){imageLayerId=null;image=null;imageData=null;const other=layers.find(l=>l.type==='image');if(other){imageLayerId=other.id;image=other.img;imageData=other.data;$('backgroundX').value=other.x;$('backgroundY').value=other.y;$('backgroundZoom').value=other.zoom}}
 if(!layers.length){newChat();return}selectLayer(layers.at(-1).id,false);status('Layer removed');
}
function moveLayer(direction){syncLayers();const index=layers.findIndex(l=>l.id===selectedLayerId),target=index+direction;if(target<0||target>=layers.length)return;[layers[index],layers[target]]=[layers[target],layers[index]];updateLayerList();render()}
let imageViewportHeight=0;
function imageCropRect(layer){const c=layer.crop||{},iw=layer.img.width,ih=layer.img.height;const x=Math.max(0,Math.min(iw-1,Number(c.x)||0)),y=Math.max(0,Math.min(ih-1,Number(c.y)||0));return {x,y,width:Math.max(1,Math.min(iw-x,Number(c.width)||iw)),height:Math.max(1,Math.min(ih-y,Number(c.height)||ih))}}
function imageBounds(layer,w=canvas.width,h=imageViewportHeight||canvas.height){const crop=imageCropRect(layer),scale=(layer.crop?Math.min(w/crop.width,h/crop.height):Math.max(w/crop.width,h/crop.height))*(layer.zoom||100)/100;const width=crop.width*scale,height=crop.height*scale;return {x:(w-width)/2+(layer.x||0),y:(h-height)/2+(layer.y||0),width,height}}
function imageEffectValues(layer){const e=layer.effects||{};return Object.fromEntries(['grayscale','negative','vignette'].map(k=>[k,Math.max(0,Math.min(100,Number(e[k])||0))]))}
function syncImageEffectControl(layer=selectedLayer()){const amount=layer?.type==='image'?imageEffectValues(layer)[$('imageEffect').value]:0;$('imageEffectStrength').value=amount;$('imageEffectOutput').textContent=amount+'%'}
function imageEffectSource(layer){
 const effects=imageEffectValues(layer),crop=imageCropRect(layer);
 if(!Object.values(effects).some(Boolean))return {img:layer.img,crop};
 const key=JSON.stringify([crop,effects]);
 if(layer.effectCacheKey!==key||layer.effectCacheImage!==layer.img){
 const out=document.createElement('canvas');out.width=Math.ceil(crop.width);out.height=Math.ceil(crop.height);const c=out.getContext('2d');
 c.filter='grayscale('+effects.grayscale+'%) invert('+effects.negative+'%)';c.drawImage(layer.img,crop.x,crop.y,crop.width,crop.height,0,0,out.width,out.height);c.filter='none';
 if(effects.vignette){c.save();c.globalCompositeOperation='source-atop';c.scale(out.width/2,out.height/2);const g=c.createRadialGradient(1,1,.25,1,1,1.42);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(.55,'rgba(0,0,0,'+(effects.vignette/100*.3)+')');g.addColorStop(1,'rgba(0,0,0,'+(effects.vignette/100)+')');c.fillStyle=g;c.fillRect(0,0,2,2);c.restore();}
 layer.effectCache=out;layer.effectCacheKey=key;layer.effectCacheImage=layer.img;
 }
 return {img:layer.effectCache,crop:{x:0,y:0,width:layer.effectCache.width,height:layer.effectCache.height}};
}
function paintLayer(c,layer){if(!layer.visible)return;c.save();c.globalAlpha=(layer.opacity??100)/100;if(layer.type==='image'&&layer.img){const b=imageBounds(layer),source=imageEffectSource(layer),crop=source.crop;const block=Math.max(0,Math.min(64,Number(layer.mosaic)||0));
 if(block>0){
  const width=Math.max(1,Math.ceil(b.width/block)),height=Math.max(1,Math.ceil(b.height/block)),key=width+':'+height+':'+JSON.stringify([crop,imageEffectValues(layer),layer.crop]);
  if(layer.mosaicCacheKey!==key||layer.mosaicCacheImage!==layer.img){const small=document.createElement('canvas');small.width=width;small.height=height;const sc=small.getContext('2d');sc.drawImage(source.img,crop.x,crop.y,crop.width,crop.height,0,0,width,height);layer.mosaicCache=small;layer.mosaicCacheKey=key;layer.mosaicCacheImage=layer.img;}
  c.imageSmoothingEnabled=false;c.drawImage(layer.mosaicCache,b.x,b.y,b.width,b.height);
 }else c.drawImage(source.img,crop.x,crop.y,crop.width,crop.height,b.x,b.y,b.width,b.height)}else if(layer.cache)c.drawImage(layer.cache,0,layer.panelY||0);c.restore()}
function render(){
 if(buildingLayers)return;syncLayers();buildingLayers=true;
 const original=state(),originalPos=pos,originalHidden=hidden,originalImage=image,originalImageData=imageData;
 let w=Math.max(80,Math.min(6000,+$('width').value||1100)),h=+$('height').value;
 if(!h){if(originalImage){const activeImage=imageLayer(),crop=activeImage?.img?imageCropRect(activeImage):{width:originalImage.width,height:originalImage.height};h=Math.round(crop.height*w/crop.width);}else{renderSingle();h=canvas.height}}
 h=Math.max(80,Math.min(6000,h));
 imageViewportHeight=h;let panelHeight=0;
 let selectedRows=[];
 for(const layer of layers){if(layer.type!=='chat')continue;
 const key=JSON.stringify([layer.settings,layer.pos,layer.hidden,w,h]);
 const below=!!layer.settings.textBelowImage;
 if(layer.cacheKey!==key){load(layer.settings);$('width').value=w;$('height').value=h;pos=layer.pos||null;hidden=new Set(layer.hidden||[]);image=null;imageData=null;$('transparent').checked=true;
 if(below){const inset=Math.max(2,+$('textOffset').value||0);$('padding').value=Math.max(+$('padding').value||0,inset);pos={x:inset,y:inset};renderSingle();const contentHeight=drawn.length?drawn.length*textSize()+(drawn.length-1)*lineGap():0;layer.panelHeight=contentHeight?Math.ceil(contentHeight+inset*2+2):0;$('height').value=Math.max(80,layer.panelHeight);renderSingle();}
 else renderSingle();
 layer.rows=drawn;layer.cache=document.createElement('canvas');layer.cache.width=w;layer.cache.height=below?layer.panelHeight:canvas.height;layer.cache.getContext('2d').drawImage(canvas,0,0);
 // Text layers must remain transparent, independently of the canvas background.
 layer.cacheKey=key;layer.origin=chatOrigin();ctx.font=font();layer.bounds={x:layer.origin.x,y:layer.origin.y,width:drawn.reduce((max,row)=>Math.max(max,...row.map(seg=>seg.x+chatTextWidth(ctx,seg.text,seg.italic))),0),height:drawn.length?(drawn.length-1)*(textSize()+lineGap())+(textSize()):0};
 }
 layer.panelY=below&&layer.visible&&layer.rows?.length?h+panelHeight:0;
 if(layer.panelY){layer.bounds.y=layer.origin.y+layer.panelY;panelHeight+=layer.cache.height;}else if(layer.bounds)layer.bounds.y=layer.origin.y;
 if(layer.id===chatLayerId)selectedRows=layer.rows||[];
 }
 load(original);pos=originalPos;hidden=originalHidden;image=originalImage;imageData=originalImageData;drawn=selectedRows;
 canvas.width=w;canvas.height=h+panelHeight;ctx.clearRect(0,0,w,canvas.height);if(!$('transparent').checked){ctx.fillStyle=$('bg').value;ctx.fillRect(0,0,w,h)}
 ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();for(const layer of layers)if(!layer.settings?.textBelowImage)paintLayer(ctx,layer);ctx.restore();
 if(panelHeight){ctx.fillStyle='#000000';ctx.fillRect(0,h,w,panelHeight);for(const layer of layers)if(layer.panelY)paintLayer(ctx,layer);}
 $('count').textContent=(chatLayer()?.settings.text.split(/\r?\n/).length||0)+' lines · '+layers.length+' layers';$('dimensions').textContent=w+' × '+canvas.height+' px';$('sizeout').textContent=$('size').value+' px';$('wrapOutput').textContent=$('wrapWidth').value+'%';$('empty').hidden=sceneHasContent();canvas.style.display=sceneHasContent()?'block':'none';
 buildingLayers=false;saveDraft();updateChatOutline();queueJPEGPreview();
}
function saveDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(()=>{const project=serializeLayers(true);try{localStorage.setItem('chatlog-studio',JSON.stringify(serializeLayers(false)))}catch{}writeImageDraft(project).catch(()=>status('Text draft saved. Image autosave unavailable; use Save Project to keep your images.'));},600)}
function decodeImage(data){return new Promise((resolve,reject)=>{if(typeof data!=='string'||!/^data:image\//.test(data))return reject(Error('Invalid image data'));const img=new Image();img.onload=()=>img.width<=6000&&img.height<=6000?resolve(img):reject(Error('Use images up to 6000 × 6000 pixels.'));img.onerror=()=>reject(Error('Could not read image.'));img.src=data})}
async function importScreenshot(file){
 if(!file||!file.type.startsWith('image/'))return status('Choose an image file.');
 try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)}),img=await decodeImage(data);syncLayers();
 const layer={id:uid(),type:'image',name:file.name,visible:true,opacity:100,img,data,x:0,y:0,zoom:100};
 // Background images begin below chat layers; ordering can be changed in the panel.
 const firstChat=layers.findIndex(l=>l.type==='chat');layers.splice(firstChat<0?layers.length:firstChat,0,layer);selectLayer(layer.id,false);status('Image layer added. Canvas dimensions unchanged.');
 }catch(err){status(err.message||'Could not open image.')}
}
async function openLayerProject(p){
 if(!p||![1,2].includes(p.version)||!p.settings)throw Error('Choose an editor project file.');
 // Decode everything before replacing the current scene.
 const incoming=[];
 if(p.version===2){if(!Array.isArray(p.layers)||p.layers.length>100)throw Error('Invalid layer list.');for(const raw of p.layers){if(!['chat','image'].includes(raw.type))continue;const layer={...raw,id:uid(),visible:raw.visible!==false,opacity:Math.max(0,Math.min(100,Number(raw.opacity??100)))};layer.oldId=raw.id;if(layer.type==='image'){if(!raw.data)continue;layer.img=await decodeImage(raw.data)}else{layer.settings={...chatSettings(),...raw.settings};layer.hidden=raw.hidden||[];}incoming.push(layer)}}
 else{if(p.image)incoming.push({id:uid(),type:'image',name:'Background',visible:true,opacity:100,data:p.image,img:await decodeImage(p.image),x:+p.settings.backgroundX||0,y:+p.settings.backgroundY||0,zoom:+p.settings.backgroundZoom||100});incoming.push({id:uid(),type:'chat',name:'Chat 1',visible:true,opacity:100,settings:{...chatSettings(),...p.settings},pos:p.pos||null,hidden:p.hidden||[]})}
 load(p.settings);layers=incoming;chatLayerId=null;imageLayerId=null;image=null;imageData=null;pos=null;hidden=new Set();
 const chat=layers.find(l=>l.type==='chat');if(chat){chatLayerId=chat.id;load(chat.settings);pos=chat.pos||null;hidden=new Set(chat.hidden||[])}
 const img=layers.find(l=>l.type==='image');if(img){imageLayerId=img.id;image=img.img;imageData=img.data;$('backgroundX').value=img.x;$('backgroundY').value=img.y;$('backgroundZoom').value=img.zoom}
 if(!layers.length)newChat();else selectLayer((layers.find(l=>l.oldId===p.selectedLayerId)||chat||layers.at(-1)).id,false);exportUI();
}
$('save').onclick=()=>{download(new Blob([JSON.stringify(serializeLayers(true))],{type:'application/json'}),'filthlines-project.json');status('All layers saved. This file includes original images and unredacted text.')};
$('project').onchange=async e=>{try{const p=JSON.parse(await e.target.files[0].text());await openLayerProject(p);status('Layered project opened')}catch(err){status(err.message)}e.target.value=''};
$('addChatLayer').onclick=newChat;$('addImageLayer').onclick=()=>$('image').click();
$('layerName').oninput=()=>{const layer=selectedLayer();if(layer){layer.name=$('layerName').value;updateLayerList();saveDraft()}};
$('imageMosaic').oninput=()=>{const layer=selectedLayer();if(layer?.type!=='image')return;layer.mosaic=Math.max(0,Math.min(64,+$('imageMosaic').value||0));$('imageMosaicOutput').textContent=layer.mosaic?layer.mosaic+' px':'Off';scheduleRender()};
$('layerOpacity').oninput=()=>{const layer=selectedLayer();if(layer){layer.opacity=+$('layerOpacity').value;$('opacityOutput').textContent=layer.opacity+'%';scheduleRender()}};
$('layerUp').onclick=()=>moveLayer(1);$('layerDown').onclick=()=>moveLayer(-1);$('deleteLayer').onclick=()=>removeLayer();
$('duplicateLayer').onclick=()=>{syncLayers();const layer=selectedLayer();if(!layer)return;const copy={...layer,id:uid(),name:layer.name+' copy',cache:null,cacheKey:null};if(layer.type==='chat'){copy.settings={...layer.settings};copy.hidden=[...layer.hidden];copy.pos={x:(layer.pos||layer.origin||{x:28}).x+15,y:(layer.pos||layer.origin||{y:28}).y+15}}else{copy.x+=15;copy.y+=15}layers.splice(layers.indexOf(layer)+1,0,copy);selectLayer(copy.id,false)};
$('remove').onclick=()=>{if(imageLayer())removeLayer(imageLayerId);else status('Select an image layer to remove.')};
function hitLayer(layer,p){if(!layer.visible||layer.opacity===0)return false;const b=layer.type==='image'?imageBounds(layer):layer.bounds;return b&&p.x>=b.x-4&&p.y>=b.y-4&&p.x<=b.x+b.width+4&&p.y<=b.y+b.height+4}
function updateChatOutline(){const box=$('chatDragOutline'),layer=selectedLayer();box.hidden=!(drag&&layer?.type==='chat');if(box.hidden)return;const b=layer.bounds;box.style.left=(b.x-6)/canvas.width*100+'%';box.style.top=(b.y-6)/canvas.height*100+'%';box.style.width=(b.width+12)/canvas.width*100+'%';box.style.height=(b.height+12)/canvas.height*100+'%';}
function beginLayerDrag(){
 clearTimeout(jpegPreviewTimer);++jpegPreviewRevision;$('jpegPreview').hidden=true;
 const layer=selectedLayer(),index=layers.indexOf(layer),ratio=Math.min(1,1600/Math.max(canvas.width,canvas.height));
 for(const [id,group]of [['dragBelow',layers.slice(0,index)],['dragMoving',[layer]],['dragAbove',layers.slice(index+1)]]){const out=$(id);out.width=Math.round(canvas.width*ratio);out.height=Math.round(canvas.height*ratio);out.style.transform='none';const c=out.getContext('2d');c.scale(ratio,ratio);if(id==='dragBelow'&&!$('transparent').checked){c.fillStyle=$('bg').value;c.fillRect(0,0,canvas.width,canvas.height)}c.save();c.beginPath();c.rect(0,0,canvas.width,imageViewportHeight);c.clip();group.filter(l=>!l.panelY).forEach(l=>paintLayer(c,l));c.restore();if(id==='dragBelow'&&canvas.height>imageViewportHeight){c.fillStyle='#000';c.fillRect(0,imageViewportHeight,canvas.width,canvas.height-imageViewportHeight)}group.filter(l=>l.panelY).forEach(l=>paintLayer(c,l));}
 $('backgroundDragLayer').hidden=false;canvas.style.opacity='0';updateChatOutline();
}
canvas.onpointerdown=e=>{
 if(e.button!==0)return;if(renderFrame!==null){cancelAnimationFrame(renderFrame);renderFrame=null;render()}
 const r=canvas.getBoundingClientRect(),p={x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height},mode=$('dragMode').value;
 let target;
 if(mode==='auto'){target=[...layers].reverse().find(l=>hitLayer(l,p));}
 else{const type=mode==='text'?'chat':'image';target=[...layers].reverse().find(l=>l.type===type&&hitLayer(l,p));}
 if(!target)return;selectLayer(target.id);if(target.settings?.textBelowImage){status('Text below image is positioned automatically. Use Text offset to adjust its inset.');return;}$('stage').focus({preventScroll:true});
 const origin=target.type==='image'?{x:target.x,y:target.y}:target.pos||target.origin;
 drag={id:target.id,mode:target.type==='chat'?'text':'background',x:e.clientX,y:e.clientY,px:origin.x,py:origin.y,s:canvas.width/r.width};canvas.setPointerCapture(e.pointerId);beginLayerDrag();
};
canvas.onpointermove=e=>{if(!drag)return;drag.dx=(e.clientX-drag.x)*drag.s;drag.dy=(e.clientY-drag.y)*drag.s;const transform='translate3d('+(drag.dx/drag.s)+'px,'+(drag.dy/drag.s)+'px,0)';$('dragMoving').style.transform=transform;if(drag.mode==='text')$('chatDragOutline').style.transform=transform;};
function finishLayerDrag(){if(!drag)return;const layer=layers.find(l=>l.id===drag.id);if(layer){if(layer.type==='image'){$('backgroundX').value=Math.round(drag.px+(drag.dx||0));$('backgroundY').value=Math.round(drag.py+(drag.dy||0))}else pos={x:Math.round(drag.px+(drag.dx||0)),y:Math.round(drag.py+(drag.dy||0))};}drag=null;render();canvas.style.opacity='1';$('backgroundDragLayer').hidden=true;$('chatDragOutline').style.transform='none';updateChatOutline();}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finishLayerDrag;
function handleLayerWheel(e){if(document.activeElement!==$('stage')||!e.deltaY)return;const layer=selectedLayer();if(layer?.type!=='image')return;e.preventDefault();$('backgroundZoom').value=Math.max(10,Math.min(500,Math.round((+$('backgroundZoom').value||100)*Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.0015))));scheduleRender();}
(async()=>{try{let saved;try{saved=await readImageDraft()}catch{}if(!saved)saved=JSON.parse(localStorage.getItem('chatlog-studio'));if(saved?.version===2){await openLayerProject(saved);status(saved.layers?.some(l=>l.type==='image'&&l.data)?'Draft restored with images.':'Text draft restored.');return}if(saved)load(saved);else $('text').value='';}catch{$('text').value=''}
 const initial={id:uid(),type:'chat',name:'Chat 1',visible:true,opacity:100,settings:chatSettings(),pos:null,hidden:[]};layers=[initial];chatLayerId=initial.id;selectLayer(initial.id,false);exportUI();})();

$('text').addEventListener('pointerdown',()=>{
 if(selectedLayer()?.type==='chat')return;
 const chat=chatLayer()||layers.find(layer=>layer.type==='chat');
 if(chat)selectLayer(chat.id);else newChat();
 $('text').readOnly=false;
});
$('text').addEventListener('focus',()=>{
 if(selectedLayer()?.type==='chat')return;
 const chat=chatLayer()||layers.find(layer=>layer.type==='chat');
 if(chat)selectLayer(chat.id);else newChat();
 $('text').readOnly=false;
});
$('exportChoice').onchange=()=>{
 const value=$('exportChoice').value;
 $('exportFormat').value=value==='png'?'png':'jpeg';
 if(value!=='png')$('jpegQuality').value=value.slice(5);
 exportUI();
};
function updateSquareSliders(){document.querySelectorAll('input[type=range]').forEach(input=>{const min=Number(input.min)||0,max=Number(input.max)||100,value=Number(input.value);input.style.setProperty('--fill',((value-min)/(max-min)*100)+'%')})}
document.addEventListener('input',updateSquareSliders);
new MutationObserver(updateSquareSliders).observe($('opacityOutput'),{childList:true});
updateSquareSliders();


let cropEditingLayer=null,cropSelection=null,cropDragStart=null;
function updateCropPreview(){
 if(!cropEditingLayer)return;
 const img=cropEditingLayer.img,preview=$('cropPreview'),c=preview.getContext('2d');
 const ratio=Math.min(1,900/img.width,500/img.height);preview.width=Math.max(1,Math.round(img.width*ratio));preview.height=Math.max(1,Math.round(img.height*ratio));
 c.drawImage(img,0,0,preview.width,preview.height);const r=cropSelection,sx=preview.width/img.width,sy=preview.height/img.height;
 c.fillStyle='rgba(0,0,0,.6)';c.beginPath();c.rect(0,0,preview.width,preview.height);c.rect(r.x*sx,r.y*sy,r.width*sx,r.height*sy);c.fill('evenodd');c.strokeStyle='#fff';c.lineWidth=2;c.strokeRect(r.x*sx,r.y*sy,r.width*sx,r.height*sy);
 for(const [id,key]of [['cropLeft','x'],['cropTop','y'],['cropWidth','width'],['cropHeight','height']])$(id).value=r[key];
}
$('cropImage').onclick=()=>{const layer=selectedLayer();if(layer?.type!=='image')return;cropEditingLayer=layer;cropSelection=imageCropRect(layer);updateCropPreview();$('cropDialog').showModal()};
$('resetImageCrop').onclick=()=>{const layer=selectedLayer();if(layer?.type!=='image')return;layer.crop=null;render();status('Original image restored.');};
function cropPoint(e){const r=$('cropPreview').getBoundingClientRect(),img=cropEditingLayer.img;return {x:Math.max(0,Math.min(img.width,Math.round((e.clientX-r.left)/r.width*img.width))),y:Math.max(0,Math.min(img.height,Math.round((e.clientY-r.top)/r.height*img.height)))}}
$('cropPreview').onpointerdown=e=>{if(e.button!==0)return;cropDragStart=cropPoint(e);$('cropPreview').setPointerCapture(e.pointerId)};
$('cropPreview').onpointermove=e=>{if(!cropDragStart)return;const p=cropPoint(e),img=cropEditingLayer.img;cropSelection={x:Math.min(cropDragStart.x,p.x,img.width-1),y:Math.min(cropDragStart.y,p.y,img.height-1),width:Math.max(1,Math.abs(p.x-cropDragStart.x)),height:Math.max(1,Math.abs(p.y-cropDragStart.y))};updateCropPreview()};
$('cropPreview').onpointerup=$('cropPreview').onpointercancel=()=>{cropDragStart=null};
for(const id of ['cropLeft','cropTop','cropWidth','cropHeight'])$(id).onchange=()=>{cropSelection=imageCropRect({img:cropEditingLayer.img,crop:{x:+$('cropLeft').value,y:+$('cropTop').value,width:+$('cropWidth').value,height:+$('cropHeight').value}});updateCropPreview()};
$('cropSelectAll').onclick=()=>{cropSelection={x:0,y:0,width:cropEditingLayer.img.width,height:cropEditingLayer.img.height};updateCropPreview()};
$('cropCancel').onclick=()=>$('cropDialog').close();
$('cropApply').onclick=()=>{if(cropEditingLayer&&layers.includes(cropEditingLayer)){cropEditingLayer.crop={...cropSelection};cropEditingLayer.x=0;cropEditingLayer.y=0;cropEditingLayer.zoom=100;if(imageLayerId===cropEditingLayer.id){$('backgroundX').value=0;$('backgroundY').value=0;$('backgroundZoom').value=100;}render();status('Image crop applied. Canvas dimensions unchanged.');}$('cropDialog').close()};
$('cropDialog').addEventListener('close',()=>{cropEditingLayer=null;cropDragStart=null});

$('imageEffect').onchange=()=>syncImageEffectControl();
$('imageEffectStrength').oninput=()=>{const layer=selectedLayer();if(layer?.type!=='image')return;layer.effects={...imageEffectValues(layer),[$('imageEffect').value]:+$('imageEffectStrength').value};syncImageEffectControl(layer);scheduleRender()};
$('resetImageEffects').onclick=()=>{const layer=selectedLayer();if(layer?.type!=='image')return;layer.effects={grayscale:0,negative:0,vignette:0};syncImageEffectControl(layer);render()};


const CHAT_HISTORY_KEY='filthlines-recent-chatlogs-v1';
let chatHistory=[];
try{const saved=JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY)||'null');
 if(Array.isArray(saved))chatHistory=saved.filter(e=>typeof e.text==='string');
 else{const old=JSON.parse(localStorage.getItem('filthlines-export-history-v1')||'[]');for(const entry of old)for(const chat of entry.chats||[])if(chat.settings?.text?.trim()&&!chatHistory.some(e=>e.text===chat.settings.text))chatHistory.push({id:uid(),text:chat.settings.text,createdAt:entry.createdAt});}
}catch{}
const CHAT_HISTORY_LIMIT=80,CHAT_HISTORY_BUDGET=2500000;
function captureChatHistory(){syncLayers();return JSON.parse(JSON.stringify({chats:layers.filter(l=>l.type==='chat').map(l=>({settings:{...l.settings},hidden:[...(l.hidden||[])],width:+$('width').value||800}))}))}
function persistChatHistory(next){
 next=next.slice(0,CHAT_HISTORY_LIMIT);
 while(next.length>1&&JSON.stringify(next).length>CHAT_HISTORY_BUDGET)next.pop();
 while(next.length){try{localStorage.setItem(CHAT_HISTORY_KEY,JSON.stringify(next));chatHistory=next;chatThumbnailCache.clear();renderChatHistory();return true}catch{if(next.length===1)return false;next.pop();}}
 try{localStorage.setItem(CHAT_HISTORY_KEY,'[]');chatHistory=[];chatThumbnailCache.clear();renderChatHistory();return true}catch{return false}
}
function rememberChatText(text,metadata={}){
 if(!text.trim())return true;
 const settings={...(metadata.settings||chatSettings()),text},width=metadata.width||+$('width').value||800,filters=metadata.hidden||[...hidden];
 const existing=chatHistory.find(e=>e.text===text&&JSON.stringify(e.settings)===JSON.stringify(settings)&&e.width===width&&JSON.stringify(e.hidden||[])===JSON.stringify(filters));
 const entry={id:existing?.id||uid(),text,settings,width,hidden:[...filters],createdAt:existing?.createdAt||new Date().toISOString()};
 return persistChatHistory([entry,...chatHistory.filter(e=>e.id!==entry.id)]);
}
function saveChatHistory(snapshot){let saved=true;for(const chat of snapshot.chats)if(!rememberChatText(chat.settings.text,chat))saved=false;return saved}

const chatThumbnailCache=new Map();
function chatHistoryThumbnail(entry){
 const saved=state(),oldFont=ctx.font;
 try{
  load({...saved,...entry.settings,text:entry.text});if(entry.width)$('width').value=entry.width;
  const size=textSize(),gap=lineGap(),pad=Math.max(0,+$('padding').value||0),w=Math.max(80,Math.min(6000,+$('width').value||800)),wrap=Math.max(10,Math.min(100,+$('wrapWidth').value||100));
  let redacting=false;const lines=entry.text.split(/\r?\n/).map(text=>{const line=parse(text);line.redactStart=redacting;if((text.match(/÷/g)||[]).length%2)redacting=!redacting;return line}).filter(line=>!(entry.hidden||[]).includes(line.type));
  const rows=layout(lines,Math.max(1,(w-2*pad)*wrap/100)),height=Math.max(20,Math.ceil(rows.length*(size+gap)+8));
  const out=document.createElement('canvas');out.width=w;out.height=Math.min(12000,height);const c=out.getContext('2d');c.font=font();c.textBaseline='top';c.lineJoin='round';c.lineWidth=outlineWidth();c.strokeStyle='#000';
  rows.forEach((row,i)=>row.forEach(seg=>paintChatSegment(c,seg,4+seg.x,4+i*(size+gap),size)));
  // Trim the thumbnail to the rendered text block rather than the whole scene.
  const width=Math.min(w,Math.ceil(rows.reduce((max,row)=>Math.max(max,...row.map(seg=>seg.x+chatTextWidth(c,seg.text,seg.italic))),0)+12));
  const trimmed=document.createElement('canvas');trimmed.width=Math.max(20,width);trimmed.height=out.height;trimmed.getContext('2d').drawImage(out,0,0);
  return trimmed.toDataURL('image/png');
 }finally{load(saved);ctx.font=oldFont;}
}
function renderChatHistory(){
 const list=$('recentChatCards'),scroll=list.parentElement.scrollTop;list.replaceChildren();
 if(!chatHistory.length){const p=document.createElement('p');p.textContent='Your recent chatlogs will appear here.';list.append(p);return;}
 for(const entry of chatHistory){const button=document.createElement('button');button.type='button';button.className='chat-history-card';button.setAttribute('aria-label','Restore chatlog: '+entry.text.slice(0,80));
 const image=document.createElement('img');image.alt=entry.text;image.loading='lazy';
 const key=JSON.stringify([entry.id,entry.settings,entry.width,entry.hidden]);if(!chatThumbnailCache.has(key)){try{chatThumbnailCache.set(key,chatHistoryThumbnail(entry))}catch{chatThumbnailCache.set(key,'')}}
 if(chatThumbnailCache.get(key)){image.src=chatThumbnailCache.get(key);button.append(image)}else{const text=document.createElement('span');text.textContent=entry.text;button.append(text)}
 const date=document.createElement('small');date.textContent=new Date(entry.createdAt).toLocaleString();button.append(date);button.onpointerdown=e=>{if(e.button===0)e.preventDefault()};button.onclick=()=>restoreRecentChat(entry);
 const card=document.createElement('div');card.className='chat-history-item';const remove=document.createElement('button');remove.type='button';remove.className='history-delete';remove.textContent='Delete';remove.setAttribute('aria-label','Delete saved chatlog');remove.onpointerdown=e=>e.preventDefault();remove.onclick=()=>persistChatHistory(chatHistory.filter(item=>item.id!==entry.id));card.append(button,remove);list.append(card);
 }
 list.parentElement.scrollTop=scroll;
}
$('text').addEventListener('blur',e=>{if(e.relatedTarget?.closest('#recentChatRail'))return;if(selectedLayer()?.type==='chat'&&!rememberChatText($('text').value))status('Could not save recent text: browser storage is unavailable.');});
function restoreRecentChat(entry){
 const text=entry.text;
 if(!rememberChatText($('text').value)){status('Could not back up the current text. Browser storage is unavailable.');return;}
 if(selectedLayer()?.type!=='chat'){const chat=chatLayer()||layers.find(l=>l.type==='chat');if(chat)selectLayer(chat.id);else newChat();}
 $('text').value=text;render();$('text').focus();status('Previous chatlog restored into the text box.');
};
renderChatHistory();
