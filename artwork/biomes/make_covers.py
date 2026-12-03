"""Render the original biome artwork. Blender 4.3+:
blender -b --factory-startup -P artwork/biomes/make_covers.py -- dist/maps
An optional second argument limits rendering to one biome.
"""
from pathlib import Path
import sys
from math import sin, cos, pi, exp, atan2, sqrt, radians
from random import Random

import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
DEST = Path(ARGS[0] if ARGS else 'dist/maps').resolve()
DEST.mkdir(parents=True,exist_ok=True)
THEMES = ['rainforest','desert','island','snow']
SKIES = {
    'rainforest':('#c4dcc7','#6caaac','#2d6978'),
    'desert':('#f5d8ac','#94bfd0','#4c879f'),
    'island':('#ddf2e0','#77c6dd','#398fb8'),
    'snow':('#eff4f4','#a1bfd0','#63829e')
}
LAND = {
    'rainforest':['#41604a','#44674a','#587446','#657846'],
    'desert':['#dba16a','#e4ae76','#dc9c64','#e0a773'],
    'island':['#e8ca92','#efdaa6','#e4c78f','#edcf94'],
    'snow':['#cbdfe8','#e8eced','#d9e7eb','#d4e1e8']
}

def linear(value):
    v=value/255
    return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4

def rgb(color):
    return tuple(linear(int(color[i:i+2],16)) for i in (1,3,5))+(1,)

def color_mat(color):
    if color in colors: return colors[color]
    m=bpy.data.materials.new(color)
    m.diffuse_color=rgb(color)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=rgb(color)
    p.inputs['Roughness'].default_value=.82
    colors[color]=len(materials)
    materials.append(m)
    return colors[color]

def poly(vlist,flist,shades):
    start=len(vertices)
    vertices.extend(vlist)
    for i,f in enumerate(flist):
        faces.append(tuple(start+j for j in f))
        material_indices.append(color_mat(shades[i%len(shades)]))

def box(x,y,z,w,d,h,c,angle=0):
    v=[]
    for zz in (0,h):
        for a,b in ((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)):
            v.append((x+a*cos(angle)-b*sin(angle),y+a*sin(angle)+b*cos(angle),z+zz))
    poly(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],[c])

def rings(x,y,z,profiles,n,shades):
    verts=[];fs=[]
    for zz,rx,ry,ox,oy,twist in profiles:
        for i in range(n):
            a=2*pi*i/n+twist
            verts.append((x+ox+rx*cos(a),y+oy+ry*sin(a),z+zz))
    for j in range(len(profiles)-1):
        for i in range(n):
            k=(i+1)%n
            fs.append((j*n+i,j*n+k,(j+1)*n+k,(j+1)*n+i))
    fs.extend([tuple(reversed(range(n))),tuple((len(profiles)-1)*n+i for i in range(n))])
    poly(verts,fs,shades)

def beam(a,b,r,c,r2=None):
    a,b=Vector(a),Vector(b)
    direction=(b-a).normalized()
    aux=Vector((1,0,0)) if abs(direction.x)<.85 else Vector((0,1,0))
    u=direction.cross(aux).normalized()
    v=direction.cross(u).normalized()
    verts=[tuple(p+(u*cos(2*pi*i/7)+v*sin(2*pi*i/7))*rr) for p,rr in [(a,r),(b,r if r2 is None else r2)] for i in range(7)]
    fs=[(i,(i+1)%7,(i+1)%7+7,i+7) for i in range(7)]
    fs.extend([tuple(reversed(range(7))),tuple(range(7,14))])
    poly(verts,fs,[c])

