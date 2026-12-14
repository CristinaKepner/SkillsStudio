"""FLOVA_06  |  24 frames/s  |  10 seconds
All surfaces, people, movement and optics are built below. Coordinates in metres.
A  001..129   high wide view of the broken bend, measured rotation about a
              fixed viewpoint, ~17 mm on a 36 mm gate, height 4.4 m.
B  130..240   low frontal view, accelerate past the shoulder to the rear,
              track the climbing group; longer lens, changing height and roll.
The head track controls the camera distance/offset, never the mesh dimensions.
"""
from pathlib import Path
import bpy
from math import sin,cos,tan,atan,asin,pi,sqrt,radians as rad,ceil,floor
from mathutils import Vector as V, Matrix as M, Quaternion as Q, Euler
import random

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实的灾区救援场景，画面上下留有黑边。山谷间的公路断裂，灰褐色的山土和成片的混凝土残骸挤在路旁。一队身穿深绿迷彩服的军人穿行其间，天光透过灰黄的尘雾，远山和楼房的轮廓模糊，近处碎石棱角分明。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 5.38,
                           'description': '暗灰色公路从左下方弯向右侧山谷，浅黄色断续标线旁有几道锯齿形的深裂口，路边整块路面翘起，断面下压着大小不一的碎石。左下方靠近断口的是几名成年男队员，穿灰绿迷彩长袖上衣、长裤和深色靴子，肩背处有厚实的深色包带。沿山坡一侧的队伍间隔不一，右边远处的人影密集，衣帽颜色融在灰黄的尘雾里。山脚堆着斜搭的水泥梁和碎墙板，左侧弯道外有浅色楼房，窗洞发黑。下方黑边中央的白字为<text>越快一秒</text>、<text>就多一分生的希望</text>、<text>不惧危险</text>、<text>不分昼夜</text>、<text>绝不放弃任何一条生命</text>。'},
                          {'shot_index': 2,
                           'start_time': 5.38,
                           'end_time': 10.0,
                           'description': '几名军人在落石间穿过狭窄的废墟通道。右前方最靠近画面边缘的男子穿灰绿迷彩裤和黑色高帮靴，腰间缀着深色方包。中央偏左的青年男子肤色黝黑，面颊、耳侧和颈部沾满黑灰，嘴微张，神情紧绷，短黑发上是带圆形徽记的迷彩帽。厚布上衣有深绿、褐色和浅灰色的细碎斑纹，胸腹前横着黑色长条装备，褐色织带斜过胸前。左后方碎石旁的两名男子也戴迷彩帽，较近一人身侧有黑色细杆。通道前方几名背对画面的队员肩背上有深色带子和腰包。斜倒的楼板边缘露出弯曲的钢筋，右边是厚重的断墙，灰黄色天幕下散着深色碎块。开头下方黑边中有白字<text>绝不放弃任何一条生命</text>。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['山路两端的密集队列按可见疏密和行进方向概括，远处个体的精确人数、步点及携带物分布难以逐一核实。',
                                 '尘雾的明暗变化和细碎扬尘未单独模拟，主要落石和坍塌碎块的位置及轨迹为近似。'],
           'subjects': [{'anchor': '山路左下方、最靠近裂口的队员', 'appearance': '成年男性，灰绿迷彩布制服、长裤、深色靴子，肩背处有深色背带。'},
                        {'anchor': '公路中段靠斜梁和山坡一侧的队员', 'appearance': '多名穿绿色迷彩服的成年男子，帽檐低，背部的包和身侧装备颜色较深。'},
                        {'anchor': '右侧山谷深处和左侧楼房前弯道上的队伍', 'appearance': '排列紧密的深灰绿色人影，服装色调一致，面部与发型在远处难以分辨。'},
                        {'anchor': '碎石通道右前方、上身部分超出画面的男子', 'appearance': '成年男性，深色手套，腰部有成排布包，绿褐斑纹长裤和深色高帮靴。'},
                        {'anchor': '碎石通道中央偏左、胸前有黑色长条装备的男子',
                         'appearance': '青年男性，短黑发，脸侧和脖子上有黑灰，表情紧张，迷彩帽前有圆形徽记，灰绿褐色迷彩服配褐色斜带。'},
                        {'anchor': '通道左后方紧挨前景石堆的男子', 'appearance': '成年男性，戴灰绿迷彩帽，深色迷彩长袖上衣，腰带较宽，身侧有黑色细杆。'},
                        {'anchor': '左后方石堆旁男子右侧更远的一人', 'appearance': '成年男性，浅灰绿帽顶，暗色迷彩上衣和长裤，面部在阴影里。'},
                        {'anchor': '通道前方靠右、背影较大的队员', 'appearance': '成年男性，迷彩帽和灰绿迷彩衣裤，深色肩带，腰后有成组的小包。'},
                        {'anchor': '通道纵深处位于较大背影前方的两名队员', 'appearance': '两名成年男子，深色帽子、迷彩制服和背带，远处轮廓较淡。'}]}}

HERE=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='BLENDER_WORKBENCH'
scene.render.resolution_x=1280
scene.render.resolution_y=720
scene.render.resolution_percentage=100
scene.render.fps=24
scene.frame_start=1
scene.frame_end=240
scene.render.image_settings.media_type='VIDEO'
scene.render.ffmpeg.format='MPEG4'
scene.render.ffmpeg.codec='H264'
scene.render.ffmpeg.constant_rate_factor='MEDIUM'
scene.render.ffmpeg.audio_codec='NONE'
scene.render.filepath=str(HERE/'L2.mp4')
scene.render.threads_mode='FIXED'
scene.render.threads=3
scene.display.render_aa='FXAA'
shade=scene.display.shading
shade.light='STUDIO'
shade.studio_light='paint.sl'
shade.color_type='MATERIAL'
shade.show_specular_highlight=False
shade.studiolight_intensity=1.16
shade.show_object_outline=False
shade.show_cavity=True
shade.cavity_type='BOTH'
shade.cavity_ridge_factor=.28
shade.cavity_valley_factor=.97
scene.display.matcap_ssao_distance=.32
scene.display.matcap_ssao_attenuation=1.37
scene.display.matcap_ssao_samples=22
shade.curvature_ridge_factor=.29
shade.curvature_valley_factor=.55
shade.show_shadows=False
scene.world=bpy.data.worlds.new('Diffuse sky')
scene.world.color=(.83,.845,.85)
scene.view_settings.view_transform='Standard'
bpy.context.preferences.filepaths.save_version=0
random.seed(6031)
rr=random.uniform
pick=random.choice
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
O=V((0,0,0))
def v(x,y,z):return V((x,y,z))
def rot(x=0,y=0,z=0):return Euler((rad(x),rad(y),rad(z))).to_quaternion()
def unit(p):return p.normalized()
def sat(t):return max(0,min(1,t))
def ease(t):
    t=sat(t)
    return t*t*(3-2*t)
def blend(a,b,t):return a+(b-a)*t
def curve(t,table):
    """Local nonuniform cubic interpolation of authored motion samples."""
    if t<=table[0][0]:return table[0][1:]
    if t>=table[-1][0]:return table[-1][1:]
    for i in range(1,len(table)):
        if t<=table[i][0]:
            a,b,c,d=(table[k] for k in [max(0,i-2),i-1,i,min(i+1,len(table)-1)])
            h=c[0]-b[0]
            u=(t-b[0])/h
            l=h*u*(1-u)**2/(c[0]-a[0])
            r=h*(u-1)*u*u/(d[0]-b[0])
            return [blend(B,C,ease(u))+(C-A)*l+(D-B)*r for A,B,C,D in zip(a[1:],b[1:],c[1:],d[1:])]
def cadence(f):
    if f<=2:return 1.
    if f==129:return 129.
    return f+(.5 if f%4==3 else -.5 if f%4==0 else 0)
def group(label):
    global col
    col=bpy.data.collections.new(label)
    scene.collection.children.link(col)
def obj(name,me=None,parent=None):
    o=bpy.data.objects.new(name,me)
    col.objects.link(o)
    o.parent=parent
    o.rotation_mode='QUATERNION'
    return o
def key(o,k,p=None,q=None,s=None):
    if p is not None:
        o.location=p
        o.keyframe_insert(data_path='location',frame=k)
    if q is not None:
        if o.rotation_quaternion.dot(q)<0:q=-q
        o.rotation_quaternion=q
        o.keyframe_insert(data_path='rotation_quaternion',frame=k)
    if s is not None:
        o.scale=s
        o.keyframe_insert(data_path='scale',frame=k)
def mat(name,rgb):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1)
    m.roughness=1
    return m
def clay(name,a,c=0):
    return mat(name,(a*1.02+c,a,a*.99-c))
black=mat('Gate',(0,0,0))
asphalt=clay('Chalk pavement',.53,.025)
stripe=clay('Faded median',.81,.1)
rock=[clay('Concrete %d'%i,a,c) for i,(a,c) in enumerate([
 (.31,.01),(.38,.015),(.48,.014),(.56,.01),(.4,-.01),(.33,-.014),(.61,.026),(.45,.04)])]
