"""Generate the Depot Zero lobby artwork with Blender in background mode."""
from pathlib import Path
import sys

import bpy, math, random
from mathutils import Vector
from math import radians as R
random.seed(7)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=10
scene.cycles.use_denoising=False
scene.world.color=(.4,.52,.61)
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.42,.61,.72,1)
bg.inputs['Strength'].default_value=.65
def mat(name,c,noise=True,scale=.8):
 m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True
 n=m.node_tree.nodes;l=m.node_tree.links;p=n.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*c,1);p.inputs['Roughness'].default_value=.82
 if noise:
  tex=n.new('ShaderNodeTexCoord');o=n.new('ShaderNodeTexNoise');o.inputs['Scale'].default_value=scale;o.inputs['Detail'].default_value=5;l.new(tex.outputs['Object'],o.inputs[0]);r=n.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.24;r.color_ramp.elements[0].color=tuple(max(0,v*.59) for v in c)+(1,);r.color_ramp.elements[1].position=.8;r.color_ramp.elements[1].color=tuple(min(1,v*1.23) for v in c)+(1,);l.new(o.outputs['Fac'],r.inputs[0]);l.new(r.outputs[0],p.inputs['Base Color'])
 return m
con=mat('worn precast',(.53,.50,.43));con2=mat('limestone',(.72,.69,.59));clad=mat('aged metal',(.39,.43,.41));metal=mat('gunmetal trim',(.085,.12,.13));window=mat('tinted glass',(.15,.22,.24));dark=mat('industrial black paint',(.042,.054,.055));rust=mat('orange',(.52,.125,.046));rust2=mat('corrugated ribs',(.62,.16,.055));yellow=mat('safety yellow',(.72,.47,.11));teal=mat('industrial teal',(.075,.19,.19));floor=mat('asphalt',(.20,.20,.18));line=mat('lane stripe',(.60,.54,.38));stone=mat('broken concrete',(.41,.40,.34))
def cube(name,loc,size,m):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.name=name
 for v in o.data.vertices:
  for i in range(3):v.co[i]*=size[i]
 o.data.materials.append(m);return o
def bar(a,b,w,m,depth=None):
 va,vb=Vector(a),Vector(b);o=cube('beam',(va+vb)/2,(w,depth or w,(vb-va).length),m);o.rotation_euler=(vb-va).to_track_quat('Z','Y').to_euler();return o
def txt(body,loc,size,m):
 bpy.ops.object.text_add(location=loc,rotation=(R(90),0,0));o=bpy.context.object;o.data.body=body;o.data.size=size
 o.data.font=bpy.data.fonts.load(str(Path(__file__).resolve().parent / 'fonts' / 'DejaVuSans-Bold.ttf'),check_existing=True)
 o.data.materials.append(m);return o
def door(x,y,w,h):
 cube('rolling door',(x,y,h/2),(w,.24,h),metal)
 for i in range(1,int(h*4)):cube('door rib',(x,y-.18,i/4),(w,.10,.055),clad)
 for side in [-1,1]:cube('jamb',(x+side*(w/2+.1),y-.22,h/2),(.22,.30,h+.1),dark)
def tower(x,y,w,d,h,m):
 cube('warehouse',(x,y,h/2),(w,d,h),m);f=y-d/2
 cube('parapet',(x,y,h+.15),(w+.34,d+.3,.31),clad)
 for i in range(1,int(w/3)):cube('precast joint',(x-w/2+i*3,f-.011,h/2),(.035,.028,h),metal)
 for i in range(1,int(h/3)):cube('concrete joint',(x,f-.013,i*3),(w,.024,.026),metal)
 cube('lower stained footing',(x,f-.13,.68),(w,.26,1.37),con);return f
def stripwindows(x,y,w,z):
 cube('factory glass',(x,y,z),(w,.17,1.8),window)
 for i in range(int(w)+1):cube('mullion',(x-w/2+i,y-.12,z),(.095,.12,1.96),metal)
 for dz in [-.91,.0,.91]:cube('frame',(x,y-.12,z+dz),(w+.16,.14,.11),metal)
def container(x,y,z,w,d,h,m,ribs):
 cube('cargo shell',(x,y,z+h/2),(w,d,h),m)
 for s in [-1,1]:
  for i in range(1,int(d*2)):cube('pressed steel rib',(x+s*(w*.5+.035),y-d/2+i*.5,z+h/2),(.10,.18,h-.27),ribs)
  for i in range(1,int(w*2)):cube('pressed steel rib',(x-w/2+i*.5,y+s*(d*.5+.035),z+h/2),(.16,.11,h-.28),ribs)
  for hh in [.12,h-.12]:
   cube('cargo rail',(x+s*w/2,y,z+hh),(.18,d+.15,.20),m)
   cube('cargo rail',(x,y+s*d/2,z+hh),(w+.15,.17,.20),m)
  for u in [-.65,.65]:cube('lock rail',(x+s*w*.25+u*.18,y-d*.5-.15,z+h/2),(.06,.05,h*.92),clad)
 cube('center seam',(x,y-d*.5-.10,z+h/2),(.06,.03,h),dark)
