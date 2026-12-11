import re,json,colorsys
from pathlib import Path
root = Path(__file__).resolve().parents[2]
css = (root / 'src/theme.css').read_text()
dark=dict(re.findall(r'--color-cms-([\w-]+):\s*(#[\da-fA-F]{6})',css))
light={'bg':'#F5F5F4','surface':'#FFFFFF','raised':'#EAEAE8','line':'#E4E4E2','line-strong':'#D2D2CF','track':'#B8B8B4','action-bg':'#EAEAE8','action-hover':'#DDDDD9','action-line':'#999993','text':'#1A1A19','muted':'#5E5E59','subtle':'#686862','scrim':'#171512','success':'#217A47','draft':'#925217','pending':'#275F98','danger':'#A83C2B','danger-surface':'#FFF0ED','danger-line':'#E2AA9E','danger-action-line':'#A35D4E','danger-action-hover':'#FBE2DA','connection':'#7040A0','connection-surface':'#F3EBFC','connection-line':'#B89BD4','connection-hover':'#E9DBF7'}
light={k:light.get(k,v) for k,v in dark.items()}
nums=sorted(set([0,1,2,3,*range(4,33,4),40,48,56,64,80,96,128,160,192,224,248,256,288,320,384,448,512,640,768,1024,1280,1440]))
def cname(h):
 r,g,b=[int(h[i:i+2],16)/255 for i in [1,3,5]];hh,ll,ss=colorsys.rgb_to_hls(r,g,b)
 group='neutral' if ss<.12 else 'blue' if .5<hh<.7 else 'purple' if .7<=hh<.85 else 'green' if .18<hh<.5 else 'orange' if .03<hh<=.18 else 'red'
 return 'color/'+group+'/'+h[1:].lower()
colors={cname(v):v for v in [*dark.values(),*light.values()]}
manifest={'baseColors':colors,'dark':{k:cname(v) for k,v in dark.items()},'light':{k:cname(v) for k,v in light.items()},'numbers':nums,'layout':{'button/small/height':24,'button/medium/height':28,'button/touch/height':40,'input/min-height':28,'chrome/height':40,'sidebar/item-height':28,'sidebar/width':248,'record-list/width':288,'table/row-min-height':40,'table/header-height':32,'popup/publish-width':384,'icon/control':12,'icon/field':16,'radius/small':3,'radius/default':4,'radius/large':8,'border/default':1,'editor/padding':16,'card/padding':12},'spacing':{'none':0,'2xs':2,'xs':4,'sm':8,'md':12,'lg':16,'xl':24,'2xl':32,'3xl':48,'4xl':64,'5xl':96,'6xl':128}}
(root / 'docs/design-system/cms-tokens.json').write_text(json.dumps(manifest,indent=2)+'\n')