earth=clay('Slide',.38,.018)
iron=clay('Dark wire',.105,-.009)
bed=clay('Under the fracture',.125)
wall=clay('Plaster',.67,.032)
recess=clay('Recess',.205,-.012)
high=clay('Far ridge',.63,-.024)
higher=clay('Distant ridge',.74,-.018)
conifer=mat('Distant foliage',(.31,.4,.38))
grip=mat('Carried object',(.105,.14,.162))
inset=mat('Edge',(.18,.226,.235))
pal=[mat('Rescue • '+n,[a*.62 for a in c]) for n,c in [
 ('Juniper',(.135,.36,.325)),('Ochre',(.51,.29,.164)),('Slate',(.18,.305,.45)),
 ('Sage',(.295,.395,.252)),('Umber',(.38,.235,.19)),('Dusk',(.255,.23,.355)),
 ('Pine',(.14,.25,.235)),('Steel',(.195,.263,.34))]]
cue=[mat('Direction '+str(i),[a*.52 for a in m.diffuse_color[:3]]) for i,m in enumerate(pal)]
def mesh(name,verts,faces,mats,idx=None,smooth=False):
    m=bpy.data.meshes.new(name)
    m.from_pydata(verts,[],faces)
    for a in mats:m.materials.append(a)
    if idx is not None:m.polygons.foreach_set('material_index',idx)
    if smooth:m.polygons.foreach_set('use_smooth',[True]*len(faces))
    m.update()
    return m
class Aggregate:
    """Group the many chips, structural members and outcrops by locality."""
    def __init__(self):
        self.vertices=[];self.faces=[];self.idx=[];self.ms=[]
    def add(self,pts,fs,m):
        if m not in self.ms:self.ms.append(m)
        b=len(self.vertices)
        self.vertices.extend(pts)
        self.faces.extend([tuple(b+i for i in f) for f in fs])
        self.idx.extend([self.ms.index(m)]*len(fs))
    def panel(self,pts,m):
        self.add(pts,[tuple(range(len(pts)))],m)
    def prism(self,pts,delta,m,side=None):
        n=len(pts)
        self.panel(pts,m)
        self.add(list(pts)+[V(p)+V(delta) for p in pts],
                 [tuple(reversed(range(n,2*n)))]+[(i,i+n,n+(i+1)%n,(i+1)%n) for i in range(n)],side or m)
    def box(self,p,d,m,q=None,chip=0):
        p=V(p);q=q or Q()
        a,b,c=(k*.5 for k in d)
        if chip:
            r=min(a,b)*chip
            uv=[(-a+r,-b),(a-rr(.5,1.5)*r,-b),(a,-b+r),(a,b-r),(a-r,b),(-a+r,b),(-a,b-r),(-a,-b+r)]
        else:uv=[(-a,-b),(a,-b),(a,b),(-a,b)]
        self.prism([p+q@v(i,j,c) for i,j in uv],q@(-2*c*Z),m)
    def bar(self,a,b,w,h,m,chip=.18,twist=0):
        a,b=V(a),V(b)
        self.box((a+b)*.5,((b-a).length,w,h),m,(b-a).to_track_quat('X','Z')@rot(twist),chip)
    def stone(self,p,d,m=None,q=None,n=6):
        p=V(p);q=q or Q()
        a,b,c=(k*.5 for k in d)
        off=rr(-.23,.23)
        base=[(2*pi*i/n+rr(-.21,.21),rr(.78,1.2)) for i in range(n)]
        pts=[p+q@v(a*cos(t+off*j)*r*s,b*sin(t+off*j)*r*s,c*(z+rr(-.22,.22)))
             for j,(s,z) in enumerate([(.84,-.9),(1,.38),(rr(.45,.85),1)]) for t,r in base]
        fs=[tuple(reversed(range(n))),tuple(range(n*2,n*3))]
        for i in range(2*n):
            r=i//n*n+(i+1)%n
            fs.extend([(i,r,r+n),(i,r+n,i+n)])
        self.add(pts,fs,m or pick(rock))
    def emit(self,name,parent=None):
        return obj(name,mesh(name,self.vertices,self.faces,self.ms,self.idx),parent)
group('00 • Cinematography')
gate=bpy.data.cameras.new('36 mm film')
camera=obj('Travel',gate)
gate.sensor_width=36
gate.clip_start=.025
gate.clip_end=175
scene.camera=camera
# Match the photographed 1280 x 556 aperture with physical, camera-local mattes.
sil=Aggregate()
for j in [-1,1]:
    sil.panel([v(x,y*j,-.05) for x,y in [(-.09,278),(.09,278),(.09,450),(-.09,450)]],black)
mattes=sil.emit('Top and bottom mask',camera)
def expose(f,pos,yaw,pitch,focal,roll=0):
    theta=rad(yaw)
    r=v(cos(theta),-sin(theta),0)
    front=v(sin(theta)*cos(pitch),cos(theta)*cos(pitch),sin(pitch))
    up=r.cross(front)
    q=M((r,up,-front)).transposed().to_quaternion()@rot(0,0,roll)
    key(camera,f,pos,q)
    gate.lens=focal*36/1280
    gate.keyframe_insert(data_path='lens',frame=f)
    key(mattes,f,s=(1,.05/focal,1))
scene.timeline_markers.new('01   The bend',frame=1)
scene.timeline_markers.new('02   Through the debris',frame=130)
for f in range(1,130):
    a=curve(cadence(f),[(1,28.99),(17,23.31),(33,16.28),(49,7.87),(65,0),
                         (81,-6.96),(97,-13.12),(113,-18.69),(129,-23.31)])[0]
    expose(f,v(0,0,4.4),a,-.0108,604)
group('01 • Faulted road, exposed edges')
# (longitudinal coordinate, centre of the running line, road elevation)
route=[(-74,26,-3.9),(-52,19,-2.65),(-34,16,-.91),(-24,15.35,-.41),
 (-15,14.24,-.03),(-10,13.15,0),(-6,13.25,0),(-3,13.9,.05),(0,14.65,.2),
 (2,15.32,.41),(4,16,.73),(7,16.55,1.18),(10,17.4,1.52),(16,19.6,2.03),
 (23,22.7,2.58),(31,26.1,2.77),(47,31.65,2.68),(72,44,2.35),(90,56,1.9)]
def rd(x,dy=0,dz=0):
    y,h=curve(x,route)
    return v(x,y+dy,h+dz)
ground=Aggregate()
# Snap the longitudinal coordinates of the road skin to both lips of each gap.
cracks=[
 [(-6,-4.94),(-5.1,-3.25),(-4,-2.32),(-3,-1.86),(-2,-2.14),(-1,-2.87),(0,-3.91),(1,-4.5),(2,-5.39),(3,-6)],
 [(-6,5.62),(-5,5.64),(-4,5.97),(-3,5.98),(-2,5.83),(-1,4.66),(0,3.85),(1,3.2),(2,3.41),(3,2.98)],
 [(-6,25),(-4,24.1),(-2,23.86),(0,23.1),(2,21.7),(3,21)]]
ds=[-5.6,-5.2,-4.8,-4.5,-4.1,-3.8,-3.65,-3.5,-3,-2.5,-2,-1.6,-1.42,-1.28,-1,-.65,-.3,0,.4,.83,1.22,1.63,1.96,2.41,2.8]
offsets=[rr(-.09,.09) for _ in ds]
def edge(j,i,sign):
    y=ds[i]
    if j==-1:return -71
    if j==3:return 81
    gap=(.165+.12*max(0,-y))*(1+.13*sin(i*2))
    return curve(y,cracks[j])[0]+offsets[i]+sign*gap
def strip(j,i,k,N):
    x=blend(edge(j-1,i,1),edge(j,i,-1),k/N)
    y=ds[i]+(rr(-.54,.51) if i==0 else 0)
    p=rd(x,y)
    if j==1:p.z-=.225*ease((1-y)/2)*ease(k/N*3)
    if j==2:p.z+=.065*ease(1-y)
    if j==0 and y<-3.8:p.z-=.1*(-3.8-y)
    return p
for j,N in enumerate([70,16,30,40]):
    band=[[strip(j,i,k,N) for i in range(len(ds))] for k in range(N+1)]
    for k in range(N):
        for i in range(len(ds)-1):
            color=asphalt
            if i==12 and k%6 in (0,1,2):color=stripe
            if i==6:color=rock[6]
            ground.panel([band[k][i],band[k+1][i],band[k+1][i+1],band[k][i+1]],color)
    for line in [band[0],band[-1],[r[0] for r in band]]:
        for a,b in zip(line,line[1:]):
            ground.panel([a,b,b-Z*.86,a-Z*.86],pick([rock[0],bed,bed,iron]))
            if max(abs(a.x),abs(b.x))<22:
                for _ in range(2):
                    k=rr(.09,.32)
                    ground.stone(a.lerp(b,rr(0,1))-Z*rr(.18,.89),(k,k*.82,k*.78))
