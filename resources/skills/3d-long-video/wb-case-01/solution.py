"""CASE_01 | Waterline
Standalone Blender 5.2.2 reconstruction. Units are metres. Camera gates in pixels.
Timeline is inclusive and 1-based: the pickup ends on 13, the long take starts on 14.
No source footage, textures, motion assets or external Python modules needed.
"""
from pathlib import Path
import json
from math import sin, cos, sqrt, pi, radians, degrees, atan
from bisect import bisect_right
import random
import bpy
import numpy as np
from mathutils import Vector as V, Quaternion as Q, Matrix

REPRESENTATION = "G2"
OUT = Path(__file__).resolve().parent

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.render.resolution_x, sc.render.resolution_y = 1280,720
sc.render.resolution_percentage = 100
sc.render.fps, sc.render.fps_base = 24,1
sc.frame_start, sc.frame_end = 1,240
sc.render.threads_mode='FIXED'
sc.render.threads=3
sc.render.film_transparent=False
sc.view_settings.view_transform='Standard'
sc.world=bpy.data.worlds.new('Opal sky')
sc.world.color=(.81,.814,.785)
sh=sc.display.shading
sh.light='STUDIO'
sh.studio_light='paint.sl'
sh.color_type='MATERIAL'
sh.background_type='WORLD'
sh.show_shadows=False
sh.show_specular_highlight=False
sh.show_cavity=True
sh.cavity_type='WORLD'
sh.curvature_ridge_factor=.42
sh.curvature_valley_factor=.74
sh.cavity_ridge_factor=.17
sh.cavity_valley_factor=.74
sc.display.matcap_ssao_distance=.14
sc.display.matcap_ssao_samples=20
sc.display.render_aa='FXAA'

def rx(a):return Q((1,0,0),radians(a))
def ry(a):return Q((0,1,0),radians(a))
def rz(a):return Q((0,0,1),radians(a))
def basis(x,y,z):return Matrix((x,y,z)).transposed().to_quaternion()
def key(obj,path,f):obj.keyframe_insert(data_path=path,frame=f)
def pose(obj,f,p=None,q=None):
    if p is not None:
        obj.location=p
        key(obj,'location',f)
    if q is not None:
        if q.dot(obj.rotation_quaternion)<0:q=-q
        obj.rotation_quaternion=q
        key(obj,'rotation_quaternion',f)

def at(t,curve):
    # Shape-preserving cubic interpolant for the performance and camera keys.
    if t<=curve[0][0]:return curve[0][1:]
    if t>=curve[-1][0]:return curve[-1][1:]
    k=bisect_right(curve,(t,float('inf')))-1
    a,b=curve[k:k+2]
    c,d=curve[max(0,k-1)],curve[min(len(curve)-1,k+2)]
    h=b[0]-a[0]
    x=(t-a[0])/h
    def tangent(u,v):
        return 2*u*v/(u+v) if u*v>0 else 0
    out=[]
    for j in range(1,len(a)):
        m=(b[j]-a[j])/h
        r=tangent(m,(a[j]-c[j])/(a[0]-c[0])) if c!=a else m
        s=tangent(m,(d[j]-b[j])/(d[0]-b[0])) if d!=b else m
        out.append(a[j]+(b[j]-a[j])*x*x*(3-2*x)+h*x*(1-x)*((1-x)*r-x*s))
    return out

def clay(name,color):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.roughness=1
    return m
salt=clay('Chalk',(.78,.797,.776))
ice=clay('Ceramic',(.54,.629,.653))
zinc=clay('Pewter',(.293,.361,.392))
graphite=clay('Graphite',(.103,.14,.164))
slate=clay('Slate',(.166,.232,.262))
seal=clay('Recess',(.05,.068,.082))
signal=clay('Ochre',(.59,.292,.144))
foam=clay('Sea spray',(.81,.862,.845))
sea=clay('Water',(.321,.429,.467))
brand=clay('Brand - tourmaline',(.236,.575,.586))
brandface=clay('Brand - plane',(.112,.315,.347))
doyle=clay('Doyle - sandstone',(.715,.439,.31))
doyleface=clay('Doyle - plane',(.409,.225,.164))

def collection(label):
    col=bpy.data.collections.new(label)
    sc.collection.children.link(col)
    return col
col=collection('A  |  Salvage')
def add(name,dat=None,parent=None,p=(0,0,0),q=None,mat=None):
    ob=bpy.data.objects.new(name,dat)
    col.objects.link(ob)
    ob.parent=parent
    ob.rotation_mode='QUATERNION'
    ob.location=p
    if q is not None:ob.rotation_quaternion=q
    if mat:dat.materials.append(mat)
    return ob
def mesh(name,verts,faces,m,parent=None,p=(0,0,0),q=None,smooth=False,bevel=0):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    ob=add(name,data,parent,p,q,m)
    if smooth:
        for poly in data.polygons:poly.use_smooth=True
    if bevel:
        b=ob.modifiers.new('Chamfer','BEVEL')
        b.width=bevel
        b.segments=3
        b.harden_normals=True
    return ob
def box(name,par,p,size,m,b=0,q=None):
    x,y,z=[v*.5 for v in size]
    vs=[(a*x,c*y,d*z) for d in [-1,1] for a,c in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    fs=[(0,3,2,1),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,i+4) for i in range(4)]
    return mesh(name,vs,fs,m,par,p,q,bevel=b)
