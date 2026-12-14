"""聚妖厅 | Six original stages.  Animation is baked into the .blend.
Local stage axes: camera looks toward +Y, Z up. Frame numbers are one-based.
The millimetre focal lengths are solutions for a horizontal 36 mm gate.
"""
import bpy
from math import sin, cos, pi, atan, radians, acos, tan
from mathutils import Vector, Euler
from pathlib import Path
from random import Random
import json

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {
    "tier": "L2",
    "caption_v3": {
        "overview": "中式志怪题材的写实奇幻动画。石殿里冷蓝的天光和橘红的火光交错，湿石板泛着亮斑，兽毛边缘透出一圈细光。通身金橙色的小猴身形浑圆，与身旁两头敦实高大的兽妖、殿上威严的野猪妖和一名青衣长耳男子形成鲜明对照。",
        "watermark": "画面上方半透明灰白字<text>@我自应劫而来</text>",
        "bgm": None,
        "shots": [
            {
                "shot_index": 1,
                "start_time": 0,
                "end_time": 0.42,
                "description": "两头兽妖押送一只金毛小猴。左边的大个子嘴宽肚圆，灰褐色皮肤上布满疙瘩，脖子上系着暗红布巾。右边的野猪模样，鼻头粉褐，嘴边有两根浅黄獠牙，肩上是带尖刺的旧皮甲，腰下围着破布条。两者之间偏下的小猴只有一小团，橙黄卷毛，肚皮浅黄，细长尾巴朝左，头边斜着一截棕色木杆。右后方是陶罐和倚墙的长杆，地上泛着冷白光。底部白字黑边字幕为<text>哎不是</text>和<text>我这锅还没刷完呢</text>。"
            },
            {
                "shot_index": 2,
                "start_time": 0.42,
                "end_time": 1.46,
                "description": "中央的小猴有一张灰蓝色的圆脸，深色的大眼睛斜望上方，嘴角向下，头顶一撮浅色绒毛微卷。背光处的金毛和左侧长尾镶着明亮的金边。左边是灰褐色大腿，右边是野猪妖粗壮的深色腿脚。上边那只灰黑大爪下露出一截粗木杆，右下方另有一把长柄棕刷，刷毛蓬松，根部扎着深色箍圈。后面的火光在潮湿的地面上形成大片橙黄倒影。下方字幕为<text>我这锅还没刷完呢</text>。"
            },
            {
                "shot_index": 3,
                "start_time": 1.46,
                "end_time": 3.92,
                "description": "大殿上方悬着黑底金边的厚匾，四角有卷纹，三个金字从右往左读作<text>聚妖厅</text>。两列深色圆柱下有层叠的金属包边柱础，台阶两旁一近一远的铜火盆里透着橙光。正中高座上是个体形庞大的野猪妖，深色鬃毛，耳廓红亮，宽鼻两旁伸出粗长的獠牙，身披暗甲，腹前横着宽带。座背上方弯角成对，扶手上有圆形饰物。上方岩隙间透下银白天光。开头下方有字幕<text>我这锅还没刷完呢</text>。"
            },
            {
                "shot_index": 4,
                "start_time": 3.92,
                "end_time": 6,
                "description": "中央的小猴被两边的兽妖架在石板地上。小猴圆肚短腿，脸颊是蓬松的橘金色卷毛，胸腹毛色偏奶黄，头顶翘着一缕浅黄色卷毛。灰蓝眼眶下的嘴唇微撅，神情委屈。左边兽妖胸前垂着暗红布巾，手臂上有圆疙瘩，右边野猪妖皮肤乌褐，臂上带尖刺，两侧粗大的指爪与小猴浅色的毛发相衬。后排密布暗褐色兽影，脚下石板接缝清晰。上方的冷白光在中央格外明亮。末尾下方有<text>说吧贡品是不是你偷的</text>。"
            },
            {
                "shot_index": 5,
                "start_time": 6,
                "end_time": 9.58,
                "description": "左下前景是一片虚化的金橙色绒毛，小猴圆圆的后脑勺上翘着一绺弯曲的浅黄毛。中间偏右的中年男子身材瘦长，黑发盘成小髻，横插细簪，两侧有外张的褐色大兽耳，颊边几根长须，眉间皱纹很深，神情严厉。米白色布领交叠在深青长袍里，肩上是毛边粗糙的灰褐色皮坎肩，腰缠深灰布带，一侧挂着串有几把长钥匙的旧金属环。背景近黑，左上方的冷光照亮额头和毛领。下方字幕有<text>说吧贡品是不是你偷的</text>、<text>今个就你一张生脸在库房边上晃</text>、<text>不是你还能是谁</text>。"
            },
            {
                "shot_index": 6,
                "start_time": 9.58,
                "end_time": 10,
                "description": "正中是毛茸茸的金橙色小猴，头顶一绺弯毛在强烈的白色背光下近乎透明。灰蓝色眼眶里露着粉白眼白，深棕瞳仁偏上，鼻口短小，嘴角下垂，小爪尖呈深褐色。左后方露出灰褐色兽妖的大肚子，右后方是野猪妖暗褐色的腰腹和腿脚，远处兽影模糊。底部白色描边字幕有<text>不是你还能是谁</text>和<text>我天不亮才被夹进来的</text>。"
            }
        ]
    },
    "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
    "audit": {
        "tier": "L2",
        "proxy_verified": True,
        "omitted_conflicts": [
            "小猴落地时脚边扬起的薄尘未单独制作。后排兽群按可辨认的轮廓布置，遮挡处的个体数量无法逐一确认。"
        ],
        "subjects": [
            {
                "anchor": "开场两头大妖之间偏下，殿中居中，男子对面左下前景，结尾正中",
                "appearance": "幼小的猴形兽，金橙色卷毛，胸腹浅黄，头顶一绺浅色弯毛，圆脸灰蓝，大眼短吻，细长卷尾。"
            },
            {
                "anchor": "开场左侧及殿中小猴左边，结尾左后方",
                "appearance": "宽嘴、鼓腹的灰褐色兽妖，皮肤多疙瘩，颈前系暗红布巾，腰间旧布破烂。"
            },
            {
                "anchor": "开场右侧及殿中小猴右边，结尾右后方",
                "appearance": "粗壮的野猪妖，深色皮肤，粉褐色鼻头和浅黄獠牙，旧皮甲带尖刺，腰围褐色布条。"
            },
            {
                "anchor": "大殿尽头、弯角座背前的高座中央",
                "appearance": "身躯巨大的野猪妖，深色鬃毛，尖耳，粗长獠牙，肩披暗甲，腹前束着宽带。"
            },
            {
                "anchor": "殿中两名兽妖身后的后排及结尾两侧的远处",
                "appearance": "一排身形厚实、色泽深褐的兽妖，轮廓虚暗，主要可见粗腿和宽脚。"
            },
            {
                "anchor": "小猴后脑勺右上方，画面中间偏右",
                "appearance": "中年男子，体形清瘦，发髻别细簪，褐色大兽耳和长须，深青长袍，白布交领，灰褐皮毛坎肩和深灰腰带，腰侧挂金属钥匙。"
            }
        ]
    }
}

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.fps = 24
scene.frame_start = 1
scene.frame_end = 240
scene.render.threads_mode = 'FIXED'
scene.render.threads = 3
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new('Skylight')
scene.world.color = (.94,.97,1.0)
scene.view_settings.view_transform = 'Standard'
scene.view_settings.exposure = -.22
sh = scene.display.shading
sh.light = 'STUDIO'
sh.use_dof = True
sh.studio_light = 'paint.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_object_outline = False
sh.show_shadows = True
sh.shadow_intensity = .245
scene.display.light_direction = (-.345,.801,.481)
sh.show_cavity = True
sh.cavity_type = 'BOTH'
sh.cavity_ridge_factor = .32
sh.cavity_valley_factor = 1.28
sh.curvature_ridge_factor = .32
sh.curvature_valley_factor = .6
scene.display.matcap_ssao_distance = .32
scene.display.matcap_ssao_samples = 20
scene.display.render_aa = 'FXAA'
bpy.context.preferences.filepaths.save_version = 0

V = Vector
def v(x=0,y=0,z=0): return V((x,y,z))
def rot(x=0,y=0,z=0): return Euler(tuple(map(radians,(x,y,z))), 'XYZ').to_quaternion()
I = rot()
UP = v(0,0,1)
def along(a,b): return UP.rotation_difference((V(b)-V(a)).normalized())
def clamp(x,lo=0,hi=1): return min(hi,max(lo,x))
def ease(x):
    x = clamp(x)
    return x*x*(3-2*x)
def track(t, points):
    # Cardinal cubic interpolation, accepting nonuniform beat spacing.
    if t<=points[0][0]: return points[0][1:]
    if t>=points[-1][0]: return points[-1][1:]
    j = next(i for i,p in enumerate(points) if t<=p[0])
    a,b,c,d = (points[max(0,j-2)], points[j-1], points[j], points[min(len(points)-1,j+1)])
    h = c[0]-b[0]
    u = (t-b[0])/h
    return tuple(B+(C-B)*ease(u)+h*u*(1-u)*((C-A)*(1-u)/(c[0]-a[0])-(D-B)*u/(d[0]-b[0])) for A,B,C,D in zip(a[1:],b[1:],c[1:],d[1:]))
