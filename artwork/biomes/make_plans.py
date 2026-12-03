"""Rebuild the four lobby blueprints from their gameplay collision layouts. Requires Node.js."""
import json
from pathlib import Path
import subprocess
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'dist'/'maps'
NAMESPACE='http://www.w3.org/2000/svg'
ET.register_namespace('',NAMESPACE)
def node(parent,tag,**attributes):
    return ET.SubElement(parent,'{'+NAMESPACE+'}'+tag,{k.replace('_','-'):str(v) for k,v in attributes.items()})
def rounded(value):
    return round(value,3)
def blueprint(world):
    colors={
      'rainforest':('#121f1a','#294638','#7d9d77','#bad99c'),
      'desert':('#211d17','#514137','#ab946a','#e6ce9a'),
      'island':('#142223','#284b4b','#83a8a3','#b4ddd1'),
      'snow':('#192329','#354954','#91acb9','#ccdde2')
    }[world['id']]
    bg,field,line,bright=colors
    root=ET.Element('{'+NAMESPACE+'}svg',{'viewBox':'0 0 360 200','width':'360','height':'200','role':'img'})
    node(root,'title').text=world['name']+'俯视图'
    defs=node(root,'defs')
    grid=node(defs,'pattern',id='grid',width=10,height=10,patternUnits='userSpaceOnUse')
    node(grid,'path',d='M10 0H0V10',fill='none',stroke=line,stroke_opacity=.22,stroke_width=.6)
    node(root,'rect',width=360,height=200,fill=bg)
    node(root,'rect',width=360,height=200,fill='url(#grid)')
    width,depth=world['width'],world['depth']
    scale=174/max(width,depth)
    ox,oy=(360-width*scale)/2,(200-depth*scale)/2
    g=node(root,'g',transform=f'translate({ox:.3f} {oy:.3f}) scale({scale:.5f})')
    node(g,'rect',width=width,height=depth,fill=field,stroke=bright,stroke_width=.45)
    for b in world['boxes']:
        x,z,w,d,k=b['x'],b['z'],b['w'],b['d'],b['kind']
        if k in ('tree','palm','pine'):
            node(g,'circle',cx=x,cy=z,r=max(w,d)*.84,fill=line,fill_opacity=.29,stroke=line,stroke_width=.26)
            node(g,'circle',cx=x,cy=z,r=min(w,d)*.36,fill=bright)
        else:
            r=node(g,'rect',x=rounded(x-w/2),y=rounded(z-d/2),width=w,height=d,fill=line,fill_opacity=.58 if k!='wall' else .88,stroke=bright,stroke_width=.17)
            if k in ('rock','ice'): r.set('rx',str(min(w,d)*.32))
            if k in ('hut','cabin','crate'):
                node(g,'path',d=f'M{x-w/2:.2f} {z-d/2:.2f}l{w:.2f} {d:.2f}m{-w:.2f} 0l{w:.2f} {-d:.2f}',stroke=bright,stroke_width=.17,fill='none')
    zs=world['zoneCenter']
    node(g,'circle',cx=zs['x'],cy=zs['z'],r=1.0,fill='none',stroke='#f6cd73',stroke_width=.37)
    node(g,'circle',cx=zs['x'],cy=zs['z'],r=.33,fill='#f6cd73')
    x,z=world['spawn']['x'],world['spawn']['z']
    node(g,'path',d=f'M{x} {z-1.45} l1.09 2.35 -1.09 -.56 -1.09 .56z',fill='#abe3db')
    for x,y in ((13,13),(347,13),(13,187),(347,187)):
        node(root,'path',d=f'M{x-3} {y}h6m-3 -3v6',stroke=bright,stroke_width=.85,opacity=.67)
    node(root,'path',d='M31 40v-13m-3 4 3-4 3 4',stroke=bright,stroke_width=1.2,fill='none')
    node(root,'text',x=28,y=22,font_size=6,fill=bright,font_family='monospace').text='N'
    ET.ElementTree(root).write(OUT/(world['id']+'-plan.svg'),encoding='utf-8',xml_declaration=False)
source="global.window={};require('./dist/world.js');process.stdout.write(JSON.stringify(window.ARENA_WORLDS));"
worlds=json.loads(subprocess.check_output(['node','-e',source],cwd=ROOT))
OUT.mkdir(exist_ok=True)
for key,world in worlds.items():
    if key!='depot': blueprint(world)
