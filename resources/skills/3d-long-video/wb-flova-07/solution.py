"""Gift of the Embers | 07. Standalone, 24 fps, authored in Blender 5.2.2.
Coordinates in the record set use the disc radius as unit. The ravine is
in metres. Camera notes refer to frame numbers starting at one.
"""
import bpy
import math
import random
from math import sin, cos, tan, asin, atan, atan2, sqrt, pi, radians as rad
from mathutils import Vector as V, Quaternion as Q, Euler
from pathlib import Path

REPRESENTATION = "G2"

TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实奇幻冒险短片。室内的琥珀色灯光映着黄铜唱机和蓝黑色唱片，室外则是两堵高耸石墙夹出的幽暗通道。冷白天光照亮悬空的深色棱体，墙下有一名褐发男子、一名黑发女子和一名身材高大的深肤色男子。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 3.46,
                           'description': '暗色台面中央是一台厚重的复古唱机，黄铜色底座下有分层的圆脚，正面排列着插孔和旋钮，黑色铭牌上可辨出<text>NAN</text>、<text>L '
                                          'CΛK</text>和<text>4000</text>。圆形转盘外沿有一圈短齿，黑胶唱片泛出钴蓝色弧光，中央是蓝色圆标和银亮的短轴。右后方的弯曲金属唱臂末端带有银灰扁片、方形唱头和细针。右上方露出一只肤色偏暖、指节粗厚的手，腕边有蓬松的灰白色长绒。后方的深色座椅和柜台笼在暖黄的灯光里。'},
                          {'shot_index': 2,
                           'start_time': 3.46,
                           'end_time': 7.92,
                           'description': '两侧高耸的青黑石墙之间只有一道狭长的天光，灰蓝云层中透出银白色亮斑。墙面由长方形石块密密垒成，表面潮湿，接缝深暗。墙根散布着高低不一的方石，右侧堆得更高。地面的大块石板形状不规则，石缝间有一道冷光。两墙之间悬着巨大的深灰色棱体，短而浅的上部和细长的倒锥形下部共用一条横向棱线，正面的三角形切面最暗，两侧窄面呈银灰色，底尖有一点暖白亮光。'},
                          {'shot_index': 3,
                           'start_time': 7.92,
                           'end_time': 8.96,
                           'description': '中央是浅肤色成年男子紧绷的眉眼，深褐色浓眉下方阴影很重，眉心有浅浅的竖纹。灰蓝色虹膜周围有深色外圈，瞳孔里映出一小块白光。两眼睁大，神情惊愕而警觉。带蓝调的冷光落在额头、鼻梁和下眼睑上，皮肤的细纹和毛孔清晰可见。'},
                          {'shot_index': 4,
                           'start_time': 8.96,
                           'end_time': 9.92,
                           'description': '青黑石墙下方，中央偏右的浅肤色男子约三十多岁，深褐短发微卷，唇边和下巴有短胡茬，灰蓝眼睛里透着戒备。他的灰褐色连帽外套布料厚实，领口裹着多层灰色围巾，胸前有圆形金属饰章和带方扣的深色斜带。左边缘的年轻女子肤色白皙，黑发编成细辫，额前有细链，浅白色眼睛下方有银白细纹，颈上是多层金属项圈。右边稍后的高个男子肤色深，额间有亮色纹样，黑色衣料上有硬挺的条状肩饰。三人背后的石墙间透出冷白天光。'},
                          {'shot_index': 5,
                           'start_time': 9.92,
                           'end_time': 9.96,
                           'description': '中央男子的长裤是灰褐色厚布，裤身有压线、翻盖口袋和深色织带，金属扣边缘泛着冷光。画面左侧的大腿外缘贴着一件狭长的黑色挂件，顶端有凸起的小扣和银灰色金属条，底端浑圆。上方的手戴着深色露指手套，指尖露出浅色皮肤。'},
                          {'shot_index': 6,
                           'start_time': 9.96,
                           'end_time': 10.0,
                           'description': '三人并列在湿暗的石板路上。左侧年轻女子身材纤细，黑色长辫垂在肩前，白色无袖短上衣前襟打结，腰间系着皮带，浅色短裙有多层布片，白色长杖斜贯左下角，末端分出弯曲的枝杈。中央褐发男子穿灰褐色长外套和宽松长裤，胸前的深色带子与浅灰围巾相叠。右侧高个男子肩背宽阔，深肤色，黑色短发，额头和下巴有醒目的白色纹路，耳边是大圆环。黑色长衣两侧缀有弧形管线，前臂的银灰色硬质护具反着天光。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['唱机铭牌中排小字及数字前的符号模糊，未补全。',
                                 '腿侧挂件只按可见的外壳和扣件还原，未推断被遮住的部分。',
                                 '第239帧最右侧暗处的局部轮廓无法可靠辨认，未另建背景人物。'],
           'subjects': [{'anchor': '唱机上方靠右，弯曲唱臂的前端旁', 'appearance': '仅见一只暖棕肤色的手和部分手腕，指节粗厚，腕边有灰白色长绒。'},
                        {'anchor': '前景台面中央', 'appearance': '黄铜色多层唱机，黑色唱片有蓝色圆标，弯臂末端是银灰色方形唱头。'},
                        {'anchor': '两堵高墙之间的天光中央', 'appearance': '深灰色多面棱体，上部低矮，下部尖长，中央切面暗，侧棱与底尖明亮。'},
                        {'anchor': '眉眼占据中央的男子，三人中位于中央，腿侧有黑色挂件',
                         'appearance': '浅肤色成年男子，深褐色微卷短发、短胡茬、灰蓝眼睛，灰褐色连帽外套、灰围巾、圆形胸饰和深色斜带。'},
                        {'anchor': '褐发男子左侧，紧靠白色长杖',
                         'appearance': '年轻女子，肤色白皙，黑色细辫，额前有链饰，眼睛浅白，颊上有银白纹路，身穿白色短上衣和浅色短裙。'},
                        {'anchor': '褐发男子右后方，靠右侧石堆',
                         'appearance': '高大的深肤色成年男子，黑色短发，额头及下巴有白色纹样，圆环耳饰，黑色长衣和银灰色前臂护具。'}]}}

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='BLENDER_WORKBENCH'
scene.render.resolution_x=1280
scene.render.resolution_y=720
scene.render.resolution_percentage=100
scene.render.fps=24
scene.render.fps_base=1
scene.frame_start=1
scene.frame_end=240
scene.render.threads_mode='FIXED'
scene.render.threads=3
scene.render.film_transparent=False
scene.view_settings.view_transform='Standard'
scene.world=bpy.data.worlds.new('Milk glass sky')
scene.world.color=(.78,.86,.96)
sh=scene.display.shading
sh.light='STUDIO'
sh.studio_light='studio.sl'
sh.color_type='MATERIAL'
sh.show_specular_highlight=False
sh.show_shadows=False
sh.show_cavity=True
sh.cavity_type='SCREEN'
sh.curvature_ridge_factor=.48
sh.curvature_valley_factor=.85
sh.cavity_ridge_factor=.45
sh.cavity_valley_factor=1.45
scene.display.matcap_ssao_distance=.16
scene.display.matcap_ssao_samples=12
scene.display.render_aa='FXAA'
bpy.context.preferences.filepaths.save_version=0
rng=random.Random(7309)
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
O=V((0,0,0))

def group(title):
    global col
    col=bpy.data.collections.new(title)
    scene.collection.children.link(col)

def mat(title, rgb):
    m=bpy.data.materials.new(title)
    m.diffuse_color=(*rgb,1)
    m.roughness=1
    return m

def obj(name, data=None, pos=O, parent=None, m=None):
    o=bpy.data.objects.new(name,data)
    col.objects.link(o)
    o.parent=parent
    o.location=pos
    if m: data.materials.append(m)
    return o

def mesh(name,vs,fs,m,pos=O,parent=None,smooth=False):
    d=bpy.data.meshes.new(name)
    d.from_pydata(vs,[],fs)
    d.update()
    ob=obj(name,d,pos,parent,m)
    if smooth:
        for p in d.polygons:p.use_smooth=True
    return ob