for j in range(-70,80):
    ground.panel([rd(j,-10,-.93),rd(j+1,-10,-.93),rd(j+1,7,-.93),rd(j,7,-.93)],bed)
for x,y in [(-8.65,-1.14),(-13.2,-1.67),(-17,-.7),(10,1),(17,-3.3)]:
    for i in range(11):
        s=rr(.1,.5)
        ground.stone(rd(x+rr(-.54,.5),y+rr(-.22,.22),s*.16),(s,s*.75,s*.68))
for i in range(900):
    x=rr(-39,46);y=pick([rr(-5.2,-4.5),rr(1,2.7),rr(-4.9,2)])
    s=rr(.012,.11)
    ground.stone(rd(x,y), (s*1.6,s,s*.61),n=4)
ground.emit('Segmented pavement • three stepped rifts')
group('01 • Avalanche field')
a=Aggregate()
# Multi-scale earth surface. Two ridges overlap the road from behind.
def slope(x,y):
    return rd(x,y, max(0,y-1.45)*(.46+.16*cos(x*.122)-.052*sin(.33*x))+
       3.7*max(0,1-abs(x-.12*y)/13)*max(0,1-abs(y-7)/7)+.15*sin(2*x+y)+.22*sin(x-.72*y))
def terrain(batch,grid,fn,colors):
    prev=None
    for row in grid:
        line=[fn(*a) for a in row]
        if prev:
            for i in range(len(line)-1):
                c=pick(colors)
                a,b=prev[i:i+2];d,e=line[i:i+2]
                batch.add([a,b,e,d],[(0,1,2),(0,2,3)],c)
        prev=line
terrain(a,[[(x+rr(-.38,.38),y+rr(-.4,.4)) for x in range(-69,98)]
    for y in [1.7,2,2.45,3.15,4.2,5.44,6.2,7,8,9,10,11,12,14,16,18,20,21,23,25,27,29,32,35,38,41,44,47,50]],
    lambda x,d:slope(x,d)+Z*rr(-.61,.64),[earth,earth,earth,rock[1],rock[7]])
terrain(a,[[(x,y) for x in range(-149,152,3)] for y in range(38,93,3)],
        lambda x,y:v(x+rr(-1.4,1.4),y+rr(-1.48,1.48), -12+1.01*(y-38)+6*cos(x*.06)+rr(-1.15,1.15)),[high])
terrain(a,[[(x,y) for x in range(-160,161,3)] for y in range(70,122,4)],
        lambda x,y:v(x,y,-5+1.22*(y-70)+8*sin(.072*x)+rr(-1,1)),[higher])
for i in range(3000):
    x=rr(-54,67);dy=rr(1.9,19)
    s=rr(.12,1.41)*(1+.035*dy)
    p=slope(x,dy)
    if i%5==0:
        a.box(p,(s*rr(1.2,3.8),s*rr(.34,1.08),s*.41),pick(rock),rot(rr(-70,70),rr(-45,45),rr(-55,55)),.21)
    else:a.stone(p,(s*1.7,s*1.08,s*rr(.57,1.5)),q=rot(rr(-25,28),rr(-33,30),rr(0,90)),n=5)
for i in range(900):
    x=rr(-32,32);dy=rr(2,7)
    s=rr(.1,.75)
    a.stone(slope(x,dy)+Z*.37,(s*1.45,s,s*.72),q=rot(0,rr(-43,43),rr(-90,90)),n=4)
a.emit('Rockfall • scarps and exposed strata')
a=Aggregate()
# Distinctive fan of broken floor joists above the marching column.
for L,R,w,h in [
 ((-5.47,16.32,4.48),(.18,16.6,.98),.57,.29),
 ((-5.33,16.92,4.2),(-7.54,16.1,.4),2.25,.65),
 ((-7.72,16.23,.44),(-4.46,17.2,3.61),.38,.45),
 ((-4,17,3.24),(1,17.12,1.5),.61,.54),
 ((-6.55,16.41,1.01),(-2.16,17.45,4.92),.37,.41),
 ((-4.63,18.3,6.88),(-2,18.27,5.5),1.45,.78),
 ((-9.76,17.14,1.23),(-4.94,16.38,4.28),1,.29),
 ((1.01,17.64,2.86),(2.64,17.84,1.92),1.7,.6),
 ((2.45,18.41,1.51),(5.1,18.1,2.84),.59,.41),
 ((6.28,18.91,2.18),(5.02,18.9,3.8),1.12,.29),
 ((-13.1,16.8,.5),(-12.83,17.3,4.37),.57,.37)]:
    a.bar(L,R,w,h,pick([rock[3],rock[6],rock[2]]),.19,rr(-16,16))
for i in range(460):
    x=rr(-31,30)
    w=rr(.27,2.3)
    y=rr(-10.4,-6.15)
    p=rd(x,y,rr(-2.1,-.75))
    if i%3:a.stone(p,(w*1.7,w,w*.66),q=rot(rr(-26,26),rr(-27,27),rr(-60,60)))
    else:a.box(p,(w*2.3,w,w*.46),pick(rock),rot(rr(-32,32),rr(-61,57),rr(-60,60)),.24)
for i in range(100):
    x=rr(14,32)
    p=rd(x,rr(-12,-6.4),rr(-1.6,-.52));w=rr(.5,2.1)
    a.box(p,(w*2.3,w,w*.37),pick(rock),rot(rr(-37,37),rr(-35,35),rr(-42,42)),.35)
a.bar(rd(12,-4.2,.02),rd(14,-7,.18),.9,.44,rock[2])
for i in range(650):
    x=rr(-35,42)
    dy=rr(-10,-6.2)
    s=rr(.13,.89)
    a.stone(rd(x,dy,rr(-2,-.45)),(s*1.7,s,s*.94),q=rot(rr(-26,26),rr(-27,27),rr(-60,60)))
a.emit('Exposed beams and broken shoulder')
def ruin(A,o,stories,bays,angle=0,scale=1,lean=0):
    """An open building shell with slab edges, recessed bays, and torn parapets."""
    q=rot(0,lean,angle);o=V(o)
    def block(p,d,m,q2=Q(),j=0):
        A.box(o+q@(V(p)*scale),V(d)*scale,m,q@q2,j)
    W=bays*3.05
    for i in range(stories):
        h=i*2.85
        block((0,0,h),(W+.37,5.1,.28),rock[2],rot(0,rr(-.8,.8),0),.11)
        block((0,2.2,h+1.41),(W,.18,2.84),recess)
        for s in [-1,1]:
            block((s*W/2,0,h+1.47),(.27,4.66,2.91),wall)
            for t in [-1,1]:
                block((s*W/2,t*2.33,h+1.48),(.38,.4,2.94),rock[3])
        for j in range(bays):
            x=-W/2+1.525+3.05*j
            if j==0 and i>0:
                block((x-1.35,-2.3,h+1.4),(.25,.38,2.8),rock[3])
                if i<stories-1:block((x,-2.3,h+.4),(2.72,.22,.8),rock[2])
                continue
            for s in [-1,1]:
                block((x+s*1.11,-2.36,h+1.46),(.84,.25,2.74),wall)
            block((x,-2.36,h+.49),(1.43,.25,.98),wall)
            block((x,-2.36,h+2.6),(1.43,.25,.5),wall)
            block((x,-2.23,h+1.59),(.07,.09,1.54),rock[2])
            block((x,-2,h+1.59),(1.36,.06,1.45),recess)
    block((.12,-.1,stories*2.85),(W+.55,5.2,.34),rock[3],rot(0,-4,2),.26)
    for x in (-.36,.22):
        block((x*W,-1.07,stories*2.85+.58),(W*.64,2.57,.35),rock[1],rot(5,x*45,-5),.27)
a=Aggregate()
ruin(a,(-40,22,-1.1),3,3,30,.92,-5)
ruin(a,(-53,23,-3),4,3,23,.85,6)
ruin(a,(-34.9,22.9,-.55),3,2,24,.88,1)
# Small light vehicle visible between the two distant files.
car=rd(-25.8,1.24,.08)
a.box(car+Z*.68,(2.9,1.24,.86),wall,rot(0,2,-12),.28)
a.box(car+Z*1.28,(1.92,1.2,.52),recess,rot(0,2,-12),.45)
a.box(car+Z*1.58,(2,1.26,.13),wall,rot(0,2,-12),.38)
for s in [-1,1]:a.stone(car+v(s*.91,-.49,.24),(.71,.46,.62),iron)
a.emit('Ruins at the bend')
# Infilling the outside toe (below the asphalt, behind the loose blocks).
a=Aggregate()
terrain(a,[[(x,y) for x in range(-60,99,2)] for y in [-45,-34,-22,-17,-12,-8,-6,-4]],
        lambda x,y:rd(x,y,-1.62+rr(-.54,.42)),[rock[0],earth,rock[1]])
