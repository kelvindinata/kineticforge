"""Original procedural Blender prototype; run in Blender 4.3+ with --background.
Example: KF_RENDER_DIR=/tmp/kf-blender blender -b -t 4 --python scripts/render-coach-blender.py
Encode with ffmpeg -framerate 16 -i /tmp/kf-blender/%04d.png -c:v libwebp_anim -quality 82 -loop 0 coach.webp.
"""
import bpy
import math
import os
from mathutils import Vector

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = 320
scene.render.resolution_y = 240
scene.render.resolution_percentage = 100
scene.render.fps = 16
scene.frame_start, scene.frame_end = 1, 48
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = os.path.join(os.environ.get('KF_RENDER_DIR', '/tmp/kf-blender'), '')
shade = scene.display.shading
shade.light = 'STUDIO'
shade.color_type = 'OBJECT'
shade.show_shadows = True
shade.show_cavity = True
shade.cavity_type = 'BOTH'
shade.background_type = 'WORLD'
scene.world.color = (.015, .027, .051)

teal = (.045, .6, .56, 1)
navy = (.06, .13, .24, 1)
skin = (.68, .39, .25, 1)
white = (.8, .89, .98, 1)
gold = (.92, .45, .05, 1)

def sphere(name, color):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12)
    ob = bpy.context.object
    ob.name, ob.color = name, color
    for polygon in ob.data.polygons:
        polygon.use_smooth = True
    return ob

def capsule(name, color):
    return sphere(name, color)

def point(ob, xyz, scale, frame):
    ob.location, ob.scale = xyz, scale
    for prop in ('location', 'scale'):
        ob.keyframe_insert(data_path=prop, frame=frame)

def segment(ob, a, b, width, frame):
    va, vb = Vector(a), Vector(b)
    delta = vb - va
    point(ob, (va + vb) / 2, (width, width, delta.length / 2 + width * .55), frame)
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = delta.to_track_quat('Z','Y')
    ob.keyframe_insert(data_path='rotation_quaternion', frame=frame)

head = sphere('Head', skin)
hair = sphere('Hair', navy)
shirt = capsule('Training jersey', teal)
shorts = sphere('Shorts', navy)
weight = capsule('Dumbbell grip', white)
plates = [sphere('Dumbbell plate', gold) for _ in range(2)]
limbs = [(capsule('Thigh', navy), capsule('Shin', skin), sphere('Trainer', white),
          capsule('Sleeve', teal), capsule('Forearm', skin), sphere('Hand', skin)) for _ in range(2)]
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.025))
bpy.context.object.color = (.035, .06, .10, 1)

def move(a, y, z):
    return (a, y, z)

for frame in range(1, 49):
    t = (1 - math.cos((frame-1) / 48 * math.tau)) / 2
    hp = (-.25*t, 0, 1.08-.42*t)
    sh = (.075+.13*t, 0, 1.62-.46*t)
    skull = (sh[0]+.052+.04*t, 0, sh[2]+.205)
    point(head, skull, (.102,.108,.145),frame)
    point(hair, (skull[0]-.027,0,skull[2]+.073), (.094,.109,.075),frame)
    point(shorts, hp, (.18,.237,.145),frame)
    segment(shirt,hp,sh,.196,frame)
    center = (sh[0]+.256,0,sh[2]-.153)
    segment(weight,(center[0],-.151,center[2]),(center[0],.151,center[2]),.031,frame)
    for i, side in enumerate((-1,1)):
        y=.156*side
        thigh,shin,shoe,sleeve,forearm,hand=limbs[i]
        ankle=move(.022,y,.145)
        knee=move(.09+.133*t,y,.594-.11*t)
        segment(thigh,move(hp[0],y,hp[2]),knee,.098,frame)
        segment(shin,knee,ankle,.072,frame)
        point(shoe,(.078,y,.068),(.148,.086,.066),frame)
        shoulder=move(sh[0],.201*side,sh[2])
        elbow=move(sh[0]+.155,.20*side,sh[2]-.245)
        wrist=move(center[0],.101*side,center[2])
        segment(sleeve,shoulder,elbow,.064,frame)
        segment(forearm,elbow,wrist,.047,frame)
        point(hand,wrist,(.053,.052,.052),frame)
        point(plates[i],(center[0],.172*side,center[2]),(.119,.048,.119),frame)

bpy.ops.object.camera_add(location=(3.3,-5.8,2.52))
camera=bpy.context.object
camera.rotation_euler=(Vector((0,.0,1.0))-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type='ORTHO'
camera.data.ortho_scale=2.66
scene.camera=camera
bpy.ops.render.render(animation=True)