def rod(name,par,start,end,r,m,r2=None,n=28,b=0):
    a,d=V(start),V(end)-V(start)
    h=d.length/2
    vs=[(rad*cos(i*2*pi/n),rad*sin(i*2*pi/n),z) for rad,z in [(r,-h),(r2 or r,h)] for i in range(n)]
    fs=[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    fs+=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    ob=mesh(name,vs,fs,m,par,a+d/2,d.to_track_quat('Z','Y'),bevel=b)
    for i in range(n):ob.data.polygons[i].use_smooth=True
    return ob
def tube(name,par,pts,r,m):
    cr=bpy.data.curves.new(name,'CURVE')
    cr.dimensions='3D'
    cr.resolution_u=8
    cr.bevel_depth=r
    cr.bevel_resolution=2
    cr.use_fill_caps=True
    spline=cr.splines.new('BEZIER')
    spline.bezier_points.add(len(pts)-1)
    for p,pos in zip(spline.bezier_points,pts):
        p.co=pos
        p.handle_left_type=p.handle_right_type='AUTO'
    return add(name,cr,par,mat=m)

def profile(name,par,p,levels,m,n=32,q=None,sub=1):
    vs=[];fs=[]
    for z,w,d,*off in levels:
        dy=off[0] if off else 0
        for j in range(n):
            a=j*2*pi/n
            vs.append((w*cos(a),d*sin(a)+dy,z))
    for i in range(len(levels)-1):
        for j in range(n):
            k=i*n+j
            h=i*n+(j+1)%n
            fs.append((k,h,h+n,k+n))
    fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
    ob=mesh(name,vs,fs,m,par,p,q,True)
    if sub:
        md=ob.modifiers.new('Fair surface','SUBSURF')
        md.levels=md.render_levels=sub
    return ob
def egg(name,par,p,size,m,q=None,n=24):
    a,b,c=size
    t=[(c*sin(i*pi/16),a*cos(i*pi/16),b*cos(i*pi/16)) for i in range(-8,9)]
    return profile(name,par,p,t,m,n,q,0)
def camera(name,px):
    d=bpy.data.cameras.new(name)
    d.lens=px*36/1280
    d.sensor_fit='HORIZONTAL'
    d.sensor_width=36
    d.clip_start=.14
    d.clip_end=700
    return add(name,d)

TIER_CAPTION_V3 = {
  "tier": "L2",
  "caption_v3": {
    "overview": "写实科幻电影质感。阴云下是一片看不见岸的灰绿色海水，天光带着淡淡的暖黄，水纹和湿漉漉的金属残件泛着冷光。两名宇航员身穿厚重的白色航天服，神情紧张。",
    "watermark": None,
    "bgm": None,
    "shots": [
      {
        "shot_index": 1,
        "start_time": 0,
        "end_time": 0.54,
        "description": "画面左侧，几根深灰色的长方形金属构件交错着插在水里，斜向右下的横梁末端有一道黑色凹槽。右下方半浸在水中的弧形残件露出层层叠合的金属圈、铆钉和几根弯曲的细线。银灰色短轴斜指右上，根部有两道橙红色的箍环。远处水面泛着浅金色，构件下方的水色接近墨绿。"
      },
      {
        "shot_index": 2,
        "start_time": 0.54,
        "end_time": 10,
        "description": "两名宇航员身处起伏的海水中。左侧稍远处的年轻女子肤色白皙，眉色深，双唇微张，神情警觉，胸前黑色名牌上写着<text>BRAND</text>。右侧前景的成年男子肩背宽厚，眉头紧锁，下巴和唇周留着棕色短须，胸前名牌是<text>DOYLE</text>。两人的头发都藏在乳白色圆盔内，透明面罩边缘嵌着深灰色密封条。白色航天服的袖身有密密的横向褶纹，上臂缝着美国国旗章，胸口的深蓝圆章上有<text>NASA</text>字样。女子背后的方形设备带有灰色嵌板、红色小搭扣和两根黑色软管。灰白云层下，海天交界处透出一线暖光，近处碎浪间泛着白色水花。"
      }
    ]
  },
  "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
  "audit": {
    "tier": "L2",
    "proxy_verified": True,
    "omitted_conflicts": [],
    "subjects": [
      {
        "anchor": "第二段开始时画面左侧、男子后方的女子",
        "appearance": "年轻女性，肤色白皙，深眉，唇微张，头发被白色头盔遮住。白色航天服配国旗臂章和黑底<text>BRAND</text>名牌，背部有带双管的方形设备。"
      },
      {
        "anchor": "第二段开始时画面右侧、靠近前景的男子",
        "appearance": "成年男性，肩背宽厚，浓眉，棕色短须，头发被白色头盔遮住。白色航天服有灰黑肩带、蓝色圆章和黑底<text>DOYLE</text>名牌。"
      }
    ]
  }
}

# A. Rectilinear articulated machine against the broken circular shell.
# Local drawing units equal millimetre-scale divisions at the centre of the pickup.
F1=2100
unit=3.25/F1
origin=V((-52,0,1.582))
level=rx(-24)
assembly=add('Salvage datum',p=origin+level@V((0,3.25,0)),q=level)
assembly.scale=(unit,)*3
def datum(u,v,d=0):
    return V(((u-640)*(1+d/F1),d,(360-v)*(1+d/F1)))
def extrusion(name,corners,deep,m,b=2,par=assembly):
    # Front polygon, viewed in the XZ plane, plus a receding side wall.
    pts=[V(p) for p in corners]
    if (pts[1]-pts[0]).cross(pts[2]-pts[1]).dot(deep)>0:pts.reverse()
    n=len(pts)
    vs=pts+[p+deep for p in pts]
    fs=[tuple(range(n)),tuple(reversed(range(n,n*2)))]
    fs.extend([(j,j+n,(j+1)%n+n,(j+1)%n) for j in range(n)])
    return mesh(name,vs,fs,m,par,bevel=b)
def strut(name,corners,depth,offset,m,b=3):
    return extrusion(name,[datum(*p,depth) for p in corners],V(offset),m,b)
def rule(p,t,w,m):
    rod('Spar reveal',assembly,datum(*p),datum(*t),w,m,n=10)
# Stationary rear fork and near-side hydraulic spars.
strut('Offside strut',[(591,-269),(732,-217),(478,300),(336,265)],220,(-24,98,56),zinc)
strut('Offside inlay',[(607,-62),(653,-65),(478,300),(434,295)],215,(0,10,0),graphite)
strut('Main column',[(116,-187),(282,-182),(165,727),(41,766)],100,(58,114,-24),graphite,5)
strut('Main column | face',[(124,-181),(267,-181),(198,278),(84,279)],96,(0,7,0),seal,2)
strut('Main column | heel',[(84,283),(198,282),(150,660),(49,665)],96,(0,7,0),seal,2)
strut('Upper yoke',[(237,-119),(452,-83),(610,296),(332,548),(255,208)],-42,(9,137,-4),zinc)
strut('Pivot inset',[(255,210),(337,-49),(494,278),(338,512)],-46,(0,14,0),ice)
for a,b in [((296,25,-52),(405,436,-52)),((261,170,-52),(458,142,-52)),((369,46,-52),(462,307,-52))]:
    rule(a,b,1,slate)
strut('Undercut',[(308,460),(456,432),(423,562),(333,555)],-56,(0,60,0),graphite)
strut('Retracting spar',[(211,-171),(351,-155),(503,299),(467,371)],-99,(73,61,16),zinc)
strut('Retracting spar | cheek',[(161,-282),(318,-267),(601,282),(502,303)],-129,(0,90,-82),slate)
strut('Retracting spar | end socket',[(502,303),(601,282),(561,368),(477,382)],-130,(0,70,0),graphite)
strut('Blind mortise',[(505,306),(595,286),(577,327),(491,341)],-136,(0,16,0),seal,1)
rule((491,345,-141),(575,330,-141),2.2,ice)
strut('Retracting spar | return jaw',[(476,299),(501,314),(371,565),(334,546)],-120,(84,74,-5),graphite)
strut('Retracting spar | notch',[(469,335),(503,324),(382,540),(355,539)],-121,(0,25,0),seal)
for i in range(7):
    rule((142+i*9,-223,-140),(298+i*9,49,-140),1.6,graphite)
rule((261,-217,-135),(554,291,-135),1.1,graphite)
strut('Back lever',[(678,-206),(811,-205),(939,499),(800,496)],87,(-42,109,-17),slate)
strut('Back lever | milled cap',[(738,-206),(808,-194),(912,360),(844,374)],78,(0,17,0),ice,1.5)
for i in range(8):
    rule((746+i*8,-183,75),(797+i*8,84,75),1.4,zinc)
rule((796,85,74),(863,75,74),1.3,zinc)
rule((830,82,74),(875,347,74),1.1,zinc)

# A partial shell, with walls, a cut-open annulus, teeth and a central spindle.
a=radians(40)
u=V((cos(a),0,-sin(a)))
v=V((sin(a)*.33,sqrt(1-.33**2),cos(a)*.33))
n=u.cross(v)
drum=add('Torn shell',None,assembly,datum(955,424,-15),basis(u,v,n))
def rim(name,z0,z1,r,R,m,arc=(-179,-4),segs=72):
    points=[];faces=[]
    for i in range(segs+1):
        a=radians(arc[0]+(arc[1]-arc[0])*i/segs)
        points.extend((rr*cos(a),rr*sin(a),h) for rr,h in ((r,z0),(R,z0),(R,z1),(r,z1)))
    for i in range(segs):
        for k in range(4):
            j=4*i+k
            l=4*i+(k+1)%4
            faces.append((j,j+4,l+4,l))
    faces.extend([(0,1,2,3),tuple(reversed(range(4*segs,4*segs+4)))])
    ob=mesh(name,points,faces,m,drum)
    for j,p in enumerate(ob.data.polygons):p.use_smooth=(j<4*segs and j%2==1)
    return ob
for z0,z1,r,R,m in [
    (-289,-257,297,367,zinc),(-272,-256,357,371,ice),
    (-257,-163,315,339,slate),(-254,-239,305,355,graphite),
    (-248,-243,312,353,ice),(-170,-144,299,354,zinc),(-150,-138,297,357,ice),
    (-139,-52,294,329,graphite),(-127,-119,308,339,zinc),
    (-91,-83,294,333,slate),(-62,-49,289,345,ice),
    (-50,-19,277,323,slate),(-18,4,261,330,graphite),(-13,-7,254,334,zinc),
    (3,16,252,328,zinc),(14,21,252,330,ice)]:
    rim('Shell | stepped flange',z0,z1,r,R,m)
for a0 in range(-175,0,15):
    rim('Radial rib',-251,-163,334,353,zinc,(a0,a0+2),2)
    rim('Rib foot',-258,-248,338,362,ice,(a0-1,a0+3),3)
for a0 in range(-177,-6,5):
    for radial,z in [(361,-264),(338,-155)]:
        pt=rz(a0)@V((radial,0,z))
        rod('Fastener',drum,pt,pt+rz(a0)@V((12,0,0)),3.2,salt,n=8)
for z0,z1,r,R,m in [(100,154,266,291,zinc),(149,157,254,306,ice),(92,107,257,302,graphite),(155,163,274,284,slate)]:
    back=rim('Far lip',z0,z1,r,R,m,(-177,-3))
    back.location=drum.rotation_quaternion.inverted() @ V((84,346,33))
for sx in [-1,1]:
    p0=V((sx*282,-36,141))
    p1=p0+drum.rotation_quaternion.inverted() @ V((84,346,33))
    rod('Lip bridge',drum,p1+V((0,20,0)),p1+V((-sx*17,-95,0)),19,slate,n=8)
    rod('Tie',drum,(sx*289,-50,-38),(sx*280,-36,151),12,slate,n=8)
    rod('Carrier stay',drum,(sx*280,-36,131),p1+V((-sx*10,-28,-8)),17,zinc,n=8)
    rod('Deep stay',drum,p0,p1,13,slate,n=6)
    rod('Stay saddle',drum,p1+V((-sx*15,-36,-30)),p1+V((sx*20,38,33)),17,zinc,n=8)
    rod('Stay dogleg',drum,p1+V((0,0,7)),p1+V((-sx*12,-52,2)),16,graphite,n=8)
    rod('Stay sleeve',drum,p0.lerp(p1,.84),p1,17,zinc,n=8)
    rod('Carrier lug',drum,(sx*317,-18,-21),(sx*285,-38,41),16,graphite,n=8)
    rod('Carrier lug stud',drum,(sx*311,-41,0),(sx*311,-73,0),8,ice,n=12)
for a0 in [-175,-9]:
    rim('Break',-38,154,274,296,graphite,(a0,a0+3),4)
    rim('Exposed return',4,160,293,301,ice,(a0,a0+2),3)
# End webs tie the two returns into the broken drum and leave the
# actual spaces between ribs open to the water.
for sx in [-1,1]:
    rod('Return | heel',drum,(sx*269,-88,-71),(sx*293,-43,52),23,zinc,n=8,b=2)
    rod('Return | inside rail',drum,(sx*251,-106,-57),(sx*272,-61,26),12,graphite,n=8)
    rod('Return | bushing',drum,(sx*280,-96,-19),(sx*280,-57,-19),15,graphite,n=32,b=1)
    rod('Return | axle',drum,(sx*280,-99,-19),(sx*280,-89,-19),8,ice,n=12)
    box('Return | corner',drum,(sx*283,-48,12),(61,60,54),zinc,5)
    box('Return | collar',drum,(sx*281,-43,38),(56,61,11),ice,3)
# Front carrier bow, two open shoulders and a stack of collared tubes.
extrusion('Cast bridge',[(-336,-33,-29),(-289,-39,11),(-105,-39,30),(102,-39,30),
    (293,-39,11),(335,-33,-29),(288,-39,-46),(120,-39,-17),(-120,-39,-17),(-290,-39,-46)],
    V((0,77,0)),zinc,3,drum)
for side in [-1,1]:
    for pos,sz,m in [((238*side,0,19),(125,62,10),ice),((138*side,0,30),(55,79,18),graphite),
                      ((125*side,0,41),(7,87,12),ice),((180*side,0,36),(8,81,18),ice),
                      ((303*side,0,-6),(42,88,29),zinc)]:
        box('Brace',drum,pos,sz,m,2.5)
    for x in [88,149,221,263,309]:
        rod('Through pin',drum,(side*x,-55,0),(side*x,-36,0),5,ice,n=10)
    for z in [-92,3]:
        rod('Locating rod',drum,(side*330,0,z),(side*365,-8,z+20),4,graphite)
        rod('Pin head',drum,(side*364,-8,z+19),(side*369,-8,z+23),7,ice)
for z,t,r,s,m in [(-139,-112,12,22,zinc),(-112,-39,25,32,graphite),(-39,26,52,52,slate),
                  (26,46,46,46,ice),(46,72,43,43,signal),(72,110,31,31,zinc),
                  (82,87,39,39,ice),(110,128,46,46,signal),(128,158,35,35,ice),
                  (158,169,39,39,slate),(169,220,37,45,zinc),(219,238,45,45,ice),
                  (237,268,45,54,ice),(268,284,59,59,graphite),(284,289,53,53,zinc),
                  (289,312,29,27,salt),(312,320,29,29,ice),(320,322,20,20,slate)]:
    rod('Spindle',drum,(0,0,z),(0,0,t),r,m,r2=s,n=48,b=1)
for j in range(8):
    x=36*cos(j*pi/4);y=36*sin(j*pi/4)
    rod('Latch',drum,(x,y,102),(x,y,132),5,graphite,n=8)
for k,points in enumerate([
 [(688,304,-268),(749,265,-286),(824,282,-249),(852,310,-205),(773,333,-152)],
 [(750,316,-260),(797,299,-286),(844,296,-240),(863,210,-244),(890,203,-190)],
 [(780,335,-260),(802,326,-265),(835,303,-240),(827,284,-227),(795,270,-213)],
 [(861,299,-200),(893,364,-154),(948,418,-159),(973,430,-173),(987,490,-162)]]):
    tube('Broken loom',assembly,[datum(*j) for j in points],1.9 if k!=2 else 3.4,[ice,salt,zinc,graphite][k])
for i in range(4):
    point=datum(786+i*7,321-i*3,-259+i*6)
    tube('Harness lead',assembly,[point,point+V((13,34,-4)),point+V((22,168,15)),V(datum(798,277,-18))],2.2,graphite)
# Raised outer side of the broken casting, in front of the waterline.
strut('Carrier | exposed ear',[(977,423),(1026,391),(1127,526),(1189,642),(1157,675),(1077,559)],-393,(17,108,10),zinc,6)
strut('Carrier | side flange',[(977,423),(995,419),(1085,546),(1157,675),(1143,678),(1069,554)],-398,(0,19,0),slate,3)
strut('Carrier | cut end',[(1135,610),(1167,578),(1216,647),(1176,673)],-409,(0,51,0),ice,3)
for x,y,r in [(1011,432,8),(1104,550,17),(1164,628,9)]:
    rod('Pin | flange',assembly,datum(x,y,-405),datum(x,y,-392),r+5,slate,b=2)
    rod('Pin | bore',assembly,datum(x,y,-410),datum(x,y,-405),r,seal)
rod('Low strut',assembly,datum(1010,431,-382),datum(998,389,-68),21,slate,n=8)
rod('Ear web',assembly,datum(1160,631,-377),datum(1236,512,-56),18,zinc,n=8)
# Water runs off the lower jaw as the mechanism comes out of the sea.
for k,(x,y,d) in enumerate([(339,540,-127),(355,552,-122),(390,554,-100),(487,386,-124),(522,406,-205)]):
    dr=add('Runoff',None,assembly,datum(x,y,d))
    tube('Runoff thread',dr,[(0,0,0),(1,6,-31),(5,21,-81),(5,61,-173),(3,90,-278)],1.2+k%2,ice)
    for t in [1,2,3,5,7,9,11,13]:
        te=max(t,2)
        dr.scale=(.78+.27*sin(te*.78+k),1,.86+.08*cos(te+k))
        key(dr,'scale',t)
camA=camera('01 | Salvage · 59 mm',F1)
# The first two exposures are identical. The grip retreats, the frame rolls.
for f,dx,dy,roll,back in [(1,0,0,0,0),(2,0,0,0,0),(3,1,6,-.15,.002),
    (4,-4,14,-.39,.006),(5,-17,23,-.76,.013),(6,-31,31,-1.17,.021),
    (7,-45,40,-1.62,.029),(8,-56,48,-2.07,.036),(9,-67,58,-2.58,.045),
    (10,-77,66,-2.97,.053),(11,-85,72,-3.35,.058),(12,-93,75,-3.76,.061),(13,-100,76,-4.0,.063)]:
    pos=origin+level@V((-dx*unit,-back*3.25,dy*unit))
    pose(camA,f,pos,level@rx(90)@rz(roll))
sc.camera=camA
sc.timeline_markers.new('01  |  Broken assembly',frame=1).camera=camA


# Sea, in two sampling densities. Each wave train has two orthogonal shape
# components. Their temporal coefficients rotate, so crests really propagate.
col=collection('Sea | wind waves')
def water(close):
    if close:
        y=np.linspace(1.55,8.5,194)
        X=np.linspace(-1,1,178)[None,:]*(1.53+.22*(y[:,None]-2))
        xo=-52
    else:
        y=np.r_[np.linspace(-1.45,6,124),np.geomspace(6.08,55,155),67,82,108,155,247,410]
        X=np.linspace(-1,1,246)[None,:]*(5+.76*y[:,None])
        X+=.29*y[:,None]
        xo=0
    Y=y[:,None]*np.ones_like(X)
    h,w=X.shape
    inds=np.arange(h*w).reshape(h,w)[:-1,:-1].reshape(-1,1)
    quad=inds+np.array([0,1,w+1,w])
    vs=np.stack((X+xo,Y,np.zeros_like(Y)),axis=-1).reshape(-1,3)
    obj=mesh('Swells | insert' if close else 'Swells | long take',vs.tolist(),quad.tolist(),sea,smooth=True)
    obj.shape_key_add(name='Still')
    rng=random.Random(4628)
    for j,(length,A) in enumerate([ (1.9,.045),(1.04,.031),(.58,.0175),(.33,.011),(.18,.0065),(.102,.0019)]):
        if close:
            length*=.61;A*=.63
        elif j>=5:break
        grid=np.zeros_like(X,dtype=complex)
        for k in range(5):
            az=rng.uniform(-.89,.96)+.22*cos(j)
            freq=2*pi/length*rng.uniform(.8,1.2)
            phase=freq*(X*sin(az)+Y*cos(az))+rng.random()*2*pi
            grid+=np.exp(1j*phase)*A/sqrt(5)
        amp=np.clip(1-(Y-25)/33,0,1) if close else np.clip(1-(Y-10*length)/(32*length+4),0,1)
        for c,channel in enumerate([grid.real,grid.imag]):
            shape=obj.shape_key_add(name='Train %02d%s'%(j,'AB'[c]))
            shape.slider_min=-1
            coords=vs.copy()
            coords[:,2]=(channel*amp).ravel()
            shape.data.foreach_set('co',coords.astype('f').ravel())
            for f in range(1,16 if close else 244,2):
                t=(max(2,f)-2)/24
                shape.value=cos(t*sqrt(9.81*2*pi/length)+c*pi/2)
                key(shape,'value',f)
                if close and f==1:key(shape,'value',2)
    return obj
water(True)
water(False)

# Optical survey, one-based frames. Coordinates in the 1280x720 gate.
# frame, horizon, roll (degrees), Brand cx/cy, Doyle cx/cy
GATE = [
    (14, 213, -1.02, 534, 220, 964, 223),
    (17, 223, -0.5, 531, 229, 960, 235),
    (20, 245, 0.5, 523, 245, 946, 248),
    (21, 249, 0.38, 514, 248, 932, 247),
    (23, 254, 0.25, 490, 251, 895, 246),
    (26, 253, 0.47, 467, 249, 853, 235),
    (29, 250, 0.81, 445, 244, 802, 231),
    (32, 247, 0.64, 430, 242, 760, 232),
    (35, 240, 0.85, 423, 233, 737, 228),
    (37, 239, 0.91, 422, 232, 734, 228),
    (38, 239, 0.91, 422, 233, 733, 229),
    (41, 238, 0.84, 419, 231, 736, 225),
    (44, 233, 0.73, 418, 225, 750, 219),
    (47, 234, 0.66, 420, 225, 780, 222),
    (50, 234, 0.81, 416, 226, 813, 215),
    (53, 232, 0.71, 407, 222, 843, 206),
    (56, 234, 0.35, 400, 226, 865, 207),
    (59, 241, 0.55, 390, 230, 886, 208),
    (62, 249, 0.31, 376, 240, 895, 214),
    (65, 251, 0.16, 364, 242, 898, 215),
    (68, 259, 0.32, 356, 250, 896, 224),
    (71, 264, 0.37, 353, 256, 895, 235),
    (74, 261, 0.5, 356, 249, 895, 232),
    (77, 253, 0.6, 358, 238, 891, 227),
    (80, 243, 0.65, 363, 230, 891, 218),
    (83, 240, 0.75, 377, 228, 903, 216),
    (86, 243, 0.29, 390, 235, 912, 219),
    (89, 242, 0.65, 399, 234, 916, 220),
    (92, 243, 0.71, 400, 236, 916, 225),
    (95, 238, 0.93, 405, 230, 919, 221),
    (98, 236, 0.95, 415, 227, 919, 219),
    (101, 232, 0.85, 430, 224, 914, 216),
    (102, 231, 0.95, 441, 225, 912, 214),
    (104, 227, 1.15, 456, 222, 906, 207),
    (106, 219, 0.93, 473, 216, 899, 197),
    (108, 213, 0.91, 493, 212, 893, 192),
    (110, 214, 0.8, 509, 207, 888, 196),
    (112, 215, 0.82, 521, 205, 880, 198),
    (114, 214, 0.83, 535, 204, 870, 200),
    (116, 212, 0.74, 558, 204, 867, 199),
    (118, 211, 0.74, 581, 206, 865, 198),
    (119, 211, 0.91, 593, 207, 861, 199),
    (120, 211, 0.99, 605, 209, 856, 201),
    (122, 214, 1.03, 630, 215, 841, 204),
    (124, 215, 0.87, 653, 221, 817, 202),
    (126, 220, 0.75, 669, 224, 781, 201),
    (128, 228, 0.75, 681, 226, 729, 202),
    (130, 231, 0.33, 680, 228, 661, 205),
    (131, 231, 0.31, 674, 229, 621, 208),
    (132, 232, 0.6, 652, 230, 585, 211),
    (134, 243, 0.84, 623, 238, 511, 229),
    (136, 255, 1.0, 604, 253, 426, 247),
    (138, 272, 0.85, 588, 279, 352, 266),
    (139, 281, 0.64, 569, 292, 314, 275),
    (140, 290, 0.52, 548, 305, 272, 284),
    (142, 306, 0.91, 505, 328, 197, 300),
    (144, 317, 0.76, 458, 334, 116, 311),
    (146, 308, 0.15, 412, 334, 54, 307),
    (148, 294, 0.02, 393, 329, -26, 311),
    (149, 293, -0.61, 379, 330, -63, 310),
    (150, 285, -0.6, 366, 330, -103, 309),
    (152, 259, -0.82, 350, 321, -194, 305),
    (154, 241, -1.0, 341, 325, -264, 312),
    (156, 236, -0.94, 335, 329, -328, 323),
    (157, 235, -0.91, 334, 323, -361, 328),
    (158, 231, -0.91, 336, 306, -393, 332),
    (160, 219, -0.36, 341, 262, -460, 344),
    (162, 229, 1.07, 350, 238, -533, 368),
    (163, 247, 1.88, 361, 240, -572, 381),
    (164, 254, 1.63, 369, 240, -612, 390),
    (166, 248, 1.56, 378, 220, -698, 400),
    (168, 241, 1.87, 399, 205, -790, 406),
    (170, 237, 1.21, 435, 203, -891, 409),
    (172, 228, 0.91, 474, 201, -945, 410),
    (173, 224, 0.95, 487, 204, -945, 410),
    (174, 220, 1.11, 496, 215, -945, 410),
    (176, 220, 1.05, 515, 253, -945, 410),
    (178, 230, 0.78, 548, 283, -945, 410),
    (180, 241, 0.24, 578, 292, -945, 410),
    (182, 240, -0.43, 584, 284, -945, 410),
    (183, 238, -0.77, 585, 280, -945, 410),
    (184, 244, -0.93, 583, 284, -945, 410),
    (186, 264, -1.23, 588, 304, -945, 410),
    (187, 261, -1.45, 591, 300, -945, 410),
    (188, 253, -1.66, 592, 289, -945, 410),
    (190, 239, -1.89, 584, 276, -945, 410),
    (192, 238, -2.08, 582, 299, -945, 410),
    (194, 237, -2.34, 578, 329, -945, 410),
    (195, 236, -2.54, 571, 332, -945, 410),
    (196, 234, -2.81, 560, 321, -945, 410),
    (198, 222, -3.75, 510, 260, -945, 410),
    (199, 215, -4.55, 481, 229, -945, 410),
    (200, 212, -4.81, 453, 204, -945, 410),
    (202, 211, -3.29, 422, 174, -945, 410),
    (204, 200, -1.9, 396, 163, -945, 410),
    (205, 194, -1.33, 395, 164, -945, 410),
    (206, 188, -0.91, 401, 170, -945, 410),
    (208, 181, -0.13, 425, 201, -945, 410),
    (210, 183, 0.46, 460, 246, -945, 410),
    (211, 182, 0.36, 480, 257, -945, 410),
    (212, 179, 0.3, 506, 258, -945, 410),
    (214, 182, 0.35, 564, 241, -945, 410),
    (216, 191, -0.52, 596, 221, -945, 410),
    (217, 195, -1.18, 610, 210, -945, 410),
    (218, 202, -1.75, 623, 207, -945, 410),
    (220, 213, -2.09, 645, 211, -945, 410),
    (222, 198, -1.69, 656, 202, -945, 410),
    (224, 184, -1.54, 640, 212, -945, 410),
    (226, 168, -2.09, 619, 237, -945, 410),
    (227, 164, -2.14, 609, 249, -945, 410),
    (228, 157, -2.4, 595, 250, -945, 410),
    (230, 146, -2.88, 562, 219, -945, 410),
    (232, 138, -2.4, 538, 176, -945, 410),
    (233, 131, -1.53, 543, 149, -945, 410),
    (234, 119, -1.37, 546, 123, -945, 410),
    (235, 99, -1.74, 545, 99, -945, 410),
    (236, 69, -1.64, 549, 73, -945, 410),
    (237, 31, -1.49, 559, 47, -945, 410),
    (238, -11, -1.4, 574, 22, -945, 410),
    (239, -58, -1.3, 590, -31, -945, 410),
    (240, -132, -1.1, 603, -97, -945, 410),
]


# B. Articulated figures: all curves, sections and proportions drawn here.
# Local front is -Y. The flat cap on the head is the only orientation mark.
def cranium(par,body,plane):
    N=48
    verts=[];faces=[]
    # Elliptic transverse sections ordered from the forward plane to the occiput.
    for y,w,h,dc in [(-.094,.061,.081,-.014),(-.093,.065,.085,-.014),
                     (-.084,.076,.094,-.012),(-.064,.089,.107,-.006),
                     (-.031,.097,.119,-.001),(.002,.098,.121,.003),
                     (.033,.095,.116,.011),(.065,.085,.098,.018),
                     (.088,.066,.074,.022),(.104,.043,.048,.024),
                     (.112,.020,.024,.025),(.114,.002,.003,.025)]:
        for i in range(N):
            a=i*2*pi/N
            z=dc+h*sin(a)
            verts.append((w*cos(a)*(1-.14*max(0,-sin(a))**2),y,z))
    # B-spline subdivision of the rings leaves the forward cap planar.
    def ring_blend(rows):
        rings=rows.reshape(-1,N,3)
        out=[rings[0]]
        for j in range(len(rings)-1):
            r0,r1=rings[j],rings[j+1]
            p0,p1=rings[max(0,j-1)],rings[min(j+2,len(rings)-1)]
            out.append(.5*(r0+r1))
            out.append((r0+6*r1+p1)/8)
        return np.asarray(out).reshape(-1,3)
    verts=ring_blend(ring_blend(ring_blend(np.array(verts))))*np.array([1.047,1.015,.957])
    faces=[]
    for j in range(0,len(verts)-N,N):
        for i in range(N):
            a=j+i;b=j+(i+1)%N
            faces.append((a,a+N,b+N,b))
    faces.extend([tuple(reversed(range(len(verts)-N,len(verts)))),tuple(range(N))])
    head=mesh('Head | smooth, single front plane',verts,faces,body,par,(0,-.019,.104),smooth=True)
    head.data.materials.append(plane)
    head.data.polygons[-1].material_index=1
    head.data.polygons[-1].use_smooth=False
    return head

def equipment(parent):
    # The independent box and return hoses are a deep foreground occluder as
    # well as a back landmark in the second half of the shot.
    pack=add('Life support unit',None,parent,(0,.085,.322))
    box('Isolation pad',pack,(0,-.002,.004),(.232,.07,.365),graphite,.019)
    box('Reservoir',pack,(0,.060,-.026),(.258,.121,.382),ice,.022)
    box('Distributor',pack,(0,.06,.133),(.282,.142,.14),salt,.025)
    box('Return manifold',pack,(0,.128,.142),(.168,.041,.065),zinc,.012)
    box('Bridge',pack,(0,.151,.141),(.119,.009,.032),ice,.004)
    box('Relay',pack,(0,.125,.077),(.112,.029,.053),slate,.012)
    for k in [-1,1]:
        box('Housing return',pack,(k*.104,.123,.106),(.059,.03,.179),salt,.013,ry(k*35))
        rod('Pipe seat',pack,(k*.086,.134,.143),(k*.086,.160,.143),.021,graphite,b=.003)
        rod('Stopper',pack,(k*.086,.158,.143),(k*.086,.164,.143),.011,ice,b=.001)
        box('Back clasp',pack,(k*.109,.112,-.157),(.044,.041,.074),salt,.006)
        box('Drop latch',pack,(k*.109,.134,-.153),(.033,.007,.017),signal,.002)
        for j in range(4):
            box('Vent',pack,(k*.029,.123,-.013-j*.017),(.023,.004,.006),slate,.001)
    for z in [0,-.048,-.096]:
        box('Reservoir split',pack,(0,.06,z),(.268,.125,.005),zinc,.002)
    box('Base plate',pack,(0,.076,-.192),(.261,.112,.053),salt,.008)
    box('Rail',pack,(0,.122,-.158),(.034,.024,.132),slate,.003)
    for k in [-1,1]:
        x=k*.013
        tube('Return hose',parent,[(x,.164,.471),(x,.158,.531),(x,.119,.602),(x,.077,.666),(x,.024,.694)],.010,graphite)
        rod('Ferrule',parent,(x,.164,.481),(x,.160,.519),.013,zinc)
        rod('Upper ferrule',parent,(x,.094,.644),(x,.071,.669),.011,zinc)

class Figure:
    def __init__(self,name,m,cap,scale):
        self.s=scale
        self.root=add(name+' | root')
        self.root.scale=(scale,)*3
        self.hip=add(name+' | pelvic pivot',None,self.root)
        self.sp=add(name+' | spine',None,self.root)
        self.neck=add(name+' | atlas',None,self.sp,(0,-.022,.604))
        profile('Pelvis',self.hip,(0,0,0),[(-.107,.057,.069),(-.085,.13,.1),
                (-.043,.159,.113,.012),(.024,.162,.12,.011),(.091,.147,.107),
                (.129,.126,.092),(.131,.092,.069)],m)
        profile('Torso',self.sp,(0,0,0),[(.052,.103,.082),(.064,.132,.097),(.102,.145,.108),
            (.154,.132,.101),(.19,.129,.102),(.26,.144,.116,-.004),(.32,.164,.13,-.007),
            (.394,.177,.136,-.009),(.45,.184,.125,-.002),(.497,.198,.098),
            (.525,.185,.089),(.542,.144,.079),(.568,.095,.064),
            (.587,.066,.045),(.59,.052,.04)],m,40,sub=2)
        profile('Neck',self.sp,(0,0,0),[(.52,.083,.062),(.56,.074,.065,-.004),
            (.59,.063,.062,-.012),(.633,.062,.067,-.02),(.69,.065,.064,-.023)],m)
        cranium(self.neck,m,cap)
        equipment(self.sp)
        self.arm={};self.leg={}
        for s in (-1,1):
            k='Right ' if s<0 else 'Left '
            up=add(k+'shoulder',None,self.sp,(s*.187,0,.486))
            elbow=add(k+'elbow',None,up,(0,0,-.289))
            wrist=add(k+'wrist',None,elbow,(0,0,-.256))
            self.arm[s]=up,elbow,wrist
            profile(k+'upper arm',up,(0,0,0),[(-.316,.029,.028),(-.288,.052,.054),
                (-.245,.057,.060),(-.192,.061,.068),(-.137,.065,.071),(-.095,.067,.068),
                (-.049,.077,.079),(-.004,.079,.081),(.03,.068,.071),(.056,.047,.051),
                (.065,.014,.018)],m)
            egg(k+'elbow joint',elbow,(0,0,0),(.053,.056,.052),m)
            profile(k+'forearm',elbow,(0,0,0),[(-.271,.03,.033),(-.242,.035,.04),
                (-.178,.041,.047),(-.117,.055,.061),(-.069,.059,.064),
                (-.025,.056,.058),(.001,.049,.051),(.022,.035,.033)],m)
            profile(k+'hand',wrist,(0,0,0),[(-.18,.004,.008,-.009),(-.17,.018,.03,-.008),
                (-.135,.021,.042),(-.097,.028,.049),(-.057,.03,.05),(-.02,.028,.042),
                (.014,.026,.034),(.021,.022,.026)],m,n=24)
            egg(k+'thumb',wrist,(-s*.009,-.046,-.068),(.019,.021,.049),m,rx(-20))
            thigh=add(k+'hip',None,self.hip,(s*.09,0,0))
            knee=add(k+'knee',None,thigh,(0,0,-.411))
            ankle=add(k+'ankle',None,knee,(0,0,-.405))
            self.leg[s]=thigh,knee,ankle
            profile(k+'thigh',thigh,(0,0,0),[(-.449,.034,.039),(-.411,.062,.07),(-.35,.068,.073),
                (-.24,.081,.087),(-.154,.089,.102),(-.074,.09,.108),(.001,.078,.091),(.049,.047,.054)],m)
            egg(k+'knee joint',knee,(0,-.007,0),(.063,.068,.067),m)
            profile(k+'shin',knee,(0,0,0),[(-.433,.021,.028),(-.4,.038,.046),(-.304,.041,.045),
                (-.224,.055,.067,.011),(-.15,.069,.08,.021),(-.094,.067,.078,.018),
                (-.043,.059,.067,.006),(-.002,.056,.057),(.02,.037,.036)],m)
            profile(k+'foot',ankle,(0,0,0),[(-.079,.044,.104,-.063),(-.075,.053,.126,-.064),
                (-.044,.055,.128,-.064),(-.024,.053,.111,-.054),(-.007,.049,.065,-.017),
                (.032,.039,.049),(.041,.027,.031)],m)
    def orient(self,f,view,torso,lean,tilt,head,nod,roll,waist):
        # Direction angles are clockwise from a person facing the viewer.
        chest=rz(-view)@ry(tilt)@rz(-torso)@rx(lean)
        skull=rz(-view)@ry(roll)@rz(-head)@rx(nod)
        waistrot=rz(-view-waist)
        pose(self.sp,f,q=chest)
        pose(self.hip,f,q=waistrot)
        pose(self.neck,f,q=chest.inverted()@skull)
        return self.s*(chest@self.neck.location+skull@V((0,-.019,.104)))
    def arms(self,f,l,r):
        for side,(forward,out,bend,flex) in [(1,l),(-1,r)]:
            a,b,c=self.arm[side]
            pose(a,f,q=rx(-forward)@ry(-side*out)@rz(-side*4))
            pose(b,f,q=rx(-bend))
            pose(c,f,q=rz(side*flex)@rx(6))
    def legs(self,f,feet):
        # Two-link IK with knee pole in the travel direction and ankle roll.
        orient=self.hip.rotation_quaternion
        for s,(goal,footrot) in feet.items():
            a,b,c=self.leg[s]
            delta=orient.inverted()@((goal-self.root.location)/self.s)-a.location
            L=min(.81599,max(.065,delta.length))
            pole=V((s*.09,-1,0))
            along=delta.normalized()
            perp=(pole-along*pole.dot(along)).normalized()
            z=(L*L+.411**2-.405**2)/(2*L)
            d1=along*z+perp*sqrt(max(0,.411**2-z*z))
            d2=along*L-d1
            axis=along.cross(perp).normalized()
            def pointing(d):
                up=-d.normalized()
                return basis(-axis,up.cross(-axis),up)
            q1,q2=pointing(d1),pointing(d2)
            pose(a,f,q=q1)
            pose(b,f,q=q1.inverted()@q2)
            pose(c,f,q=q2.inverted()@orient.inverted()@footrot)
col=collection('B  |  Brand')
B=Figure('Brand',brand,brandface,1)
col=collection('C  |  Doyle')
D=Figure('Doyle',doyle,doyleface,1.064)


# Heading and articulation score. Azimuths are relative to the sight line.
# time, thorax, forward bend, lateral bend, gaze, inclination, head tilt, pelvis
BRAND=[
 (14,55,4,-1,53,15,-2,54),(31,54,4,-1,52,15,-2,53),(52,53,3,-1,50,12,-2,51),
 (69,52,3,-1,48,10,-2,51),(72,50,3,-1,38,8,-2,50),(78,43,4,-2,12,4,-4,49),
 (85,35,4,-2,-4,2,-5,46),(94,34,4,-2,-3,2,-4,45),(99,36,4,-1,12,3,-3,47),
 (102,44,3,-1,32,4,-3,50),(104,56,3,-2,67,4,-5,57),(106,68,3,-2,93,3,-8,64),
 (109,81,3,-4,113,2,-10,74),(114,98,3,-6,132,4,-12,92),(119,123,3,-5,158,5,-10,114),
 (122,136,4,-2,172,4,-7,129),(126,151,5,1,194,2,-2,150),(132,174,6,5,234,0,0,173),
 (137,211,8,4,285,3,3,193),(140,214,9,4,284,3,4,198),(143,214,10,3,261,4,7,202),
 (147,209,9,3,222,6,10,206),(155,215,8,4,211,8,12,207),
 (161,210,6,3,213,9,12,210),(167,208,6,4,219,10,11,217),
 (172,216,8,5,223,12,10,218),(179,230,8,5,230,13,11,215),
 (185,226,8,6,228,14,10,209),(190,217,11,8,219,11,8,206),
 (195,202,13,6,209,7,7,213),(199,196,10,1,204,5,5,219),
 (204,208,7,1,212,8,7,225),(210,223,10,5,221,10,9,223),
 (215,227,11,7,224,10,10,218),(220,218,11,9,219,12,11,208),
 (224,208,12,9,211,13,11,202),(228,198,14,7,199,15,10,209),
 (232,192,15,4,195,17,7,216),(235,198,13,2,200,17,7,224),
 (240,211,13,3,213,19,9,226)]
DOYLE=[
 (14,49,8,-3,31,14,-3,46),(23,49,8,-3,32,14,-3,46),
 (35,40,9,-5,28,16,-7,43),(40,40,9,-5,28,16,-7,43),
 (48,42,9,-4,32,17,-4,40),(60,49,8,-3,33,15,-3,44),
 (69,49,8,-3,34,14,-3,44),(97,49,8,-3,34,14,-3,44),
 (113,48,7,-3,33,14,-3,44),(123,45,7,-3,34,14,-3,45),
 (132,49,8,-4,38,15,-4,50),(143,58,9,-6,47,15,-6,58),
 (154,65,10,-7,55,15,-7,65),(170,70,11,-8,58,17,-8,72)]
# Shoulder flexion and abduction, elbow flexion, wrist rotation; L then R.
ARMS=[
 (14,3,4,14,7, 4,9,16,2),(67,3,5,15,7, 4,9,16,2),
 (83,3,4,14,5, 4,8,11,4),(98,3,5,14,5, 3,9,14,4),
 (108,0,6,20,4, 10,10,21,8),(117,7,8,19,3, 1,12,20,11),
 (124,12,14,17,4, -17,10,21,16),(134,-4,19,18,10, -12,14,18,8),
 (144,-14,13,20,11, 4,12,25,8),(154,-8,9,22,6, 6,11,21,8),
 (164,-9,14,16,6, 18,18,18,9),(170,0,14,17,6, 14,17,13,10),
 (178,25,14,28,6, 9,13,13,12),(185,26,14,24,8, 10,14,15,10),
 (191,-4,23,19,10, 7,20,23,7),(196,-18,34,12,12, 18,32,33,14),
 (201,-15,18,13,10, 13,25,21,14),(206,-3,10,14,6, 11,18,19,11),
 (212,17,12,17,7, -3,12,17,8),(217,14,17,18,9, 3,14,19,8),
 (222,-7,28,17,8, 7,24,22,6),(226,-16,32,12,7, 12,35,35,12),
 (229,-20,26,14,7, 23,34,71,14),(231,-16,20,13,7, 19,29,71,12),(233,-6,10,13,10, 3,21,40,10),
 (235,7,8,20,10, -10,21,31,8),(240,24,9,33,12, -16,25,27,8)]
# Effective projected size (pixels per metre) and residual background flow.
PROJECTION=[(14,850,1350,0),(21,852,1330,35),(31,856,1220,120),(38,861,1190,161),
 (49,871,1320,220),(62,873,1450,310),(75,866,1435,381),(88,874,1440,360),
 (97,877,1435,380),(110,871,1430,445),(118,871,1442,494),
 (126,873,1490,521),(132,876,1550,592),(136,909,1655,670),
 (142,932,1790,757),(148,942,1920,781),(155,946,2050,705),
 (162,938,2230,588),(169,937,2260,467),(174,944,2260,466),
 (183,974,2260,556),(195,950,2260,664),(204,966,2260,782),
 (214,1012,2260,925),(221,1032,2260,998),(227,982,2260,1090),
 (232,923,2260,1160),(240,858,2260,1249)]
# Pelvic travel and water depth, including the dips between high steps.
ROUTE=[(14,0,0,.288),(70,0,0,.29),(98,.006,.004,.291),(111,.028,.024,.286),
 (123,.094,.061,.279),(134,.192,.135,.282),(144,.314,.25,.265),
 (155,.475,.409,.207),(162,.604,.52,.276),(168,.715,.612,.319),
 (173,.793,.708,.302),(180,.915,.831,.234),(188,1.074,.989,.258),
 (195,1.249,1.123,.201),(203,1.413,1.286,.321),(206,1.469,1.336,.31),
 (212,1.625,1.462,.226),(220,1.85,1.604,.297),(227,2.004,1.76,.219),
 (233,2.137,1.915,.318),(240,2.262,2.104,.279)]
def route(f):return V(at(f,ROUTE))

# The two planted contacts alternate under the water. The last right thigh
# clears the surface. Global foot placements stay fixed during stance.
def footing(side,t):
    contacts=([14,104,129,154,184,216,246] if side<0 else [14,115,141,169,200,231,263])
    def contact(f):
        p=route(f)
        angle=at(f,BRAND)[6]+at(f,PROJECTION)[2]*.020
        p+=rz(-angle)@V((side*.111,-.021,0))
        if f>240:p+=V((.02,.024,0))*(f-240)
        return V((p.x,p.y,-.478)),angle
    ix=max(0,bisect_right(contacts,t)-1)
    prev,nex=contacts[ix],contacts[ix+1]
    p1,a1=contact(prev);p2,a2=contact(nex)
    lift=nex-(17 if nex>150 else 12)
    x=min(1,max(0,(t-lift)/(nex-lift)))
    u=x*x*(3-2*x)
    weight=sin(pi*x)**1.4
    height=.085 if nex<145 else (.369 if nex==246 else .226)
    position=p1.lerp(p2,u)+V((0,0,height*weight))
    return position,rz(-a1+(a1-a2)*u+side*6)@rx(weight*26)
col=collection('B  |  Moving camera')
F2=2480
camB=camera('02 | Waterline · 69.75 mm',F2)
sc.timeline_markers.new('02  |  Brand and Doyle',frame=14).camera=camB
for f in range(14,241):
    horizon,roll,bx,by,dx,dy=at(f,GATE)
    bs,ds,flow=at(f,PROJECTION)
    yaw=degrees(flow/F2)
    depression=degrees(atan((360-horizon)*cos(radians(roll))/F2))
    camera_q=rz(-yaw)@rx(90-depression)@rz(roll)
    def ray(x,y,sz):
        return camera_q@(V((x-640,360-y,-F2))/sz)
    # Match the long take by solving the camera from the rear performer,
    # retaining the true two-depth crossing with the near performer.
    bhead=B.orient(f,yaw+degrees(atan((bx-640)/F2)),*at(f,BRAND))
    bp=route(f)
    pose(B.root,f,bp)
    eye=bp+bhead-ray(bx,by,bs)
    pose(camB,f,eye,camera_q)
    swing=at(f,ARMS)
    B.arms(f,swing[:4],swing[4:])
    B.legs(f,{s:footing(s,f) for s in (-1,1)})
    if f<=172:
        dhead=D.orient(f,yaw+degrees(atan((dx-640)/F2)),*at(f,DOYLE))
        shift,fall=at(f,[(14,0,0),(130,0,0),(141,0,16),(148,19,44),(155,63,66),(164,116,96),(172,153,133)])
        dp=eye+ray(dx-shift,dy+10+fall,ds)-dhead
        pose(D.root,f,dp)
        arm=at(f,[(14,-8,5,18,8),(34,-13,10,16,9),(46,-9,10,14,9),
                  (64,-5,6,15,8),(120,-5,6,15,8),(144,-17,8,18,12),(170,1,10,21,6)])
        D.arms(f,arm,(4,6,18,5))
        feet={}
        for s in [-1,1]:
            pos=dp+D.hip.rotation_quaternion@V((s*.134,-s*.034,0))
            pos.z=-.475
            feet[s]=(pos,D.hip.rotation_quaternion@rz(s*6))
        D.legs(f,feet)


# Freeze non-deforming surface modifiers in object space; transform pivots
# and the wave shape keys stay live. This also avoids GPU subdivision at replay.
def freeze_profiles():
    graph=bpy.context.evaluated_depsgraph_get()
    baked=[]
    for ob in sc.objects:
        if ob.type=='MESH' and ob.modifiers:
            baked.append((ob,bpy.data.meshes.new_from_object(ob.evaluated_get(graph),depsgraph=graph)))
    for obj,new_data in baked:
        old=obj.data
        obj.modifiers.clear()
        obj.data=new_data
        if old.users==0:bpy.data.meshes.remove(old)
freeze_profiles()


# Keyed water interaction. Each set of droplets is one mesh: ballistic arcs
# follow the lead knee and the preceding kick, fading back into the surface.
col=collection('Water displacement')
def spray(name,seed,origin,forward,first,last,rise,speed,radius,count,mat,spread=1):
    rng=random.Random(seed)
    params=[]
    vs=[];fs=[]
    forward=V(forward).normalized()
    side=V((forward.y,-forward.x,0))
    # A small rounded spindle for each drop. The local long axis follows velocity.
    for j in range(count):
        k=len(vs)
        vs.extend([(0,0,0)]*14)
        for a in range(6):
            b=(a+1)%6
            fs.extend([(k,k+1+b,k+1+a),(k+1+a,k+1+b,k+7+b,k+7+a),(k+7+a,k+7+b,k+13)])
        angle=rng.uniform(-spread,spread)
        vel=forward*cos(angle)+side*sin(angle)
        v=vel*speed*rng.uniform(.43,1.37)+V((0,0,rise*rng.uniform(.62,1.12)))
        p=V(origin)+side*rng.uniform(-.094,.094)+forward*rng.uniform(-.051,.052)
        params.append((p,v,rng.uniform(first,last),radius*rng.uniform(.25,1.12)))
    cloud=mesh(name,vs,fs,mat,smooth=True)
    cloud.shape_key_add(name='Initial')
    for f in range(first-1,min(241,last+int(2*rise/9.81*24)+4)):
        shape=cloud.shape_key_add(name='Beat %03d'%f)
        coords=[]
        for p,v,birth,r in params:
            t=((max(2,f) if first<0 else f)-birth)/24
            point=p+v*t-V((0,0,4.905*t*t))
            if t<=0 or point.z<-.016:
                coords.extend([tuple(p)]*14)
                continue
            direction=v-V((0,0,t*9.81))
            z=direction.normalized()
            x=z.cross(forward).normalized()
            y=z.cross(x)
            h=r*(1+.99*direction.length)
            coords.append(point-z*h)
            for ax in [-.4,.4]:
                for a in range(6):
                    coords.append(point+ax*h*z+r*(x*cos(a*pi/3)+y*sin(a*pi/3)))
            coords.append(point+z*h)
        shape.data.foreach_set('co',np.asarray(coords,dtype='f').ravel())
        for frame,val in [(f-1,0),(f,1),(f+1,0)]:
            shape.value=val
            key(shape,'value',frame)
spray('Bow froth',87,(-51.176,2.604,.015),(.88,-.3,0),-2,13,1.02,.53,.004,211,ice,1.18)
spray('Fine wake · outside',901,(2.17,1.71,.006),(1,.14,0),223,226,2.99,1.31,.0031,165,ice,.64)
spray('Fine wake · inside',763,(1.85,1.54,.015),(-1,.2,0),223,226,2.98,.71,.0032,106,ice,1.12)
spray('Lead knee · cap',973,(2.58,2.03,.015),(.97,-.28,0),235,240,1.81,1.42,.0068,389,foam,.87)
spray('Lead knee · scatter',278,(2.56,2.03,.024),(1,-.45,0),234,240,1.95,1.65,.004,256,ice,1.24)
spray('Near wake',78,(2.20,1.98,.034),(-.4,-.4,0),233,240,2.16,.87,.0046,165,ice,1.45)

# Rolling local wave crests at the contact surfaces.
def wash(name,center,rad,span,width,magnitude,phase,mat,keys):
    vs=[];fs=[]
    count=108
    for j in range(count):
        t=j/(count-1)
        a=radians(span[0]+(span[1]-span[0])*t)
        height=magnitude*sin(t*pi)**.72*(1+.22*sin(6.3*a+phase)+.16*sin(21*a)+.12*sin(49*a+phase)+.09*cos(89*a))
        for r,h in [(-1.2,-.46),(-.77,.34),(-.31,.86),(.04,1),(.26,.84),(.65,.25),(1.4,-.5)]:
            d=rad+width*r+.013*sin(a*13+phase)+.018*cos(22*a+phase+r)+.007*sin(63*a)
            vs.append((d*cos(a),d*sin(a),height*h-.016))
            if j and len(vs)%7!=1:
                k=len(vs)-1
                fs.append((k-8,k-7,k,k-1))
    ob=mesh(name,vs,fs,mat,p=center,smooth=True)
    for f,sz,x in keys:
        ob.scale=(sz,sz,x)
        key(ob,'scale',f)
wash('Broken water at rim',(-51.71,2.75,.0),.618,(-82,28),.139,.048,.42,sea,
    [(1,.96,.8),(2,.96,.8),(6,1,1.05),(11,1.06,.64),(13,1.09,.39)])
wash('Runoff ripple',(-52.61,2.81,.0),.295,(180,354),.049,.046,1,sea,
    [(1,.71,.4),(2,.71,.4),(6,.85,.96),(13,1.07,.55)])
wash('Displaced water at the knee',(2.53,2.068,-.007),.215,(-178,26),.115,.153,1.46,ice,
    [(234,.3,.01),(236,.57,.34),(238,.83,.74),(240,1.06,1.04)])
wash('Curl',(2.53,2.068,-.003),.219,(-97,19),.065,.151,1.46,foam,
    [(234,.3,.01),(236,.57,.34),(238,.84,.75),(240,1.12,1.06)])

sc.render.image_settings.media_type='VIDEO'
sc.render.ffmpeg.format='MPEG4'
sc.render.ffmpeg.codec='H264'
sc.render.ffmpeg.constant_rate_factor='MEDIUM'
sc.render.ffmpeg.audio_codec='NONE'
sc.render.filepath=str(OUT/'L2.mp4')
sc.render.use_file_extension=True
sc.frame_set(1)
assert sc.camera==camA
sc.frame_set(14)
assert sc.camera==camB
sc.frame_set(1)
assert sc.render.engine=='BLENDER_WORKBENCH'
(OUT/'caption_v3.json').write_text(json.dumps(TIER_CAPTION_V3,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