for i in range(240):
    x=rr(22,57);y=rr(-27,-6)
    s=rr(.6,3.1)
    a.stone(rd(x,y,rr(-2.3,.17)),(s*1.88,s*1.2,s),q=rot(rr(-16,23),rr(-17,24),rr(-90,90)))
for i in range(270):
    x=rr(-21,-9);y=rr(-10.1,-6.17)
    s=rr(.13,1.42)
    a.stone(rd(x,y,rr(-1.6,-.08)),(s*1.5,s,s*.65),q=rot(rr(-10,20),rr(-28,25),rr(-65,68)))
state=random.getstate()
# Gravel in the two narrow crossings supports the file across the fault.
for x in (-3.95,3.85):
    for j in range(7):
        dy=(j-3)*.166
        p=rd(x-dy*.84,dy,-.135)
        a.stone(p,(.47,.27,.214),rock[0])
random.setstate(state)
a.emit('Undercut')
# -------------------------------------------------------------------
# Segmented figures. Profiles have independent local axes and rounded
# ends. Axial scaling connects the exact two-bone IK endpoints.
cache={}
def profile(label,rows,n,c,lo=False):
    k=(label,c,lo)
    if k in cache:return cache[k]
    vs=[];fs=[]
    for i,row in enumerate(rows):
        z,w,h=row[:3];dy=row[3] if len(row)>3 else 0
        for j in range(n):
            t=j*2*pi/n;vs.append((w*cos(t),dy+h*sin(t),z))
            if i>0:
                l=(i-1)*n+j;r=(i-1)*n+(j+1)%n
                fs.append((l,r,r+n,l+n))
    fs+=[tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))]
    cache[k]=mesh(label,vs,fs,[pal[c]],smooth=True)
    return cache[k]
def head(c,lo):
    k=('head',c,lo)
    if k in cache:return cache[k]
    n=12 if lo else 40;nr=9 if lo else 25
    vtx=[];faces=[]
    # Ellipsoid with a single chord plane at the front. No features.
    for i in range(nr):
        t=blend(.018,2.34,i/(nr-1))
        for j in range(n):
            a=2*pi*j/n
            z=.136*sin(t)*sin(a)
            x=.099*sin(t)*cos(a)*(1+min(0,z)*1.1)
            vtx.append(v(x,-.116*cos(t),z))
            if i:
                l=(i-1)*n+j;r=(i-1)*n+(j+1)%n
                faces.append((l,l+n,r+n,r))
    faces.extend([tuple(range(n)),tuple(reversed(range(n*(nr-1),n*nr)))])
    m=mesh('Head • direction plane',vtx,faces,[pal[c],cue[c]],smooth=True)
    m.polygons[-1].material_index=1
    m.polygons[-1].use_smooth=False
    cache[k]=m
    return m
def sphere(name,d,c,lo=False,off=(0,0,0)):
    n=8 if lo else 16
    return profile(name,[(d[2]*sin(a)+off[2],d[0]*cos(a),d[1]*cos(a),off[1])
        for a in [-1.54+3.08*j/(n-1) for j in range(n)]],n,c,lo)
def bone(name,vals,c,lo):
    return profile(name,[(h,w,r) for h,w,r in vals],9 if lo else 18,c,lo)
def joint(a,b,upper,lower,bend):
    u=b-a;d=max(.001,u.length);u=u/d
    bend=unit(bend-u*bend.dot(u))
    along=(d*d+upper*upper-lower*lower)/(2*d)
    return a+along*u+sqrt(max(0,upper*upper-along*along))*bend
def align(z,up):
    z=unit(z);x=unit(up.cross(z));y=z.cross(x)
    return M((x,y,z)).transposed().to_quaternion()

class Walker:
    def __init__(self,name,c,lo=False,load=False,scale=1):
        self.name=name;self.lo=lo;self.scale=scale;self.load=load
        self.root=obj(name);self.rig={}
        n=10 if lo else 28
        def put(tag,m):self.rig[tag]=obj(name+' | '+tag,m,self.root)
        put('Pelvis',profile('Pelvis',[(-.126,.067,.066),(-.099,.126,.098),(-.039,.17,.122),
            (.045,.171,.118),(.11,.146,.106),(.14,.129,.095)],n,c,lo))
        put('Waist',profile('Waist',[(.059,.114,.094),(.148,.154,.111),(.24,.16,.118),(.31,.159,.112)],n,c,lo))
        put('Ribcage',profile('Ribcage',[(.182,.142,.1),(.255,.177,.128),(.38,.207,.146,.005),
            (.462,.215,.142),(.508,.208,.122),(.55,.175,.106),(.593,.083,.072)],n,c,lo))
        put('Neck',bone('Neck',[(-.1,.072,.07),(.36,.071,.074),(.93,.065,.068),(1.03,.061,.061)],c,lo))
        put('Head',head(c,lo))
        for j in ['L','R']:
            put(j+' • shoulder',sphere('Shoulder',(.093,.098,.094),c,lo))
            put(j+' • upper arm',bone('Upper arm',[(-.18,.054,.055),(0,.088,.087),(.23,.085,.085),(.56,.076,.079),(.87,.057,.06),(1.06,.045,.042)],c,lo))
            put(j+' • elbow',sphere('Elbow',(.057,.057,.059),c,lo))
            put(j+' • forearm',bone('Forearm',[(-.08,.042,.05),(.08,.062,.063),(.31,.068,.066),(.72,.049,.05),(.99,.038,.041),(1.06,.033,.035)],c,lo))
            put(j+' • wrist',sphere('Wrist',(.039,.041,.038),c,lo))
            put(j+' • hand',bone('Hand',[(-.018,.032,.031),(.024,.046,.037),(.078,.052,.041),(.113,.04,.036),(.128,.021,.019)],c,lo))
            if not lo:
                put(j+' • thumb',sphere('Thumb',(.023,.023,.045),c))
                if load:
                    for i in range(4):put(j+' • digit%d'%i,sphere('Grip digit',(.013,.027,.021),c))
            put(j+' • thigh',bone('Thigh',[(-.129,.051,.057),(0,.091,.102),(.17,.097,.106),(.53,.086,.094),(.81,.07,.077),(1.06,.056,.055)],c,lo))
            put(j+' • knee',sphere('Knee',(.071,.075,.074),c,lo))
            put(j+' • shin',bone('Shin',[(-.06,.059,.056),(.13,.067,.066),(.32,.074,.088),(.52,.066,.079),(.85,.043,.052),(1.04,.043,.043)],c,lo))
            put(j+' • ankle',sphere('Ankle',(.047,.051,.049),c,lo))
            put(j+' • foot',profile('Foot',[(-.084,.047,.125,.061),(-.07,.056,.139,.063),(-.045,.056,.138,.06),(-.02,.054,.106,.034),(.012,.046,.063,-.002),(.032,.041,.045)],n,c,lo))
        if name=='Umber' or (lo and int(name[-2:])%4!=0):
            self.barSide='R' if name=='Umber' else 'L'
            kit=Aggregate()
            if lo:
                kit.box((0,.09,0),(.065,.49,.07),grip,chip=.33)
                kit.box((0,.388,0),(.04,.129,.041),grip,chip=.24)
            else:
                kit.box((0,0,-.298),(.036,.037,.686),grip,chip=.6)
            self.rig['Long item']=kit.emit(name+' | Long item',self.root)
        if load:
            kit=Aggregate()
            kit.box((.088,0,0),(.476,.09,.094),grip,chip=.46)
            kit.box((-.234,0,0),(.216,.058,.054),grip,chip=.42)
            kit.box((.12,0,.052),(.26,.078,.021),inset,chip=.18)
            kit.box((.18,.006,-.077),(.075,.064,.094),grip,rot(0,9),.27)
            kit.box((-.035,0,0),(.072,.085,.079),inset,chip=.22)
            self.rig['Carried silhouette']=kit.emit(name+' | Carried silhouette',self.root)
        
    def pose(self,k,p,forward,phase,feet,lean=15,twist=0,look=0,nod=0,
             curl=0,free=None,guard=0,fixed=None,swing=1,tilt=0,roll=0):
        f=unit(v(forward.x,forward.y,0));rt=f.cross(Z)
        base=M((rt,f,Z)).transposed().to_quaternion()
        scale=self.scale
        key(self.root,k,p,base,(scale,)*3 if k in (1,130) else None)
        def put(l,x,q=None,s=None):key(self.rig[l],k,x,q,s)
        def link(l,a,b,h=Y):
            d=b-a
            put(l,a,align(d,h),(1,1,d.length))
        chest=rot(-lean,tilt,twist)
        put('Pelvis',O,rot(-4,tilt*.4,-.52*twist))
        put('Waist',O,rot(-lean*.84,tilt*.8,twist*.6))
        put('Ribcage',O,chest)
        stem=chest@v(0,0,.539)
        headpos=stem+.163*(rot(-lean*.73-14*curl,tilt*.8)@Z)+v(0,.064,.032)
        link('Neck',stem,headpos)
        put('Head',headpos,rot(-6-nod-29*curl,roll,look))
        for j,side in enumerate((-1,1)):
            tag=['L','R'][j]+' • '
            def part(l,x,q=None):put(tag+l,x,q)
            footpos,beta=feet[j]
            ankle=(base.conjugated()@(footpos-p))/scale
            hip=rot(-4,tilt*.4,-.52*twist)@v(side*.098,0,-.005)
            knee=joint(hip,ankle,.439,.438,v(side*.093,1,0))
            link(tag+'thigh',hip,knee)
            part('knee',knee)
            link(tag+'shin',knee,ankle)
            part('ankle',ankle)
            part('foot',ankle,rot(beta,0,-side*5))
            shrug=(ease((k-151)/10)*(1-ease((k-168)/7)) if side==1 and self.name=='Juniper' else 0)
            shoulder=chest@v(.203*side,-.056*shrug,.494+.061*shrug+.082*guard)
            if side==1: shoulder+=v(-.175,-.056,.032)*guard
            part('shoulder',shoulder,chest)
            # Opposition of shoulder / hip; default arms swing from the
            # upper arm, followed by independent flex of the forearm.
            angle=rad(-17-side*37*swing*cos((phase-.07)*2*pi))
            elbow=shoulder+.319*unit(v(side*.245,sin(angle),-cos(angle)))
            wrist=elbow+.28*unit(v(-side*.18,sin(angle+1.37),-cos(angle+1.37)))
            direct=unit(wrist-elbow)
            if side<0 and self.load:
                x,y,z,angle,az=fixed
                handle=v(x,y,z)-(.053*(1-ease((k-151)/6))*Z if self.name=="Juniper" else O)
                gq=rot(0,-angle+(7*(1-ease((k-151)/6)) if self.name=="Juniper" else 0),az)
                wrist=handle+v(-.012,-.077,.002)
                direct=unit(handle-wrist)
                elbow=joint(shoulder,wrist,.329,.287,v(-1,-1.23,-.52))
                put('Carried silhouette',handle+Z*.022,gq)
            if side>0:
                if free is not None:
                    ex,ey,ez,wx,wy,wz=free
                    elbow=shoulder+unit(v(ex,ey,ez))*.332
                    wrist=elbow+unit(v(wx,wy,wz))*.29
                    direct=unit(wrist-elbow)
                if guard>0:
                    # Fist presses against the upper right side of the skull.
                    target=headpos+v(.089,-.034,.093)
                    aim=unit(v(-.46,-.48,.79))
                    w=target-aim*.081
                    wrist=wrist.lerp(w,guard)
                    bend=v(.264,.194,-.008)
                    elbow=elbow.lerp(joint(shoulder,wrist,.335,.286,bend),guard)
                    direct=unit(direct.lerp(aim,guard))
            if 'Long item' in self.rig and tag[0]==self.barSide:
                if self.lo:
                    wrist=v(-.266,.31-.083*cos(phase*2*pi),.093+.057*sin(phase*2*pi))
                    elbow=joint(shoulder,wrist,.323,.28,v(-.48,-1,-.43))
                    direct=unit(wrist-elbow)
                    put('Long item',wrist+.071*direct,rot(-16+13*cos(phase*2*pi),0,8))
                else:
                    wrist=v(.34,.204+.046*cos(phase*2*pi),.088+.044*sin(phase*2*pi))
                    elbow=joint(shoulder,wrist,.326,.284,v(.32,-1,-.4))
                    direct=unit(wrist-elbow)
                    put('Long item',wrist+.066*direct,rot(7+4*sin(phase*2*pi),-5,0))
            link(tag+'upper arm',shoulder,elbow,X)
            part('elbow',elbow)
            link(tag+'forearm',elbow,wrist,X)
            part('wrist',wrist)
            hq=align(direct,X if abs(direct.x)<.96 else Z)
            part('hand',wrist,hq)
            if not self.lo:
                part('thumb',wrist+hq@v(-.023,.028,.056),hq@rot(14,-34,0))
                if self.load:
                    for i in range(4):
                        part('digit%d'%i,wrist+hq@v((i-1.5)*.023,.019,.093+(.006 if i in (1,2) else 0)),hq@rot(-20,0,0))
        return p+base@(headpos*scale)
