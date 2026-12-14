"""FLOVA 04 | The mirror / farewell.  Blender 5.2.2, Workbench.

Three physical sets. The first has a virtual room behind the aperture of a
pierced mirror. The figures there are built in reflected coordinates. No
textures, source frames, external objects, or runtime handlers are needed.
"""
from pathlib import Path
from math import sin, cos, pi, sqrt, atan2, radians as rad
from mathutils import Vector as V, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
import bpy
import json

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '古装写实短片，暖褐色的木作间里有一对中年男女。花瓣形金属圆镜映出两人的面容。窗边透进柔和的浅金色日光，暗处泛青，皮肤上的汗光、衣料的细纹和镜框的金银光泽都清晰可见。',
                'watermark': '左上角白色猫形方印内有<text>木</text>，下方为<text>陈困困</text>。',
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 2.96,
                           'description': '前景中央偏左是一面圆镜，金铜色的厚实内圈外沿排着两层错落的花瓣，银白细丝在花瓣里交织成扇形，花心是金色的小团花。镜面有一层淡青色的薄雾般的反光。左右两侧是男子骨节分明的手，右边露出米黄色袖口和一小团灰布。镜中左下角的男子肤色较深，戴黑色软帽，额角有汗。右上方的女子黑发挽起，眉眼柔和，身穿有青灰花纹的藕粉色交领上衣，胸前露出深蓝色衣料。两人之间有一块折起的浅杏色布巾。镜外是棕色木桌，右上方斜放着长柄木制工具。'},
                          {'shot_index': 2,
                           'start_time': 2.96,
                           'end_time': 9.46,
                           'description': '两人在窗边相视而笑。左侧靠后的女子脸庞圆润，乌黑的高髻上斜插着一支缀有白珠的簪子，鬓边有几缕卷发。藕粉色长袖衫上布满细小的青灰色团花，深蓝色齐胸裙上系着细细的暗红色带子，臂弯搭着米白色薄纱。右侧坐着的男子面庞瘦削，皮肤棕黄，眼角带着细纹，头戴黑布软帽，浅麻色圆领布衫外系深褐色围裙。光从左侧木窗透入，勾亮女子的发丝和肩头。右后方的木架上摆着带深色搭扣的长方木盒和小罐。下方的白色字幕为<text>食盒放门房就行</text>和<text>明日再来看你</text>。'},
                          {'shot_index': 3,
                           'start_time': 9.46,
                           'end_time': 10.0,
                           'description': '中央偏右的男子面朝左侧，黑布软帽下的额头有细密汗珠，眼里有亮光，嘴角微弯。暖光落在他的眉骨、鼻梁和颧骨上，右边脸颊隐在柔和的棕色阴影里。肩头可见粗织的浅麻色衣料和深棕色围裙带。左边缘是女子的一截藕粉色衣袖和浅米色薄纱。后方木窗的竖格之间透着乳黄色的光，灰青墙面和右侧棕色木架的轮廓略显模糊。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': [],
           'subjects': [{'anchor': '前景圆镜两侧的双手及镜中左下角，室内右侧坐着，末段在中央偏右', 'appearance': '中年男子，肤色棕黄，额头有汗，眼角有细纹，戴黑色布帽，穿浅麻色布衫，系深褐色围裙。'},
                        {'anchor': '镜中右上方，室内左侧靠后、紧邻男子肩头，末段衣袖在画面左缘',
                         'appearance': '中年女子，黑发高髻配白珠簪，面容温和，穿藕粉色印花交领长袖衫、深蓝色齐胸裙，配暗红色细带和米色轻纱。'}]}}

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = "FLOVA 04  |  The mirror"
sc.render.engine = 'BLENDER_WORKBENCH'
sc.render.resolution_x, sc.render.resolution_y = 1280, 720
sc.render.resolution_percentage = 100
sc.render.fps, sc.render.fps_base = 24, 1.0
sc.frame_start, sc.frame_end = 1, 240
sc.render.threads_mode, sc.render.threads = 'FIXED', 3
sc.render.image_settings.media_type = 'VIDEO'
sc.render.ffmpeg.format = 'MPEG4'
sc.render.ffmpeg.codec = 'H264'
sc.render.ffmpeg.constant_rate_factor = 'MEDIUM'
sc.render.ffmpeg.audio_codec = 'NONE'
sc.render.filepath = str(OUT / 'L2.mp4')
sc.render.use_file_extension = True
sc.display.render_aa = '5'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'studio.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_shadows = False
sh.show_cavity = True
sh.cavity_type = 'BOTH'
sh.curvature_ridge_factor = .52
sh.curvature_valley_factor = .76
sh.cavity_ridge_factor = .35
sh.cavity_valley_factor = 1.04
sc.display.matcap_ssao_distance = .038
sc.display.matcap_ssao_samples = 15
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = .22
sc.world = bpy.data.worlds.new('Skylight')
sc.world.color = (.4,.46,.51)
bpy.context.preferences.filepaths.save_version = 0

# Screen coordinates at the datum plane have +x right, +z up. Camera
# distance F also gives focal length in 1280-wide image units. All depths
# are true perspective distances in the local units of the set.
X,Y,Z = V((1,0,0)),V((0,1,0)),V((0,0,1))
def P(x,y,d=0):
    return V((x,d,-y))
def rz(a): return Quaternion(Z,rad(a))
def ry(a): return Quaternion(Y,rad(a))
def rx(a): return Quaternion(X,rad(a))
def pos(x,y,d=0):
    return P(640+(x-640)*(1+d/F),360+(y-360)*(1+d/F),d)
def mix(x,y,a): return x+(y-x)*a
def sample(keys,f):
    """Shape preserving interpolation, including zero velocity at extrema."""
    if f<=keys[0][0]: return keys[0][1:]
    if f>=keys[-1][0]: return keys[-1][1:]
    i=0
    while keys[i+1][0]<f: i+=1
    a,b=keys[i],keys[i+1]
    d=b[0]-a[0]
    t=(f-a[0])/d
    def tangent(k,j):
        def slope(n):
            return (keys[n+1][j]-keys[n][j])/(keys[n+1][0]-keys[n][0])
        if k==0: return slope(0)
        if k==len(keys)-1: return slope(k-1)
        u,v=slope(k-1),slope(k)
        return 0 if u*v<=0 else 2*u*v/(u+v)
    return [mix(a[j],b[j],t*t*(3-2*t))+d*t*(1-t)*((1-t)*tangent(i,j)-t*tangent(i+1,j)) for j in range(1,len(a))]

def mat(name,c):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*c,1)
    m.roughness=1
    return m