def rock(x,y,z,w,d,h,shades,n=8):
    levels=[(-.1,.78),(h*.27,1),(h*.72,.86),(h,.42)]
    verts=[];fs=[];tilt=rng.uniform(-.4,.4)
    for j,(zz,scale) in enumerate(levels):
        for i in range(n):
            a=i*2*pi/n+tilt
            rr=scale*rng.uniform(.88,1.09)
            verts.append((x+w*rr*cos(a)+j*.025*w,y+d*rr*sin(a),z+zz+h*rng.uniform(-.07,.07)))
    for j in range(3):
        for i in range(n):
            t=j*n+i;u=j*n+(i+1)%n;fs.extend([(t,u,u+n),(t,u+n,t+n)])
    fs.append(tuple(3*n+i for i in range(n)))
    poly(verts,fs,[rng.choice(shades) for _ in fs])

def elevation(x,y):
    if theme=='rainforest':
        return .17+.32*sin(x*.2+y*.17)+.72*sin(x*.09-y*.15)**2-1.05*exp(-((x-(-3.5+2.4*sin(y*.10)))/2.2)**2)
    if theme=='desert':
        return .5+.57*sin(x*.19+y*.09)+.52*sin(y*.22-x*.06)+.017*max(0,y-15)
    if theme=='island':
        coast=-2.-2.8*sin(y*.115)-.08*y
        return -.85+2.2/(1+exp(-(x-coast)/2.3))+.18*sin(x*.29+y*.18)
    return .36+.25*sin(x*.19-y*.19)+.38*sin(x*.14+y*.12)**2+.008*max(y,0)