def clay(name,r,g,b):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (r,g,b,1)
    m.roughness = 1
    return m

peach = clay('01 | Apricot', .86,.49,.186)
green = clay('02 | Sage', .32,.51,.42)
blue = clay('03 | Cornflower', .255,.36,.54)
berry = clay('04 | Mulberry', .50,.25,.315)
teal = clay('05 | Lagoon', .147,.447,.51)
pale = clay('Cut plane | warm porcelain',.98,.876,.733)
stone = clay('Pale limestone',.635,.662,.68)
slate = clay('Slate',.28,.326,.381)
cloud = clay('Frost',.806,.834,.85)
sand = clay('Sandstone',.694,.596,.46)
ash = clay('Basalt',.19,.226,.276)
bronze = clay('Architectural trim',.46,.38,.29)
dusk = clay('Recess',.125,.163,.208)
wood = clay('Timber',.46,.27,.152)
straw = clay('Brush fibre',.786,.567,.31)
flame = clay('Hearth',1,.514,.146)
glow = clay('Flame tip',1,.826,.491)
crowd = [clay('Gallery A',.361,.415,.465),clay('Gallery B',.430,.398,.437),clay('Gallery C',.361,.433,.412)]
tiles=[clay('Flagstone %d'%i,c,c+.026,c+.042) for i,c in enumerate([.535,.56,.57,.582,.55])]
rng=Random(409)
meshes={}
obs={}
cams=[]
time=None
def stage(idx,label,start):
    global C,ox,prefix,camera,time
    time=None
    prefix='%02d.'%idx
    C=bpy.data.collections.new(label)
    scene.collection.children.link(C)
    ox=v((idx-1)*100,0,0)
    cd=bpy.data.cameras.new(label)
    cd.sensor_width=36
    cd.sensor_fit='HORIZONTAL'
    cd.clip_start=.05
    cd.clip_end=88
    camera=bpy.data.objects.new(label,cd)
    C.objects.link(camera)
    cams.append(camera)
    camera.rotation_mode='XYZ'
    scene.timeline_markers.new(label,frame=start).camera=camera
def shoot(x,y,z,f,tilt=0,pan=0):
    camera.location=ox+v(x,y,z)
    camera.rotation_euler=(pi/2+tilt,0,pan)
    camera.data.lens=36*f/1280
    for a in ('location','rotation_euler'): camera.keyframe_insert(a,frame=time)
    camera.data.keyframe_insert('lens',frame=time)
def xyz(px,py,y=0):
    # Intersection of a sightline with a selected depth. Used to set constraints.
    x0,y0,z0=camera.location-ox
    a=camera.rotation_euler.x-pi/2
    f=camera.data.lens*1280/36
    z=z0+(y-y0)*tan(a+atan((360-py)/f))
    x=x0+(px-640)*((y-y0)*cos(a)+(z-z0)*sin(a))/f
    return v(x,y,z)
def geo(tag,pts,faces,m,soft=True):
    data=bpy.data.meshes.new(tag)
    data.from_pydata(pts,[],faces)
    data.materials.append(m)
    if soft: data.polygons.foreach_set("use_smooth",[True]*len(faces))
    data.update()
    return data
def turn(tag,profile,m,n=32,smooth=True,cap=None,front=False):
    key=(tag,tuple(profile),m,n,smooth,cap,front)
    if key in meshes: return meshes[key]
    pts=[]; faces=[]
    for j,p in enumerate(profile):
        h,x=p[:2]
        y=p[2] if len(p)>2 else x
        cy=p[3] if len(p)>3 else 0.
        for i in range(n):
            a=i*2*pi/n
            b=(x*cos(a),cy+y*sin(a),h)
            pts.append((b[0],-b[2],b[1]) if front else b)
            if j>0:
                k=(j-1)*n+i
                l=(j-1)*n+(i+1)%n
                faces.append((k,l,l+n,k+n))
    if tag=='Torus':
        for j in range(n):
            k=(j+1)%n
            faces.append((len(pts)-n+j,len(pts)-n+k,k,j))
    else:
        faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range(len(pts)-n,len(pts))))
    data=geo(tag,pts,faces,m,smooth)
    if tag!='Torus':
        data.polygons[-1].use_smooth=False
        data.polygons[-2].use_smooth=False
    if cap is not None:
        data.materials.append(cap)
        data.polygons[-1].material_index=1
    meshes[key]=data
    return data
def put(n,data,p,s=(1,1,1),q=I):
    key=prefix+n
    ob=obs.get(key)
    if ob is None:
        ob=bpy.data.objects.new(key,data)
        C.objects.link(ob)
        ob.rotation_mode='QUATERNION'
        obs[key]=ob
    ob.location=ox+V(p)
    ob.scale=(s,s,s) if isinstance(s,(int,float)) else s
    if ob.rotation_quaternion.dot(q)<0: q=-q
    ob.rotation_quaternion=q
    if time is not None:
        for prop in ('location','rotation_quaternion','scale'):
            ob.keyframe_insert(prop,frame=time)
    return ob
def oval(n,p,s,m,q=I,res=24):
    key=('oval',res,m)
    if key not in meshes:
        count=res//2
        profile=tuple((-cos(a*pi/count),sin(a*pi/count)) for a in [.015,*range(1,count),count-.015])
        meshes[key]=turn('Ellipse',profile,m,res)
    return put(n,meshes[key],p,s,q)
def head(n,p,s,m,q=I):
    # Truncated ellipsoid, one plain planar polygon to indicate forward.
    key=('cranium',m)
    if key not in meshes:
        a=acos(-.845)
        profile=tuple((-cos(t),sin(t)) for t in [0.001]+[a*i/31 for i in range(1,32)])
        meshes[key]=turn('Cranium • anterior plane',profile,m,56,True,pale,True)
    return put(n+'.Head',meshes[key],p,s,q)
