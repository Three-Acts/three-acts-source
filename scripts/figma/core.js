const page=await figma.getNodeByIdAsync(state.pages['Components — Core']);await figma.setCurrentPageAsync(page);
if(page.children.length) return {alreadyBuilt:true,nodes:page.children.map(n=>({id:n.id,name:n.name}))};
const components={};let column=0;
for(const size of ['Small','Medium']){
 const host=await section(`Button / ${size}`,'Hug label + icons. Code-defined height; widths grow with content. State variants share semantic tokens.',page,column++*520,0);const variants=[];
 for(const tone of ['Normal','Primary','Danger','Ghost'])for(const mode of ['Default','Hover','Pressed','Focus','Disabled','Loading']){
 const c=component(`Tone=${tone}, State=${mode}`,host,'HORIZONTAL','src/components/atoms/button.tsx · Button; buttonVariants. Size sm24 / md28. Width HUG, height FIXED.');c.counterAxisAlignItems='CENTER';pad(c,'sm');borderRadius(c);fixedH(c,`button/${size==='Small'?'small':'medium'}/height`);
 const bg=tone==='Primary'?`accent${mode==='Hover'?'-hover':mode==='Pressed'?'-press':''}`:tone==='Danger'?`danger-fill${mode==='Hover'?'-hover':mode==='Pressed'?'-press':''}`:mode==='Hover'||mode==='Pressed'?'raised':'action-bg';if(tone!=='Ghost'||mode==='Hover'||mode==='Pressed')fill(c,bg);
 if(mode==='Disabled')c.opacity=.5;if(mode==='Focus'){stroke(c,'accent');c.strokeWeight=2;}
 if(mode==='Loading')await icon('Loader2',c,12,tone==='Primary'||tone==='Danger'?'accent-ink':'text');
 const t=await text(tone==='Primary'?'Publish':tone==='Danger'?'Delete':tone==='Ghost'?'Cancel':'Replace',c,'UI',tone==='Primary'||tone==='Danger'?'accent-ink':'text');await labelProperty(c,t);
 variants.push(c);if(size==='Small'&&mode==='Default')components[`Button/${tone}`]=c.id;
 }variantSet(`Button/${size}`,variants,host,'Button: tone Normal|Primary|Danger|Ghost; State Default|Hover|Pressed|Focus|Disabled|Loading. Button widths hug, heights follow Layout.');
}
const controls=await section('Controls','Shared primitives. Fixed dimensions only where defined in code; text and rows fill their parent.',page,1040,0);
const iconVariants=[];for(const tone of ['Bare','Raised'])for(const mode of ['Default','Hover','Focus','Disabled']){
 const c=component(`Tone=${tone}, State=${mode}`,controls,'HORIZONTAL','BareIconButton/IconButton. Square24 bare /28 raised;40 touch.');const n=tone==='Bare'?24:28;c.resize(n,n);c.primaryAxisSizingMode='FIXED';c.counterAxisSizingMode='FIXED';bind(c,'width',`Base/number/${n}`);bind(c,'height',`Base/number/${n}`);c.primaryAxisAlignItems='CENTER';c.counterAxisAlignItems='CENTER';borderRadius(c);if(tone==='Raised'||mode==='Hover')fill(c,'raised');if(mode==='Focus')stroke(c,'accent');if(mode==='Disabled')c.opacity=.5;await icon('X',c);iconVariants.push(c);if(mode==='Default')components[`IconButton/${tone}`]=c.id;
}variantSet('IconButton',iconVariants,controls,'Square exception. Swap the nested icon instead of creating one variant per glyph.');
for(const kind of ['Checkbox','Switch']){
 const variants=[];for(const checked of [false,true])for(const mode of ['Default','Focus','Disabled']){
 const c=component(`Checked=${checked}, State=${mode}`,controls,'HORIZONTAL',`src/components/atoms/${kind==='Checkbox'?'checkbox':'toggle'}.tsx`);c.counterAxisAlignItems='CENTER';
 const track=auto('Control','HORIZONTAL',c);track.resize(kind==='Switch'?32:14,kind==='Switch'?18:14);track.primaryAxisSizingMode='FIXED';track.counterAxisSizingMode='FIXED';track.primaryAxisAlignItems=checked?'MAX':'MIN';track.counterAxisAlignItems='CENTER';fill(track,checked?'accent':'raised');stroke(track,mode==='Focus'?'accent':'track');borderRadius(track);if(kind==='Switch'){track.cornerRadius=999;track.paddingLeft=2;track.paddingRight=2;const dot=remember(figma.createEllipse());dot.resize(14,14);fill(dot,'accent-ink');track.appendChild(dot);}else if(checked)await icon('Check',track,12,'accent-ink');
 if(kind==='Switch'){const t=await text(checked?'On':'Off',c,'UI','muted');await labelProperty(c,t);}if(mode==='Disabled')c.opacity=.5;variants.push(c);if(mode==='Default')components[`${kind}/${checked?'On':'Off'}`]=c.id;
 }variantSet(kind,variants,controls,`${kind} native form semantics in code; expose Checked and State.`);
}
const inputs=await section('Inputs and selectors','Fill available width. Input height is a minimum28px; multiline values grow. Labels live in the Field wrapper.',page,1560,0);
for(const kind of ['Input','Select','Search']){
 const variants=[];for(const mode of ['Default','Focus','Error','Disabled','ReadOnly']){
 const c=component(`State=${mode}`,inputs,'HORIZONTAL',`src/components/atoms/${kind.toLowerCase()}.tsx. Width FILL, min-height28; text11.5/18.`);c.layoutSizingHorizontal='FILL';c.counterAxisAlignItems='CENTER';pad(c,'sm');c.paddingTop=4;c.paddingBottom=4;borderRadius(c);fill(c,'surface');stroke(c,mode==='Focus'?'accent':mode==='Error'?'danger':'line-strong');bind(c,'minHeight','Layout/input/min-height');if(kind==='Search')await icon('Search',c);const t=await text(kind==='Input'?'Enter a value':kind==='Search'?'Search records…':'Choose an option',c,'Field',mode==='ReadOnly'?'muted':'text',true);await labelProperty(c,t);if(kind==='Select')await icon('ChevronsUpDown',c);if(mode==='Disabled')c.opacity=.5;variants.push(c);components[`${kind}/${mode}`]=c.id;
 }variantSet(kind,variants,inputs,`${kind} states. FILL width; no explicit row/control width. Content and min-height determine height.`);
}
const status=await section('Status, tags and tabs','Status keeps a fixed icon footprint. The live dot overlays it and never shifts columns.',page,2080,0);
for(const [label,glyph,role]of [['Published','CircleCheck','success'],['Draft','Pencil','draft'],['Queued','Clock','pending'],['Unpublished','EyeOff','muted']]){
 const c=component(label,status,'HORIZONTAL','StatusBadge/StatusPill. Icon16 fixed, text hugs. Live marker remains inside16px glyph.');await icon(glyph,c,16,role);const t=await text(label,c,'UI',role);await labelProperty(c,t);components[`Status/${label}`]=c.id;
}
for(const selected of [false,true]){const c=component(`Selected=${selected}`,status,'HORIZONTAL','WorkspaceTabs/EditorTab. Height24, widthHUG;40px touch target.');pad(c,'sm');fixedH(c,'button/small/height');c.counterAxisAlignItems='CENTER';if(selected)fill(c,'raised');borderRadius(c);const t=await text(selected?'Write':'Preview',c,'UI',selected?'text':'muted');await labelProperty(c,t);components[`Tab/${selected?'Active':'Default'}`]=c.id;}
const tag=component('Tag',status,'HORIZONTAL','TagInput token. Label HUG with remove icon; wraps within parent.');pad(tag,'xs');fill(tag,'raised');stroke(tag);borderRadius(tag);await text('Editorial',tag);await icon('X',tag,12);components.Tag=tag.id;
return {created,components,sections:page.children.map(n=>({id:n.id,name:n.name,width:n.width,height:n.height}))};