def terrain():
    verts=[];fs=[];shades=[]
    nx,ny=104,105
    for j in range(ny):
        for i in range(nx):
            x=(i-nx//2)*1.35;y=(j-24)*1.35
            xx=x+rng.uniform(-.24,.24);yy=y+rng.uniform(-.24,.24)
            verts.append((xx,yy,elevation(xx,yy)+rng.uniform(-.045,.045)))
    for j in range(ny-1):
        for i in range(nx-1):
            a=j*nx+i;fs.extend([(a,a+1,a+1+nx),(a,a+1+nx,a+nx)])
            # Keep broad uninterrupted tones in the middle, with subtle procedural facets.
            shades.extend([LAND[theme][0 if rng.random()<.79 else rng.randrange(4)]]*2)
    poly(verts,fs,shades)

def leafy(x,y,z,h):
    trunk=rng.choice(['#564534','#65503b','#584535'])
    beam((x,y,z),(x+.3,y,z+h*.69),h*.052,trunk,h*.027)
    for j in range(5):
        a=2*pi*j/5+rng.uniform(-.35,.35);dx,dy=h*.20*cos(a),h*.20*sin(a)
        base=(x+.2,y,z+h*.53);tip=(x+dx,y+dy,z+h*rng.uniform(.72,.90))
        beam(base,tip,h*.019,trunk,h*.008)
        shades=rng.choice([['#2e634c','#39724e','#487d50'],['#426d42','#517b49','#5c844c'],['#254f43','#315f4c','#3c7056']])
        rock(tip[0],tip[1],tip[2]-h*.07,h*.24,h*.20,h*.22,shades)
    rock(x+.15,y,z+h*.85,h*.25,h*.23,h*.22,['#3d6f48','#51784a','#477753'])

def frond(x,y,z,angle,length,width,c,curve=.24):
    verts=[];fs=[]
    for i in range(7):
        t=i/6;rr=length*t
        elev=length*(.33*sin(t*pi)-curve*t)
        spread=width*(sin(t*pi)**.6)
        for side in [-1,0,1]:
            aa=angle+.12*t
            verts.append((x+rr*cos(aa)-side*spread*sin(aa),y+rr*sin(aa)+side*spread*cos(aa),z+elev-(abs(side)*spread*.45)))
        if i:
            a=(i-1)*3
            fs.extend([(a,a+1,a+4,a+3),(a+1,a+2,a+5,a+4)])
    poly(verts,fs,[c,'#427e51'])

def palm(x,y,z,h):
    d=rng.uniform(-.9,.9);u=rng.uniform(-.65,.65)
    rings(x,y,z,[(0,h*.048,h*.05,0,0,0),(h*.54,h*.042,h*.043,d*.25,u*.25,.15),(h,h*.025,h*.025,d,u,.2)],9,['#847449','#715e41','#85724b'])
    for j in range(10):
        a=2*pi*j/10+rng.uniform(-.18,.18)
        frond(x+d,y+u,z+h,a,h*rng.uniform(.52,.72),h*.057,rng.choice(['#498648','#3c813f','#76a552','#578d43']))

def pine(x,y,z,h):
    beam((x,y,z),(x,y,z+h*.9),h*.043,'#6e5f51',h*.014)
    for j in range(4):
        height=h*(.52-j*.057);r=h*(.26-j*.052);base=z+h*(.09+j*.18)
        rings(x,y,base,[(0,r,r*.95,0,0,j*.12),(height,r*.012,r*.012,.025,0,.2)],8,['#31514f','#405e58','#31504e'])
        rings(x,y,base+height*.13,[(0,r*.86,r*.83,0,0,j*.12),(height*.89,0,0,.028,0,.2)],8,['#d4e3e7','#becfd4','#dae7eb'])

def cabin(x,y,w,d,h,roof,siding,is_tropical=False):
    z=elevation(x,y)
    box(x,y,z,w,d,h,siding)
    for i in range(1,int(h/.3)): box(x,y-d/2-.016,z+i*.3,w,.035,.034,'#6c5847')
    ridge=h+w*.28; eave=h-.08;v=[]
    for yy in (y-d*.56,y+d*.56):
        v.extend([(x-w*.59,yy,z+eave),(x+w*.59,yy,z+eave),(x,yy,z+ridge)])
    poly(v,[(0,2,1),(3,4,5),(0,3,5,2),(2,5,4,1),(0,1,4,3)],[siding,siding,roof,roof,siding])
    box(x+w*.17,y-d/2-.09,z, w*.20,.13,h*.74,'#383f39')
    for xx in (x-w*.27,x+w*.36):
        box(xx,y-d/2-.10,z+h*.40,w*.18,.16,h*.36,'#543e2c')
        box(xx,y-d/2-.196,z+h*.44,w*.14,.035,h*.27,'#adc6b0' if is_tropical else '#f5bc70')
        box(xx,y-d/2-.22,z+h*.43,.045,.04,h*.30,'#6b5340')
    chimney_x=x+w*.27
    if not is_tropical: box(chimney_x,y+d*.10,z+h+.32,w*.09,d*.11,w*.28,'#697276')
    else:
        for i in range(-4,5):
            beam((x-w*.57,y+i*d*.115,z+eave+.06),(x,y+i*d*.115,z+ridge+.06),.026,'#aa8858')

def ruin_pillar(x,y,h,w):
    z=elevation(x,y)
    box(x,y,z,w*1.44,w*1.44,.40,'#b57a50')
    ringh=(h-.55)/5
    for i in range(5):
        box(x,y,z+.4+i*ringh,w*(1-.026*i),w*(1-.026*i),ringh-.055,'#c58d61',.025*sin(i+x))
    box(x,y,z+h-.2,w*1.4,w*1.38,.45,'#d7a77b')

def landscape():
    terrain()
    if theme in ('rainforest','island'):
        box(0,25,-.16 if theme=='rainforest' else -.18,320,320,.53 if theme=='island' else .49,'#55b5ae' if theme=='island' else '#789c88')
    distant={
      'rainforest':['#83aaa0','#76998b','#8da99c'],
      'desert':['#caa88b','#bd9276','#d3ac86'],
      'island':['#81aaa1','#90b6a7','#84aea5'],
      'snow':['#b3c8d4','#c4d3dc','#92aebe']
    }[theme]
    for i in range(16):
        x=-103+i*13+rng.uniform(-5,4);y=rng.uniform(37,60) if theme=='island' else rng.uniform(40,57)
        h=rng.uniform(3.1,10) if theme in ('island','desert') else rng.uniform(8,19)
        if theme=='snow':
            rings(x,y,-2,[(0,17,10,0,0,0),(h*.48,10,7,1.4,0,.23),(h*1.15,.6,.9,-1.4,0,.26)],7,distant)
        else: rock(x,y,0,rng.uniform(6,16),rng.uniform(5,10),h,distant,8)
    if theme=='rainforest':
        for i in range(145):
            x=rng.uniform(-30,34);y=rng.uniform(8,49)
            if abs(x-(.5+.17*y))<3.7 and y<28 or (4.2<x<12.5 and 9<y<25): continue
            leafy(x,y,elevation(x,y),rng.uniform(5,11))
        for x,y,h in [(-8,-5,11),(-11,2,9),(15,0,10),(14,8,12)]: leafy(x,y,elevation(x,y),h)
        cabin(7.8,16,6.6,4.4,3.0,'#927952','#867257',True)
        for k in range(15):
            x=-7.9+k*.64
            box(x,5.8,1.05,.53,2.0,.16,'#a98f64',.03*sin(k))
        for yy in [4.86,6.75]:
            for xx in [-7.5,-3,1.1]:
                beam((xx,yy,-.1),(xx,yy,2.18),.075,'#77694d')
            beam((-7.5,yy,2.08),(1.1,yy,2.08),.054,'#a2936f')
        for i in range(85):
            x=rng.uniform(-18,22);y=rng.uniform(-6,17)
            if abs(x-2)<3.2 and y<6: continue
            for j in range(rng.randrange(3,7)):
                frond(x,y,elevation(x,y),j*1.4+rng.random(),rng.uniform(.7,2),.20,'#5a8849',-.09)
    if theme=='desert':
        for xx,yy,hh in [(3.5,12,5.7),(8.0,12,5.9),(3.5,17,5.3),(8.0,17,5.3),(-9,14,4.2),(-9,19,5.1),(-9.1,24,4.6),(14.1,7.8,3.4)]:
            ruin_pillar(xx,yy,hh,1.48)
        box(5.75,12,6.22,7.0,2.1,.82,'#d3a277')
        box(5.75,12,6.94,7.28,2.28,.25,'#e4b88a')
        for i in range(3): box(12+i*2,22,1,2.12,3,4.4-i*.72,'#bb865e')
        for i in range(95):
            x=rng.uniform(-25,27);y=rng.uniform(-7,34);s=rng.uniform(.1,.7)
            if i<8: s=rng.uniform(1,2.0)
            rock(x,y,elevation(x,y)-s*.12,s,s*.76,s*.67,['#bd855c','#c18c61','#d19d72'],6)
        for j in range(6): box(-15+j*1.7,8.5,elevation(-15+j*1.7,8.5),1.65,2.0,2.6+rng.uniform(-.65,.7),'#ae7956')
    if theme=='island':
        for x,y,h in [(-5,-4,8.0),(-8,4,7),(-4,11,7.6),(2,21,9.5),(5,18,7.5),(19,13,9.0),(16,6,8.8),(12,24,10),(6,26,8.8),(-1.7,29,9),(-12,37,8.5),(19,-2,10.6)]:
            palm(x,y,elevation(x,y),h)
        for i in range(52):
            x=rng.uniform(4,32);y=rng.uniform(23,49);palm(x,y,elevation(x,y),rng.uniform(6,11))
        cabin(7.5,14,6.1,4.2,2.4,'#b08d5e','#b79d70',True)
        cabin(14.4,18,4.6,3.9,2.5,'#a58456','#b49c79',True)
        for i in range(13):
            x=4.4-i*.66;box(x,8.6,.94,.61,1.85,.12,'#ae906d')
            if i%4==0:
                for dy in [-.72,.72]:beam((x,8.6+dy,-.3),(x,8.6+dy,1.4),.095,'#887452')
        for i in range(40):
            x=rng.uniform(-7,24);y=rng.uniform(-6,22);s=rng.uniform(.13,.68)
            rock(x,y,elevation(x,y),s,s*.7,s*.56,['#b4a785','#b7a98d','#aa9f83'],7)
    if theme=='snow':
        for i in range(133):
            x=rng.uniform(-36,37);y=rng.uniform(6,47)
            if abs(x-.14*y)<5.3 and y<34 or (3<x<13 and 9<y<23): continue
            pine(x,y,elevation(x,y),rng.uniform(3.5,8.5))
        for x,y,h in [(-8,-4,7),(-10,1,9),(16,3,6),(19,10,8)]:pine(x,y,elevation(x,y),h)
        cabin(7.6,14,6.2,4.6,2.6,'#e0e8e9','#957c66')
        for i in range(16):
            x=rng.uniform(-12,12);y=rng.uniform(4,32)
            if abs(x-4)<4 and y<20: continue
            s=rng.uniform(.35,2.6)
            rock(x,y,elevation(x,y)-s*.17,s,s*.71,s*.74,['#9ebcc9','#b0c8d2','#c3d7de'])
        for side in [1,-1]:
            for j in range(6):
                x=side*5.6+sin(j*.5)*.8;y=1+j*.95
                beam((x,y,elevation(x,y)),(x,y,elevation(x,y)+.86),.07,'#776e62')
                if j:beam((lastx,lasty,elevation(lastx,lasty)+.62),(x,y,elevation(x,y)+.62),.055,'#918474')
                lastx,lasty=x,y

def render():
    mesh=bpy.data.meshes.new('Landscape geometry')
    mesh.from_pydata(vertices,[],faces);mesh.update()
    for material in materials: mesh.materials.append(material)
    mesh.polygons.foreach_set('material_index',material_indices)
    obj=bpy.data.objects.new('Biome scenery',mesh);bpy.context.collection.objects.link(obj)
    scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=False
    scene.cycles.max_bounces=3;scene.render.threads_mode='FIXED';scene.render.threads=4
    world=scene.world
    world.use_nodes=True
    nodes=world.node_tree.nodes;links=world.node_tree.links
    bg=nodes.get('Background');bg.inputs['Strength'].default_value=.9
    tex=nodes.new('ShaderNodeTexCoord');xyz=nodes.new('ShaderNodeSeparateXYZ');links.new(tex.outputs['Generated'],xyz.inputs[0])
    ramp=nodes.new('ShaderNodeValToRGB')
    for stop,pos,c in [(ramp.color_ramp.elements[0],0,SKIES[theme][0]),(ramp.color_ramp.elements.new(.31),.31,SKIES[theme][1]),(ramp.color_ramp.elements[2],.75,SKIES[theme][2])]:
        stop.position=pos;stop.color=rgb(c)
    links.new(xyz.outputs['Z'],ramp.inputs[0]);links.new(ramp.outputs[0],bg.inputs['Color'])
    bpy.ops.object.light_add(type='SUN',location=(-5,-5,18))
    sun=bpy.context.object;sun.data.energy=3.5 if theme=='desert' else 3.0;sun.data.angle=radians(3.7)
    sun.data.color=(1,.83,.66) if theme=='desert' else (1,.95,.83)
    sun.rotation_euler=Vector((.65,.57,-.83)).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(location=(-.8,-15.8,4.1))
    cam=bpy.context.object;cam.data.lens=30;cam.data.clip_end=240
    target=(1.7,13.8,3.2 if theme in ('island','desert') else 4.3)
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();scene.camera=cam
    scene.render.resolution_x=1120;scene.render.resolution_y=575;scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX'
    scene.render.image_settings.file_format='WEBP';scene.render.image_settings.quality=87
    scene.render.filepath=str(DEST/(theme+'.webp'));bpy.ops.render.render(write_still=True)

for theme in ([ARGS[1]] if len(ARGS)>1 else THEMES):
    bpy.ops.wm.read_factory_settings(use_empty=False)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
    vertices=[];faces=[];material_indices=[];colors={};materials=[]
    rng=Random(714+THEMES.index(theme))
    landscape()
    render()