def gait(t,point,period,contact,scale=1,run=0,phase0=0):
    # During stance reuse the same path point for the sole, even on
    # sloping ground. The swing foot pushes off, folds, reaches and lands.
    ph=t/period+phase0
    feet=[]
    root=point(t)
    forward=unit(point(t+.51)-point(t-.51))
    right=unit(forward.cross(Z))
    for side in (-1,1):
        cycle=(ph+(.5 if side<0 else 0))%1
        at=t-(cycle-.5*contact)*period
        a=point(at);b=point(at+period)
        dt=sat((cycle-contact)/(1-contact))
        leg=a.lerp(b,ease(dt))
        leg+=right*(side*.108*scale)
        lift=(.118+.208*run)*sin(pi*dt)**1.36*(1.17-.7*dt)
        beta=(-24-32*run)*sin(dt*pi*1.75)*sin(dt*pi)
        leg+=Z*scale*(.084+lift)
        feet.append((leg,beta))
    root+=scale*(right*.026*cos((ph-contact*.5)*pi*2)+Z*(.898+run*.008-(.026+run*.031)*cos((ph-contact*.45)*4*pi)))
    return root,forward,ph,feet
group('01 • Column')
# The file compresses where the road narrows in the distance.
arrival=[(-31,-41),(-17,-28),(-9,-20),(-4,-11.54),(0,-3.78),(1,-2.01),(2,-.39),
         (3,1.25),(4,3.44),(5,5.61),(6,8.96),(7,11.74),(8,13.89),(9,16.38),
         (10,20.48),(11,24.7),(12,28.85),(14,33.52),(25,50.2),(36,71.65)]
for i in range(-25,35):
    c=([1,3,6,2,4,7,5,0,3,7,6,4,0][i%13])
    size=rr(.964,1.06)
    a=Walker('File %02d'%(i+26),c,True,False,size)
    period=rr(16.05,19.1)
    origin=rr(0,1)
    jitter=rr(-.2,.2);lane=rr(-.27,.28)
    def march(t):
        x=curve(i-(t-1)/18.9,arrival)[0]+jitter
        return rd(x,lane+.135*sin(t*.045+i*3))
    for k in range(1,130,2):
        t=cadence(k)
        root,fwd,ph,feet=gait(t,march,period,.378,size,.55,origin)
        wave=cos(ph*pi*2)
        a.pose(k,root,fwd,ph,feet,lean=17+4*sin(i*3.73)+2*sin(4*pi*ph),
               twist=-11.6*wave,look=4*sin(t*.077+i),nod=7+4*cos(pi*ph*4),swing=.85,tilt=2*wave)