def bevel(ob,b,seg=3):
    if b:
        mod=ob.modifiers.new('Soft arris','BEVEL')
        mod.width=b
        mod.segments=seg
        mod.harden_normals=True
        mod.limit_method='ANGLE'
    return ob

def box(name,pos,size,m,b=0,parent=None):
    a,h,c=[t/2 for t in size]
    vs=[(x,y,z) for z in (-c,c) for x,y in [(-a,-h),(a,-h),(a,h),(-a,h)]]
    fs=[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)]
    return bevel(mesh(name,vs,fs,m,pos,parent),b)

def loft(name,rings,m,parent=None,pos=O,closed=False,sm=False):
    n=len(rings[0])
    fs=[(k*n+j,k*n+(j+1)%n,((k+1)%len(rings))*n+(j+1)%n,((k+1)%len(rings))*n+j)
        for k in range(len(rings)-int(not closed)) for j in range(n)]
    if not closed:
        fs+=[tuple(reversed(range(n))),tuple(range((len(rings)-1)*n,len(rings)*n))]
    return mesh(name,sum(rings,[]),fs,m,pos,parent,sm)

def oval(name,pos,profile,m,parent=None,n=28,sub=0):
    # profile is (height, halfwidth, halfdepth, offset fore/aft, offset sideways)
    rings=[]
    for p in profile:
        z,w,d,dy,dx=(*p,*([0]*(5-len(p))))
        rings.append([(dx+w*cos(t*2*pi/n),dy+d*sin(t*2*pi/n),z) for t in range(n)])
    ob=loft(name,rings,m,parent,pos,sm=True)
    if sub:
        mod=ob.modifiers.new('Continuous contour','SUBSURF')
        mod.levels=mod.render_levels=sub
    return ob

def ball(name,pos,sc,m,parent=None,n=24):
    if isinstance(sc,(float,int)):sc=(sc,)*3
    a,h,c=sc
    return oval(name,pos,[(c*sin(t),a*cos(t),h*cos(t)) for t in
             [-1.568+3.136*i/14 for i in range(15)]],m,parent,n)

def cyl(name,pos,r,h,m,parent=None,b=0,n=48):
    rings=[[(r*cos(k*2*pi/n),r*sin(k*2*pi/n),z) for k in range(n)] for z in (-h/2,h/2)]
    ob=loft(name,rings,m,parent,pos)
    if n>10:
        for p in list(ob.data.polygons)[:-2]:p.use_smooth=True
    return bevel(ob,b)

