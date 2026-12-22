"""Render the Mofu character with Blender's Python package. Only WebP exports ship."""
import math
import os
from math import cos, sin, pi
from random import Random
import bpy
from mathutils import Vector, Euler

random = Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = int(os.getenv('SAMPLES','48'))
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = .016
scene.cycles.max_bounces = 7
scene.cycles.transparent_max_bounces = 5
scene.cycles.glossy_bounces = 4
scene.cycles.diffuse_bounces = 3
scene.cycles.sample_clamp_indirect = 4
if os.getenv('METAL','0')=='1':
    pref = bpy.context.preferences.addons['cycles'].preferences
    if pref.get_devices_for_type('METAL'):
        pref.compute_device_type = 'METAL'
        pref.refresh_devices()
        for device in pref.devices:
            device.use = device.type == 'METAL'
        scene.cycles.device = 'GPU'
scene.render.resolution_x = scene.render.resolution_y = int(os.getenv('RES','1050'))
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = os.environ['OUT']
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .23
scene.world = bpy.data.worlds.new('Cloud')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.575,.59,1,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .53

def material(label,color,rough=.42,metal=0,coat=0,subsurface=0,emit=0):
    mat = bpy.data.materials.new(name=label)
    mat.use_nodes=True
    bs=mat.node_tree.nodes['Principled BSDF']
    for field,v in [('Base Color',(*color,1)),('Roughness',rough),('Metallic',metal),('Coat Weight',coat),('Coat Roughness',.22),
                    ('Subsurface Weight',subsurface),('Subsurface Scale',.07),('Emission Color',(*color,1)),('Emission Strength',emit)]:
        bs.inputs[field].default_value=v
    return mat
snow=material('Snow',(1,.985,1),.8,subsurface=.045)
pearl=material('Porcelain',(.87,.88,1),.27,.04,.22)
lilac=material('Periwinkle',(.265,.176,1),.235,.13,.26)
blue=material('Iris',(.105,.023,.88),.2,.19,.28)
night=material('Ink',(.006,.003,.012),.27,.11,.15)
smile=material('Smile',(.01,.005,.021),.68)
blush=material('Cheeks',(1,.164,.3),.6,subsurface=.14)
inside=material('Petal',(1,.36,.47),.7,subsurface=.1)
shine=material('Shine',(1,1,1),.34,emit=1.1)
violet=material('Detail',(.29,.25,.91),.23,.03,.4)
sky=material('Sky',(.1,.52,1),.2,0,.7)

def finish(obj,mat):
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth=True
    return obj

def orb(tag,loc,r,mat=snow,rot=(0,0,0),n=64):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=n,ring_count=n//2,location=loc)
    ob=bpy.context.object
    ob.name=tag
    ob.scale=r
    bpy.ops.object.transform_apply(location=False, rotation=False,scale=True)
    ob.rotation_euler=rot
    return finish(ob,mat)

def custom(tag,verts,faces,mat):
    mesh=bpy.data.meshes.new(tag)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    ob=bpy.data.objects.new(tag,mesh)
    scene.collection.objects.link(ob)
    return finish(ob,mat)

def strand(label,points,r,mat,parent=None,bevel=4):
    cv=bpy.data.curves.new(label,type='CURVE')
    cv.dimensions='3D'
    cv.resolution_u=18
    cv.bevel_resolution=bevel
    cv.bevel_depth=r
    cv.use_fill_caps=True
    sp=cv.splines.new('BEZIER')
    sp.bezier_points.add(len(points)-1)
    for bp,pt in zip(sp.bezier_points,points):
        bp.co=pt[:3]
        bp.handle_left_type='AUTO'
        bp.handle_right_type='AUTO'
        bp.radius=pt[3] if len(pt)==4 else 1
    ob=bpy.data.objects.new(label,cv)
    cv.materials.append(mat)
    scene.collection.objects.link(ob)
    ob.parent=parent
    return ob

def fluff(ob,density=8500,length=.058,count=14):
    if os.getenv('FUR','1')=='0': return
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.particle_system_add()
    sys=ob.particle_systems[-1]
    sys.seed=random.randrange(33)
    ps=sys.settings
    ps.type='HAIR'
    ps.count=density
    ps.hair_length=length
    ps.hair_step=3
    ps.root_radius=.54
    ps.tip_radius=.10
    ps.radius_scale=.0038
    ps.child_type='INTERPOLATED'
    ps.child_percent=3
    ps.rendered_child_count=count
    ps.child_length=.84
    ps.child_length_threshold=.65
    ps.clump_factor=.23
    ps.roughness_1=.012
    ps.roughness_1_size=.27
    ps.roughness_2=.014
    ps.roughness_2_size=.21
    ps.roughness_endpoint=.035
    ps.roughness_end_shape=1.15

def slab(z,size,angle,mat,h=.208,rounding=.303):
    r=rounding
    a=size*.5-r
    outline=[]
    for j,(x,y) in enumerate([(a,a),(-a,a),(-a,-a),(a,-a)]):
        for i in range(21):
            theta=(j+i/20)*pi/2
            outline.append((x+r*cos(theta),y+r*sin(theta)))
    n=len(outline)
    v=[(x,y,k) for k in [-.5*h,.5*h] for x,y in outline]
    faces=[tuple(reversed(range(n))), tuple(range(n,2*n))]
    for i in range(n):
        p=(i+1)%n
        faces.append((i,p,p+n,i+n))
    ob=custom('Layer',v,faces,mat)
    ob.location.z=z
    ob.rotation_euler.z=angle
    bevel=ob.modifiers.new('Soft edges','BEVEL')
    bevel.width=.067
    bevel.segments=7
    bevel.harden_normals=True
    ob.modifiers.new('Planar','WEIGHTED_NORMAL').keep_sharp=True
    return ob