# ------------------------------------------------------------
# Camera B. Rows are frame, head centre on the 1280 gate, projected
# pixels per metre, heading, horizon, roll. Matched across the close pass
# and jolt. The rig is followed in world space without rescaling the cast.
B=v(420,0,0)
take=[
 (130,496,210,243,-159,553,-1.2),(131.5,494,208,246,-159,554,-1.1),
 (133,493,202,256,-158.9,551,-1.2),(134,501,136,273,-158.5,533,-1.0),
 (135.5,518,124,287,-158,535,-.5),(137,522,128,302,-157,535,-.4),
 (138,526,125,319,-156,543,-.6),(139.5,528,117,332,-155.5,545,-.5),
 (141,521,103,364,-155,544,-.2),(142,517,97,389,-154,552,0),
 (143.5,522,91,409,-153.7,553,.1),(145,539,69,447,-153,548,.15),
 (146,552,55,479,-152.5,542,.25),(147.5,550,69,510,-151.2,555,.4),
 (149,527,85,557,-148.5,589,.1),(150,478,124,611,-145,629,-.5),
 (151.5,442,143,671,-143,655,-1.1),(153,437,129,725,-141,666,-1.5),
 (154,444,91,791,-139,653,-1.7),(155.5,454,71,844,-137,635,-1.4),
 (157,477,65,938,-135,617,-1),(158,570,71,1060,-131,634,-.4),
 (159.5,625,100,1203,-127,647,0),(161,644,133,1370,-121,656,.5),
 (162,690,177,1551,-116,672,.8),(163.5,732,161,1706,-110,670,.7),
 (165,776,146,1802,-103,655,0),(166,743,147,1805,-96,641,-.5),
 (167.5,672,164,1754,-87,629,-.7),(169,658,180,1665,-78,618,-1),
 (170,728,221,1501,-71,607,-1.2),(171.5,713,212,1387,-65,604,-1.3),
 (173,621,221,1230,-59,593,-1.2),(174,615,282,1101,-53,597,-.9),
 (175.5,638,284,1004,-48,595,-.5),(177,650,300,945,-42.5,586,-.6),
 (178,659,330,878,-39,575,-.8),(179.5,661,339,818,-35,570,-1.1),
 (181,650,347,765,-31,554,-1.25),(182,622,333,718,-28.4,550,-1.35),
 (183.5,596,327,679,-26.2,545,-1.4),(185,560,317,638,-24,537,-1.35),
 (186,537,295,599,-22.2,531,-1.15),(187.5,540,299,579,-21,532,-.9),
 (189,568,304,550,-20.4,536,-.6),(190,611,333,533,-20.8,535,-.9),
 (191.5,612,324,527,-21.3,526,-1.1),(193,628,301,521,-21.5,500,-1.3),
 (194,700,240,519,-22.4,476,-1),(195.5,732,220,521,-22.5,465,-.6),
 (197,695,215,517,-21.6,467,-.3),(198,667,226,514,-20.7,477,-.1),
 (199.5,669,253,508,-20.3,500,.3),(201,687,276,502,-19.9,519,.7),
 (202,702,263,504,-19.4,515,1.2),(203.5,703,239,503,-19,484,1.5),
 (205,708,233,501,-18.2,480,1.1),(206,720,286,493,-17.3,514,.4),
 (207.5,718,349,489,-16.1,545,-.5),(209,717,380,488,-15.4,571,-1.1),
 (210,689,414,484,-14.4,594,-1.6),(211.5,679,424,478,-13.8,597,-1.7),
 (213,687,425,474,-13.3,594,-1.7),(214,674,398,470,-13.2,562,-.9),
 (215.5,669,383,463,-13,545,-.4),(217,663,367,455,-13,529,-.2),
 (218,675,326,452,-13,501,-.4),(219.5,694,296,448,-13,486,-.6),
 (221,678,294,444,-13,480,-.6),(222,624,293,442,-12.6,477,-.5),
 (223.5,601,290,440,-12.3,474,-.4),(225,607,279,435,-12.1,470,0),
 (226,645,260,427,-12,460,.4),(227.5,674,250,422,-11.8,452,.5),
 (229,699,240,413,-11.7,444,.6),(230,731,232,401,-11.7,433,.9),
 (231.5,740,233,392,-11.5,429,1.0),(233,736,232,385,-11.3,428,.9),
 (234,761,228,380,-11.1,425,.6),(235.5,773,225,373,-11,429,.4),
 (237,783,227,366,-10.6,427,.1),(238,761,221,360,-10,425,-.1),
 (239.5,744,215,357,-9.6,424,-.3),(241,737,213,353,-9.4,423,-.4)]
def travel(t):return curve(t,[(115,-2.04),(130,0),(145,2.1),(166,4.85),(186,7.46),(199,9.1),
       (205,9.71),(211,10.13),(217,10.38),(225,11.03),(240,12.79),(258,15.01)])[0]
def grade(y):
    return .018*y+.038*sin(y*1.6)+max(0,y-8)*.038+max(0,min(5,y-13))*.111
def runner(y,x):return B+v(x,y,grade(y))
group('02 • Central runner')
central=Walker('Juniper',0,False,True)
# Upper arm and forearm directions in the runner's right/front/up axes.
free=[
 (130,.69,-.27,-.66,.10,.88,-.45),(133,.78,-.41,-.44,-.47,.854,-.26),
 (135.5,.82,-.3,-.42,-.54,.68,-.45),(137,.93,-.25,-.45,-.47,.71,-.59),
 (139.5,.93,-.14,-.38,.03,.74,-.66),(141,.94,-.12,-.27,-.02,.74,-.71),
 (143.5,.94,-.24,-.25,.07,.77,-.65),(146,.75,-.47,-.51,.14,.45,-.87),
 (149,.66,-.4,-.66,-.065,.37,-.92),(151.5,.58,-.24,-.8,-.06,.5,-.86),
 (153,.63,-.3,-.72,-.17,.52,-.82),(155.5,.756,-.62,-.26,.07,.03,-.98),
 (158,.65,-.72,-.2,.17,-.28,-.93),(162,.49,-.82,-.12,.13,-.33,-.92),
 (165,.48,-.88,-.19,.13,-.3,-.92),(170,.33,-.69,-.67,.17,.14,-.95),
 (174,.37,-.46,-.78,.07,.32,-.92),(178,.29,-.55,-.73,.07,.29,-.88),
 (182,.3,-.13,-.93,.17,.64,-.76),(186,.42,.34,-.76,.28,.83,-.45),
 (190,.3,-.3,-.93,.04,.19,-.95),(194,.23,-.48,-.82,.13,.17,-.99),
 (197,.27,-.54,-.72,-.08,.94,-.32),(200,.41,-.45,-.7,-.08,.91,-.42),
 (201,.52,.15,-.67,-.06,.95,-.23),(202,.51,.75,-.28,.03,.99,.14),
 (203.5,.72,.66,-.19,.02,.83,.57),(205,.63,.77,0,-.19,.61,.74),
 (206,.57,.8,.02,-.38,.42,.83),(210,.44,.83,-.13,-.22,.05,.97),
 (217,.55,.83,-.35,-.19,.4,.78),(219.5,.57,.64,-.53,-.41,.69,.55),
 (221,.64,.54,-.59,-.51,.79,.2),(223.5,.69,.47,-.57,-.43,.86,-.23),
 (226,.62,.32,-.61,-.15,.83,-.48),(229,.44,-.17,-.78,-.02,.82,-.52),
 (232,.35,-.43,-.82,.01,.72,-.69),(236,.58,-.38,-.7,-.16,.87,-.48),
 (240,.61,-.38,-.57,-.3,.94,.18)]
# Left palm controls the separate carried shape in torso space.
carry=[(130,-.232,.412,.205,22,-3),(134,-.291,.402,.189,16,-6),
 (137,-.299,.443,.212,23,-3),(139.5,-.307,.475,.269,16,7),
 (141,-.285,.51,.271,4,9),(143.5,-.31,.51,.263,-10,14),
 (146,-.29,.49,.18,-7,12),(149,-.256,.434,.177,4,9),
 (151.5,-.241,.407,.169,10,4),(155.5,-.219,.393,.134,25,3),
 (163,-.25,.423,.184,15,-4),(174,-.288,.444,.157,9,-8),
 (184,-.27,.49,.132,10,-10),(195,-.314,.394,.144,-22,-14),
 (204,-.259,.451,.099,-33,-25),(211,-.3,.513,.024,13,-15),
 (217,-.31,.49,.08,22,-16),(227,-.29,.467,.13,16,-5),(240,-.293,.51,.126,8,-5)]
def main_path(t):
    y=travel(t)
    return runner(y,.04*sin(.16*t)-.12*ease((t-176)/27)-.159*ease((t-188)/20)+.135*ease((t-221)/21))
def aimcam(k,t,h):
    cx,cy,ppm,yaw,hz,roll=curve(t,take)
    focal=1100
    hz+=curve(t,[(130,0),(146,5),(158,-60),(164,-103),(172,-26),(178,84),(190,94),(202,92),(212,99),(218,76),(225,45),(234,13),(240,-4)])[0]
    pitch=atan((hz-360)/focal)
    r=v(cos(rad(yaw)),-sin(rad(yaw)),0)
    fw=v(sin(rad(yaw))*cos(pitch),cos(rad(yaw))*cos(pitch),sin(pitch))
    up=r.cross(fw)
    u=(cx-640)/ppm;d=(360-cy)/ppm
    p=h-fw*(focal/ppm)-r*(u*cos(rad(roll))-d*sin(rad(roll)))-up*(u*sin(rad(roll))+d*cos(rad(roll)))
    expose(k,p,yaw,pitch,focal,roll)
for k in range(130,241):
    t=cadence(k)
    root,fw,ph,feet=gait(t,main_path,15.8,.337,1,1,-129/15.8)
    duck=ease((t-203)/6.7)*(1-ease((t-215)/6.6))
    press=ease((t-204.5)/3.3)*(1-ease((t-216.2)/3.6))
    lean,turn,face,nod=curve(t,[(130,14,-8,5,3),(134,13,4,4,1),(139,17,-6,6,3),
        (143,18,-10,7,1),(148,14,-4,9,1),(152,15,4,10,2),(158,23,15,9,5),
        (163,23,16,7,7),(168,28,12,5,9),(173,29,14,-13,9),(179,29,12,-11,5),
        (184,19,-7,-4,3),(190,17,4,-5,2),(196,15,5,-2,3),(201,18,-8,-12,6),
        (205,22,-15,-19,9),(210,42,-17,-21,12),(215,43,-20,-17,9),
        (219,36,-10,-11,4),(224,28,-8,-4,5),(231,24,-2,-1,2),(240,18,4,0,3)])
    root-=Z*(.155*duck)
    carryover=curve(t,[(130,0),(154,0),(161,1),(164,6),(170,4),(176,5),(184,4),(190,6),(195,9),(201,8),(208,9),(215,11),(221,19),(229,16),(236,17),(240,12)])[0]
    h=central.pose(k,root,fw,ph,feet,lean,turn-21*duck,face-14*ease((t-155)/10)*(1-ease((t-167)/9)),nod,duck,curve(t,free),press,
                  curve(t,carry),tilt=2*sin(ph*2*pi)+carryover,roll=duck*7)
    aimcam(k,t,h)