def box(n,p,size,m,bevel=0,q=I):
    key=('Block',tuple(size),m,bevel)
    if key not in meshes:
        x,y,z=[l/2 for l in size]
        pts=[(a*x,b*y,c*z) for c in (-1,1) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        f=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        meshes[key]=geo(n,pts,f,m,False)
    ob=put(n,meshes[key],p,1,q)
    if bevel and not ob.modifiers:
        b=ob.modifiers.new('Rounded arris','BEVEL')
        b.width=bevel
        b.segments=3
        b.harden_normals=True
    return ob
def shaft(n,a,b,r,m,end=1,facets=24):
    return put(n,turn('Rod',((0,1),(1,end)),m,facets),a,(r,r,(V(b)-V(a)).length),along(a,b))
def ring(n,p,r,w,m,q=I):
    return put(n,turn('Torus',tuple((w*sin(a*pi/8),r+w*cos(a*pi/8)) for a in range(16)),m,40),p,1,q)
def link(n,a,b,r,t,m,bulge=1.02,segments=24):
    # Rounded tapered shaft; radii describe proximal and distal joints.
    d=V(b)-V(a)
    depth=max(.001,d.length)
    ratio=round(t/r,3)
    pr=((-0.145,.06),(-.12,.50),(-.06,.84),(0,.93),(.14,bulge),(.34,bulge),(.57,(1+ratio)*.52),(.82,ratio*1.05),(1,ratio*.94),(1.065,ratio*.73),(1.117,ratio*.32),(1.13,.02))
    return put(n,turn('Taper',pr,m,segments),a,(r,r,depth),along(a,b))
def chain(n,a,b,c,r1,r2,r3,m):
    link(n+'.Upper',a,b,r1,r2,m,1.05)
    oval(n+'.Hinge',b,r2,m)
    link(n+'.Lower',b,c,r2*.99,r3,m,1.09)
    oval(n+'.End',c,r3,m)
def sweep(n,points,r,m,weights=None,res=6):
    # Cubic path for a flexible tail, decorative volute or digit.
    key=prefix+n
    ob=obs.get(key)
    if ob is None:
        data=bpy.data.curves.new(n,'CURVE')
        data.dimensions='3D'
        data.resolution_u=res
        data.bevel_depth=r
        data.bevel_resolution=3
        data.use_fill_caps=True
        data.materials.append(m)
        sp=data.splines.new('BEZIER')
        sp.bezier_points.add(len(points)-1)
        ob=bpy.data.objects.new(key,data)
        C.objects.link(ob)
        ob.location=ox
        obs[key]=ob
        for i,b in enumerate(sp.bezier_points):
            b.handle_left_type='FREE'
            b.handle_right_type='FREE'
            b.radius=weights[i] if weights else 1
    for j,(b,p) in enumerate(zip(ob.data.splines[0].bezier_points,points)):
        b.co=p
        left=V(points[max(0,j-1)])
        right=V(points[min(len(points)-1,j+1)])
        direction=(right-left).normalized()
        b.handle_left=V(p)-direction*(V(p)-left).length*.34
        b.handle_right=V(p)+direction*(right-V(p)).length*.34
        if time is not None:
            for prop in ('co','handle_left','handle_right'): b.keyframe_insert(prop,frame=time)
def floor(n,xmin,xmax,ymin,ymax,dx=4,dy=2.8,z=0):
    box(n+' grouting',((xmin+xmax)/2,(ymin+ymax)/2,z-.23),(xmax-xmin+2*dx,ymax-ymin+dy,.38),slate)
    for j in range(int((ymax-ymin)/dy)+1):
        for i in range(int((xmax-xmin)/dx)+1):
            x=xmin+(i+.5*(j%2))*dx
            y=ymin+j*dy
            box(n+' %d.%d'%(i,j),(x,y,z-.103),(dx-.016,dy-.016,.206),rng.choice(tiles),.031)
def urn(n,x,y,z,h,m):
    p=((0,.23),(.03,.26),(.12,.31),(.44,.365),(.62,.37),(.77,.34),(.86,.26),(.93,.235),(.96,.267),(1,.27),(1,.224),(.93,.196),(.8,.234),(.67,.28),(.15,.194),(.13,.01))
    put(n,turn('Hollow crock',p,m),v(x,y,z),h)
    ring(n+' lip',(x,y,z+.94*h),h*.24,h*.018,bronze)
def pedestal(n,x,y,scale=1):
    p=((0,.81),(.22,.81),(.27,.74),(.32,.72),(.36,.65),(.5,.65),(.55,.7),(.63,.71),(.7,.62),(1.36,.58),(1.64,.68),(1.71,.72),(1.78,.72),(1.84,.66))
    put(n+'base',turn('Attic base',p,slate),v(x,y,0),scale)
    for j,(z,r) in enumerate([(.26,.74),(.63,.70),(1.39,.60),(1.65,.68),(1.81,.69)]):
        ring(n+str(j),(x,y,z*scale),scale*r,scale*.042,bronze)
def brazier(n,x,y,z,h):
    put(n,turn('Fire basin',((0,.48),(.08,.5),(.18,.33),(.3,.29),(.39,.37),(.48,.69),(.74,.87),(.92,.89),(.95,.95),(1,.95),(1,.81),(.91,.80),(.74,.66),(.63,.31),(.62,.001)),ash),v(x,y,z),h)
    ring(n+' fillet',(x,y,z+.73*h),.875*h,.05*h,bronze)
    for a in (-1,1):
        sweep(n+' scroll'+str(a),[v(x+a*u*h,y,z+w*h) for u,w in ((.81,.61),(1.05,.84),(1.18,1.23),(.96,1.26),(.94,1.13))],.057*h,bronze)
    for i in range(6):
        k=(i-2.5)/4
        s=rng.uniform(-.2,.2)
        obj=put(n+' fire'+str(i),turn('Wisp',((0,.196),(.22,.24),(.47,.2,.19,s),(.63,.134,.123,s/2),(.93,.06,.054,-s), (1,.005,.005,-s*1.42)),(flame,glow)[i%2],14),v(x+k*h,y+s*h,z+.86*h),h,rot(0,0,90))
        for t in range(first,last+4,3):
            obj.scale=v(h,h,h*(1.03-.6*abs(k))*(.91+.18*sin(t*.47+i*1.4)+.09*cos(t*.73+i)))
            obj.rotation_quaternion=rot(0,12*sin(i+1.9*t),90)
            obj.keyframe_insert('scale',frame=t)
            obj.keyframe_insert('rotation_quaternion',frame=t)


# Shared forms. Each character has its own stable matte colour in every stage.
sides=(-1,1)
def sole(n,ankle,k,m,q=I,split=False):
    P=lambda x,y,z: V(ankle)+q@v(x,y,z)*k
    put(n+' Instep',turn('Foot',((-.34,.38,.58,-.34),(-.315,.484,.645,-.35),(-.235,.538,.68,-.35),(-.108,.502,.66,-.32),(.024,.394,.49,-.19),(.18,.303,.321,-.04),(.26,.178,.18)),m,28),ankle,k,q)
    if split:
        for j in (-1,0,1):
            oval(n+' Toe'+str(j),P(.33*j,-.93+.092*abs(j),-.202),v(.19,.34,.14)*k,m,q@rot(0,0,11*j),18)
def fist(n,p,k,m,q=I):
    P=lambda x,y,z: V(p)+q@v(x,y,z)*k
    oval(n+'.Palm',p,v(.513,.381,.44)*k,m,q)
    for i in (-1,0,1):
        oval(n+'.Knuckle'+str(i),P(.287*i,-.255,.05-.035*i*i),v(.169,.2,.325)*k,m,q@rot(-16,0,0),20)
    oval(n+'.Thumb',P(.37,.01,.082),v(.218,.207,.341)*k,m,q@rot(8,-32,0),20)
def stocky(n,p,k,m,q=I,wide=1):
    # Blocky pelvic girdle, low abdomen and vaulted ribcage.
    P=lambda x,y,z: V(p)+q@v(x*wide,y,z)*k
    prof=((-1.26,.13,.18,-.16),(-1.19,.67,.66,-.18),(-.96,1.21,1.02,-.18),(-.49,1.55,1.31,-.15),(.24,1.76,1.51,-.17),(.88,1.78,1.55,-.17),(1.44,1.73,1.37,-.025),(1.99,1.81,1.29,.065),(2.59,1.95,1.31,.04),(3.015,1.85,1.249,.055),(3.33,1.59,1.01,.02),(3.59,1.04,.812,-.03),(3.69,.47,.55,-.035))
    put(n+' Abdomen',turn('Heavy torso',prof,m,40),p,v(wide,1,1)*k,q)
    for a in sides:
        oval(n+' Deltoid'+str(a),P(1.655*a,.05,2.8),v(.69,.72,.76)*k,m,q)
    oval(n+' Neck',P(0,0,3.37),v(.975,.945,.936)*k,m,q)
    head(n,P(0,-.55,4.06),v(1.307,1.237,1.24)*k,m,q@rot(8,0,-5))
    return P
def hind(n,hip,knee,ankle,m,k,q=I):
    chain(n,hip,knee,ankle,k*.827,k*.616,k*.409,m)
    sole(n,ankle,k*1.19,m,q,True)
def small(n,H,k,lean,pitch,yaw,roll=0,squash=1):
    # H denotes the cranium centre, independent of the trunk orientation.
    qr=rot(0,lean,0)
    def P(x,y,z): return H+qr@v(x*k,y*k,z*k*squash)
    pr=((-3.77,.07,.1),(-3.67,.87,.73),(-3.47,1.44,1.137),(-3.13,1.82,1.365),(-2.75,1.983,1.532),(-2.21,2.013,1.54),(-1.72,1.935,1.51),(-1.22,1.79,1.396),(-.82,1.51,1.16),(-.57,1.26,1.008),(-.37,.92,.812),(-.3,.105,.13))
    put(n+'.Pear',turn('Pear torso',pr,peach,44),P(0,.153,0),v(1,1,squash)*k,qr)
    oval(n+'.Neck',P(0,0,-.83),v(1.04,.916,.86)*k,peach,qr)
    head(n,H-v(0,.457 if n=='Cub' and prefix=='04.' else 0,0),v(1.563,1.35,1.391)*k,peach,rot(pitch,roll,yaw))
    return P
def tail(n,pts,k):
    sweep(n+'.Tail',pts,.288*k,peach,[1.05,.94,.91,.95,1],8)
    oval(n+'.Tip',pts[-1],.285*k,peach)
def little_leg(n,H,K,A,k,q=I):
    chain(n,H,K,A,.495*k,.391*k,.265*k,peach)
    sole(n,A,k*.78,peach,q)
def overhead(n,H,k,lean,pitch,yaw,roll,legs,tpoints):
    # The wrist and the timber share a grip frame. The large hand folds
    # around the timber from above; the small arms rise on either side.
    P=small(n,H,k,lean,pitch,yaw,roll)
    T=lambda x,y,z: H+v(x,y,z)*k
    a=T(-3.66,1.02,2.676)
    b=T(4.02,.41,-.854)
    axis=(b-a).normalized()
    shaft(n+' | Handle',a,b,.52*k,wood,1.052,36)
    shaft(n+' | End grain',b-axis*.02*k,b+axis*.01*k,.497*k,bronze)
    grip=a.lerp(b,.257)
    for i in sides:
        s=n+str(i)
        shoulder=P(i*1.31,.15,-1.094)
        if i<0:
            elbow=T(-1.942,-.349,.093)
            wrist=T(-1.704,-.31,1.137)
            hand=T(-1.68,-.246,1.366)
        else:
            elbow=T(1.078,1.258,-.435)
            wrist=T(1.40,1.081,.358)
            hand=T(1.48,.933,.554)
        chain(s+'Arm',shoulder,elbow,wrist,.41*k,.372*k,.259*k,peach)
        oval(s+'Paw',hand,v(.342,.358,.387)*k,peach)
        hip=P(.918*i,.03,-2.915)
        foot=P(1.035*i+.27*legs[i>0],-.247-.82*legs[i>0],-3.79+.704*legs[i>0])
        knee=hip.lerp(foot,.57)+v(.1*i,-.24,.03)*k
        little_leg(s+'Leg',hip,knee,foot,k,rot(-26-42*legs[i>0],10*i,13*i))
    tail(n,[P(-1.36,.81,-2.57)]+tpoints,k)
    # Large hand laid over the shaft with separate, wrapped digits.
    U=lambda x,y,z: grip+v(x,y,z)*k
    oval(n+' Porter.Palm',U(-.20,.08,.652),v(1.927,1.067,1.18)*k,blue,rot(3,9,-9))
    for j in range(3):
        x=-1.31+.93*j
        a1=U(x,-.406,.677-.185*x)
        a2=U(x+.08,-.735,-.152-.245*x)
        a3=U(x+.08,-.352,-.731-.239*x)
        link(n+' Grip.Base'+str(j),a1,a2,.572*k,.481*k,blue)
        oval(n+' Grip.Fold'+str(j),a2,.486*k,blue)
        oval(n+' Grip.Tip'+str(j),a3.lerp(a2,.35),v(.421,.426,.614)*k,blue,rot(30,0,0))
    oval(n+' Thumb',U(1.1,.5,-.006),v(.604,.544,.84)*k,blue,rot(21,-29,5))
    return U(-.221,.20,1.295),grip

# 1. Frontal travelling two-shot. The inner feet start in opposite phases.
stage(1,'01  The escort',1)
first,last=1,10
floor('Antechamber',-14,17,-5,16,3.27,2.12)
for i in range(5):
    x=-11+5.5*i
    shaft('Pillar'+str(i),v(x,9,0),v(x,9,12),.615,slate)
    pedestal('Base'+str(i),x,9)
    if i!=2: box('Recess'+str(i),v(x,11.5,5),(5.54,1,11),ash,.075)
for j in range(12):
    x=5.9+.68*j
    shaft('Rack '+str(j),v(x,8,.1),v(x+rng.uniform(.25,1.01),8.58,rng.uniform(2.4,5.94)),.066,wood)
for j,(x,y,h) in enumerate([(3.21,6.94,2.41),(4.59,6.38,2.12),(5.72,5.84,1.91),(7.54,6.9,1.25)]):
    urn('Crock '+str(j),x,y,0,h,(bronze,sand)[j%2])
brazier('Gate brazier',9.76,5.5,0,1.33)
for time in range(1,11):
    t=time-1
    shoot(t*.153,-17.4-t*.068,3.42-.021*t,1740)
    hx,hy,lean,tipx,tipy,curve=track(time,[
        (1,522,494,7,423,567,57),(3,537,489,15,425,520,38),(5,558,483,14,454,472,-1),
        (7,578,479,4,467,493,-12),(9,597,472,-3,482,544,-14),(10,605,470,1,511,549,-9)])
    depth=-1.003-t*.099
    depth-=.41+ease((t-4)/5)*.26
    H=xyz(hx,hy,depth)
    tp=[xyz(hx+(tipx-hx)*u,hy+(tipy-hy)*u+39*(1-u)-curve*sin((u-.19)*pi/.81),depth+.336) for u in (.503,.703,.91,1)]
    wrist,grip=overhead('Cub',H,.222,lean,-7-10*sin(t*.18),-8-t*1.8,lean*.81,(.5-.4*cos(t*.7),.42+.3*sin(t*.88)),tp)
    for i,m,n in [(-1,green,'Toad'),(1,blue,'Boar')]:
        x=(-4.31 if i<0 else .93)+t*.232
        y=(-.12 if i<0 else .44)-t*.135
        z=3.325+.112*sin(.564*t+.62*i)
        P=stocky(n,v(x,y,z),1,m,rot(3,3.5,16),1.06 if i<0 else 1)
        for j in sides:
            if i==j:
                L=n+'.Outside'
                a=P(i*1.74,-.12,2.69)
                b=P(i*2.28,-.61+.51*cos(.36*t),1.603)
                c=P(i*2.65,-.53+.84*cos(.36*t),.149)
                chain(L,a,b,c,.635,.49,.363,m)
                fist(L,c+v(0,-.124,-.332),.854,m)
            else:
                a=P(-1.65*i,-.13,2.73)
                b=P(-2.009*i,-.875,1.326)
                c=wrist+(v(-.22,.594,.116) if i<0 else v())
                chain(n+' Inside',a,b,c,.647,.486,.388,m)
                if i<0: fist(n+' Rear hand',grip+v(-.392,.61,.272),.916,m)
            # Planted intervals and toe roll are keyed in world space.
            if i<0 and j>0:
                u=clamp((time-5)/5)
                ankle=v(-3.381+1.65*u*u,-.79-.05*u,.407+.234*u+.07*(1-ease((time-1)/2)))
                arot=9*u-19*(1-ease((time-1)/2))
            elif i<0:
                u=ease((time-1)/9)
                ankle=v(-6.31+3.86*u,.015-1.97*u,.407+.366*sin(pi*u))
                arot=20*sin(pi*u)-4
            elif j<0:
                u=ease(clamp(t/9))
                ankle=v(-.66+3.145*u,.184-1.07*u,.407+.534*sin(pi*u))
                arot=19*sin(pi*u)
            else:
                u=ease(t/5)
                ankle=v(2.26+1.13*u,.565-.837*u,.408+.385*sin(pi*(.32+.68*u)))
                arot=-17*(1-u)
            hip=P(j*1.06,0,-.235)
            knee=hip.lerp(ankle,.505)+v(.17*j+.175,-.63-.31*sin(t*.425+j),.023)
            hind(n+str(j),hip,knee,ankle,m,1,rot(arot,0,29+18*j))

# 2. Tighter travelling angle between the two strides. The low brush
# enters separately from screen right, passing behind the near shin.
stage(2,'02  Between strides',11)
first,last=11,35
floor('Kitchen',-13,26,-5,21,4.61,3.5)
box('Great hearth',v(6,19,6),(44,1,13),ash,.08)
for j,x in enumerate((-9,1.51,11.1,22)):
    brazier('Kitchen fire'+str(j),x,14.3,0,2.71)
    box('Fireback'+str(j),v(x,18.27,1.63),(6.7,.87,3.6),dusk,.225)
    for i in sides:
        box('Masonry'+str((i,j)),v(x+3.23*i,16.89,2.57),(1.19,2.75,5.71),slate,.18)
    box('Lintel'+str(j),v(x,16.89,4.46),(7.8,2.78,1.19),slate,.148)
for time in range(11,36):
    t=time-11
    camera.data.dof.use_dof=True
    camera.data.dof.aperture_fstop=.25
    camera.data.dof.focus_distance=16.13
    cx=.412*t
    h=3.995-.048*t
    shoot(cx,-16.5,h,1650)
    hx,hy,lean,pitch,roll=track(time,[
        (11,640,320,23,-6,22),(13,648,295,18,-9,21),(16,682,277,19,-15,24),
        (18,705,276,22,-17,21),(21,749,273,19,-10,19),(23,786,246,23,-15,24),
        (25,843,204,25,-20,23),(27,885,187,27,-17,22),(29,924,190,25,-12,22),
        (31,944,183,22,-10,20),(33,973,139,21,-18,18),(35,996,117,23,-15,22)])
    tx,ty,mx,my,ax,ay=track(time,[
        (11,174,423,271,337,361,382),(12,174,359,267,304,367,385),
        (13,185,310,274,305,370,417),(15,210,273,317,350,397,413),(16,234,282,312,370,412,400),
        (17,273,347,354,340,423,365),(18,316,367,360,295,457,339),(19,315,245,385,281,462,364),
        (20,340,204,398,268,470,360),(22,386,278,429,333,501,375),(23,414,330,470,315,550,348),
        (24,426,319,497,300,575,333),(25,454,306,524,260,604,321),(26,484,309,548,227,652,297),
        (27,514,299,592,181,684,248),(28,546,215,578,138,681,234),(29,564,87,633,132,690,254),
        (30,572,74,647,166,696,270),(31,615,119,635,267,718,325),(32,604,170,628,314,738,352),
        (33,573,236,649,316,740,326),(34,564,278,658,264,760,276),(35,599,274,670,207,769,245)])
    H=xyz(hx,hy,0)
    tp=[xyz(ax,ay,.61),xyz(mx,my,.685),xyz(.516*mx+.484*tx,.607*ty+.393*my-.206*(ay-my),.56),xyz(tx,ty,.44)]
    wr,g=overhead('Cub',H,.717,lean,pitch,-24+4*sin(.33*t),roll,(.541-.43*cos(t*.657),.511+.42*cos(t*.66)),tp)
    # Foreground toad on the left. A second leg advances across the far side.
    xleft,xright,nearx,farx,far2=track(time,[
        (11,-282,1470,-430,948,1876),(13,-294,1560,-419,1091,1750),(16,-205,1435,-315,1260,1530),
        (18,-121,1366,-151,1350,1299),(21,36,1499,37,1404,1322),(24,97,1564,-75,1596,1435),
        (26,37,1657,-71,1857,1124),(28,190,1630,266,1725,876),(30,245,1613,401,1664,998),
        (32,208,1698,356,1632,1121),(35,158,1778,61,1553,1341)])
    q=stocky('Boar',xyz(xright,-488,4.48),3.11,blue,rot(0,3,31))
    chain('Boar.Carry',q(-1.61,-.15,2.65),wr+v(.731,.76,4.73),wr,1.791,1.281,1.022,blue)
    for i,xp in enumerate([farx,far2]):
        a=xyz(xp,592+106*cos(t*.405+i*pi),3.55+i*2.303)
        a.z=max(1.263,a.z)+.69*abs(sin(t*.28+pi*i))
        b=a+v(.564,0,4.51)
        hind('Far stride'+str(i),q((1 if i else -1)*1.307,-.2,-.296),b,a,blue,2.94,rot(4+14*sin(t*.28+pi*i),0,64))
    qq=stocky('Toad',xyz(xleft-201,-220,-1.71),3.14,green,rot(0,9,28))
    a=xyz(nearx-85,727,-3.847)
    a.z=1.258+.46*(sin(t*.222)**2)+.63*ease((t-21)/3)
    hind('Crossing leg',qq(1.28,0,-.18),a+v(.3,.26,4.77),a,green,2.98,rot(-7,0,65))
    hind('Trailing leg',qq(-1.34,0,-.18),v(cx-8,.5,5),v(cx-9,.36,1.414),green,3,rot(0,0,62))
    if time>=25:
        # Broom bristles splay beyond the two binding hoops.
        bx,bz,bangle=track(time,[(25,1850,3.91,3),(26,1620,3.43,4),(27,1312,2.633,5),
                    (28,1131,1.772,8),(29,1061,1.27,5),(30,986,.896,2.5),(31,932,.772,.86),
                    (32,883,.829,-1.95),(33,837,.78,-2.68),(34,795,.767,-2.31),(35,754,.77,-2.45)])
        base=xyz(bx,637,-1.45)
        base.z=bz
        qb=rot(0,90+bangle,track(time,[(25,-76),(26,-66),(27,-43),(28,-8),(29,2),(35,2)])[0])
        def BP(d): return base+qb@v(0,0,d)
        shaft('Brush.Handle',BP(-7.92),BP(.19),.213,wood,1.05)
        oval('Brush.Butt',BP(-7.914),.213,wood)
        put('Brush.Collared socket',turn('Ferrule',((-.36,.247),(-.11,.284),(.14,.446),(.58,.525)),bronze),base,1,qb)
        put('Brush.Head',turn('Brush core',((.25,.406),(.96,.56),(1.625,.68),(2.36,.70),(2.5,.61)),straw),base,1,qb)
        for j in range(19):
            ang=2*pi*j/19
            rad=qb@v(cos(ang),sin(ang),0)
            shaft('Brush.Bundle'+str(j),BP(.371)+rad*.409,BP(2.468+.109*sin(3.71*j))+rad*.619,.091,straw if j%4 else sand,1.53,10)
        for j in range(2): ring('Brush.Binding'+str(j),BP(.215+.252*j),.471+.025*j,.07,dusk,qb)

# 3. Hall. Start high on the overhead tablet, lower the sightline while
# travelling between colonnades, then ease towards the seated figure.
stage(3,'03  Hall of the gathering',36)
first,last=36,94
floor('Court',-13,13,-16,12,3.63,3.32)
for a in sides:
    for j,y in enumerate((-13.37,-9.33,-5.08,-.03,5.15,10.1)):
        n='Peristyle %s.%s.'%(a,j)
        x=4.873*a
        shaft(n+'Column',v(x,y,.33),v(x,y,9.96),.583,ash,.92,40)
        pedestal(n,x,y,.979)
        shaft(n+'Bell',v(x,y,7.11),v(x,y,8.82),.604,slate,1.30,36)
        for k,z in enumerate((7.1,7.24,8.231,8.412,8.765)):
            ring(n+'Collar'+str(k),v(x,y,z),.588+.105*(z-7.08),.062,bronze)
        for k in range(3):
            box(n+'Capital '+str(k),v(x,y,8.75+.46*k),(1.6+.824*k,1.59+.195*k,.471),bronze if k==1 else slate,.07)
        for i in sides:
            shaft(n+'Strut'+str(i),v(x+.38*i,y,8.25),v(x+1.951*i,y,9.886),.159,bronze)
            oval(n+'Boss'+str(i),v(x+i*1.271,y-.891,9.64),(.157,.163,.157),sand)
    box('Arcade runner'+str(a),v(a*4.97,-2,10.37),(2.635,30,.83),slate,.07)
    for j in range(22):
        y=-14+j*1.368
        box('Eave'+str((a,j)),v(a*5.01,y,10.895),(4.75,.3,.356),bronze,.047)
    for j in range(3):
        x=a*(6.77+2.03*j)
        box('Clerestory'+str((a,j)),v(x,2.72,3.5),(1.69,34,7),slate,.13)
    # Faceted rock buttresses at the sides of the opening.
    for j in range(18):
        x=a*rng.uniform(7.19,9.73)
        y=rng.uniform(-8,14)
        box('Rock'+str((j,a)),v(x,y,rng.uniform(3.5,10)),(rng.uniform(1.3,2.8),rng.uniform(1.23,3.85),rng.uniform(4,11)),rng.choice([ash,slate,stone]),.13,rot(rng.uniform(-14,11),rng.uniform(-9,8),rng.uniform(-26,31)))
    for j in range(10):
        box('Rift'+str((j,a)),v(a*rng.uniform(7.69,8.69),rng.uniform(13,20),rng.uniform(3,16)),(rng.uniform(2.2,4.96),rng.uniform(3.1,5.4),rng.uniform(5,10)),rng.choice([cloud,stone]),.176,rot(6*j,j-7,j*12))
    for j in range(4):
        x=a*(4.492+.256*j)
        y=1.8+j*1.39
        urn('Temple Vessel'+str((a,j)),x,y,.0,1.175+j*.263,bronze if j%2 else slate)
brazier('Near incense',-3.73,-6.96,.0,.877)
brazier('Far incense',4.19,3.12,0,.802)
for j in range(3):
    box('Dais '+str(j),v(0,.092,.095+.19*j),(7.061-.415*j,5.27-j*.502,.19),sand if j==2 else stone,.074)
    box('Dais moulding'+str(j),v(0,.092,.057+.19*j),(7.10-.415*j,5.295-j*.502,.047),bronze,.022)
box('Seat block',v(0,.13,1.049),(4.035,2.05,.897),slate,.195)
box('Seat gold line',v(0,.123,1.116),(4.107,2.144,.116),bronze,.043)
box('Seat pad',v(0,.096,1.638),(4.011,2.052,.431),ash,.128)
box('Back',v(0,.981,3.093),(3.06,.568,3.645),slate,.29)
oval('Back crest',v(0,.924,4.31),(1.555,.335,1.017),slate)
for j in range(-3,4):
    a=19*j
    shaft('Shell relief'+str(j),v(0,-.976,.694),v(.623*sin(radians(a)),-.976,.73+.612*cos(radians(a))),.047,sand,1.95)
for a in sides:
    n='Throne '+str(a)
    box(n+' rail',v(a*1.958,.045,1.985),(.683,2.22,.549),slate,.19)
    shaft(n+' pillar',v(a*1.912,-.792,.642),v(a*1.912,-.792,1.963),.292,ash,1.12)
    for j,z in enumerate((.723,.839,1.011,1.479,1.728,1.91)):
        ring(n+' bead '+str(j),v(a*1.912,-.792,z),.343,.053,bronze)
    oval(n+' roundel',v(a*1.911,-1.069,1.948),(.424,.369,.447),sand)
    for j in range(5):
        x=1.90+.133*(j-2)
        sweep(n+' reed'+str(j),[v(a*x,-.925,2.27),v(a*x,-1.36,2.20),v(a*x,-1.392,1.912)],.045,bronze)
    def antler(k,ps,rs,w,m=sand):
        sweep(n+k,[v(a*x,.713,z) for x,z in ps],w,m,rs)
    antler('Arc',[(.00,4.942),(.633,5.178),(1.168,5.635),(1.242,6.12),(1.105,6.418),(.967,6.531)],[1,.932,.56,.32,.16,.006],.217)
    antler('Tine',[(1.07,5.49),(1.071,5.748),(.953,5.945),(.791,6.038)],[1,.612,.38,.006],.142)
    antler('Wing',[(.306,4.313),(1.054,4.624),(1.283,4.792),(1.379,5.028)],[1,.758,.357,.02],.179,bronze)
    for j in range(3):
        x,z=1.19+.178*j,3.71-j*.382
        antler('spur'+str(j),[(x-.21,z),(x,z+.368),(x+.293,z+.592),(x+.566,z+.68)],[1,.77,.433,.008],.205)
shaft('Crest cap',(0,.772,4.81),(0,.772,5.597),.226,bronze,.055)
oval('Crest pearl',v(0,.66,5.048),.207,sand)
# Large occupant. Separate forearm, wrist and curved digit contacts.
for a in sides:
    n='Sovereign '+str(a)
    hip=v(.669*a,-.279,2.039)
    knee=v(1.011*a,-1.114,1.806)
    ankle=v(1.069*a,-1.16,.802)
    chain(n+' leg',hip,knee,ankle,.645,.557,.363,berry)
    sole(n,ankle,.686,berry,rot(0,0,19*a),True)
    arm=v(1.103*a,-.104,3.26)
    elbow=v(1.61*a,-.542,2.751 if a>0 else 2.537)
    wrist=v(a*1.713,-1.105,3.032) if a>0 else v(-1.901,-1.102,2.372)
    chain(n+' arm',arm,elbow,wrist,.476,.361,.261,berry)
    oval(n+' palm',wrist+v(-a*.046,-.137,-.046),(.352,.31,.205),berry)
    for j in range(4):
        x=wrist.x+.135*(j-1.5)-.047*a
        z=wrist.z-.032*abs(j-1.5)
        sweep(n+' Digit'+str(j),[v(x,-1.173,z),v(x,-1.43,z+.038),v(x,-1.589,z-.091),v(x,-1.641,z-.28)],.082,berry,[1,1,.916,.692])
    oval(n+' Thumb',wrist+v(-a*.297,-.163,-.146),(.11,.185,.122),berry)
shaft('Round finial support',v(1.61,-1.199,2.178),v(1.61,-1.199,2.639),.136,bronze)
oval('Round finial',v(1.61,-1.237,2.579),.356,bronze)
for time in range(first,last+1):
    crest,dist=track(time,[(36,520,22.92),(39,475,22.48),(42,432,22.06),(46,378,21.511),(50,332,21.0),
                        (54,289,20.48),(58,255,19.95),(62,224,19.445),(67,201,18.873),(72,182,18.271),
                        (78,156,17.586),(84,140,16.98),(90,130,16.373),(94,120,16)])
    ca=atan((6.53-.123)/(dist+.713))+atan((crest-360)/1570)
    shoot(-.11+.00126*(time-36),-dist,.123,1570,ca)
    breath=sin((time-40)*.088)
    oval('Sovereign | abdomen',v(0,-.103,2.483),(1.409,1.112,1.062+breath*.012),berry,res=44)
    oval('Sovereign | shoulders',v(0,-.006,3.302+breath*.018),(1.511,.93,.849),berry,res=44)
    oval('Sovereign | neck',v(.073,-.22,3.877),(.679,.664,.577),berry)
    head('Sovereign',v(.147,-.608,4.016+breath*.022),(.569,.562,.514),berry,rot(9+breath*2.25,1,-2+1.72*breath))

# A framed, recessed tablet with raised strokes. No fonts or external assets.
time=None
py=-13.163
pz=5.356
box('Sign. Panel',v(0,py,pz),(5.394,.283,1.782),ash,.07)
box('Sign. Inset',v(0,py-.153,pz),(5.173,.079,1.574),dusk,.055)
for a in sides:
    box('Frame horizontal'+str(a),v(0,py-.24,pz+a*.854),(5.535,.191,.134),bronze,.04)
    box('Frame vertical'+str(a),v(a*2.675,py-.24,pz),(.153,.205,1.909),bronze,.043)
    box('Inner horizontal'+str(a),v(0,py-.224,pz+a*.714),(5.096,.061,.052),sand,.02)
    box('Inner vertical'+str(a),v(a*2.521,py-.224,pz),(.056,.065,1.472),sand,.025)
    shaft('Hanger'+str(a),v(a*2.369,py,pz+.918),v(a*2.369,py,9.826),.062,bronze)
    for j in sides:
        n='Corner'+str((a,j))
        box(n,v(a*2.617,py-.314,pz+j*.801),(.358,.128,.327),sand,.048,rot(0,45,0))
        oval(n+' boss',v(a*2.617,py-.397,pz+j*.801),(.101,.071,.101),bronze)
        sweep(n+' curl',[v(a*x,py-.373,pz+j*z) for x,z in [(2.66,.423),(2.775,.807),(2.62,.979),(2.266,.881),(2.094,.913),(2.123,1.002)]],.044,sand)
# Layout is read from right to left.
glyphs=[
[[(1,9),(9,9)],[(1.65,9),(1.65,4),(1.22,2),(.36,.61)],[(2.15,6.7),(9.33,6.7)],[(6.11,6.6),(6.05,1.45),(5.73,.66),(4.3,.82)]],
[[(2.4,9.5),(1.21,4.07),(3.82,1.596)],[(.35,6.84),(4.18,6.84),(3.94,4.11),(2.716,1.882),(.55,.67)],[(8.99,9.35),(4.83,8.37)],[(4.52,5.47),(9.491,5.47)],[(6.9,8.65),(6.83,5.12),(6.08,2.716),(4.015,.628)],[(7.17,5.338),(8.131,2.589),(9.8,.861)]],
[[(.91,9.638),(5.607,9.638)],[(1.71,9.49),(1.71,5.66)],[(4.75,9.32),(4.75,4.998)],[(1.81,8.21),(4.22,8.21)],[(1.81,6.93),(4.202,6.93)],[(.76,5.29),(5.429,5.864)],[(5.885,9.211),(9.137,9.211),(7.841,7.164),(5.791,5.841)],[(6.017,8.728),(7.204,7.31),(9.581,5.77)],[(7.71,4.935),(4.816,4.491),(1.432,4.121)],[(5.04,4.283),(5.1,.403)],[(3.794,3.94),(1.451,2.692)],[(4.831,3.111),(3.052,1.806),(.831,.773)],[(8.822,4.003),(6.88,2.716)],[(5.493,4.025),(7.175,2.154),(9.531,.669)]]]
for j,g in enumerate(glyphs):
    for b,stroke in enumerate(g):
        line=[v((j-1)*1.664+(x-5)*.111,py-.241,pz+(z-5)*.093) for x,z in stroke]
        w=(.06,.055,.04)[j]
        sweep('Relief '+str((j,b)),line,w,sand,res=4)
        for a in (0,-1): oval('Stroke end'+str((j,b,a)),line[a],w,sand,res=12)

# 4. A two-handed hold on each outstretched arm. The four large palms
# target two pairs of points on the cub's upper arms and forearms.
def assembly(n,dist):
    global time
    time=None
    floor('Hall return',-15,15,-5,dist+6,4.903,3.21)
    box(n+'.Wall',v(0,dist+10,12.47),(41,2,25.2),ash,.066)
    for j in range(-3,4):
        x=j*5.92
        box(n+'.Bay'+str(j),v(x,dist+8.05,5.73),(5.34,.76,11),slate if j else stone,.1)
        shaft(n+'.Col'+str(j),v(x+2.97,dist+5.07,.0),v(x+2.97,dist+5.07,19.64),.632,dusk)
        pedestal(n+'.P'+str(j),x+2.97,dist+5.07,1.15)
    for a in sides: brazier(n+'.Lamp'+str(a),a*10.23,dist-2.69,.0,1.53)
    for j in range(9):
        w=rng.uniform(.666,.892)
        x=(j-4)*3.749+.463
        if j==4 and n=='Answer': continue
        y=dist+.892*(j%2)+rng.uniform(-.057,.518)
        m=crowd[j%3]
        b=n+'.Listener'+str(j)
        P=stocky(b,v(x,y,3.358*w),w,m,rot(3,0,-x*1.4))
        for a in sides:
            k=b+str(a)
            chain(k+' Arm',P(1.653*a,0,2.747),P(2.232*a,-.1,1.329),P(2.168*a,-.707,-.157),.619*w,.502*w,.341*w,m)
            oval(k+' Hand',P(2.173*a,-.792,-.461),.43*w,m,res=16)
            chain(k+' Leg',P(1.123*a,0,-.164),P(1.122*a,-.474,-1.594),P(1.077*a,0,-2.944),.84*w,.594*w,.422*w,m)
            sole(k,P(1.077*a,0,-2.944),w*1.2,m,rot(0,0,a*16))
def grasp(n,o,a,m,k):
    # o is on the smaller arm, between the finger pads and opposing thumb.
    A=lambda x,y,z: o+v(a*x,y,z)*k
    wrist=A(.156,.502,.415)
    oval(n+' Palm',A(.062,.156,.377),v(.456,.495,.257)*k,m,rot(0,7*a,0))
    for j in (-1,0,1):
        x=j*.266
        b=A(x,-.218,.363-.051*abs(j))
        c=A(x+.013,-.441,.077-.061*abs(j))
        d=A(x-.026,-.397,-.191-.034*abs(j))
        sweep(n+' Digit'+str(j),[A(x,.141,.438),b,c,d],.139*k,m,[1.05,1.061,1,.846])
        oval(n+' Pad'+str(j),d,.117*k,m,res=16)
    sweep(n+' Opposing',[A(.335,.319,.268),A(.369,.422,-.059),A(.319,.157,-.294)],.163*k,m,[1,.975,.726])
    return wrist
stage(4,'04  The landing',95)
first,last=95,144
assembly('Gallery',12.083)
for time in range(first,last+1):
    t=time-first
    camera.data.dof.use_dof=True
    camera.data.dof.aperture_fstop=.331
    camera.data.dof.focus_distance=14.6+5.62*(1-ease(t/13))
    camera.data.dof.keyframe_insert('focus_distance',frame=time)
    u=ease(t/13)
    l=ease((t-13)/36)
    shoot(0,-15.43+u*.248+l*.173,1.046+.697*u+.044*l,1540+13*l,.148-.058*u-.011*l)
    hx,hy,dy,tilt,roll,body,spread,gripy=track(time,[
        (95,653,296,5.52,23,2,1.0,2.607,-.18),(97,648,279,4.981,24,2,1,2.708,-.181),
        (99,645,256,4.17,24,1,1.014,2.935,-.197),(101,639,222,3.095,21,0,.995,3.117,-.207),
        (102,634,206,2.45,17,0,.96,3.235,-.185),(103,627,205,1.881,10,-1,.96,3.382,-.254),
        (104,621,213,1.257,-7,-2,.98,3.423,-.277),(105,606,225,.74,-23,-4,.993,3.444,-.425),
        (106,595,247,.251,-21,-4,1.012,3.459,-.481),(107,584,277,.076,-11,-3,.943,3.483,-.43),
        (108,581,302,0,3,-3,.872,3.528,-.297),(110,582,308,0,23,-2,.866,3.511,-.212),
        (112,593,300,0,32,0,.899,3.471,-.215),(116,619,298,0,30,1,.923,3.42,-.284),
        (120,646,292,0,25,1,.946,3.374,-.339),(123,653,288,0,19,1,.954,3.353,-.366),
        (129,633,288,0,12,-1,.963,3.401,-.411),(134,618,282,0,3,-1,.972,3.437,-.516),
        (139,630,271,0,-5,0,.983,3.413,-.603),(144,643,268,0,-12,1,.99,3.404,-.695)])
    H=xyz(hx,hy,dy)
    k=1.012
    if time>=106: H.z=body*4.044*k
    P=small('Cub',H,k,.291*roll,tilt,-2+.715*sin(.26*t),roll,body)
    for a,m,n in [(-1,green,'Toad'),(1,blue,'Boar')]:
        limb='Cub '+str(a)
        # Backward pendulum, forward kick, tuck and ankle compression.
        kick,angle=track(time,[(95,0,8),(98,.06,7),(100,.337,-17),(102,.891,-55),(103,1,-64),(104,.783,-35),(105,.376,-22),(106,.09,0),(108,.0,0),(144,0,0)])
        weight=kick*(1.162 if a<0 else .758)
        hip=P(.848*a,-.084,-2.912)
        ankle=P(a*1.026,-.252-weight*1.55,-3.762+.698*weight)
        if time>=106:
            ankle=v(1.013*a-.047+.071*sin((t-13)*.154),-.338-.42*min(.408,kick),.276)
        knee=hip.lerp(ankle,.512)+v(.086*a,-.326-.203*weight,.014)
        little_leg(limb+' leg',hip,knee,ankle,k,rot(angle,0,9*a))
        shoulder=P(1.24*a,.092,-1.04)
        elbow=H+v(a*(spread-.962),-.008,gripy-.069)
        paw=H+v(a*spread,-.182,gripy-.294)
        wrist=paw+v(-.222*a,.048,.141)
        chain(limb+' arm',shoulder,elbow,wrist,.509,.395,.335,peach)
        oval(limb+' paw',paw,v(.349,.366,.439),peach,rot(6,19*a,0))
        # Two interlocking grasps: one in front and one from the rear.
        near=elbow.lerp(wrist,.707)
        far=shoulder.lerp(elbow,.548)
        w1=grasp(n+' Near',near,a,m,1.028)
        w2=grasp(n+' Far',far,a,m,1.037)
        # Shifting the hips outward brings the cub down between the guards.
        root=v((4.973+1.322*u)*a,5.72-2.246*u,3.773+.245*sin(.276*t)*clamp(1-t/18)-.153*u)
        Q=stocky(n,root,1.342,m,rot(4+4*u,-a*(9-4*u),-a*(24+5*u)),1.029)
        e1=v((5.831+1.041*u)*a,-.335+1.996*(1-u),5.149+1.211*u-.191*sin(.223*t))
        e2=v((2.375+.286*u)*a,dy+1.352,5.641+1.001*u)
        chain(n+' Front',Q(a*1.725,-.32,2.713),e1,w1,.935,.813,.533,m)
        chain(n+' Back',Q(-a*1.70,-.258,2.709),e2,w2,.849,.761,.477,m)
        for j in sides:
            outer=(j==a)
            if outer:
                step=ease(t/5.8)
                ankle=v((5.735+.394*step)*a,.814-.323*step,.458+.299*sin(pi*step))
                knee=v((5.621+.31*u)*a,1.522-u*.463,2.321+.178*sin(t*.274)*(1-u))
                q=rot(0,0,14*a)
            else:
                step=ease((t-6.8)/5.791)
                ankle=v((3.32-.147*step)*a,4.11-.1*step,.462+.281*step)
                knee=v(3.016*a,3.279-1.126*u,2.291+.088*(1-u))
                q=rot(10*step,0,-a*67)
            hind(n+' legs '+str(j),Q(j*1.113,-.111,-.02),knee,ankle,m,1.123,q)
    xend,zend,xd,yd=track(time,[(95,.46,2.46,.41,1.453),(103,1.034,2.263,.79,2.089),(106,1.688,2.26,1.34,1.896),
                           (108,2.543,2.37,2.455,1.19),(109,2.958,2.351,2.516,1.059),(111,2.864,1.36,2.297,.742),
                           (113,2.794,.503,2.024,.33),(115,2.412,.301,1.69,.308),(120,1.942,.306,1.313,.295),
                           (129,1.82,.331,1.32,.306),(144,1.977,.307,1.472,.309)])
    tail('Cub',[P(.155,1.357,-2.702),v(H.x+.918,dy+1.696,1.021+1.144*(1-ease((t-10)/3))),v(H.x+1.551,dy+1.059,.556+1.405*(1-ease((t-10)/3))),
                v(H.x+xd,dy+.5,yd),v(H.x+xend,dy-.101,zend)],1.091)

# 5. Reverse angle over the apricot head. The speaker crosses towards
# the listener, drifts back to screen right and leans in with hands behind.
stage(5,'05  The questioning',145)
first,last=145,230
floor('Court floor',-13,12,-11,16)
box('Backing',v(0,19,11),(46,1,24),slate,.16)
for j in range(-3,4):
    x=6.41*j
    box('Timber bay'+str(j),v(x,18.40,8),(6.06,.26,15.322),ash,.14)
    shaft('Column'+str(j),v(x+3.12,17.83,0),v(x+3.12,17.83,21),.53,ash)
    box('Mid rail'+str(j),v(x,18.23,5.29),(6.16,.5,.146),dusk,.065)
    box('Cross rail'+str(j),v(x,18.23,6.29),(6.16,.5,.272),slate,.035)
def examiner():
    # Reference landmarks: cranium centre, distance, side bend, axial turn,
    # head flexion, lateral tilt, and head yaw. Positive flexion looks down.
    hx,hy,d,bend,yaw,nod,roll,look=track(time,[
        (145,903,274,20.76,-5,-21,15,-3,-17),(147,913,264,20.528,-5,-19,10,-2,-17),
        (150,918,252,20.155,-4,-16,4,-1,-16),(153,917,240,19.773,-2,-13,9,0,-14),
        (156,909,236,19.39,1,-8,17,2,-17),(160,881,227,18.991,3,-3,13,5,-18),
        (163,847,212,18.665,4,3,8,5,-17),(166,815,204,18.264,3,6,15,4,-13),
        (167,803,202,18.144,3,5,16,4,-14),(169,788,199,17.974,3,5,17,4,-13),
        (172,765,195,17.761,2,4,18,2,-13),(175,752,191,17.604,0,3,16,-1,-11),
        (179,739,188,17.465,-2,1,13,-3,-12),(182,733,186,17.354,-4,-2,17,-6,-13),
        (185,730,188,17.278,-6,-6,12,-9,-13),(188,737,184,17.213,-8,-11,10,-11,-12),
        (191,748,182,17.15,-10,-16,14,-13,-11),(194,765,176,17.09,-11,-21,10,-16,-10),
        (197,780,177,17.007,-12,-24,14,-15,-11),(200,790,173,16.916,-11,-25,17,-14,-10),
        (203,797,173,16.84,-11,-24,13,-13,-11),(206,798,174,16.784,-11,-24,10,-12,-12),
        (210,798,175,16.696,-11,-23,12,-12,-10),(213,798,176,16.633,-11,-23,16,-11,-10),
        (215,799,174,16.589,-11,-24,16,-11,-11),(217,799,168,16.55,-11,-24,10,-10,-23),
        (218,805,166,16.5,-10.5,-23,3,-9,-22),(219,810,162,16.48,-10,-23,-6,-8,-18),
        (221,815,161,16.448,-9.7,-23,-15,-7,-14),(222,818,160,16.407,-9.5,-23,-12,-7,-12),
        (224,815,164,16.36,-9.7,-22,-3,-9,-10),(227,806,167,16.285,-10.1,-22,9,-13,-10),
        (229,800,169,16.24,-10.4,-21,16,-13,-10),(230,799,170,16.219,-10.5,-21,18,-12,-10)])
    camera.data.dof.use_dof=True
    camera.data.dof.aperture_fstop=.165
    camera.data.dof.focus_distance=d+.317
    camera.data.dof.keyframe_insert('focus_distance',frame=time)
    H=xyz(hx,hy,camera.location.y+d)
    pose=rot(5.2+1.62*sin((time-142)*.135),.54*bend,yaw*.8)
    neck=H-pose@v(.012*bend,-.245,.908)
    def J(x,y,z): return neck+pose@v(x,y,z)
    # Separate volumes of a slender, upright biped.
    body=((-3.304,.78,.574),(-3.21,1.087,.689),(-2.944,1.11,.741),(-2.474,1.131,.773),(-2.062,1.245,.787),(-1.488,1.388,.802),(-1.086,1.47,.777),(-.764,1.551,.701),(-.551,1.488,.671),(-.392,1.177,.576),(-.197,.817,.528),(-.125,.59,.453))
    put('Examiner | Torso',turn('Torso',body,teal,44),neck,1,pose)
    hip=J(0,.033,-3.587)
    oval('Examiner | Pelvis',hip,(1.167,.792,.757),teal,pose,36)
    link('Examiner | Neck',J(0,0,-.59),H+v(0,.078,-.343),.518,.473,teal)
    head('Examiner',H,(.857,.886,1.082),teal,rot(nod+4,roll,look-3))
    for a in sides:
        n='Examiner'+str(a)
        shoulder=J(1.567*a,.0,-.824)
        oval(n+' Shoulder',shoulder,(.512,.54,.57),teal,pose)
        elbow=J(a*1.683,.75,-3.122)
        wrist=J(-.105*a,1.05,-3.712+.126*a)
        chain(n+' Arm',shoulder,elbow,wrist,.463,.365,.215,teal)
        oval(n+' Hand',J(-.529*a,1.031,-3.829+.114*a),(.601,.183,.264),teal,pose)
        # Weight transfer of the approach continues below the lower edge.
        footfall=clamp((time-145)/47)
        moving=sin(pi*footfall)
        phase=pi*(time-145)/16.415+(pi if a>0 else 0)
        ankle=hip+v(a*.774,moving*1.275*sin(phase),.0)
        ankle.z=.328+.332*moving*max(0,cos(phase))
        h=J(.711*a,.073,-3.649)
        knee=h.lerp(ankle,.518)+v(.09*a,-.35-.561*max(cos(phase),0)*moving,.0)
        chain(n+' Leg',h,knee,ankle,.586,.391,.243,teal)
        sole(n,ankle,.949,teal,rot(0,0,a*9-4))
    # Loose ring of slender brass keys; the pin is on the lateral hip.
    sway=7.81*sin((time-145)*.285)*clamp(1.43-(time-145)/46)+1.46*sin(time*.217)
    hinge=J(-1.072,-.849,-3.239)
    shaft('Side link',J(-.758,-.39,-3.135),hinge,.061,bronze)
    keyrot=rot(-14,sway,.69*yaw-8)
    K=lambda x,y,z: hinge+keyrot@v(x,y,z)
    oval('Loop pin',hinge,.11,bronze)
    ring('Key bow',K(0,-.061,-.307),.317,.053,bronze,keyrot@rot(90,0,0))
    for j in range(4):
        n='Key '+str(j)
        x=(j-1.5)*.136
        ring(n+' ring',K(x,-.069,-.64+.258*abs(x)),.092,.024,sand,keyrot@rot(90,0,66))
        top=K(x,-.075,-.707)
        bottom=K(x*1.933,-.057,-1.671+.064*j)
        shaft(n+' shaft',top,bottom,.055,bronze)
        shaft(n+' collar',top.lerp(bottom,.083),top.lerp(bottom,.221),.067,sand)
        box(n+' bit',bottom+v(.041,0,.037),(.154,.079,.166),bronze,.018,keyrot)
for time in range(first,last+1):
    t=(time-145)/85
    shoot(.129*t,-17.0+.353*t,3.531+.032*t,1730+15*t,.197+.009*t)
    examiner()
    # The back of the cub occludes the left part of the hall.
    A=v(-1.319+.016*t,-11.219+.314*t,3.477-.054*t+.015*sin(time*.177))
    P=small('Foreground',A,.861,0,-9,164-4*t,-4+.7*sin(time*.172))
    for a in sides:
        chain('Low arm'+str(a),P(1.447*a,0,-1.077),P(1.79*a,.11,-1.98),P(.927*a,.926,-2.368),.413,.353,.257,peach)
        little_leg('Near paw'+str(a),P(a*.9,.083,-2.877),P(a,.198,-3.417),P(1.04*a,.255,-3.753),.861,rot(0,0,180))
    tail('Foreground',[P(.37,-.921,-2.546),P(.907,-1.426,-2.84),P(1.271,-1.542,-3.078),P(1.681,-1.497,-3.354),P(2.012,-1.417,-3.337)],.861)

# 6. Low front answer. The hand positions have changed across the edit.
stage(6,'06  The answer',231)
first,last=231,240
assembly('Answer',17.1)
for a,m,n in [(-1,green,'Toad'),(1,blue,'Boar')]:
    k=1.854
    Q=stocky(n,v(a*9.845,7.074,3.786*k),k,m,rot(7,-5*a,-13*a))
    for j in sides:
        p=n+str(j)
        shoulder=Q(j*1.68,0,2.7)
        elbow=Q(j*2.281,-.45,1.223)
        wrist=Q(j*2.293,-.944,-.219)
        chain(p+' arm',shoulder,elbow,wrist,k*.655,k*.522,k*.373,m)
        fist(p+' hand',wrist-v(0,0,.58),k,m)
        hind(p,Q(1.061*j,0,-.218),Q(j*1.326,-.764,-1.603),v(a*9.531+j*2.636,6.904,.754),m,k,rot(0,0,j*16))
for time in range(first,last+1):
    t=time-231
    shoot(0,-17+.051*t,3.85,1700+t*.294,.129-.00021*t)
    hx,hy,nod,roll=track(time,[(231,645,317,-12.5,.8),(233,646,316,-12.1,.9),(235,645,315,-13.2,.4),
                   (237,642,315,-12.9,.3),(239,642,311,-14.1,.12),(240,642,310,-13.57,.21)])
    camera.data.dof.use_dof=True
    camera.data.dof.aperture_fstop=.178
    camera.data.dof.focus_distance=15.2
    H=xyz(hx,hy,0)
    k=1.481
    P=small('Cub',H,k,.17,nod+2,-1.2,roll)
    for a in sides:
        n='Cub '+str(a)
        shoulder=P(a*1.423,-.07,-1.084)
        elbow=P(a*1.631,-.715,-1.981)
        wrist=P(a*.991,-1.352,-1.883+.013*sin(t*.667))
        chain(n+' Arm',shoulder,elbow,wrist,k*.563,k*.49,k*.356,peach)
        oval(n+' Paw',P(a*.868,-1.546,-1.949+.016*sin(t*.667)),v(.388,.373,.473)*k,peach,rot(-9,-a*17,0))
        little_leg(n+' leg',P(a*.904,.079,-2.883),P(a*1.061,-.256,-3.361),v(a*k,-.202,.406),k)
    tail('Cub',[P(.251,1.284,-2.406),P(.85,1.421,-3.05),P(1.403,.943,-3.541),P(1.795,.33,-3.746),P(2.066,.252,-3.712)],k)

# Activate only the meshes for the current plate during rendering.
starts=[1,11,36,95,145,231,241]
for obj in obs.values():
    idx=int(obj.name[:2])-1
    lo,hi=starts[idx:idx+2]
    if obj.name.startswith('02.Brush'): lo=27
    for fr,b in [(lo-1,True),(lo,False),(hi,True)]:
        obj.hide_render=b
        obj.keyframe_insert('hide_render',frame=fr)
# Small change of exposure under the overhead opening, preserving the
# single material assigned to each actor.
for f,e in ((1,-.22),(94,-.22),(95,-.38),(116,-.38),(124,-.35),(130,-.206),(137,.043),(144,.053),(145,-.22),(230,-.22),(231,-.06),(240,-.06)):
    scene.view_settings.exposure=e
    scene.view_settings.keyframe_insert('exposure',frame=f)
scene.camera=cams[0]
scene.frame_set(1)
# EXPORT
scene.render.image_settings.media_type = 'VIDEO'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'
scene.render.ffmpeg.constant_rate_factor = 'MEDIUM'
scene.render.ffmpeg.audio_codec = 'NONE'
scene.render.filepath = str(OUT / 'L2.mp4')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