cube('yard',(0,15,-.22),(160,160,.44),floor)
for i in range(15):
 cube('expansion joint',(0,-10+i*3,.003),(90,.023,.003),dark)
for i in range(12):
 cube('paint',(2.6,-9+4*i,.012),(.11,2.3,.014),line)
f=tower(7,26,18,13,15,con2)
tower(13,28,8,11,18,con)
stripwindows(5.8,f-.07,15.5,7.5)
txt('07',(5.6,f-.07,9.2),6.1,dark)
txt('DEPOT   //   7',(-1.2,f-.08,12.3),.40,dark)
door(6,f-.12,5.3,4.9);door(14,f-.12,3.4,4.8)
for i in range(4):
 cube('vent',(-.6+i*.85,f-.2,10.1),(.62,.22,.95),metal)
 for j in range(4):cube('louvre',(-.6+i*.85,f-.36,9.81+j*.18),(.61,.15,.08),clad)
for side in [-1,1]:bar((15.2+side*.25,f-.42,.5),(15.2+side*.25,f-.42,15.45),.07,metal)
for i in range(45):bar((14.9,f-.44,.55+i*.33),(15.5,f-.44,.55+i*.33),.05,metal)
tower(-15,14,13,30,11,con);tower(-8,37,11,14,10,clad)
tower(25,12,13,35,12,con2)
for j in range(6):
 bar((18.41,-4+j*5,.25),(18.41,-4+j*5,12),.23,metal)
for i in range(5):
 cube('skylight',(7+i*1.5,27,15.77),(.9,3,1.15),metal)
container(-4.8,13.1,0,4.3,9.1,3.5,rust,rust2)
container(-7.5,23,0,4.5,9.4,3.65,teal,clad)
container(-8.8,22.6,3.78,4.2,7.5,3.3,rust,rust2)
container(13.5,8.1,0,4.1,7.8,3.25,teal,clad)
# Raised service gantry and triangular truss
for zz in [8,9.5]:
 for yy in [5.2,6.8]:bar((-10,yy,zz),(18.35,yy,zz),.19,metal)
for i in range(17):
 xx=-10+i*1.65
 for yy in [5.2,6.8]:bar((xx,yy,8),(xx+1.65,yy,9.5),.115,metal)
 bar((xx,5.2,9.5),(xx,6.8,9.5),.1,metal)
for s in [5.4,6.4]:bar((-10,s,8.35),(18.35,s,8.35),.43,teal)
# cable runs
def cable(a,b,slack,m):
 prev=Vector(a)
 for i in range(1,17):
  t=i/16;v=Vector(a).lerp(Vector(b),t);v.z-=slack*4*t*(1-t);bar(prev,v,.035,m);prev=v
for i in range(3):cable((-10,11+i*.26,12.8),(17.8,17+i*.24,15),2.1,dark)
for i in range(4):
 cube('bollard',(1.2+i*2.3,18.65,.69),(.21,.21,1.38),yellow)
 cube('bollard band',(1.2+i*2.3,18.65,.93),(.22,.22,.18),dark)
for i in range(3):
 cube('safety block',(18,-3+i*3,.53),(1.25,2.6,1.05),con)
for i in range(70):
 x=random.uniform(-13,18);y=random.uniform(-10,35)
 if random.random()<.8 and -4<x<10:continue
 s=random.uniform(.025,.12);cube('gravel',(x,y,.03),(s,s*1.32,s*.4),stone)
bpy.ops.object.light_add(type='SUN', location=(0,0,20))
sun=bpy.context.object;sun.data.energy=4.0;sun.data.angle=R(4);sun.data.color=(1,.84,.62);sun.rotation_euler=Vector((.35,.57,-.88)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(2.4,-11.5,3.15));cam=bpy.context.object;cam.rotation_euler=(Vector((3.2,20.5,6.15))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=30;scene.camera=cam
scene.render.resolution_x=1500;scene.render.resolution_y=720;scene.render.resolution_percentage=100
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
output_file = Path(args[0]) if args else Path('depot.webp')
if output_file.suffix.lower() != '.webp':
    raise ValueError('The output filename must end in .webp')
output_file.parent.mkdir(parents=True, exist_ok=True)
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 88
scene.render.filepath = str(output_file.resolve())
bpy.ops.render.render(write_still=True)