man=mat('A | amber clay',(.69,.426,.246))
woman=mat('B | celadon clay',(.235,.526,.584))
front={man:mat('A | plane',(.91,.654,.419)),woman:mat('B | plane',(.428,.751,.774))}
linen=mat('Folded linen',(.9,.822,.64))
rag=mat('Polishing pad',(.213,.292,.325))
gold=mat('Outer petals',(.674,.493,.281))
rim=mat('Rounded molding',(.82,.67,.435))
wire=mat('Piercing',(.9,.796,.592))
bronze=mat('Undercut',(.415,.286,.181))
plaster=mat('Warm plaster',(.65,.618,.559))
wash=mat('Window recess',(.438,.526,.556))
wood=mat('Ash',(.423,.352,.287))
edge=mat('Rail',(.316,.317,.303))
panel=mat('Inset panel',(.565,.501,.435))
sky=mat('Paper pane',(1.,.994,.96))
glass=mat('Reflected wall',(.402,.477,.484))
jar=mat('Vessel',(.738,.675,.552))
stage=None
col=sc.collection
def obj(name,data=None,parent=None):
    o=bpy.data.objects.new(name,data)
    col.objects.link(o)
    o.parent=parent if parent is not None else stage
    o.rotation_mode='QUATERNION'
    return o
def start(name,offset,scale,focal):
    global stage,col,F,O,U
    col=bpy.data.collections.new(name)
    sc.collection.children.link(col)
    stage=None
    stage=obj(name+' | set')
    O=V((offset,0,1.6))
    stage.location=O
    stage.scale=(scale,)*3
    F=focal
    U=scale
def mesh(name,verts,faces,m,parent=None,smooth=True):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    data.materials.append(m)
    if smooth: data.polygons.foreach_set('use_smooth',[True]*len(faces))
    return obj(name,data,parent)
def transform(o,p=None,q=None,size=None,t=None):
    for key,val in (('location',p),('rotation_quaternion',q),('scale',size)):
        if val is None: continue
        if key=='rotation_quaternion' and val.dot(o.rotation_quaternion)<0: val=-val
        setattr(o,key,val)
        if t is not None: o.keyframe_insert(data_path=key,frame=t)
    return o
def shell(name,rings,m,parent=None,closed=False,caps=True,smooth=True):
    n=len(rings[0])
    faces=[]
    for i in range(len(rings)-1+closed):
        a,b=n*i,n*((i+1)%len(rings))
        for j in range(n):
            k=(j+1)%n
            faces.append((a+j,a+k,b+k,b+j))
    if not closed and caps:
        faces.extend([tuple(range(n-1,-1,-1)),tuple(range(b,b+n))])
    return mesh(name,[p for r in rings for p in r],faces,m,parent,smooth)
def loft(name,profiles,m,parent=None,n=32):
    # (z, radius along x, radius along y, optional x/y offsets)
    rings=[]
    for z,a,b,*off in profiles:
        u,v=(off+[0,0])[:2]
        rings.append([(a*cos(j*2*pi/n)+u,b*sin(j*2*pi/n)+v,z) for j in range(n)])
    return shell(name,rings,m,parent)
def lathe(name,p,profile,m,parent=None,n=48):
    o=loft(name,[(z,a,a) for z,a in profile],m,parent,n)
    o.location=p
    return o
def box(name,p,size,m,r=0,parent=None,q=None):
    a,b,c=(v*.5 for v in size)
    v=[(x*a,y*b,z*c) for z in [-1,1] for y in [-1,1] for x in [-1,1]]
    o=mesh(name,v,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)],m,parent,False)
    if r:
        b=o.modifiers.new('Edge fillet','BEVEL')
        b.width=r
        b.segments=3
        b.harden_normals=True
    return transform(o,p,q)
ball_cache={}
def ball(name,p,r,m,parent=None,n=24,q=None):
    key=(m,n)
    if key not in ball_cache:
        o=lathe(name,p,[(sin(a),cos(a)) for a in [pi*(i/n-.5) for i in range(n+1)]],m,parent,n)
        ball_cache[key]=o.data
    else: o=obj(name,ball_cache[key],parent)
    return transform(o,p,q,(r,)*3 if isinstance(r,(int,float)) else r)
def pipe(name,paths,r,m,parent=None,loop=False,sides=2):
    d=bpy.data.curves.new(name,'CURVE')
    d.dimensions='3D'
    d.bevel_depth=r
    d.bevel_resolution=sides
    d.use_fill_caps=True
    for path in paths:
        s=d.splines.new('POLY')
        s.points.add(len(path)-1)
        for point,v in zip(s.points,path): point.co=(*v,1)
        s.use_cyclic_u=loop
    d.materials.append(m)
    return obj(name,d,parent)
def ring(name,p,r,w,m,parent,n=160,q=None):
    o=pipe(name,[[P(r*cos(i*2*pi/n),r*sin(i*2*pi/n)) for i in range(n)]],w,m,parent,True,3)
    return transform(o,p,q)
def basis(z,x):
    z=z.normalized()
    y=z.cross(x).normalized()
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()
def view(cam,f,travel=0,dx=0,dy=0,roll=0):
    transform(cam,O+U*P(640-dx,360-dy,-F+travel),ry(roll)@rx(90),None,f)
    cam.data.lens=F*36/1280
    cam.data.keyframe_insert(data_path='lens',frame=f)
camera=obj('Camera | mirror, two-shot, portrait',bpy.data.cameras.new('Optics'))
camera.data.clip_start=.02
camera.data.clip_end=6
camera.data.sensor_width=36
sc.camera=camera
for f,name in [(1,'Mirror'),(72,'Shoulder'),(228,'Parting')]:
    sc.timeline_markers.new(name,frame=f)

# Limb segments use rounded anatomical sections, with the long axis in Z.
shapes={
 'upper':[(0,.06),(.016,.54),(.055,.92),(.14,1.06),(.22,1.04),(.4,.95),(.63,.88),(.84,.74),(.94,.71),(.985,.55),(1,.22)],
 'lower':[(0,.3),(.02,.62),(.1,.91),(.23,1),(.4,.94),(.62,.79),(.8,.66),(.95,.58),(1,.4)],
 'neck':[(0,.85),(.16,1.05),(.38,.95),(.66,.94),(.88,1),(1,.8)],
 'digit':[(-.16,.11),(-.128,.56),(-.076,.86),(0,.995),(.28,1),(.72,.94),(.98,.9),(1.07,.77),(1.13,.43),(1.15,.11)],
 'tip':[(-.17,.08),(-.13,.62),(-.07,.88),(0,1),(.38,.96),(.63,.92),(.8,.79),(.94,.52),(1,.07)],
 'palm':[(0,.48),(.08,.7),(.26,.86),(.53,.99),(.77,1),(.92,.92),(.985,.68),(1,.26)],
 'foot':[(0,.55),(.16,.94),(.38,.98),(.63,1),(.88,.95),(.98,.72),(1,.28)]
}
parts={}
def bone(parent,name,m,shape,a,b,w,h=None,wide=None,t=None):
    key=parent,name
    if key not in parts:
        n=24 if shape in ['digit','tip'] else 32
        o=lathe(name,V(),shapes[shape],m,parent,n)
        parts[key]=o
    else: o=parts[key]
    q=basis(b-a,wide) if wide is not None else (b-a).to_track_quat('Z','Y')
    return transform(o,a,q,(w,h if h else w,(b-a).length),t)