def stack():
    for j,(z,s,ang,mat) in enumerate([(-.158,2.66,.627,pearl),(-.485,2.66,.627,lilac),(-.818,2.66,.627,blue)]):
        layer=slab(z,s,ang,mat,.245,.33)
        for n in range(3):
            light=orb('Signal',(.69+n*.117,-s*.5,-.004),(.033,.015,.033),violet if j==0 else shine,n=24)
            light.parent=layer

pose=os.getenv('POSE','stack')
def face():
    anchor=bpy.data.objects.new('Mofu',None)
    scene.collection.objects.link(anchor)
    anchor.rotation_euler.z=-.205 if pose=='stack' else -.18 if pose=='forms' else .07
    if pose!='stack':
        anchor.rotation_euler.y=.095 if pose=='forms' else -.06
    body=orb('Mochi',(0,0,.725),(1.15,1,.92),snow,n=144)
    for v in body.data.vertices:
        h=v.co.z/.92
        v.co.x*=1-.138*h
        v.co.y*=1-.115*h
        v.co.z=max(-.758,v.co.z)
    parts=[body]
    for d in [-1,1]:
        ear=orb('Ear',(d*.69,.025,1.411),(.306,.315,.398),snow,(.04,.42*d,0))
        parts.append(ear)
    for x,sz,tilt in [(-.085,.342,.55),(.133,.27,.72)]:
        parts.append(orb('Tuft',(x,-.02,1.61),(.12,.131,sz),snow,(.05,tilt,0)))
    bpy.ops.object.select_all(action='DESELECT')
    for piece in parts:piece.select_set(True)
    bpy.context.view_layer.objects.active=body
    bpy.ops.object.join()
    body.data.remesh_voxel_size=.016
    bpy.ops.object.voxel_remesh()
    smooth=body.modifiers.new('Cloud','SMOOTH')
    smooth.iterations=10
    smooth.factor=1.4
    bpy.ops.object.modifier_apply(modifier='Cloud')
    for p in body.data.polygons:p.use_smooth=True
    body.parent=anchor
    fluff(body,19500,.078,15)
    for d in [-1,1]:
        ear=orb('Blossom',(d*.76,-.248,1.537),(.157,.077,.205),inside,(.32,d*.45,.14*d))
        ear.parent=anchor
        fluff(ear,290,.024,7)
        paw=orb('Paw',(d*.662,-.747,.163),(.244,.271,.215),snow,(.13,.08*d,.28*d))
        paw.parent=anchor
        fluff(paw,1700,.047,12)
        if d==1 and pose=='forms':
            strand('Wink',[(.315,-.985,.97),(.413,-.946,1),(.343,-.967,1.058)],.026,smile,anchor)
            cheek=orb('Cheek',(d*.576,-.902,.85),(.139,.041,.068),blush,(-.25,.04*d,.546*d))
            cheek.parent=anchor
            continue
        eye=orb('Eye',(d*.389,-.924,1.015),(.090,.075,.115),night,(-.26,.06*d,.32*d))
        eye.parent=anchor
        spot=orb('Glint',(d*.397-.019,-.99,1.048),(.022,.013,.022),shine,(-.26,0,.33*d),32)
        spot.parent=anchor
        cheek=orb('Cheek',(d*.576,-.902,.85),(.139,.041,.068),blush,(-.25,.04*d,.546*d))
        cheek.parent=anchor
    points=[(-.148,-1.02,.964),(-.113,-1.028,.902),(-.052,-1.038,.903),(0,-1.034,.948),
            (.052,-1.038,.903),(.113,-1.028,.902),(.148,-1.02,.964)]
    strand('Smile',points,.024,smile,anchor)
    for v in [points[0],points[-1]]:orb('Corner',v,(.024,)*3,smile,n=32).parent=anchor

def aim(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,loc,size,color,power,target=(0,0,.48)):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=power
    light.color=color
    light.shape='DISK'
    light.size=size
    ob=bpy.data.objects.new(name,light)
    scene.collection.objects.link(ob)
    ob.location=loc
    aim(ob,target)
    return ob

face()
if pose=='stack': stack()
target=(0,0,.24 if pose=='stack' else .96)
bpy.ops.object.camera_add(location=(0,-10,4.1 if pose=='stack' else 2.4))
cam=bpy.context.object
cam.data.type='ORTHO'
cam.data.ortho_scale=3.88 if pose=='stack' else 2.67
aim(cam,target)
scene.camera=cam
lamp('Paper',(-3.6,-4.2,6),3.8,(1,.92,.847),833)
lamp('Side',(4.8,-2.8,2),4,(.53,.55,1),183)
lamp('Dawn',(2.5,3.8,3.7),3,(1,.83,.87),800)
lamp('Periwinkle',(-3,2,.9),2.5,(.47,.58,1),230)
lamp('Softbox',(-1.2,-4,2.6),3.8,(1,.89,.95),55,(0,0,1.2))
bpy.ops.render.render(write_still=True)