group('02 • Companions')
# The foreground figure crossing on frame 130 returns ahead of Juniper
# after the turn. Two more runners are further up the alley.
paths=[
 [(120,2.61,-.4),(130,2.56,-.4),(138,2.38,-.34),(152,2.03,-.196),(170,2.12,-.235),(185,2.21,.012),
  (195,2.28,.026),(204,2.34,-.081),(212,2.075,-.022),(221,1.97,-.03),(228,1.91,.109),(241,2.02,.354),(257,2.2,.12)],
 [(110,4.7,.02),(164,4.92,.14),(186,4.87,-.045),(201,4.71,-.12),(212,4.85,.165),(224,4.86,.203),(241,4.82,.269)],
 [(110,6.8,.01),(180,6.66,.21),(200,6.28,.12),(216,6.41,.21),(239,6.4,.17)],
 [(112,-3.26,.69),(130,-3.19,.682),(146,-2.95,.496),(172,-2.84,.32),(238,-3.15,.29)],
 [(114,-5.08,-.146),(130,-4.97,-.192),(148,-4.75,-.25),(238,-4.34,-.3)]]
for i,(c,size,period,start,first,last) in enumerate([(1,1,16.4,127.7,130,240),
        (2,.99,16.7,133.5,130,240),(3,1.02,15.87,133.6,130,240),
        (4,1.04,16.3,131.46,130,161),(5,.975,17.9,130.2,130,162)]):
    w=Walker(['Ochre','Slate','Sage','Umber','Dusk'][i],c,False,i==0,size)
    def neighbour(t):
        dy,x=curve(t,paths[i])
        return runner(travel(t)+dy,x)
    for k in range(first,last+1):
        t=cadence(k)
        p,fw,ph,feet=gait(t,neighbour,period,.354,size,.94,-start/period)
        onset=[192,187,185,0,0][i]
        duck=ease((t-onset-3)/6)*(1-ease((t-215+i)/9)) if i<3 else 0
        guard=ease((t-onset)/6)*(1-ease((t-213+i)/9)) if i<3 else 0
        p-=Z*((.192 if i==0 else .018)*duck)
        if i==0:
            fw=v(.16+.18*duck,1,0) if t>=176 else fw
        w.pose(k,p,fw,ph,feet,21+sin(pi*4*ph)*1.6+duck*(19 if i==0 else 7),7.2*cos((ph+.1)*pi*2)-10*duck,
               -3-16*duck,3+2*sin(3*t/period),curl=.8*duck,guard=guard,
               fixed=(-.247,.418,.161-.084*duck,11+5*cos(2*pi*ph),-1.8),tilt=4.5*sin(2*pi*ph)+duck*4)
group('02 • Chute floor, lateral collapses')
def setB(batch,name):
    o=batch.emit(name)
    o.location=B
    return o
a=Aggregate()
terrain(a,[[(x/2,j*.25) for x in range(-6,7)] for j in range(-140,188)],
        lambda x,y:v(x,y,grade(y)-.003+rr(-.013,.004)),[asphalt])
for i in range(1180):
    x=rr(-1.92,1.92);y=rr(-10,24)
    s=rr(.012,.066) if abs(x)<.8 else rr(.02,.235)
    a.stone((x,y,grade(y)),(1.55*s,s,.7*s),q=rot(0,rr(-19,19),rr(-70,70)),n=4)
setB(a,'Climb • graded path and scree')
def edge_dist(side,y):
    if side<0:
        return curve(y,[(-26,4.2),(-9,2.7),(-3,1.62),(2,1.42),(6,1.9),(10,1.61),
                         (13,1.42),(17,1.8),(27,2.3),(45,4)])[0]
    return curve(y,[(-26,7),(-4,4.5),(2.4,2.19),(5.8,2.95),(9,2.12),(13,1.56),(17,1.7),(27,1.64),(46,2.2)])[0]
def heaps(side,r,y):
    x=(edge_dist(side,y)+r)*side
    h=.52+.15*cos(.56*y)+.12*sin(y*.84)
    if side>0:h=.34+.11*sin(.57*y)
    return v(x,y,grade(y)+max(0,r)*h+.18*sin(4*r+.24*y)+.1*cos(r-.6*y)-.15)
for side in [-1,1]:
    a=Aggregate()
    terrain(a,[[(r,y*.64+rr(-.27,.27))for y in range(-42,72)]for r in
        [-.27,.25,.7,1.2,1.8,2.4,3.2,4.3,5.4,6.8,8.3,10.4,12.7,15.3,17,20]],
        lambda r,y:heaps(side,r,y)+Z*rr(-.33,.14),[earth,rock[0],rock[1],rock[7]])
    for i in range(2080 if side<0 else 1050):
        y=rr(-16,30) if side<0 else rr(7,32)
        r=14*rr(0,1)**1.6
        p=heaps(side,r,y)
        size=rr(.14,.64)*min(3.46,1+.36*r)*(.78 if -3<y<9 else 1)
        if i%5:
            a.stone(p,(size*1.6,size*1.3,size),q=rot(rr(-25,25),rr(-39,39),rr(-77,77)))
        else:
            a.box(p,(size*rr(1.6,3.8),size*rr(.5,1.6),size*.45),pick(rock),rot(rr(-42,42),rr(-47,46),rr(-65,65)),.35)
    for i in range(680):
        y=rr(-9,23)
        p=heaps(side,rr(-.05,3.1),y)
        s=rr(.1,.46)
        a.stone(p+Z*.13,(s*1.25,s*.8,s),q=rot(0,rr(-22,22),rr(-95,95)),n=5)
    setB(a,'Heaped concrete • '+str(side))
a=Aggregate()
# Bent building to the rear, overhanging the rising pile.
ruin(a,(-10.4,-11.1,3.25),3,2,143,.78,-4)
ruin(a,(-14,-9.4,3.22),3,2,145,.73,8)
ruin(a,(-12,3.3,4.65),2,3,105,.91,13)
a.bar((-5.5,-7,0),(-8.2,-8,3.7),.52,.46,rock[3])
a.bar((-6.3,-7,1.07),(-4.68,-7.45,2.5),.25,.27,rock[4])
# A foreground overhang partially hides the feet of the two trailing runners.
a.box((1.34,2.18,.3),(1.28,.65,.24),rock[0],rot(0,-12,-21),.31)
for i in range(96):
    x=rr(.87,2.25)
    s=rr(.16,.52)
    a.stone((x,rr(1.1,2.91),rr(-.11,.225)+.17*(x-1)),(s*1.46,s,s*.84),q=rot(rr(-27,30),rr(-20,20),rr(0,90)))
for p,d,r in [
 ((-3.59,-.36,.81),(3.1,1.43,.34),(-12,19,23)),
 ((-4.22,3.45,1.19),(3.91,1.25,.36),(5,-11,-2)),
 ((-5.22,5.01,2.45),(4.1,1.8,.49),(35,21,-46)),
 ((-3.66,6.52,1.42),(3.73,1.37,.45),(-19,22,74)),
 ((-3.66,9.26,1.47),(4.14,2.64,.46),(-10,23,-25)),
 ((-3.4,10.85,1.22),(3.86,1.8,.47),(-6,22,37)),
 ((-2.94,12.1,1.34),(3.8,1.5,.38),(22,16,14)),
 ((-2.9,13.35,.94),(3.9,1.4,.37),(8,22,-21)),
 ((-3.68,13.44,2.18),(4.91,1.72,.31),(-6,22,11)),
 ((-4.18,15.43,2.37),(5.53,2.21,.41),(-12,16,32)),
 ((-4.67,17.66,2.66),(5.64,2.31,.41),(-18,21,-6))]:
    a.box(p,d,pick(rock[1:5]),rot(*r),.22)
for i in range(32):
    l=rr(0,1);r=rr(.11,.25)
    a.stone((-1.16-l*4.45,13.07+.51*l,1.31+1.79*l),(r*1.61,r,r*.9))
for j in range(3):
    wire=[(-3.8,12.96,2.54),(-2.72,13.07,2.16),(-2.29,13.29,2.09),(-1.87,13.26,2.02),
        (-1.61,13.38,1.97),(-1.46,13.48,1.9),(-1.45,13.48,1.81),(-1.61,13.48,1.79),(-2.55,13.38,2)]
    delta=v(-j*.18,-j*.14,-j*.082)
    for p,q in zip(wire,wire[1:]):a.bar(V(p)+delta,V(q)+delta,.017,.017,iron,0)