def joint(parent,name,m,p,r,t=None):
    key=parent,name
    if key not in parts: parts[key]=ball(name,p,r,m,parent,24)
    return transform(parts[key],p,None,None,t)
def digit(root,name,m,points,r,t=None):
    for j,(a,b) in enumerate(zip(points,points[1:])):
        w=r*(1-j*.072)
        bone(root,name+' / '+str(j+1),m,'tip' if j==len(points)-2 else 'digit',a,b,w,t=t)
        if j: joint(root,name+' knuckle '+str(j),m,a,w*1.065,t)
def arm(root,side,m,a,b,c,r,t=None):
    joint(root,side+' | shoulder',m,a,r*1.04,t)
    bone(root,side+' | upper arm',m,'upper',a,b,r,t=t)
    joint(root,side+' | elbow',m,b,r*.72,t)
    bone(root,side+' | forearm',m,'lower',b,c,r*.86,t=t)
    joint(root,side+' | wrist',m,c,r*.47,t)

def head(parent,m,name='Head'):
    # Horizontal sections are tapered towards the jaw. A single planar cap
    # replaces the anterior part of the continuous shell. No facial relief.
    profile=[
      (-1,.08,.11,-.37),(-.985,.23,.275,-.36),(-.94,.415,.46,-.30),
      (-.84,.59,.635,-.215),(-.69,.75,.78,-.127),(-.45,.876,.91,-.046),
      (-.195,.976,.966,0),(.063,1,1,0),(.275,.984,.975,.009),
      (.47,.915,.907,.016),(.66,.806,.787,.027),(.812,.643,.618,.035),
      (.92,.43,.423,.04),(.98,.224,.217,.04),(1,.04,.055,.04)]
    samples=[]
    for i in range(len(profile)-1):
        a,b=profile[i],profile[i+1]
        for k in range(5):
            z=mix(a[0],b[0],k/5)
            samples.append((z,*sample(profile,z)))
    samples.append(profile[-1])
    import bmesh
    h=loft(name,[(z,w,d,0,y) for z,w,d,y in samples],m,parent,112)
    bm=bmesh.new()
    bm.from_mesh(h.data)
    cut=bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
                dist=1e-6,plane_co=(0,-.897,0),plane_no=(0,-1,0),clear_outer=True)
    edges=[e for e in cut['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
    h.data.materials.append(front[m])
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.0002)
    for f in bmesh.ops.holes_fill(bm,edges=[e for e in edges if e.is_valid],sides=0)['faces']:
        f.material_index=1
        f.smooth=False
    bm.to_mesh(h.data)
    bm.free()
    h.data.update()
    return h
def pose_head(h,p,r,yaw,pitch,bank,t=None):
    transform(h,p,ry(bank)@rz(yaw)@rx(-pitch),r,t)
def trunk(root,m):
    # Unit thorax with cervical rise and a narrower waist.
    return loft('Rib cage',[
      (-1,.63,.68),(-.965,.73,.75),(-.86,.755,.78),(-.63,.815,.872),
      (-.42,.91,.981),(-.30,.975,1),(-.19,.996,.957),(-.096,.981,.836),
      (-.039,.914,.695),(.012,.72,.59),(.071,.441,.49),(.105,.29,.42),
      (.115,.205,.338)],m,root,48)
def pelvis_legs(root,m,p,u,sitting,t=None,step=0):
    joint(root,'Pelvis',m,p,(186*u,130*u,145*u),t)
    for i,sd in [(-1,'R'),(1,'L')]:
        a=p+P(i*93,28)*u
        b=a+P(i*31,80 if sitting else 401,-395 if sitting else i*step)*u
        c=b+P(-i*12,404,18 if sitting else i*step*.6)*u
        bone(root,sd+' thigh',m,'upper',a,b,92*u,t=t)
        joint(root,sd+' knee',m,b,59*u,t)
        bone(root,sd+' shin',m,'lower',b,c,64*u,t=t)
        joint(root,sd+' ankle',m,c,37*u,t)
        bone(root,sd+' foot',m,'foot',c+P(0,18,45)*u,c+P(i*15,40,-193)*u,55*u,39*u,X,t)

# --- I. Mirror held above the bench. -----------------------------------
start('01 | Mirror and virtual room',0,.000376,2210)
mirror=obj('Pierced mirror | root')
# The rear set continues behind the bench through a circular sight line.
# Ray / worktop intersection gives a single oblique plane.
def desk(x,y):
    k=(F+1080)/(F+.15*(x-640)+.56*(y-360))
    return pos(x,y,(k-1)*F)
outline=[(-230,272),(530,-160),(924,-40),(1235,158),(1330,363),(660,850),(-350,990)]
v=[]; faces=[]
for (x0,y0),(x1,y1) in zip(outline,outline[1:]+outline[:1]):
    for i in range(38):
        a=i/38
        x,y=mix(x0,x1,a),mix(y0,y1,a)
        b=atan2(y-350,x-560)
        v.extend((desk(x,y),desk(300*cos(b)+560,300*sin(b)+350)))
for j in range(0,len(v),2):
    k=(j+2)%len(v)
    faces.append((j,j+1,k+1,k))
top=mesh('Bench | apron and annular top',v,faces,wood,smooth=False)
mod=top.modifiers.new('Board depth','SOLIDIFY')
mod.thickness=69
bev=top.modifiers.new('Dressed edge','BEVEL')
bev.width=7; bev.segments=3
box('Workshop floor',P(595,570,4710),(5700,140,3700),edge)
for x,y in [(26,916),(1260,448)]:
    p=desk(x,y)
    box('Bench leg',p+P(0,345,100),(180,190,720),edge,13)
def rod(name,a,b,r,m):
    o=lathe(name,a,[(0,r*.77),(r*.2,r),((b-a).length-r*.16,r),((b-a).length,r*.73)],m)
    o.rotation_quaternion=(b-a).to_track_quat('Z','Y')
    return o
rod('Burnisher | handle',desk(905,80)-56*Y,desk(1180,320)-46*Y,34,panel)
rod('Burnisher | round end',desk(896,62)-55*Y,desk(955,110)-55*Y,64,bronze)
rod('Small tool | stem',desk(-16,264)-32*Y,desk(75,422)-26*Y,12,bronze)
rod('Small tool | grip',desk(34,362)-23*Y,desk(75,422)-23*Y,20,edge)
ball('Small tool | knob',desk(1,289)-28*Y,21,wash)
# Revolved bezel with retaining lips and a pronounced inner reveal.
def radial(r,a,d):
    return P(r*cos(a),r*sin(a),d)
def band(name,profile,m):
    return shell(name,[[radial(r,j*2*pi/192,d) for j in range(192)] for d,r in profile],m,mirror,True)
band('Mirror backing | bevel',[(21,269),(29,276),(29,342),(24,349),(9,349),(4,341),(2,283),(7,269)],bronze)
band('Inner bezel',[(12,266),(15,292),(11,310),(4,312),(-4,309),(-5,295),(-2,288),(-4,277),(-3,271),(0,266)],gold)
for r,d,w,m in [(267,3,3,rim),(274,-3,7,rim),(282,-4,2.4,bronze),(290,-3,4,gold),(303,-5,6,rim),(327,-4,4,wire),(341,3,3,gold)]:
    ring('Concentric lip',V((0,d,0)),r,w,m,mirror,192)
# A second tier of offset points shows between the round open fans.
def leaf_point(a,u,v,d):
    return P(u*cos(a)-v*sin(a),u*sin(a)+v*cos(a),d)
def open_leaf(a,outer,inner,d,dep,m,name):
    loops=[]
    for path,depth in [(outer,d),(outer,d+dep),(inner,d+dep),(inner,d)]:
        loops.append([leaf_point(a,u,v,depth) for u,v in path])
    o=shell(name,loops,m,mirror,True,smooth=False)
    bev=o.modifiers.new('Rounded piercing','BEVEL')
    bev.width=2; bev.segments=2
def fan(scale):
    return [(381+scale*(86*cos(t)+4),scale*75*sin(t)*(1+.21*cos(t))) for t in [2*pi*i/48 for i in range(48)]]
tips=[]; filigree=[]; rays=[]; veins=[]; outerwire=[]
for i in range(16):
    a=2*pi*(i-.30)/16
    b=a+pi/16
    outer=[(320,-49),(398,-78),(465,-48),(502,0),(465,48),(398,78),(320,49)]
    inner=[(340,-40),(398,-65),(456,-40),(488,0),(456,40),(398,65),(340,40)]
    open_leaf(b,outer,inner,9,14,gold,'Rear tier | pointed aperture')
    tips.append([leaf_point(b,u,v,8) for u,v in outer])
    for j in range(8):
        t=j*pi/4
        filigree.append([leaf_point(b,434+23*cos(t)+19*cos(s),23*sin(t)+17*sin(s),14) for s in [k*pi/10 for k in range(20)]])
    open_leaf(a,fan(1),fan(.859),-7,16,rim,'Front tier | pierced petal')
    outerwire.append([leaf_point(a,u,v,-8) for u,v in fan(.88)])
    for j in range(23):
        t=j*2*pi/23
        shoots=[]
        for k in range(9):
            f=k/8
            shoots.append(leaf_point(a,mix(400,384+76*cos(t),f),f*66*sin(t)*(1+.21*cos(t))+9*sin(f*pi),-6+3*sin(f*pi)))
        rays.append(shoots)
    for j in range(11):
        t=2*pi*j/11
        veins.append([leaf_point(a,400+(16+10*cos(s))*cos(t)-5.4*sin(s)*sin(t),(16+10*cos(s))*sin(t)+5.4*sin(s)*cos(t),-11) for s in [k*pi/8 for k in range(16)]])
    ball('Flower heart',radial(400,a,-12),(12,7,12),gold,mirror,16)
    ball('Attachment boss',radial(318,a,-9),(14,8,14),rim,mirror,16)
    for j in range(7):
        ball('Mounting bead',radial(316,a+(j-3)*.043,-7),6.5,gold,mirror,12)
pipe('Point piping',tips,2.2,rim,mirror,True,1)
pipe('Rear tier | rosettes',filigree,1.55,wire,mirror,True,1)
pipe('Inner cord',outerwire,2.3,gold,mirror,True,1)
pipe('Radial ribs',rays,1.76,wire,mirror,False,1)
pipe('Flowers',veins,2.95,gold,mirror,True,1)
# Left hand, clasped underneath the rim with the thumb turned over the lip.
grip=obj('A | holding hand',parent=mirror)
bone(grip,'Left distal forearm',man,'lower',P(-286,665,-50),P(-359,354,-25),136)
joint(grip,'Left wrist',man,P(-359,350,-25),81)
bone(grip,'Thenar and palm',man,'palm',P(-357,374,-35),P(-380,165,0),90,60,V((1,0,0)))
ball('Thumb pad',P(-341,259,-52),(66,50,110),man,grip,32,ry(-18))
digit(grip,'Left thumb',man,[P(-323,260,-44),P(-334,181,-66),P(-348,107,-60),P(-359,54,-30)],39)
for j in range(4):
    a=2.89-j*.103
    digit(grip,'Rim grip '+str(j),man,[radial(453-j*4,a-.20,24),radial(477-j*6,a-.1,60),radial(447,a,77),radial(413,a,44)],27-j*1.1)
# Right hand. The origin is the compression point of the pad. The pads of
# the curved fingers are spaced about the thumb, which lies behind the fold.
wipe=obj('A | cleaning hand',parent=mirror)
pad=obj('Pleated polishing rag',parent=wipe)
def pleat():
    loops=[]
    for k in range(19):
        z=k/9-1
        ringpts=[]
        for j in range(64):
            a=2*pi*j/64
            r=(1-abs(z)**3.8)**.39*(1+.09*sin(5*a+z)+.063*sin(8*a-2*z)+.035*cos(11*a+z))
            ringpts.append((r*64*cos(a)+10*sin(2*z),r*31*sin(a),58*z))
        loops.append(ringpts)
    return shell('Pad | gathered surface',loops,rag,pad)
pleat()
for j in range(3):
    pipe('Pad | turned edge',[[P(-62+124*k/20,38+j*7+8*cos(k*.53+j*.3),-16+5*cos(k*.93)) for k in range(21)]],5,rag,pad)
palm=obj('A | palm pivot',parent=wipe)
bone(palm,'Palm',man,'palm',P(395,74,-109),P(193,-54,-98),107,62,P(-.5,.92,0))
ball('Base of thumb',P(287,62,-88),(89,60,74),man,palm,32,ry(18))
for i,path in enumerate([
    [(225,-23,-136),(114,-35,-140),(42,-11,-114),(-1,1,-89)],
    [(242,-63,-114),(125,-100,-110),(65,-74,-94),(19,-31,-69)],
    [(269,-91,-74),(171,-140,-72),(116,-110,-59),(81,-67,-47)],
    [(293,-103,-33),(221,-167,-39),(169,-141,-32),(130,-99,-29)],
    [(267,68,-87),(172,67,-61),(100,37,-40),(34,15,-43)]
]):
    digit(palm,'Polishing digit '+str(i+1),man,[P(*v) for v in path],[29,28,26,23,32][i])
# The thumb and cloth fit between the first finger and the surface.
joint(palm,'Right wrist',man,P(370,66,-98),81)
bone(palm,'Right forearm',man,'lower',P(765,212,-160),P(361,59,-92),152)
# Recorded magnification, bezel center, and index-pad center on the
# tabletop shot. Camera travel provides different magnifications for the
# rim, tools below it and heads in the virtual room.
pushes=[(1,1,560,350,0,0),(6,1.004,560,347,0,-3),(11,1.006,559,345,0,-6),
 (16,1.010,557,340,0,-10),(21,1.018,558,334,0,-16),(26,1.030,561,330,3,-19),
 (31,1.037,560,330,3,-20),(36,1.046,559,329,4,-22),(41,1.056,556,330,2,-23),
 (46,1.066,556,330,3,-24),(51,1.078,557,332,3,-26),(56,1.086,557,333,4,-26),
 (61,1.096,558,333,5,-27),(66,1.106,557,332,6,-29),(71,1.115,558,328,8,-33)]
pad_path=[(1,791,512,0),(9,802,479,2),(17,810,443,5),(21,815,420,7),
 (25,824,389,10),(29,830,371,12),(34,837,353,14),(37,839,353,14),
 (41,840,357,13),(45,842,363,13),(49,843,379,12),(57,843,404,10),
 (65,841,428,8),(71,840,441,7)]
# --- The mirror image. The farther arm and both reflected bodies are
# behind the physical mirror and can be seen only through the aperture.
box('Reflection | limewash',P(450,340,4350),(3500,100,3600),glass)
box('Reflection | corner',pos(309,326,4260),(840,105,3000),panel,13,q=rz(-6))
box('Reflection | post',pos(556,315,4050),(257,160,3200),edge,19,q=ry(-4))
box('Reflection | opening',pos(789,342,4250),(816,135,3110),wash)
for i in [-1,1]:
    box('Outer room',pos(560+i*722,360,1750),(1355,80,3600),edge)
ma=obj('A | reflection')
wa=obj('B | reflection')
hm=head(ma,man,'A | reflected head')
hw=head(wa,woman,'B | reflected head')
tm=trunk(ma,man)
tw=trunk(wa,woman)
hand=obj('B | compress grip')
# Folded end, broad doubled layers and rolled bottom edge.
nap=obj('Forehead cloth',parent=hand)
for j in range(3):
    folds=[]
    for k in range(23):
        v=k/22
        row=[]
        for n in range(16):
            u=n/15-.5
            x=33+u*46+sin(2*pi*v+j*.8)*3+j*2
            y=mix(-31,119-j*7,v)+7*u+2*sin(8*u+4*v)
            d=9+j*6+7*cos(3*pi*u+.8*j+v*2)+sin(v*8+j)*2
            row.append(P(x,y,d))
        folds.append(row)
    ob=shell('Folded cloth | layer',folds,linen,nap,caps=False)
    sld=ob.modifiers.new('Woven edge','SOLIDIFY')
    sld.thickness=3.8
    bm=ob.modifiers.new('Round seam','BEVEL');bm.width=1.6;bm.segments=2
nap.rotation_quaternion=ry(-27)
nap.location=P(-20,1,0)
bone(hand,'Holding palm',woman,'palm',P(124,86,-6),P(77,22,-10),37,23,P(0,1,0))
for i,path in enumerate([
    [(92,6,-17),(55,-5,-24),(29,-4,-21),(12,0,-7)],
    [(89,21,-23),(52,14,-27),(24,16,-23),(6,18,-4)],
    [(83,37,-22),(54,33,-23),(32,35,-19),(17,39,-6)],
    [(79,51,-15),(62,50,-19),(43,52,-14),(33,57,-3)],
    [(106,40,8),(73,26,19),(44,19,30),(24,11,24)]
]):
    digit(hand,'Compress | digit '+str(i),woman,[P(*v) for v in path],9.5-i*.39)
face_path=[(1,377,493,606,287,0),(5,376,492,607,285,0),(12,366,488,600,282,1),
 (21,362,479,598,270,2),(26,368,473,606,262,1),(33,366,471,606,257,0),
 (38,365,471,605,256,-1),(42,357,472,599,256,-2),(49,355,472,599,255,-3),
 (57,351,474,597,256,-4),(65,349,472,597,255,-3),(71,355,467,605,247,-2)]
compress=[(1,424,442,5),(5,423,450,4),(10,413,460,3),(17,407,463,1),
 (21,405,463,0),(26,414,451,-4),(30,416,443,-7),(35,431,406,-8),
 (39,435,377,-6),(42,427,359,-4),(45,418,349,-3),(49,401,343,-1),
 (53,385,342,1),(57,376,350,4),(61,375,355,6),(66,377,354,5),(71,387,347,5)]
for t in range(1,72):
    mag,mx,my,dx,dy=sample(pushes,t)
    tr=F*(1-1/mag)
    dx+=80*(mag-1)*.7
    view(camera,t,tr,dx,dy)
    def at(x,y,d):
        return pos(x,y,d-tr)+P(-dx,-dy,tr)
    transform(mirror,at(mx,my,0),ry(.54*(t/71)**2)@rz(2.3)@rx(3),None,t)
    x,y,b=sample(pad_path,t)
    v=mirror.rotation_quaternion.inverted()@(at(x+4,y+2,-89)-mirror.location)
    transform(wipe,V((v.x,-5,v.z)),None,None,t)
    transform(palm,None,ry(b),None,t)
    transform(pad,P(16,0,-31),ry(b-6),None,t)
    ex,ey,fx,fy,pit=sample(face_path,t)
    md,wd=2600,3310
    m0,w0=1+md/F,1+wd/F
    m1,w1=1+(md-tr)/F,1+(wd-tr)/F
    scaleM=m0/m1
    scaleW=w0/w1
    pm=at(ex-61*scaleM,ey-17*scaleM,md)
    pw=at(fx+57*scaleW,fy-20*scaleW,wd)
    pose_head(hm,pm,V((122,139,155))*m0,49,-11+pit*.55,-6,t)
    pose_head(hw,pw,V((102,117,133))*w0,-29,-13+pit*.72,-6,t)
    nm=pm+P(-23,177,50)*m0
    nw=pw+P(22,165,45)*w0
    bone(ma,'Neck',man,'neck',nm,pm+P(0,49,0)*m0,71*m0,t=t)
    bone(wa,'Neck',woman,'neck',nw,pw+P(0,57,0)*w0,54*w0,t=t)
    transform(tm,nm+P(0,12,0),rz(36),(244*m0,128*m0,452*m0),t)
    transform(tw,nw+P(0,5,0),rz(-15),(183*w0,99*w0,373*w0),t)
    x,y,tilt=sample(compress,t)
    x+=sample([(1,10),(28,12),(31,16),(35,25),(41,21),(46,12),(49,2),(53,3),(57,6),(71,7)],t)[0]
    hc=at(x,y,md-122)
    # Place the cloth's nearest fold against the real cranium. Each cast
    # starts in front of the head and measures clearance along set depth.
    headq=hm.rotation_quaternion
    r=hm.scale
    def local(v):
        v=headq.inverted()@v
        return V((v.x/r.x,v.y/r.y,v.z/r.z))
    direction=local(Y)
    if t==1:
        skull=BVHTree.FromPolygons([v.co for v in hm.data.vertices],[p.vertices[:] for p in hm.data.polygons])
        hem=[nap.location+nap.rotation_quaternion@v.co for ob in nap.children for v in ob.data.vertices]
    shift=0
    for v in hem:
        line=local(hc-pm+(ry(tilt)@v)*m1)
        hit=skull.ray_cast(line-direction*720,direction.normalized())
        if hit[0] is not None:
            shift=max(shift,720-hit[3]/direction.length)
    hc.y-=max(0,shift-2)
    transform(hand,hc,ry(tilt),(m1,)*3,t)
    wrist=hc+(ry(tilt)@P(114,75,-5))*m1
    shoulder=nw+P(131,53,-44)*w0
    elbow=at(718+(x-415)*.36,661+(y-442)*.32,2850)
    arm(wa,'Near',woman,shoulder,elbow,wrist,50*w0,t)
    arm(wa,'Far',woman,nw+P(-136,55,21)*w0,at(527,674,3390),at(430,798,3210),47*w0,t)
    for side,i in [('Left',-1),('Right',1)]:
        arm(ma,side,man,nm+P(i*137,72,i*92)*m0,at(300+i*172,875,2460),at(300+i*230,920,2000),59*m0,t)

# --- II. Bent towards the seated craftsman. -----------------------------
start('02 | Farewell',10,.000655,2600)
# The window has an actual reveal and separate bars. The shelving has a
# recessed back and a portable lidded box with a clasp.
def room(close=False):
    d=1770 if not close else 3040
    u=1+d/F
    xe=26 if not close else 272
    ys=401 if not close else 340
    for x,y,w,h,m in [(xe+953,400,1900,2700,plaster),(xe-594,ys+765,1216,1530,wash)]:
        box('Plaster bay',pos(x,y,d),(w*u,122,h*u),m,6)
    box('Window paper',pos(xe-640,ys-600,d+220),(1410*u,36,1300*u),sky)
    if close:
        for i in range(6):
            box('Paper light well',pos(xe-28-i*56,ys-325,d+155),(66*u,12,696*u),sky,3,q=rz(-22))
    for j in range(14):
        x=xe-j*(56 if close else 43)
        box('Window bar',pos(x,ys-518,d+40),(u*9,102,u*1040),panel,3)
    for x in [xe+17,xe+57]:
        box('Window jamb',pos(x,ys-301,d-120),(38*u,140,1740*u),edge,5)
    box('Window sill',pos(xe-431,ys+19,d-112),(906*u,207,44*u),edge,5)
    box('Dado',pos(xe+50,ys+50,d-89),(1820*u,139,49*u),edge,6)
    box('Panel under window',pos(xe-96,ys+382,d-94),(51*u,96,618*u),edge,6)
    box('Corner post',pos(472 if not close else -448,54,d-135),(55*u,167,2180*u),edge,5)
    x0=687 if not close else 1120
    y0=289 if not close else 242
    r=1040 if not close else 1990
    q=1+r/F
    p=pos(x0,y0,r)
    ax=rz(-10)@ry(-1.4)
    shelf=transform(obj('Cupboard'),p,ax,(q,q,q))
    box('Backboard',P(426,247,267),(901,32,1810),panel,7,shelf)
    for x in (0,865):
        for depth in (0,237):
            box('Frame upright',P(x,256,depth),(35,39,1815),wood,4,shelf)
    for i in (-1,0,1,2,3):
        z=i*(361 if not close else 416)
        if i==-1: z=-302 if not close else -478
        box('Board',P(435,z,123),(883,278,27),wood,5,shelf)
        box('Board | nosing',P(435,z+7,-11),(894,32,20),bronze,4,shelf)
    if not close:
        chest=transform(obj('Lidded chest',parent=shelf),P(455,-14,91),rz(5))
        box('Chest | base',P(0,-31),(289,145,62),wood,6,chest)
        box('Chest | inset',P(0,-63),(284,142,4),bronze,1,chest)
        box('Chest | lid',P(0,-80),(292,148,31),panel,4,chest)
        box('Chest | lock',P(0,-61,-75),(17,6,33),edge,2,chest)
        ball('Chest | button',P(0,-55,-80),5,bronze,chest)
    for x,y,a in ([(503,344,1),(606,344,.82)] if not close else [(107,392,2.4),(274,397,1.28)]):
        base=transform(obj('Pot',parent=shelf),P(x,y,76),None,(a,)*3)
        lathe('Pot | hollow body',V(),[(0,29),(5,30),(15,42),(38,44),(53,32),
              (58,24),(65,24),(69,31),(73,30),(74,24),(68,19),(55,19),(40,35),(18,36),(9,22)],jar,base)
        ring('Pot | ear',P(-39,-50,4),18,4,rim,base,36)
room()
box('Floor',P(610,1547,82),(4210,3880,55),panel)
box('Low stool | seat',P(920,1060,85),(597,442,76),wood,16)
for i in (-1,1):
    for j in (-1,1):
        box('Stool leg',P(920+i*216,1314,91+j*145),(62,478,62),wood,8)
a2=obj('A | seated')
b2=obj('B | standing')
ha=head(a2,man)
hb=head(b2,woman)
ca=trunk(a2,man)
cb=trunk(b2,woman)
chA=P(898,450,55)
transform(ca,chA,rz(-4)@ry(-1),(264,152,523))
deltoid=P(704,553,31)
radA=(134,139,129)
ball('R | deltoid contact surface',deltoid,radA,man,a2,56)
ball('L | deltoid',P(1109,535,61),(124,125,111),man,a2,48)
arm(a2,'R',man,P(686,545,37),P(530,891,-123),P(661,1061,-428),101)
arm(a2,'L',man,P(1105,532,61),P(1181,915,-17),P(1076,1061,-344),104)
pelvis_legs(a2,man,P(903,911,92),1.03,True)
for i,k in [(-1,661),(1,1076)]:
    p=P(k,1061,-385-i*41)
    bone(a2,'Resting palm '+str(i),man,'palm',p,p+P(-i*73,20,-115),56,33,Z)
    for j in range(4):
        q=p+P(-i*68,12+j*12,-106+j*6)
        digit(a2,'Resting '+str((i,j)),man,[q,q+P(-i*21,3,-31),q+P(-i*36,20,-55),q+P(-i*43,34,-63)],11)
# Offsets in the narrow two-shot are small. The final correction to
# frame-left starts as the standing figure prepares to leave.
drift=[(72,0,0),(82,0,2),(107,1,5),(122,2,7),(144,3,9),(162,5,9),
       (172,5,10),(182,3,11),(188,7,12),(193,10,13),(202,12,14),(211,16,15),
       (216,16,15),(220,18,15),(223,23,17),(227,35,21)]
# Orientation keys include the upward turn during the first pat.
man_nodes=[(72,877,276,-53,3,12),(107,876,277,-53,3,12),(150,877,276,-53.7,3.5,12),
 (158,877,276,-54,4,12),(162,873,274,-57,6,13),(167,879,271,-63,8,15),
 (173,882,272,-64,8,15),(180,881,272,-65,7.8,15),(192,882,271,-64,8,15),
 (206,883,270,-64,8,15),(212,881,272,-65,7,15),(218,877,274,-67,6,14),(227,880,273,-66,6,14)]
# Head center in the recorded frame, yaw, elevation and cant.
woman_nodes=[(72,418,150,36,-13,-10),(77,415,145,35,-14,-9),(82,416,142,36,-14,-8),
 (87,420,144,36,-14,-9),(93,420,144,37,-15,-9),(102,419,146,35,-15,-10),
 (108,419,146,35,-15,-10),(111,421,148,36,-15,-10),(115,430,164,38,-12,-13),
 (118,434,175,39,-10,-15),(123,436,182,38,-12,-14),(130,434,179,38,-12,-13),
 (143,432,176,38,-13,-12),(151,433,173,38,-13,-12),(158,440,171,38,-13,-12),
 (168,447,168,39,-13,-12),(174,447,166,39,-13,-12),(183,443,165,38,-13,-12),
 (190,448,163,37,-13,-11),(197,448,160,37,-13,-11),(202,447,155,36,-14,-10),
 (207,445,145,35,-15,-9),(212,438,122,32,-16,-7),(217,426,89,29,-17,-5),
 (220,410,66,27,-17,-4),(223,386,46,25,-18,-3),(225,369,34,24,-18,-3),(227,353,29,23,-18,-3)]
body_nodes=[ # upper center; right elbow; spine inclination; weight shift
 (72,390,296,459,300,661,96,14,0),(108,389,299,457,298,666,96,14,0),
 (123,402,311,444,310,673,103,16,1),(144,402,308,444,313,672,103,16,2),
 (152,407,307,439,308,659,93,16,4),(157,416,307,432,300,644,69,16,6),
 (162,421,307,426,318,661,97,16,7),(167,424,306,421,318,646,90,16,8),
 (171,425,306,419,331,659,104,16,8),(184,421,304,420,330,658,105,16,8),
 (194,428,306,421,336,658,104,15,12),(202,430,305,430,337,657,109,14,19),
 (207,431,304,439,339,655,117,13,31),(212,426,291,452,329,642,126,10,49),
 (217,412,260,477,303,621,131,6,65),(221,393,231,505,263,595,129,3,68),
 (224,362,217,537,221,579,164,1,61),(227,332,206,573,172,573,244,0,39)]
# Wrist x,y and local tangent orientation; clearance is positive when the
# hand is off the shoulder. Two distinct contact intervals begin at 161,170.
pat=[(72,577,546,-31,0),(143,577,546,-31,0),(150,577,546,-31,0),
 (151,574,543,-32,3),(152,565,522,-32,23),(154,551,494,-37,54),
 (156,540,484,-40,71),(157,538,483,-41,74),(158,539,483,-40,73),
 (159,548,493,-37,59),(160,569,521,-31,23),(161,602,537,-25,0),
 (162,602,534,-25,0),(164,602,533,-25,0),(165,591,531,-26,7),
 (166,583,516,-29,27),(167,572,504,-31,42),(168,573,504,-31,42),
 (169,582,516,-29,25),(170,602,534,-26,0),(173,601,535,-26,0),
 (183,598,536,-26,0),(192,599,537,-26,0),(201,599,540,-27,0),
 (208,595,545,-28,0),(214,590,551,-29,0),(217,582,563,-30,0),
 (218,579,570,-30,0),(219,563,577,-27,0),(220,547,590,-22,0),
 (221,530,601,-13,0),(222,529,601,-13,0),(223,475,630,-3,20),
 (224,425,677,9,52),(225,392,701,18,76),(226,363,733,26,96),(227,344,760,31,109)]
# x,y for the far wrist with finger drape over the top, then release.
farhand=[(72,620,460,151,0),(143,620,460,151,0),(157,623,460,150,0),
 (166,639,450,148,0),(171,642,452,150,0),(192,640,458,151,0),
 (200,640,457,158,0),(202,641,453,180,3),(203,638,459,190,10),
 (204,638,475,214,21),(205,635,501,247,33),(207,630,560,277,49),
 (213,625,658,292,69),(219,616,740,357,90),(224,592,810,415,105),(227,567,860,457,115)]
def front_hand(t):
    x,y,b,lift=sample(pat,t)
    q=ry(b)
    # Reference points on the shoulder. Lift and flex are applied in the
    # local palmar frame, preserving a rounded arc across the knuckles.
    k=min(1,lift/40)
    exit=min(1,max(0,(t-222)/4))
    def handpoint(u,v,w=0):
        vec=q@P(u,v)
        px,py=x+vec.x,y-vec.z
        a=(px-704)/134
        z=(py-553)/129
        effect=max(.20,1-a*a-z*z)
        shoulder=31-139*sqrt(effect)
        # As the hand slides down, continue the contact over the biceps.
        biceps=min(1,max(0,(py-538)/68))
        shoulder=mix(shoulder,min(shoulder,-113-.24*(py-595)),biceps)
        shoulder=min(shoulder,-55)
        depth=mix(shoulder-15, -83-.24*u, max(k,exit))-lift+w
        return P(px,py,depth)
    wrist=handpoint(0,0,-26)
    bone(b2,'R | palm',woman,'palm',handpoint(-6,0,-26),handpoint(88,-1,-18),42,20,q@Z,t)
    for i,(v,L) in enumerate([(-29,143),(-9,148),(11,141),(30,119)]):
        path=[handpoint(63,v*.83,-9),handpoint(96 if i!=3 else 85,v-2,-3),
              handpoint(L-24,v,-1),handpoint(L,v+4+exit*4,4+exit*7+min(4,max(0,t-217)))]
        digit(b2,'R | finger '+str(i),woman,path,[10.4,10.6,10.3,9.25][i],t)
    digit(b2,'R | thumb',woman,[handpoint(16,-17,1),handpoint(46,-31,4),
              handpoint(77,-38,9),handpoint(94,-39,13)],12,t)
    return wrist
def back_hand(t):
    x,y,d,drop=sample(farhand,t)
    angle=sample([(72,0),(162,0),(170,4),(195,3),(200,4),(201,6),
                  (202,10),(203,18),(204,31),(205,46),(206,62),(208,79)],t)[0]
    fade=sample([(72,0),(206,0),(209,.3),(213,.78),(219,1)],t)[0]
    # A family of arcs round the shoulder. First roll back the fingertips
    # along the surface, then fold the hand down behind the upper arm.
    def arc(u,deg,r):
        r+=sample([(72,0),(205,0),(207,14),(209,45),(214,54)],t)[0]
        a=rad(deg+angle)
        x1=x+u
        f=sqrt(max(.02,1-((x1-704)/(134+r))**2))
        return deltoid+P(x1-704,-(129+r)*f*cos(a),(139+r)*f*sin(a))
    rest=P(x,y,d+73)
    q=ry(drop*.77)@rx(drop*.14)
    def B(u,v,h,w,j):
        return mix(arc(u,v,h),rest+q@P(u,w,j),fade)
    w=B(-3,47,42,0,0)
    bone(b2,'L | palm',woman,'palm',w,B(70,14,25,-32,-101),42,21,X,t)
    for i in range(4):
        u=46+i*21
        path=[B(u-8,14,18,-29,-87),B(u+1,-2,11,-28,-125),
              B(u+4,-15,11,-14,-162),B(u+6,[-24,-32,-33,-28][i],9,17,-196)]
        digit(b2,'L | finger '+str(i),woman,path,11.5-i*.42,t)
    digit(b2,'L | thumb',woman,[B(23,29,25,-27,-39),B(18,18,20,-21,-73),
                              B(16,6,15,-5,-99),B(13,-6,12,11,-135)],12,t)
    return w
for t in range(72,228):
    dx,dy=sample(drift,t)
    view(camera,t,0,dx,dy)
    x,y,yaw,pitch,bank=sample(man_nodes,t)
    p=P(x,y,-49)
    pose_head(ha,p,(132,159,175),yaw,pitch,bank,t)
    bone(a2,'Neck',man,'neck',P(891,509,34),p+P(8,53,24),86,t=t)
    x,y,d,ex,ey,ed,lean,shift=sample(body_nodes,t)
    def body_pos(x,y,d): return pos(x,y,d)-P(dx,dy)
    chest=body_pos(x,y,d)
    q=ry(-lean*.46)@rz(lean*1.5)@rx(lean)
    transform(cb,chest,q,(209,131,510),t)
    hx,hy,yaw,pitch,bank=sample(woman_nodes,t)
    hp=body_pos(hx,hy,d-188-lean*4)
    pose_head(hb,hp,(126,148,168),yaw,pitch,bank,t)
    bone(b2,'Neck',woman,'neck',chest+P(0,44,-58),hp+P(-6,60,36),67,t=t)
    # Right shoulder is lower in the frame and closer than the left.
    r=chest+q@P(-190,71,-12)
    l=chest+q@P(179,65,5)
    w=front_hand(t)
    arm(b2,'R',woman,r,body_pos(ex,ey,ed),w,76,t)
    w=back_hand(t)
    le=body_pos(x+194,ey-45,d+62)
    arm(b2,'L',woman,l,le,w,75,t)
    pelvis_legs(b2,woman,chest+q@P(0,496,45),.97,False,t,shift)

# --- III. Tighter view from farther round the window side. --------------
start('03 | Portrait',20,.000354,4380)
room(True)
a3=obj('A | portrait')
b3=obj('B | exit')
h3=head(a3,man)
c3=trunk(a3,man)
transform(c3,P(935,568,132),rz(-9)@ry(-1),(495,302,952))
ball('A | near deltoid',P(641,742,80),(210,234,222),man,a3,56)
ball('A | far deltoid',P(1333,700,215),(216,227,213),man,a3,56)
arm(a3,'Near',man,P(627,708,78),P(430,1412,-104),P(510,1707,-704),176)
arm(a3,'Far',man,P(1313,696,217),P(1479,1402,70),P(1255,1672,-503),186)
h4=head(b3,woman)
c4=trunk(b3,woman)
departure=[
 # frame, visible shoulder, elbow, wrist, depth of wrist
 (228,-32,268,204,636,438,645,369),(229,-85,270,157,671,390,696,382),
 (230,-131,271,107,705,325,747,419),(231,-141,273,94,715,301,762,423),
 (232,-154,274,81,719,280,782,449),(233,-192,271,36,741,218,820,471),
 (234,-259,264,-24,756,134,869,516),(235,-291,259,-63,758,86,900,566),
 (236,-310,257,-86,761,49,940,622),(237,-350,252,-133,764,-5,997,686),
 (238,-421,251,-205,772,-95,1051,722),(240,-555,248,-342,779,-254,1119,813)]
reaction=[(228,829,253,-35,1.5,2),(229,826,254,-35,1.5,2),(232,824,254,-35.3,1,2.2),
          (235,821,253,-35.6,1.3,2.4),(238,820,252,-35,1.7,2.2),(240,821,251,-34,2,2)]
for t in range(228,241):
    view(camera,t)
    x,y,yaw,pitch,bank=sample(reaction,t)
    hp=P(x+7,y+1,-86)
    pose_head(h3,hp,(231,284,316),yaw,pitch,bank,t)
    bone(a3,'Neck',man,'neck',P(905,681,13),hp+P(25,115,56),167,t=t)
    x,y,ex,ey,wx,wy,wd=sample(departure,t)
    shld=pos(x,y,978)
    elbow=pos(ex,ey,716)
    wrist=pos(wx,wy,wd)
    chest=shld+P(-283,-97,-28)
    transform(c4,chest,rz(9),(414,222,950),t)
    pose_head(h4,chest+P(22,-274,-167),(226,255,277),25,-13,-2,t)
    bone(b3,'Neck',woman,'neck',chest,chest+P(20,-211,-113),131,t=t)
    arm(b3,'Left',woman,shld,elbow,wrist,142,t)
    arm(b3,'Right',woman,chest+P(-320,102,-59),chest+P(-389,672,-153),
        chest+P(-113,1151,-289),141,t)
    q=ry(-10+(t-228)*5)@rz(-17)
    def palm3(u,v,d=0): return wrist+q@P(u,v,d)
    bone(b3,'L | palm',woman,'palm',wrist,palm3(158,0),83,49,q@Z,t)
    for i in range(4):
        v=i*39-59
        digit(b3,'L | digit '+str(i),woman,[palm3(123,v),palm3(194,v,-9),
              palm3(243,v,3),palm3(284-abs(i-1)*17,v,21)],19.5,t)
    digit(b3,'L | thumb',woman,[palm3(32,-27),palm3(94,-54),palm3(128,-61),palm3(171,-60)],23,t)

# Bake the sampled trajectories without overshoot or a tween across cuts.
for action in bpy.data.actions:
    for layer in action.layers:
        for strip in layer.strips:
            for channelbag in strip.channelbags:
                for curve in channelbag.fcurves:
                    for pt in curve.keyframe_points:
                        pt.interpolation='CONSTANT' if pt.co[0] in (71,227) else 'LINEAR'
sc.frame_set(1)
# SAVE_AND_RENDER
(OUT / 'caption_v3.json').write_text(json.dumps(TIER_CAPTION_V3, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "scene.blend"),compress=True)
bpy.ops.render.render(animation=True)