def ann(name,pos,ri,ro,h,m,parent=None,b=0,n=96):
    rings=[[(r*cos(2*pi*i/n),r*sin(2*pi*i/n),z) for i in range(n)] for r,z in
           [(ri,-h/2),(ro,-h/2),(ro,h/2),(ri,h/2)]]
    ob=loft(name,rings,m,parent,pos,closed=True)
    for p in ob.data.polygons:p.use_smooth=(p.index//n)%2==1
    return bevel(ob,b,2)

def rot(o,q):
    o.rotation_mode='QUATERNION'
    o.rotation_quaternion=q
    return o

def rod(name,a,b,r,m,parent=None,fillet=0,n=20):
    a,b=V(a),V(b)
    return rot(cyl(name,(a+b)/2,r,(a-b).length,m,parent,fillet,n),Z.rotation_difference(b-a))

def tube(name,pts,r,m,parent=None,curved=True):
    d=bpy.data.curves.new(name,'CURVE')
    d.dimensions='3D'
    d.resolution_u=8
    d.bevel_depth=r
    d.bevel_resolution=3
    d.use_fill_caps=True
    if curved:
        s=d.splines.new('BEZIER')
        s.bezier_points.add(len(pts)-1)
        for b,p in zip(s.bezier_points,pts):
            b.co=p
            b.handle_left_type=b.handle_right_type='AUTO'
    else:
        s=d.splines.new('POLY')
        s.points.add(len(pts)-1)
        for b,p in zip(s.points,pts):b.co=(*p,1)
    return obj(name,d,O,parent,m)

def key(o,f,*props):
    for prop in props:o.keyframe_insert(data_path=prop,frame=f)

def pose(o,f,p,q=None):
    o.location=p
    key(o,f,'location')
    if q is not None:
        if o.rotation_mode=='QUATERNION' and o.rotation_quaternion.dot(q)<0:q=-q
        rot(o,q)
        key(o,f,'rotation_quaternion')

def samples(f,points):
    if f<=points[0][0]:return points[0][1:]
    for a,b in zip(points,points[1:]):
        if f<=b[0]:
            t=(f-a[0])/(b[0]-a[0])
            return [p+(q-p)*t for p,q in zip(a[1:],b[1:])]
    return points[-1][1:]

def cam(name,first,focal,pos=O,tilt=0,yaw=0,roll=0):
    d=bpy.data.cameras.new(name)
    d.lens=focal*36/640
    d.sensor_width=36
    d.sensor_fit='HORIZONTAL'
    d.clip_start=.095
    d.clip_end=400
    o=rot(obj(name,d,pos),view(tilt,yaw,roll))
    scene.timeline_markers.new(name,frame=first).camera=o
    return o

def view(tilt,yaw=0,roll=0):
    return Q(Z,-rad(yaw))@Q(X,rad(90+tilt))@Q(Z,rad(roll))

group('01   /   Record room')
bone=mat('Warm porcelain',(.78,.725,.645))
steel=mat('Nickel clay',(.49,.54,.585))
pewter=mat('Machined edges',(.32,.35,.375))
pearl=mat('Chalk',(.91,.925,.95))
brass=mat('Sandstone',(.63,.535,.395))
bronze=mat('Ochre clay',(.385,.304,.225))
shadow=mat('Insets',(.095,.118,.147))
groove=mat('Cut lines',(.138,.18,.235))
record=mat('Disc',(.225,.267,.337))
label=mat('Record label',(.41,.598,.733))
fingerclay=mat('Operator | terracotta',(.795,.38,.263))
back=mat('Back wall',(.46,.475,.498))
seat=mat('Seat',(.295,.338,.38))
# Opaque stage back, counter and seats at several depths for the slow dolly.
box('Wall of room',(0,8,.9),(20,.25,9),back)
box('Sideboard',(-3.4,5.7,-.22),(6,.83,1.82),steel,.05)
box('Light recess',(-3.4,5.23,.61),(6,.15,.115),bone,.02)
box('Counter edge',(-3.4,5.57,.75),(6,.95,.14),pewter,.04)
for cx in (-4.8,-2.48,3.07,5.25):
    box('Seat back',(cx,3.75,.16),(1.42,.22,.59),seat,.106)
    for side in (-.56,.56):rod('Spindle',(cx+side,3.75,-1.6),(cx+side,3.75,.19),.033,steel)
    cyl('Stool',(cx,3.33,-.25),.69,.126,back,None,.05)
    cyl('Base',(cx,3.33,-.9),.16,1.23,pewter)
for y in (6.2,7.14):
    for j in range(13):
        x=j*.48-1.3
        r=rng.uniform(.09,.19)
        h=rng.uniform(.5,1.1)
        oval('Bottle',(x,y,.48),[(-.04,r,r),(0,r,r),(h*.08,r,r),(h*.57,r,r),(h*.73,r*.52,r*.52),(h,r*.43,r*.43),(1.01*h,r*.43,r*.43)],
            rng.choice([steel,seat,back]),sub=1)
    box('Shelf',(1,y,.38),(8,.46,.17),pewter,.02)
for i in range(5):
    box('Cupboard',(.07+i*.51,6.3,-.212),(.485,.32,1.07),rng.choice([back,seat,steel]),.034)
    box('Pull',(.07+i*.51,6.117,.225),(.27,.079,.035),pewter,.016)
box('Table',(0,0,-.998),(6.7,4.8,.18),seat,.06)
# Tri-layer plinth, recessed fascia and independently turned supports
for z,w,d,h,m in [(-.58,2.61,2.33,.079,bone),(-.48,2.55,2.29,.157,bronze),(-.35,2.61,2.34,.085,bone)]:
    box('Plinth',(0,-.022,z),(w,d,h),m,.025)
for z in (-.525,-.482,-.439):
    box('Laminate',(0,-.002,z),(2.565,2.354,.02),pewter,.007)
for sx in (-1,1):
    for sy in (-1,1):
        cx=sx*1.49
        cy=sy*1.04
        box('Outrigger',(sx*1.324,cy,-.495),(.46,.32,.136),bronze,.046)
        for z,r,h,m in [(-.883,.147,.052,shadow),(-.846,.147,.04,brass),(-.807,.106,.05,bronze),
                        (-.766,.146,.026,bone),(-.691,.084,.143,pewter),(-.595,.243,.056,bronze),
                        (-.563,.236,.018,shadow),(-.498,.222,.1,brass),(-.442,.183,.017,bone),
                        (-.425,.025,.037,steel)]:
            cyl('Isolation foot',(cx,cy,z),r,h,m,None,.005)
    for iy in range(7):
        x=sx*1.179
        y=-1.175+.368*iy
        h=.098+(.053 if iy%2 else 0)
        for z,r,hh,m in [(-.362,.091,.072,bronze),(-.315+h/2,.04,h,brass),
                          (-.315+h,.049,.019,bone),(-.296+h,.019,.024,pewter)]:
            cyl('Edge post',(x,y,z),r,hh,m,None,.004,24)
    for sy in (-1,1):
        for z,r,h,m in [(-.289,.119,.039,pewter),(-.259,.108,.021,brass),(-.239,.045,.033,bone)]:
            cyl('Deck bearing',(sx*.882,sy*.935,z),r,h,m,None,.005,32)
    for z,r,h in [(-.508,.021,.345),(-.35,.032,.025),(-.667,.032,.038)]:
        cyl('Fascia retainer',(sx*.333,-1.293,z),r,h,brass,None,.004,28)
    box('Recess plate',(sx*.797,-1.193,-.463),(.473,.06,.151),brass,.016)
box('Label frame',(0,-1.192,-.501),(.619,.157,.368),bronze,.03)
box('Label bezel',(0,-1.277,-.51),(.47,.029,.224),bone,.013)
box('Plaque',(0,-1.298,-.502),(.395,.02,.158),shadow,.01)
box('Plaque return',(0,-1.299,-.579),(.202,.021,.058),shadow,.01)
for x in (-.175,.175):ball('Rivet',(x,-1.311,-.446),.005,bone)
for t,z,sz in [('4000',-.567,.036)]:
    d=bpy.data.curves.new('Plaque digits','FONT')
    d.body=t
    d.align_x='CENTER'
    d.align_y='CENTER'
    d.size=sz
    obj('Stamped number',d,(0,-1.311,z),None,bone).rotation_euler.x=pi/2
# Only the large, legible strokes of the upper row. Do not guess the
# tiny middle inscription. The second A-shaped glyph is an open chevron.
glyphs={'N':[(0,0),(0,1),(1,0),(1,1)],'A':[(0,0),(.5,1),(1,0)],
    'L':[(0,1),(0,0),(1,0)],'C':[(1,1),(.28,1),(0,.72),(0,.22),(.28,0),(1,0)],
    '^':[(0,0),(.5,1),(1,0)],'K':[(0,0),(0,1),(0,.4),(1,1),(.38,.65),(1,0)]}
for i,ch in enumerate('NANL C^K'):
    if ch==' ':continue
    x0=-.15+.038*i
    for path in [glyphs[ch]]+([[(.24,.45),(.77,.45)]] if ch=='A' else []):
        tube('Insignia',[(x0+.028*u,-1.31,-.482+.03*v) for u,v in path],.0027,bone,None,False)
for z,w in [(-.513,.17)]:
    box('Nameplate relief',(0,-1.309,z),(w,.003,.01),pewter,.001)
for z,r,h,m in [(-.356,.094,.095,brass),(-.302,.099,.018,bone),(-.273,.058,.042,pewter),(-.245,.021,.026,steel)]:
    cyl('Latch',(0,-1.207,z),r,h,m,None,.004)
for i,x in enumerate([-.84,-.715,-.631,-.55,.491,.66,.753,.831]):
    r=(.02 if i in (2,4,5,6) else .032)
    rod('Port recess',(x,-1.221,-.453),(x,-1.235,-.453),r,shadow)
    ann('Port lip',(x,-1.241,-.453),r*.86,r*1.32,.019,steel,None,.002,32).rotation_euler.x=pi/2
box('Port inset',(.581,-1.224,-.456),(.235,.019,.082),shadow,.009)
rod('Dial',(.95,-1.22,-.462),(.95,-1.288,-.462),.062,pewter,None,.005,48)
box('Dial mark',(.949,-1.287,-.41),(.016,.013,.048),bone,.005)
box('Cap housing',(-1.466,-.381,-.38),(.402,1.015,.354),brass,.075)
for i in range(7):
    box('Vent',(-1.473,-.735+i*.115,-.202),(.173,.061,.016),shadow,.006)
for y in (-.56,.028,.688):
    for z,r,h,m in [(-.354,.21,.22,pewter),(-.239,.248,.04,bronze),(-.197,.214,.055,bone),
                     (-.152,.195,.044,brass),(-.118,.14,.025,steel),(-.094,.047,.026,pewter)]:
        cyl('Outboard wheel',(1.42,y,z),r,h,m,None,.005)
    for a in [0,2.094,4.189]:
        cyl('Wheel nut',(1.42+.144*cos(a),y+.144*sin(a),-.111),.019,.059,bronze,None,.002,6)
tube('Wire return',[(1.41,-.627,-.112),(1.664,-.56,-.086),(1.72,-.519,-.196),(1.644,-.129,-.251)],.013,steel)
# Rotating platter. Bearings and centre spindle remain stationary.
deck=obj('Turntable | spindle axis')
for z,r,h,m,mobile in [(-.292,1.012,.088,shadow,False),(-.249,1.084,.047,pewter,True),
        (-.216,1.113,.029,bronze,True),(-.145,1.123,.129,brass,True),(-.075,1.106,.021,bone,True),
        (-.045,1.012,.053,shadow,True),(-.012,1,.024,record,True),(.001,.337,.004,label,True),
        (.033,.027,.068,bone,False)]:
    cyl('Platter' if r>1 else 'Pressing',(0,0,z),r,h,m,deck if mobile else None,min(h*.25,.009),192 if r>0.1 else 48)
ball('Spindle cap',(0,0,.067),(.027,.027,.017),bone)
for i in range(42):
    a=2*pi*i/42
    box('Timing block',(1.06*cos(a),1.06*sin(a),-.058),(.076,.108,.019),bronze,.004,deck).rotation_euler.z=a
for g in (.399,.421,.624,.843,.958,.985):
    ann('Groove',(0,0,.00065),g,g+.005,.001,groove,deck,n=192)
ann('Label outline',(0,0,.0031),.285,.298,.001,record,deck)
box('Index',(0,.21,.004),(.116,.028,.002),pearl,0,deck)
cyl('Offset dot',(.058,-.243,.0041),.028,.002,record,deck)
for f in range(1,84):
    deck.rotation_euler.z=-(f-1)*(33+1/3)*2*pi/(24*60)
    key(deck,f,'rotation_euler')

# Pick-up. Two axes cross at the gimbal. The needle and finger lift are
# children of the SAME pivot. Mechanical contact height is z=0.
pivot=V((1.395,.78,.154))
start=V((.563,-.59,0))
p0=start-pivot
for z,r,h,m in [(-.037,.113,.114,bronze),(.027,.132,.038,steel),(.093,.068,.112,shadow),
                (.142,.11,.083,brass),(.203,.113,.049,bone),(.235,.061,.02,steel)]:
    cyl('Tone bearing',(pivot.x,pivot.y,z),r,h,m,None,.006)
swing=obj('Tone arm | azimuth',None,pivot)
lever=obj('Tone arm | elevation',None,O,swing)
head=obj('Cartridge mount',None,p0,lever)
rod('Gimbal axle',(-.138,0,0),(.139,0,0),.041,steel,swing,.005)
rod('Counterweight',(.029,.094,0),(.102,.335,0),.098,pewter,lever,.012,48)
rod('Counterweight cap',(.101,.332,0),(.117,.38,0),.105,brass,lever,.009,48)
tube('Cranked tone arm',[O,(-.096,-.482,0),(-.226,-.958,-.009),(-.348,-1.122,-.015),
           p0+V((.186,.112,.14)),p0+V((.077,.064,.14))],.029,brass,lever)
rod('Bayonet sleeve',(.071,.056,.14),(.268,.15,.14),.046,pewter,head,.006,36)
rod('Barrel band',(.173,.104,.14),(.21,.122,.14),.051,bone,head,.005,36)
box('Headshell',(.047,.032,.145),(.232,.152,.037),pearl,.008,head).rotation_euler.z=.36
box('Transducer',(.015,.004,.079),(.133,.126,.094),bronze,.012,head).rotation_euler.z=.36
box('Cantilever mount',(.006,-.009,.037),(.072,.085,.027),steel,.005,head)
rod('Stylus',(-.006,0,.034),(0,0,.001),.0068,shadow,head)
ball('Diamond point',(0,0,.003),.003,pearl,head)
for x in (-.026,.056):
    cyl('Lock bolt',(x,-.018,.168),.015,.012,steel,head,.002,16)
for z in (.063,.119):
    tube('Signal lead',[(.077,-.011,z),(.13,-.049,z),(.16,-.057,z+.015),(.096,.006,.143)],.005,shadow,head)
box('Finger lift flat',(.181,-.008,.146),(.203,.053,.019),pearl,.006,head)
tube('Finger lift bend',[(.251,-.008,.146),(.292,-.009,.142),(.306,-.009,.124),
                         (.308,-.009,.094)],.009,pearl,head)
# The palm coordinate frame follows the bend, independently counter-rotated.
# All five digits are posed in radius units, with an opening grip on release.
hand=obj('01 | palm contact frame')
def taper(name,a,b,r0,r1,m,parent,roundness=.07):
    a,b=V(a),V(b)
    l=(b-a).length
    ob=oval(name,a,[(u*l,r,r) for u,r in [
        (-roundness,.86*r0),(.04,r0),(.29,r0*1.02),(.78,1.02*r1),(1,r1),
        (1+roundness,.86*r1)]],m,parent,20,1)
    return rot(ob,Z.rotation_difference(b-a))

def fingers(name,path,radii,parent,material):
    nodes=[]
    for i in range(len(path)-1):
        anchor=V(path[i])-V(path[i-1]) if i else V(path[i])
        joint=obj(name+' joint '+str(i),None,anchor,parent)
        ball(name+' knuckle',O,radii[i]*.986,material,joint)
        step=V(path[i+1])-V(path[i])
        taper(name+' segment',O,step,radii[i],radii[i+1],material,joint)
        parent=joint
        nodes.append(joint)
    ball(name+' pad',step,radii[-1],material,parent)
    return nodes

# Thumb up, two fingers on opposite sides of the lift, ulnar pair curled.
palm=obj('Palm metacarpals',None,(.335,.106,.258),hand)
rot(palm,Z.rotation_difference(V((.79,.26,.575))))
oval('Palm cushion',O,[(-.122,.164,.075),(-.098,.228,.109),(-.036,.249,.13),
     (.114,.256,.122),(.226,.218,.119),(.344,.199,.139),(.391,.179,.153)],fingerclay,palm,36,2)
wrist=obj('Operator wrist',None,(.61,.206,.462),hand)
ball('Wrist',O,(.181,.154,.166),fingerclay,wrist)
taper('Forearm',O,(.936,.252,.522),.188,.247,fingerclay,wrist)
idx=fingers('Index',[(.163,.063,.304),(.054,.046,.222),(-.012,.049,.174),
           (-.011,.040,.106)],[.074,.064,.057,.052],hand,fingerclay)
mid=fingers('Middle',[(.252,.034,.201),(.162,-.011,.138),(.102,-.042,.077),
           (.052,-.049,.043)],[.07,.066,.059,.054],hand,fingerclay)
ring=fingers('Ring',[(.359,.053,.151),(.275,.006,.085),(.247,-.102,.107),
           (.269,-.129,.166)],[.066,.059,.055,.05],hand,fingerclay)
pink=fingers('Little',[(.446,.064,.121),(.389,.018,.049),(.371,-.064,.06),
           (.39,-.091,.108)],[.058,.052,.047,.044],hand,fingerclay)
thumb=fingers('Thumb',[(.412,.005,.423),(.232,-.06,.441),(.117,-.097,.391),
           (.023,-.114,.369)],[.112,.091,.071,.064],hand,fingerclay)
ball('Thenar pad',(.353,.025,.362),(.173,.103,.147),fingerclay,hand)
arm_path=[(1,0,0),(20,0,0),(21,-.14,.2),(23,-1.95,1.75),(25,-4.88,3.1),
 (27,-7.75,3.92),(29,-9.97,4.14),(31,-10.92,4.16),(33,-10.96,3.82),
 (35,-10.85,3.46),(38,-10.59,2.37),(40,-10.5,1.57),(42,-10.46,.46),
 (43,-10.45,0),(53,-10.45,0),(83,-10.57,0)]
grip_path=[(1,.451,.51,.188,1),(4,.191,.261,.119,.69),(6,.062,.134,.066,.39),
 (8,.018,.029,.013,.14),(10,0,0,0,0),(54,0,0,0,0),(57,.005,.002,.012,.081),
 (59,.019,.018,.043,.205),(61,.04,.057,.087,.39),(64,.101,.137,.166,.59),
 (66,.213,.226,.227,.77),(68,.381,.318,.284,.93),(70,.589,.387,.324,1),
 (73,1.08,.57,.48,1),(83,1.62,1.03,.79,1)]
camera_path=[(1,151,316,157),(9,161,316,157.5),(16,169.8,316,158),(24,180,316,158.3),
     (33,191.9,316.4,158.8),(45,205.9,317.5,159.5),(58,220.8,318.6,160.3),
     (69,233.2,319.8,161),(78,242,320.7,161.9),(83,245.8,321.1,162.5)]
recordcam=cam('01  Needle | low axial dolly',1,940)
for f in range(1,84):
    a,l=samples(f,arm_path)
    a*=.902
    l*=.79
    yaw=Q(Z,rad(a))
    lift=Q(V((p0.y,-p0.x,0)).normalized(),rad(l))
    rot(swing,yaw)
    rot(lever,lift)
    key(swing,f,'rotation_quaternion')
    key(lever,f,'rotation_quaternion')
    anchor=pivot+yaw@lift@(p0+V((.303,-.008,.081)))
    dx,dy,dz,openhand=samples(f,grip_path)
    pose(hand,f,anchor+V((dx,dy,dz)),Q(Y,rad(4*openhand))@Q(Z,rad(a*.21)))
    for finger,deg in [(idx,13),(mid,21),(ring,18),(pink,12),(thumb,-8)]:
        for j,node in enumerate(finger):
            node.rotation_euler.x=rad(-deg*openhand*[.48,.64,.85][j])
            key(node,f,'rotation_euler')
    wrist.rotation_euler.y=rad(-10*openhand+1.2*l)
    key(wrist,f,'rotation_euler')
    scale,xc,yc=samples(f,camera_path)
    distance=940/scale
    alpha=asin(.66/distance)
    recordcam.data.shift_x=(320-xc)/640
    recordcam.data.shift_y=(yc-180)/640
    key(recordcam.data,f,'shift_x','shift_y')
    pose(recordcam,f,(0,-distance*cos(alpha),.66),Q(X,pi/2-alpha))

# RAVINE

group('02   /   The basalt pass')
offset=V((420,0,0))
passage=obj('Ravine origin',None,offset)
wallbase=mat('Grout',(.21,.247,.291))
wallmat=[mat('Ashlar %02d'%j,tuple(c+k for c in (.315,.396,.474))) for j,k in enumerate([-.038,-.009,.025,.053,.074,.11,.145,.185])]
blockmat=[mat('Fallen stone %02d'%j,tuple(c+k for c in (.235,.282,.331))) for j,k in enumerate([-.026,-.014,.012,.04,.074])]
floorclay=[mat('Flag %02d'%j,(k,k+.038,k+.078)) for j,k in enumerate((.42,.38,.399,.44,.415))]
# A small polygon clipper. Edges of the stone courses are cut on the
# actual profile of the gorge, and not on a camera-facing plane.
def clip(poly,normal,c):
    result=[]
    for p,q in zip(poly,poly[1:]+poly[:1]):
        s=p.dot(normal)-c
        t=q.dot(normal)-c
        if s<=0:result.append(p)
        if (s<0<t) or (t<0<s):result.append(p.lerp(q,s/(s-t)))
    return result

class Batch:
    def __init__(self):
        self.v,self.f,self.ids=[],[],[]
    def prism(self,A,B,index):
        count=len(A)
        if count<3:return
        start=len(self.v)
        self.v.extend(A+B)
        self.f.append(tuple(start+j for j in reversed(range(count))))
        self.f.append(tuple(start+count+j for j in range(count)))
        self.f.extend((start+j,start+(j+1)%count,start+(j+1)%count+count,start+j+count) for j in range(count))
        self.ids.extend([index]*(count+2))
    def finish(self,title,mats,b,parent=passage):
        o=mesh(title,self.v,self.f,mats[0],parent=parent)
        for m in mats[1:]:o.data.materials.append(m)
        for poly,i in zip(o.data.polygons,self.ids):poly.material_index=i
        return bevel(o,b,1)
# Deep passage walls sweep up towards narrower upper courses.
border=[(-34,-1),(168,-1),(140,19),(111,33),(78,45),(52,51),(25,54),(0,55),(-18,53),(-34,47)]
border=[V(pt) for pt in border]
for side in (-1,1):
    def course(poly,x):
        return [(side*x,p.x,p.y) for p in (poly if side<0 else list(reversed(poly)))]
    core=Batch()
    core.prism(course(border,8.89),course(border,8.13),0)
    core.finish('Mass wall',[wallbase],0)
    b=Batch()
    z=-.45
    while z<55:
        h=rng.choice([1.92,2.12,2.32,2.51,2.69])
        y=-35-rng.uniform(0,3)
        while y<168:
            w=rng.choice([3.71,4.36,4.65,4.9,5.42])
            poly=[V((y,z)),V((y+w-.047,z)),V((y+w-.047,z+h-.044)),V((y,z+h-.044))]
            for p,q in zip(border,border[1:]+border[:1]):
                normal=V((q.y-p.y,p.x-q.x))
                poly=clip(poly,normal,p.dot(normal))
                if not poly:break
            if len(poly)>=3:
                shade=int(min(5,sqrt(y*y+z*z)/14))
                b.prism(course(poly,8.175),course(poly,8+rng.uniform(-.008,.008)),shade+rng.randrange(3))
            y+=w
        z+=h
    b.finish('Cut courses | west' if side<0 else 'Cut courses | east',wallmat,.011)

box('Floor bed',(0,70,-.142),(16.05,210,.235),wallbase,0,passage)
box('Distant pavement',(0,88,-.025),(16.04,138,.044),floorclay[2],0,passage)
# Bevelled, individually bedded Voronoi pavement, including the foreground.
sites={(i,j):V((i*1.12+rng.uniform(-.414,.414),j*.97+rng.uniform(-.35,.35))) for i in range(-10,11) for j in range(-10,25)}
pavers=Batch()
for (i,j),site in sites.items():
    if abs(i)>8 or not -8<=j<23:continue
    poly=[site+V(p) for p in [(-2,-2),(2,-2),(2,2),(-2,2)]]
    for u in range(i-2,i+3):
        for v in range(j-2,j+3):
            if u==i and v==j:continue
            other=sites[u,v]
            normal=other-site
            poly=clip(poly,normal,normal.dot((other+site)/2)-.006*normal.length)
    d=rng.uniform(-.011,.011)
    pavers.prism([(p.x,p.y,-.095) for p in poly],[(p.x,p.y,d) for p in poly],rng.randrange(5))
pavers.finish('Split paving',floorclay,.017)

# Broad, low stairs and chipped blocks along the lower margins.
def stack(x,y,w,d,height,n):
    bottom=-.026
    for i in range(n):
        h=(height-bottom)/(n-i)*rng.uniform(.94,1.04) if i<n-1 else height-bottom
        a=w/2*rng.uniform(.947,1)
        b=d/2*rng.uniform(.966,1.01)
        cut=rng.uniform(.04,.16)*min(a,b)
        contour=[(-a,-b+cut),(-a+cut,-b),(a-cut,-b),(a,-b+cut),(a,b-cut),
                 (a-cut,b),(-a+cut,b),(-a,b-cut)]
        ob=loft('Fractured block',[
            [(u,v,-h/2) for u,v in contour],
            [(u+rng.uniform(-.044,.044),v+rng.uniform(-.043,.043),h/2+rng.uniform(-.041,.041))
             for u,v in contour]],rng.choice(blockmat),passage,(x,y,bottom+h/2))
        ob.rotation_euler=(rng.uniform(-.04,.04),rng.uniform(-.035,.035),rng.uniform(-.115,.115))
        bevel(ob,.033,2)
        bottom+=h-.012
        x+=rng.uniform(-.054,.054)
        y+=rng.uniform(-.058,.058)
for side,heights in [(-1,[2.58,3.61,3.48,3.25,2.72]),(1,[1.85,2.19,2.76,3.46,4.27,5.38])]:
    for i,h in enumerate(heights):
        stack(side*((3.46 if side<0 else 2.78)+i*.853),9.05+.21*sin(i*2.41),
              .97,1.17,h,round(h/.826))
    for i in range(6):
        stack(side*(3.4+i*.868),7.92,.984,1.12,
              (1.58+.39*sin(i*2.43)) if side<0 else 1.32+i*.23,1 if i<2 or side<0 else 2)
    for i in range(4):
        stack(side*(4.47+i*1.02),6.58,1.23,1.68,rng.uniform(.96,1.61),2)
    for j in range(4):
        stack(side*(2.51+j*.35),10+j*.39,1.05,1.49,.11+.125*j,1)
    for k in range(12):
        stack(side*rng.uniform(4.38,6.69),12+k*2.15,2.43,2.26,rng.uniform(.65,2.14),2)

# Upward tilt, accelerating out of the low hold then coming to rest as
# the lower apex reaches three quarters of the image height.
gorge_cam=cam('02  Cleft | rising sightline',84,355)
tilt_track=[(84,11.25),(87,11.92),(92,13.65),(98,17.27),(103,20.63),
 (110,25.85),(115,29.74),(120,33.92),(125,38.42),(130,43.11),(135,47.96),
 (140,52.55),(146,58.09),(150,61.6),(156,66.53),(160,69.58),(163,71.95),
 (164,71.95),(168,74.73),(173,78.18),(178,80.71),(184,82.85),(190,83.84)]
apex_track=[(84,-203),(130,-59),(136,-15),(138,1),(140,11),(142,29),
 (146,63),(150,94),(155,130),(160,162),(163,181),(164,181),
 (170,212),(175,233),(180,248),(184,260),(190,271)]
# A solid bipyramid. The four narrow return faces catch the sky. Double
# ridges along the lower diagonal edges wrap around the two side facets.
facet=mat('Slate facet',(.121,.178,.251))
upper=mat('Skyward facet',(.524,.623,.718))
edge=mat('Return facet',(.351,.435,.546))
spark=mat('Apex',(.991,.819,.429))
gem=obj('03 | suspended crystal',None,O,passage)
R=7.51
base=[(-R,0,0),(R,0,0),(R,6.73,0),(-R,6.73,0)]
low=(0,.07,-19.38)
high=(0,1.28,5.74)
gemsolid=mesh('Bipyramid',base+[low,high],[(i,(i+1)%4,5) for i in range(4)]+
              [((i+1)%4,i,4) for i in range(4)],upper,O,gem)
gemsolid.data.materials.append(facet)
gemsolid.data.materials.append(edge)
for i,p in enumerate(gemsolid.data.polygons):p.material_index=0 if i<4 else (1 if i==4 else 2)
bevel(gemsolid,.076,2)
for side in (-1,1):
    for i,(x,y,z) in enumerate([(R,0,0),(R,2.73,0),(R,6.73,0)]):
        rod('Bevel of prism',(side*x,y,z),low,.087 if i==0 else .14,upper,gem)
    # Split outer facets open the silhouette by a few degrees at the join.
    fin=[(side*R,0,-.09),(side*7.91,.59,-3.15),(side*4.95,.43,-11.24),low]
    mesh('Secondary plane',fin,[(0,1,2,3) if side<0 else (3,2,1,0)],edge,O,gem)
    rod('Chiselled edge',fin[1],low,.122,upper,gem)
rod('Equator',base[0],base[1],.071,upper,gem)
tip=mesh('Glint at point',[(-.42,0,0),(0,-.26,0),(.42,0,0),(0,.26,0),(0,0,-.71),(0,0,.94)],
         [(i,(i+1)%4,5) for i in range(4)]+[((i+1)%4,i,4) for i in range(4)],spark,low,gem)
ball('Upper point',high,.38,bone,gem)
spalls=[]
for side in (-1,1):
    for i in range(17):
        o=mesh('Stone chip',[(-.55,0,-.44),(.56,-.21,.12),(.28,.57,-.19),(0,.11,.83)],
               [(0,1,2),(0,3,1),(1,3,2),(2,3,0)],rng.choice([upper,edge,facet,spark]),parent=gem)
        spalls.append((o,side,rng.random(),rng.uniform(.71,1.64),rng.uniform(.11,.23)))
for f in range(84,191):
    tilt,=samples(f,tilt_track)
    py,=samples(f,apex_track)
    pose(gorge_cam,f,offset+V((0,0,1.02)),view(tilt))
    # Put both the top and bottom tips in the true depth of the pass.
    # The small descent of the stone is separate from the tilt.
    alpha=rad(tilt)-atan((py-180)/355)
    az=rad(84.1)
    turn=Q(X,az)
    dist=52.15/cos(alpha-az)
    point=V((.18,cos(alpha)*dist,1.02+sin(alpha)*dist))
    if f<130:point=V((.18,-31,50))
    pose(gem,f,point-turn@V(low),turn)
    radius=samples(f,[(84,1.56),(140,1.66),(150,1.8),(161,1.16),(172,.58),(190,.72)])[0]
    tip.scale=(radius,radius,radius*.74)
    key(tip,f,'scale')
    if f>=132:
        for o,side,off,spd,size in spalls:
            t=(f-132)*.024*spd+off
            o.location=(side*(7.45-1.65*(t%1)**2),.85-3*(t%1)**2,-2-17*(t%1)**2)
            o.rotation_euler=(t*11,1.7-t*8,t*12)
            o.scale=(size*min(1,4*(1-t%1),10*(t%1)),)*3
            key(o,f,'location','rotation_euler','scale')

# Cast. Neck, thorax, pelvic girdle and limbs are separate anatomical
# sections. Each pose is baked into the native transforms of these pieces.
group('03–06   /   The party')
cast=obj('Actors',None,offset)
pose(cast,190,offset-80*Z)
pose(cast,191,offset)
leader=mat('Centre | burnished apricot',(.839,.485,.241))
girl=mat('Left | pale jade',(.243,.645,.517))
tall=mat('Right | cornflower',(.278,.443,.726))
warmmark=mat('Centre | orientation',(.514,.248,.078))
greenmark=mat('Left | orientation',(.073,.324,.225))
bluemark=mat('Right | orientation',(.085,.195,.438))

def head_form(name,m,mk,scale):
    root=obj(name+' | head axis',None,O,cast)
    root.scale=(scale,)*3
    prof=[(-.119,.017,.025,-.051),(-.113,.038,.053,-.034),
          (-.094,.057,.067,-.025),(-.068,.069,.078,-.016),(-.036,.077,.094,-.005),
          (0,.082,.102,.002),(.034,.083,.102,.003),(.061,.08,.096,.005),
          (.088,.069,.085,.007),(.111,.049,.059,.008),(.122,.022,.028,.008),
          (.124,.003,.003,.008)]
    oval(name+' | smooth head',O,prof,m,root,48,2)
    # A single planar orientation tab, with no features on or under it.
    mesh(name+' | flat front cue',[(x,-.1004,z) for x,z in
         [(-.024,.018),(-.018,-.003),(0,-.027),(.018,-.003),(.024,.018),(0,.029)]],
         [(0,1,2,3,4,5)],mk,parent=root)
    return root

def bone_mesh(name,shape,m):
    return oval(name,O,[(u,r,r*d) for u,r,d in shape],m,cast,24,1)
def locate_bone(o,fr,a,b):
    a,b=V(a),V(b)
    axis=b-a
    pose(o,fr,a,Z.rotation_difference(axis.normalized()))
    o.scale=(1,1,axis.length)
    key(o,fr,'scale')

def make_hand(name,material,s):
    # Local -Z goes towards the fingertips. The pivot is the wrist.
    root=obj(name+' | wrist',None,O,cast)
    root.scale=(s,)*3
    oval(name+' palm',O,[(-.104,.032,.013),(-.09,.044,.019),(-.061,.046,.025),
                           (-.026,.039,.023),(.009,.028,.021)],material,root,20,1)
    ball(name+' thumb base',(-.028,-.011,-.046),(.021,.017,.029),material,root)
    paths=[]
    for i,length in enumerate((.076,.085,.079,.061)):
        x=(i-1.5)*.0201
        j=obj(name+' | MCP '+str(i),None,(x,0,-.087+(i==3)*.007),root)
        fingerset=[]
        for k,u in enumerate((.449,.304,.247)):
            r=(.0107-.0007*k)*(1-.1*(i==3))
            ball('Finger segment',(0,0,-u*length/2),(r,r,u*length/2+.006),material,j,12)
            fingerset.append(j)
            if k<2:j=obj('PIP' if k==0 else 'DIP',None,(0,0,-u*length),j)
        paths.append(fingerset)
    thumb=fingers('Thumb',[(-.033,-.009,-.041),(-.047,-.026,-.068),(-.032,-.045,-.085)],
               [.015,.013,.012],root,material)
    return root,paths,thumb

def curl(handset,fr,amount):
    root,paths,thumb=handset
    for i,joints in enumerate(paths):
        for k,node in enumerate(joints):
            node.rotation_euler.x=-rad((42,72,45)[k]*amount+(i-1.5)*2.2+5)
            key(node,fr,'rotation_euler')
    thumb[0].rotation_euler.z=rad(16*amount)
    thumb[1].rotation_euler.y=-rad(22*amount)
    for j in thumb:key(j,fr,'rotation_euler')

class Figure:
    def __init__(self,name,m,mk,s,wide):
        self.name,self.s,self.w,self.m=name,s,wide,m
        self.head=head_form(name,m,mk,s)
        self.neck=bone_mesh('Neck',[(0,.082*s,1),(.22,.066*s,1),(.87,.059*s,.97),(1,.064*s,1)],m)
        self.pelvis=oval(name+' pelvis',O,[(-.116,.097*wide,.06*s),(-.092,.158*wide,.102*s),
              (-.015,.171*wide,.122*s),(.093,.149*wide,.106*s),(.133,.119*wide,.088*s)],m,cast,28,1)
        self.body=oval(name+' torso',O,[(u,r*wide,d*s,dy) for u,r,d,dy in [
            (.0,.105,.085,0),(.12,.142,.105,0),(.33,.133,.101,.002),
            (.54,.158,.113,.002),(.75,.192,.128,-.002),(.906,.202,.118,0),
            (.994,.209,.093,0),(1.065,.172,.074,0),(1.14,.078,.06,0)]],m,cast,28,2)
        self.limbs={}
        self.hands={}
        for side in (-1,1):
            self.limbs[side]={}
            for title,contour in [
                ('upper arm',[(-.223,.014),(-.177,.054),(.02,.082),(.21,.077),(.58,.061),(.91,.048),(1.06,.039)]),
                ('forearm',[(-.055,.043),(.12,.056),(.33,.054),(.68,.041),(.96,.032),(1.04,.03)]),
                ('thigh',[(-.08,.061),(.07,.092),(.29,.099),(.56,.091),(.92,.065),(1.04,.048)]),
                ('shin',[(-.07,.049),(.12,.055),(.31,.064),(.58,.052),(.88,.035),(1,.034)])]:
                self.limbs[side][title]=bone_mesh(name+' '+title,
                    [(u,r*wide,1.1 if title in ('shin','thigh') else .98) for u,r in contour],m)
            for j,r in [('shoulder',.063),('elbow',.048),('knee',.062),('ankle',.037),('wrist',.032)]:
                self.limbs[side][j]=ball(name+' '+j,O,r*wide,m,cast,20)
            self.limbs[side]['foot']=oval(name+' foot',O,[(-.089,.047*s,.119*s,-.052*s),
                (-.071,.06*s,.145*s,-.063*s),(-.036,.052*s,.14*s,-.062*s),
                (-.007,.043*s,.083*s,-.021*s),(.025,.032*s,.041*s,.003*s)],m,cast,20,1)
            self.hands[side]=make_hand(name,m,s)

    def position(self,f,h,ang,ch,pel,shoulders,arms,legs,swivel=0,grips=(.38,.35)):
        h=V(h)
        ch=V(ch)
        pel=V(pel)
        a,p,r=ang
        ori=Q(Z,rad(a))@Q(Y,rad(r))@Q(X,-rad(p))
        pose(self.head,f,h,ori)
        pose(self.pelvis,f,pel,Q(Z,rad(swivel*.6)))
        locate_bone(self.body,f,pel+.05*Z,ch)
        self.body.rotation_quaternion=self.body.rotation_quaternion@Q(Z,rad(swivel))
        key(self.body,f,'rotation_quaternion')
        locate_bone(self.neck,f,ch+.004*Z,h+ori@V((0,.024,-.039)))
        for i,side in enumerate((-1,1)):
            L=self.limbs[side]
            shoulder=V(shoulders[i])
            elbow,wrist,handrot=arms[i]
            hip=pel+Q(Z,rad(swivel*.6))@V((side*.092*self.w,0,-.02))
            knee,ankle,angle=legs[i]
            for j,node in [('shoulder',shoulder),('elbow',elbow),('wrist',wrist),('knee',knee),('ankle',ankle)]:
                pose(L[j],f,node)
            for title,a,b in [('upper arm',shoulder,elbow),('forearm',elbow,wrist),
                              ('thigh',hip,knee),('shin',knee,ankle)]:
                locate_bone(L[title],f,a,b)
            pose(L['foot'],f,ankle,Q(Z,rad(angle)))
            pose(self.hands[side][0],f,wrist,handrot)
            curl(self.hands[side],f,grips[i])

man=Figure('Pathfinder',leader,warmmark,1.025,1.04)
woman=Figure('Bearer',girl,greenmark,.91,.814)
guard=Figure('Companion',tall,bluemark,1.037,1.122)

# 191–215. Eye-line insert: 25 measured offsets. Maintain the real crop,
# so only the curved clay and its one planar front cue are in the gate.
close=cam('03  Reaction | locked macro',191,1420)
macro=[(337.5,147),(336.5,147),(336.5,147),(336.5,149),(336.5,152.5),
    (335,154.5),(334,155),(335,159.5),(332,161.5),(332.5,161),(333,161),
    (334.5,160),(339,161.5),(336.5,161),(334.5,160),(335.5,159.5),(330.5,157.5),
    (325.5,156),(323.5,157),(320.5,156.5),(316.5,156),(318,154),(319.5,154.5),
    (321.5,151),(330,145)]
headcentre=V((.001,0,1.697))
q0=Q(Y,rad(-3.1))@Q(X,rad(-3.9))
front=V((0,-.1004,.005))*1.025
close.location=offset+headcentre+q0@front+V((-17.5/5810,-1420/5810,-33/5810))
for f,(px,py) in enumerate(macro,191):
    dr=(px-337.5)
    dp=(py-147)
    q=Q(Z,rad(.027*dr))@Q(Y,rad(-3.1+.022*dr))@Q(X,rad(-3.9+.032*dp))
    pose(man.head,f,headcentre+(q0@front-q@front)+V((dr/5810,0,-dp/5810)),q)

# A dim pulse on the face matches the light change in frames 199–215.
scene.view_settings.exposure=.51
for f,v in [(1,.51),(132,.51),(141,.658),(146,.751),(150,.669),(160,.525),(169,.578),(179,.51),(190,.51),(191,.12),(197,.16),(198,.11),(202,.37),
            (204,.66),(206,.69),(210,.29),(214,.58),(215,.52),(216,.51)]:
    scene.view_settings.exposure=v
    key(scene.view_settings,f,'exposure')

def legs_for(x,y,half=.144,bend=.085):
    return [((x+side*half,y-bend,.505),(x+side*(half+.038),y+.028,.088),side*9) for side in (-1,1)]

def settle_woman(f,wide=False):
    x,y,z=(-.55,.016,1.565) if wide else (-.473,.015,1.485)
    if f==239:x-=.145
    c=V((x+.007,y+.054,z-.2))
    pel=V((x+.018,y+.07,.879))
    shoulders=[c+V((side*.164,-.012,0)) for side in (-1,1)]
    if wide:
        arms=[((-.781,-.044,1.203),(-.798,-.238,1.074),Q(Z,rad(-17))@Q(Y,rad(30))),
              ((-.279,-.095,1.104),(-.232,-.216,.976),Q(Y,rad(-5)))]
    else:
        arms=[((x+side*.213,.012,1.039),(x+side*.219,-.11,.832),Q(Y,rad(-side*4))) for side in (-1,1)]
    woman.position(f,(x,y,z),(-5 if wide else 12,4 if wide else 8,-1),
         c,pel,shoulders,arms,legs_for(pel.x,pel.y,.169,.119),-4,(.94,.13) if wide else (.29,.23))

def settle_guard(f,wide=False):
    x,y,z=(.527,.078,1.812) if wide else (.517,.129,1.744)
    if f==239:x+=.125
    c=V((x,y+.048,z-.236))
    pel=V((x,y+.082,.983))
    shoulders=[c+V((side*.21,0,0)) for side in (-1,1)]
    arms=[(c+V((side*.279,-.022,-.299)),c+V((side*.302,-.152,-.57)),Q(X,rad(-14))) for side in (-1,1)]
    if wide:
        arms=[((.243,.094,1.279),(.217,-.042,1.014),Q(X,-.06)),
              ((.836,-.041,1.303),(.867,-.149,1.021),Q(Y,.123))]
    guard.position(f,(x,y,z),(6 if wide else 13,8 if wide else 18,-3),c,pel,shoulders,arms,
                   legs_for(x,y,.179,.072),1,(.66,.81))
for fr in (191,238,239):
    settle_guard(fr)
    settle_woman(fr)

def brace(f,t,h,ang):
    # The centre of mass drops, sternum rotates, then the elbows spread.
    ch=V((.009-.045*t,.052-.073*t,1.463-.055*t))
    pelvis=V((.012+.012*t,.068+.022*t,.935-.094*t))
    shoulders=[ch+V((s*.192,-s*.065*t,.028*s*t)) for s in (-1,1)]
    arms=[(ch+V((-.248-.106*t,-.032+.067*t,-.302+.104*t)),ch+V((-.236-.072*t,-.122,-.55+.176*t)),Q(X,-.16)),
          (ch+V((.243+.072*t,-.062-.075*t,-.308+.145*t)),ch+V((.205-.03*t,-.154-.091*t,-.564+.232*t)),Q(X,-.21))]
    man.position(f,h,ang,ch,pelvis,shoulders,arms,legs_for(pelvis.x,pelvis.y,.149+.066*t,.09+.103*t),
                 -19*t,(.52,.54))

# Camera drifts from the right wall, crossing the dark side of the
# passage, arrests on the three faces, then makes a slight correction.
whip=cam('04  Whip to the group',216,720)
turns=[(216,143.6,13.7,-12,1.32),(217,98,8,-12,1.28),(218,98,8,-12,1.28),
       (219,36,10,-9,1.242),(220,24,8.4,-8,1.17),(221,11.34,7.1,-4,1.114),
       (222,11.34,7.1,-4,1.114),(223,1.42,6.25,-3,.996),(224,-1.38,5.6,-1,.961),
       (225,-2.58,5.34,0,.94),(226,-2.58,5.34,0,.94),(227,-2.34,5.91,0,.942),
       (228,-2.14,5.98,0,.94),(229,-1.96,5.86,0,.94),(230,-1.96,5.86,0,.94),
       (231,-1.84,5.47,0,.94),(232,-1.66,5.32,0,.94),(233,-1.63,5.14,0,.94),
       (234,-1.63,5.14,0,.94),(235,-1.65,5.42,0,.94),(236,-1.65,5.75,0,.94),
       (237,-1.59,6.14,0,.94),(238,-1.59,6.14,0,.94)]
beats=[(216,0,.003,.007,1.692,14,14,-3),(221,0,.003,.003,1.691,14,16,-3),
       (222,0,.003,.003,1.691,14,16,-3),(223,0,.008,.001,1.697,17,19,-2),
       (224,0,.009,0,1.697,19,20,-2),(225,0,.009,0,1.696,20,21,-2),
       (226,0,.009,0,1.696,20,21,-2),(227,0,.006,0,1.695,20,21,-2),
       (228,.01,.002,0,1.695,19,20,-1),(229,.016,0,0,1.695,18,19,-1),
       (230,.016,0,0,1.695,18,19,-1),(231,.081,-.007,-.017,1.687,16,17,-1),
       (232,.23,-.019,-.039,1.677,11,14,-2),(233,.52,-.041,-.081,1.632,4,8,-3),
       (234,.52,-.041,-.081,1.632,4,8,-3),(235,.77,-.058,-.107,1.598,-2,3,-5),
       (236,.905,-.061,-.126,1.579,-4,-1,-5),(237,1,-.06,-.143,1.56,-6,-3,-5),
       (238,1,-.06,-.143,1.56,-6,-3,-5)]
for f,yaw,tilt,roll,dist in turns:
    pose(whip,f,offset+V((-.035,-dist,1.45)),view(tilt,yaw,roll))
    t,x,y,z,a,p,r=samples(f,beats)
    brace(f,t,(x,y,z-.015*max(0,1-t*4)),(a,p*.79,r))

# A one-frame thigh insert followed by the wider party composition.
# Keep them on two distinct, adjacent marker frames.
detail_cam=cam('05  Thigh detail',239,830,offset+V((-.043,-.707,.806)),-1.3)
party_cam=cam('06  Party',240,506,offset+V((.016,-2.047,1.368)),1.42,-1.16)
man.position(239,(-.047,-.132,1.605),(-7,8,-3),(-.028,-.014,1.419),(.012,0,.939),
             [(-.197,.008,1.419),(.176,-.026,1.448)],
             [((-.236,.006,1.193),(-.161,-.196,1.004),Q(Z,-.33)@Q(Y,-.345)@Q(X,.156)),
              ((.303,-.109,1.16),(.287,-.214,.937),Q(X,-.16))],
             [((-.138,-.095,.52),(-.16,.047,.088),-11),((.152,.028,.52),(.177,.065,.088),12)],
             -9,(.27,.6))

# Dark, closed personal effects case at the outside of the near thigh.
# Attached to the pose at both cuts, shown only down at leg height.
satchel=obj('Clipped case',None,O,cast)
pose(satchel,239,(-.138,-.155,.815),Q(Y,-.094)@Q(Z,-.13))
satchel.scale=(.712,)*3
pose(satchel,240,(-.202,-.114,.665),Q(Y,.19)@Q(Z,-.25))
box('Rounded case',O,(.085,.072,.246),shadow,.025,satchel)
box('Lid',(0,-.006,.084),(.091,.076,.072),pewter,.014,satchel)
box('Deep rim',(0,-.028,.054),(.095,.038,.032),shadow,.008,satchel)
box('Raised centre',(.005,-.036,-.021),(.041,.024,.151),pewter,.011,satchel)
for x in (-.021,.021):
    rod('Clasp post',(x,-.046,.031),(x,-.046,.087),.006,steel,satchel,.002)
for z in (-.071,.027,.092):ball('Case stud',(0,-.051,z),.005,steel,satchel)
for h in (.034,.095):
    box('Flange',(.044,0,h),(.048,.045,.026),bronze,.006,satchel)
# Open-armed, staggered group on frame 240.
settle_woman(240,True)
settle_guard(240,True)
man.position(240,(-.17,-.14,1.574),(-9,1,-6),(-.071,-.026,1.383),(.003,.026,.859),
             [(-.254,.024,1.367),(.106,-.078,1.408)],
             [((-.247,.138,1.15),(-.32,-.046,1.195),Q(Z,-.21)@Q(Y,2.68)),
              ((.284,-.287,1.45),(.018,-.36,1.395),Q(Z,.18)@Q(Y,1.31)@Q(X,.72))],
             [((-.252,-.245,.489),(-.273,-.015,.088),-18),
              ((.148,.058,.47),(.199,.211,.088),6)],-19,(.74,.91))
# Long white staff: grip goes through the curled palm. Three sweeping
# prongs remain separate at the left edge of the frame.
staff=obj('Ceramic staff | hand socket',None,O,cast)
contact=V((-.854,-.253,1.011))
along=V((.845,1.19,.442)).normalized()
pose(staff,239,(-1.204,.173,.836),Z.rotation_difference(along))
pose(staff,240,contact,Z.rotation_difference(along))
rod('Shaft',(0,0,-.21),(0,0,.839),.0184,pearl,staff,.002)
for k in range(3):
    a=k*2*pi/3+.3
    curve=[(r*cos(a),r*sin(a),z) for r,z in [(.009,-.179),(.023,-.223),(.062,-.318),(.062,-.428),(.007,-.57)]]
    tube('Fork',curve,.012,pearl,staff)
for z in [-.183,-.203,.812]:cyl('Binding',(0,0,z),.023,.019,bone,staff,.003)

# The last four views face a little across the passage, with the far
# opening left of centre. Rotate the cast and its camera rig together.
rig=rot(obj('Party heading',None,offset),Q(Z,rad(-4.4)))
for part in [cast,close,whip,detail_cam,party_cam]:
    part.parent=rig
    part.matrix_parent_inverse.translation=-offset
# Freeze local surface refinements once. The meshes have rigid transforms,
# no topology changes. Avoid re-evaluating each control cage on every frame.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
cache=[]
for ob in list(scene.objects):
    if ob.type=='MESH' and ob.modifiers:
        cooked=bpy.data.meshes.new_from_object(ob.evaluated_get(deps),depsgraph=deps)
        cache.append((ob,cooked))
for ob,cooked in cache:
    old=ob.data
    ob.modifiers.clear()
    ob.data=cooked
    if not old.users:bpy.data.meshes.remove(old)
# Keep only the active stages in the render graph. Camera markers are
# deliberately not hidden and the full assembly remains editable.
for collection in scene.collection.children:
    name=collection.name
    if name.startswith('01'): intervals=[(1,False),(84,True)]
    elif name.startswith('02'):intervals=[(1,True),(84,False),(191,True),(216,False)]
    else:intervals=[(1,True),(191,False)]
    for ob in collection.objects:
        if ob.type not in ('MESH','CURVE','FONT'):continue
        for frame,state in intervals:
            ob.hide_render=state
            key(ob,frame,'hide_render')
scene.camera=recordcam
scene.frame_set(1)
# OUTPUT
scene.render.image_settings.media_type='VIDEO'
scene.render.ffmpeg.format='MPEG4'
scene.render.ffmpeg.codec='H264'
scene.render.ffmpeg.constant_rate_factor='MEDIUM'
scene.render.ffmpeg.audio_codec='NONE'
scene.render.filepath=str(OUT/'L2.mp4')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