# Standing fracture with a chipped edge which occludes the right of the path.
outline=[(.93,15.67,.13),(.85,15.5,.75),(.91,15.45,1.1),(.84,15.42,1.27),
         (1.22,15.49,1.46),(1.36,15.53,1.62),(2.28,15.67,2.23),(2.91,15.77,2.61),(3.56,15.65,2.95),(3.6,15.81,-.23)]
a.prism([V(p) for p in reversed(outline)],(.14,.92,-.06),rock[2],rock[0])
for p in outline[1:8]:
    for i in range(5):
        s=rr(.047,.195)
        a.stone(V(p)+v(rr(-.04,.1),rr(-.03,.44),rr(-.06,.04)),(s,s*1.48,s))
a.bar((1.59,18.38,2.58),(4.51,18.18,2.2),.67,.15,rock[2])
a.bar((1.76,18.42,2.52),(1.88,18.61,1.55),.41,.47,rock[0])
a.bar((1.94,17.21,1.18),(3.53,17.43,2.48),.63,.19,rock[4])
setB(a,'Fractured decks • overhangs and exposed wire')
a=Aggregate()
# Open bays at left of the exit and a cantilevering last column.
ruin(a,(-11.1,20.93,2.75),4,3,-9,.83,7)
ruin(a,(-12.94,17.98,4.1),3,3,32,.84,8)
for P,T,w,d in [
 ((-4.37,20.35,3.21),(-4.97,20.48,9.31),.43,.47),
 ((-4.08,20.67,3),(-4.46,20.44,8.47),.15,.18),
 ((-6.4,20.26,6.26),(-4.73,20.28,6.12),.55,.47),
 ((-6.57,19.1,3.6),(-6.04,19.34,9.8),.44,.39),
 ((-12.8,18.7,3.5),(-11.25,18.09,10.33),.61,.47)]:
    a.bar(P,T,w,d,rock[1])
for i in range(12):
    x,y=rr(5.1,12.7),rr(26,38)
    base=V((x,y,grade(y)+.24*(x-1.5)))
    h=rr(2.04,4.23)
    a.bar(base,base+Z*h,.098,.092,iron)
    for j in range(6):
        s=(1-j*.127)*h*.32
        for m in range(5):
            direction=v(cos(m*1.256+j),sin(m*1.256+j),0)
            tip=base+Z*h*(.38+.122*j+rr(-.061,.061))+direction*s*rr(.54,.82)
            a.bar(base+Z*h*(.49+.121*j),tip,.052,.04,conifer,0)
            a.stone(tip-direction*s*.24,(s*.68,s*.47,s*.46),conifer,n=5)
setB(a,'Exposed stairwell and trees')
a=Aggregate()
for y,sgn in [(55,1),(-49,-1)]:
    terrain(a,[[(x,j)for x in range(-75,75,3)] for j in range(0,22,2)],
        lambda x,j:v(x+rr(-1.2,1.2),y+sgn*j,-14+1.04*j+max(0,-sgn*x*.44)+1.6*cos(x*.21)+rr(-.83,.72)),[high])
    terrain(a,[[(x,j)for x in range(-75,75,3)] for j in range(0,22,2)],
        lambda x,j:v(x+rr(-1.2,1.2),1.57*y+sgn*j,-10+1.13*j+max(0,-sgn*x*.48)+3*cos(x*.17)+rr(-1,1)),[higher])
setB(a,'Distant valley')
# The top layer of fractured concrete has a scalloped fractured edge;
# narrow loose pieces obscure parts of the wall and the leaning pier.
a=Aggregate()
for x,y,z,h in [(-3,13.1,2.02,.44),(-2.85,12.86,.99,.19),(-3.9,14.65,2.8,.7),
        (-5.45,17.63,3.21,.53),(-6.78,17.86,3.85,1.16),(-6.01,19,4.45,.94),
        (-5.53,3.5,2.7,.64),(-4.13,-.92,1.65,.47),(-4.36,2.56,2.1,.63)]:
    for i in range(62):
        s=rr(.05,.32)
        t=rr(-1.43,1.35)
        a.stone((x+t,y+rr(-.7,.15),z-t*.415+rr(-h*.2,h*.44)),
                (s*1.42,s,s*.63),q=rot(rr(-28,26),rr(-15,45),rr(-42,37)),n=5)
for i in range(200):
    x,y=rr(-6.3,-1.92),rr(8.44,12.72)
    p=v(x,y,1.32+(-x-1.9)*.29+rr(-.65,.46))
    s=rr(.087,.42)
    a.stone(p,(1.18*s,s,s*.59),q=rot(rr(-28,26),rr(-15,45),rr(-42,37)),n=5)
a.bar((-7.4,18.8,4.87),(-5.6,18.7,7.2),.82,.58,rock[1])
a.bar((-5.3,18.45,4.2),(-6.1,19.02,9.42),.81,.38,rock[2])
a.bar((-6.5,18.54,5.47),(-10.97,17.1,6.4),1.15,.44,rock[0])
a.bar((-6.15,17.15,3.8),(-8.4,15.22,7.76),.64,.42,rock[3])
a.bar((-6.6,17.45,7.24),(-8.16,15.16,7.95),.46,.44,rock[3])
a.bar((-7.96,18.22,4.11),(-8.9,17.92,9.61),.87,.62,rock[1])
a.bar((-4.73,20.05,4.66),(-3.98,20.35,7.97),.19,.13,rock[0])
setB(a,'Chipped arrises of concrete and the exposed pier')

group('02 • Falling debris')
def tumble(label,t0,p0,velocity,dims,floorz,beam=False):
    a=Aggregate()
    if beam:a.box(O,dims,pick(rock[:4]),chip=.23)
    else:a.stone(O,dims,pick(rock[:3]),n=5)
    o=a.emit(label)
    if label in ('Shard B','Shard C','Shard D'):
        o.hide_render=True
        o.keyframe_insert(data_path='hide_render',frame=t0-1)
        o.hide_render=False
        o.keyframe_insert(data_path='hide_render',frame=t0)
    spin=unit(v(rr(-1,1),rr(-1,1),rr(-1,1)))
    p0=V(p0);velocity=V(velocity)
    # Authored releases and impacts, ballistic free fall and one small bounce.
    speed=rr(1.1,2.2) if beam else rr(3.3,7.5)
    limit=(velocity.z+sqrt(velocity.z**2+19.62*(p0.z-floorz)))/9.81
    for k in range(max(130,t0-1),min(241,ceil(t0+limit*24)+13)):
        s=max(0,(cadence(k)-t0)/24)
        flying=min(s,limit)
        p=p0+velocity*flying-Z*(4.905*flying*flying)
        bounce=min(.17,s-flying)
        p+=v(velocity.x*.31*bounce,velocity.y*.31*bounce,4.905*bounce*(.17-bounce))
        key(o,k,B+p,Q(spin,(flying+.31*bounce)*speed))
# Four large silhouettes across the sky, then a trickle from the edge.
tumble('Shard A',171,(-2.97,15.78,5.38),(2.06,.23,-.51),(.179,.11,.138),1.15)
tumble('Shard B',187,(-.15,17.61,6.34),(.93,.05,-.39),(.216,.135,.164),1.57)
tumble('Shard C',198,(-.62,16.62,6.35),(.95,.05,-.93),(.363,.217,.27),1.3)
tumble('Shard D',212,(-4.09,17.45,4.96),(3.88,.07,-.53),(.475,.351,.306),.93)
for f,p,vel,d,h in [
 (189,(-6.04,18.64,7.7),(1.05,-.4,-.77),(1.18,.42,.32),3.51),
 (194,(-6.34,17.89,6.92),(.32,-.41,-1.91),(2.52,.55,.34),3.69),
 (203,(-6.12,18.19,7.95),(.58,-.54,-.86),(1.24,.71,.43),3.42),
 (210,(-5.94,18.48,6.09),(.97,-.53,-.37),(1.36,.54,.47),3.57),
 (217,(-5.87,17.67,6.08),(1.36,-.6,-.38),(1.47,.74,.45),3.52),
 (226,(-4.81,18.78,5.75),(1.47,-.48,-1.08),(1.19,.79,.41),3.47)]:
    tumble('Falling masonry',f,p,vel,d,h,True)
for i in range(62):
    t0=random.randint(188,236)
    x,y,z=rr(-7.1,-4.7),rr(17.2,20.3),rr(4.35,7.32)
    s=rr(.055,.268)
    tumble('Spall',t0,(x,y,z),(rr(.55,3.3),rr(-1.3,.53),rr(-2,.37)),(s,s*.71,s*.79),rr(2.5,3.64))
# FINAL OUTPUT
scene.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.type='SOLID'
        area.spaces.active.shading.light='STUDIO'
        area.spaces.active.shading.color_type='MATERIAL'
        area.spaces.active.shading.studio_light='paint.sl'
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'scene.blend'))
bpy.ops.render.render(animation=True)
