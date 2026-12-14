"""FLOVA 02 | The circle in the workshop
Run from an empty Blender file. Everything, including all the keyed spatial
controls, lives in this file. Distances in metres. Frame numbers start at 1.
"""
from pathlib import Path
from math import pi, sin, cos, sqrt, radians as rad, atan2
import random
import bpy
from mathutils import Vector as V, Matrix, Quaternion as Q

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实电影质感的都市奇幻场景。旧楼内水泥方柱成排，窗外透进幽蓝冷光，橙金色火光照亮尘雾。一名黑发青年女子身穿灰绿色长风衣，身边是烟雾般的苍白怪影。暗处另有一名黑甲身影，冰蓝色的弧光格外醒目。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 0.25,
                           'description': '中央的青年女子神色凝重，黑色长直发向后梳，耳边有一对小巧的绿色耳坠。她身穿宽翻领灰绿色布风衣，内搭黑色高领上衣和黑色短裤。胸前一团金白光映亮下巴和衣襟。左上、右上和左右两侧都是白烟凝成的瘦长怪影，近处下方一左一右的两具背影尤其清楚，肩胛骨突出，手指细长。空中散着带朱红笔迹的黄纸，纸边有橙色火苗。后方方柱上露出竖排的<text>永宁</text>二字。'},
                          {'shot_index': 2,
                           'start_time': 0.25,
                           'end_time': 4.13,
                           'description': '女子位于地面裂缝的尽头，灰绿色风衣袖口有束带，裸露的膝部和黑色系带短靴分处两侧。手掌下方的水泥地粗糙开裂，细碎砂石与黄纸散落其间。以手掌为中心的金色阵图由同心圆、八角框线和成排长短横纹组成，外缘是一圈圆印和橙黄火光。左侧、后方柱间及右侧共有八道灰白怪影，头颅瘦削，眼窝里有白亮的光点，身后拖着半透明烟丝。两边旧柱上有暗红色竖字<text>永宁大楼</text>。'},
                          {'shot_index': 3,
                           'start_time': 4.13,
                           'end_time': 5.79,
                           'description': '近处正中是一具背朝外的灰蓝怪影，脊骨和一排排弧形肋骨透过白雾清晰可见。左右两具身形较斜，四肢枯瘦，身后留有长条状的烟尾。更深处还有几团灰白人形，中央金光中隐约可见黑发灰绿风衣女子。两侧印有<text>永宁大楼</text>的立柱旁是深褐色多层置物架，梁下垂着一盏圆罩灯。大厅里爆开大片金橙色火焰，中心亮得发白，浓黑烟团间夹着焦屑、碎纸和细小火星。'},
                          {'shot_index': 4,
                           'start_time': 5.79,
                           'end_time': 7.25,
                           'description': '中央偏左的年轻女子肤色白皙，黑发贴在耳后，发尾散在肩侧，小颗绿色耳坠在冷光里发亮。她眉头略紧，眼神警觉，双唇微张。黑色高领衫紧贴颈部，灰绿色风衣的宽翻领、深色圆扣和袖口褶皱清晰，腕上有一根细红绳。左侧旧柱上露出<text>宁大楼</text>几个竖字，深处是蓝灰窗格和积灰的置物架，右上方一片暖橙光映在她的脸侧。'},
                          {'shot_index': 5,
                           'start_time': 7.25,
                           'end_time': 9.04,
                           'description': '起初在中央偏右的是一名高大的人形怪物，暗黑面孔如同骷髅，旧金属头盔前有金褐色弯月形饰片。肩背覆盖层叠的黑灰甲片，胸前有凸起的肋骨形纹路，腰侧的深色长条末端泛着金属光泽，旁边是一道带冰蓝亮边的银色弧面。横贯室内的月牙状光带外缘蓝白耀眼，内侧有淡青色雾气。后方是裂纹密布的灰墙、长条灯、立柱、方格窗和杂物桌。冷蓝窗格前的黑发女子穿灰绿色长风衣，内衬黑色，有绿色耳坠。'},
                          {'shot_index': 6,
                           'start_time': 9.04,
                           'end_time': 9.33,
                           'description': '画面左侧的年轻女子身形清瘦，黑色发丝散在脸侧，神情惊愕，眼睛睁大。灰绿色双排扣风衣敞着，里面是黑色高领上衣，腕间有红色细绳。她身前横着一道明亮的青蓝弧光，最亮处近乎纯白，边缘虚散。上方长条灯偏暖白，后墙方格窗透着冷蓝色，右边粗大的灰色方柱带有深色印记。'},
                          {'shot_index': 7,
                           'start_time': 9.33,
                           'end_time': 9.92,
                           'description': '女子倒在满是砂砾的地上。她的身体在右侧，黑发披散在中央靠近地面的脸旁，双眼紧闭，眉头紧蹙。灰绿风衣肩部有叠层，袖子上堆着深浅不一的布褶，袖口露出黑色内搭和细红绳。左侧地面有几块边缘参差的水泥碎块，上方残余的小簇橙色火光映在尘土上，近处的阴影偏青灰。'},
                          {'shot_index': 8,
                           'start_time': 9.92,
                           'end_time': 10.0,
                           'description': '灰褐色水泥墙占满画面，左侧墙角棱线分明，表面有细小孔洞、划痕和成片剥蚀的斑驳痕迹，右侧是一条发暗的竖向凹处。中间偏左一道月牙形青蓝光痕的弯曲处最宽，内芯亮白，上端细尖，下缘拖出一道延至右下角的蓝色光尾。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['柱面下方的英文字母、黄纸上的细字和阵内小篆状笔画有粘连与变形，未逐字辨写。',
                                 '烟体透明度、火星密度和光晕采用实体轮廓近似，爆炸末段中央人物的遮挡程度略有差别。',
                                 '远处杂物与碎屑的位置按主要轮廓简化，未逐件对应。'],
           'subjects': [{'anchor': '开场中央、金色阵图中央、蓝色窗格前及末段地面右侧', 'appearance': '同一位黑长直发青年女子，肤色白皙，绿色耳坠，腕间红绳，灰绿色宽翻领布风衣、黑高领衫、黑短裤和系带短靴。'},
                        {'anchor': '开场左上及左侧柱前的两道怪影', 'appearance': '灰白烟状头肩，眼窝亮白，指节瘦长。'},
                        {'anchor': '开场右上角、右侧柱旁及女子右肩外的三道怪影', 'appearance': '青灰色半透明身形，骷髅般的脸和白烟状尾部。'},
                        {'anchor': '开场左下与右下近处的两道背影', 'appearance': '灰白皮肤，突出的肩胛和细长的尖指。'},
                        {'anchor': '阵图左缘近处与左后方柱旁的两道怪影', 'appearance': '浅灰色头颅和手臂，身体后方是成缕的白烟。'},
                        {'anchor': '阵图后方两柱之间的三道怪影', 'appearance': '白色亮眼、暗色嘴部与烟雾状瘦小身躯。'},
                        {'anchor': '阵图右后方柱旁、右侧及右下近处的三道怪影', 'appearance': '灰蓝色半透明轮廓，靠下方的一具背部较宽、烟尾较长。'},
                        {'anchor': '圆罩灯下近处正中的背影', 'appearance': '灰蓝色瘦高人形，脊柱与肋弓清晰，手指弯长。'},
                        {'anchor': '圆罩灯下近处左右两侧的两具怪影', 'appearance': '瘦削的灰白色躯干，关节突出，身后有烟尾。'},
                        {'anchor': '圆罩灯下深处、金光两侧的怪影群', 'appearance': '较小的苍白人形，身体边缘淡化成雾。'},
                        {'anchor': '蓝白弧光初现时中央偏右的高大身影', 'appearance': '黑灰色层叠金属甲、弯月形金褐盔饰、骷髅状暗色面孔，胸前有肋骨纹。'}]}}

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
sc.render.engine = 'BLENDER_WORKBENCH'
sc.render.resolution_x, sc.render.resolution_y = 1280, 712
sc.render.resolution_percentage = 100
sc.render.fps = 24
sc.frame_start, sc.frame_end = 1, 240
sc.render.image_settings.media_type = 'VIDEO'
sc.render.ffmpeg.format = 'MPEG4'
sc.render.ffmpeg.codec = 'H264'
sc.render.ffmpeg.constant_rate_factor = 'MEDIUM'
sc.render.ffmpeg.audio_codec = 'NONE'
sc.render.filepath = str(OUT / 'L2.mp4')
sc.display.render_aa = '5'
s = sc.display.shading
s.light='STUDIO'
s.studio_light='paint.sl'
s.color_type='MATERIAL'
s.show_cavity = True
s.cavity_type='BOTH'
s.cavity_ridge_factor=.44
s.cavity_valley_factor=1.18
sc.display.matcap_ssao_distance=.32
s.curvature_ridge_factor=.36
s.curvature_valley_factor=.77
s.show_shadows=False
s.shadow_intensity=.245
sc.display.light_direction=(.37,-.38,.85)
s.show_specular_highlight=False
sc.world = bpy.data.worlds.new('Skylight')
sc.world.color=(.42,.44,.46)
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'

T=2*pi
O=V((0,0,0))
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
norm=lambda v: V(v).normalized()
cross=lambda a,b: V(a).cross(V(b))
dot=lambda a,b: V(a).dot(V(b))
def lim(x): return min(1.,max(0.,x))
def progress(t,start,end): return lim((t-start)/(end-start))
def interp(a,b,u):
    if isinstance(a,(tuple,list)):
        return tuple(interp(i,j,u) for i,j in zip(a,b))
    return a+(b-a)*u
def track(t,keys):
    a=keys[0]
    if t<=a[0]: return a[1:]
    for b in keys[1:]:
        if t<=b[0]: return interp(a[1:],b[1:],(t-a[0])/(b[0]-a[0]))
        a=b
    return a[1:]
def val(t,keys): return track(t,keys)[0]
# Original held frames (including the short holds within the fast move).
holds={2,4,6,8,27,29,51,53,75,77,99,101,123,125,152,177,185,189,193,197,200,202,205,209,213,217,221,224,240}
def phase(t): return t-1 if t in holds else t
def mat(name,h):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple((int(h[i:i+2],16)/255.)**2.2 for i in (0,2,4))+(1.,)
    m.roughness=1
    return m
jade=mat('Jade | woman','55A898')
jface=mat('Jade orientation','94D7BD')
frost=mat('Mist | apparitions','B3CEE5')
fface=mat('Mist orientation','6587AA')
ice=mat('Mist filaments','8CAAC8')
plum=mat('Garnet | guardian','885B77')
pface=mat('Garnet orientation','D9A2AE')
blue=mat('Arc | body','23B6E1')
cyan=mat('Arc | crest','A5F1FF')
steel=mat('Silver','CBDCE6')
ink=mat('Charcoal','3D4656')
ash=mat('Ash','655D62')
dust=mat('Smoke','938B8A')
stone=mat('Floor limestone','AFAAA2')
wall=mat('Plaster','C8C5BC')
chalk=mat('Trim','DFDCD2')
concrete=mat('Cement','AAA59E')
dark=mat('Recess','73767B')
soft=mat('Contact | ambient rim','A09B94')
base=mat('Contact | occlusion','8D8985')
shade=mat('Gap','4B4D54')
wood=mat('Workbench','8C7969')
clay=mat('Clay','C3AF95')
pane=mat('Blue panes','A9CBDA')
sun=mat('Lantern','FFF4CB')
paper=mat('Votive paper','EBB05D')
gold=mat('Amber seal','F79B2F')
cream=mat('Gold inlay','FFDD7C')
fire=mat('Corona','FF8134')
core=mat('Inner fire','FFEC9D')
side=mat('Rust','C27047')
def obj(name,data):
    o=bpy.data.objects.new(name,data)
    layer.objects.link(o)
    o.location=origin
    return o
def stage(n,a,b,name):
    global layer,origin,cam,views
    layer=bpy.data.collections.new('%02d | %s  |  %d – %d'%(n,name,a,b))
    sc.collection.children.link(layer)
    origin=X*(n*65.)
    cam=obj('Cam.%02d | '%n+name,bpy.data.cameras.new(name))
    cam.data.sensor_width=36.
    cam.data.sensor_fit='HORIZONTAL'
    cam.data.clip_start=.018
    cam.data.clip_end=32
    cam.rotation_mode='QUATERNION'
    marker=sc.timeline_markers.new(name,frame=a)
    marker.camera=cam
    if n==1: sc.camera=cam
    views={}
class View:
    # Look at an anchor at pixel (u,v); use shift to hold that point in place.
    def __init__(self,c,r,f,u=640,v=356,az=0,el=0,bank=0):
        a,e=rad(az),rad(el)
        self.c=V(c)
        self.r=r
        self.f=f
        self.u,self.v=u,v
        self.back=V((sin(a)*cos(e),-cos(a)*cos(e),sin(e)))
        self.p=self.c+self.back*r
        self.x=Q(self.back,rad(bank))@V((cos(a),sin(a),0))
        self.y=self.back.cross(self.x)
        self.q=Matrix((self.x,self.y,self.back)).transposed().to_quaternion()
    def at(self,u,v,d=0):
        return self.c+((u-self.u)*self.x+(self.v-v)*self.y)*((self.r+d)/self.f)-d*self.back
    def key(self,t):
        if t-1 in views and views[t-1].q.dot(self.q)<0: self.q.negate()
        views[t]=self
        cam.location=origin+self.p
        cam.rotation_quaternion=self.q
        cam.data.lens=self.f*36/1280
        cam.data.shift_x=(640.-self.u)/1280
        cam.data.shift_y=(self.v-356.)/1280
        for key in ['location','rotation_quaternion']:cam.keyframe_insert(key,frame=t)
        for key in ['lens','shift_x','shift_y']:cam.data.keyframe_insert(key,frame=t)

# Small surface builder. Objects are separate solids (no textured flats).
# Pose samples are baked as 3D key blocks so the .blend also plays without Python.
trig={}
def circle(n):
    if n not in trig: trig[n]=[(cos(T*i/n),sin(T*i/n)) for i in range(n)]
    return trig[n]
def basis(d,h):
    d=norm(d)
    side=cross(h,d)
    if side.length<.00001: side=cross(X if abs(d.x)<.8 else Y,d)
    side.normalize()
    return side,d.cross(side),d
class Geo:
    def __init__(self,top=True):
        self.top=top
        self.v=[]
        self.faces=[]
        self.ms={}
        self.mi=[]
        self.smooth=[]
        self.groups={}
    def group(self,name):
        if self.top:self.groups[name]=len(self.v)
    def add(self,verts,faces,m,sm=False):
        i=len(self.v)
        self.v.extend(verts)
        if not self.top:return
        idx=self.ms.setdefault(m,len(self.ms))
        for f in faces:
            self.faces.append(tuple(i+j for j in f))
            self.mi.append(idx)
            self.smooth.append(sm)
    def block(self,c,x,y,z,m):
        c,x,y,z=map(V,(c,x,y,z))
        self.add((c-x-y-z,c+x-y-z,c+x+y-z,c-x+y-z,c-x-y+z,c+x-y+z,c+x+y+z,c-x+y+z),
             [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m)
    def box(self,c,size,m,a=0):
        sx,sy,sz=size
        self.block(c,V((cos(a),sin(a),0))*sx*.5,V((-sin(a),cos(a),0))*sy*.5,Z*sz*.5,m)
    def loft(self,rings,m,sm=True,closed=False):
        n=len(rings[0])
        faces=[]
        if self.top:
            for i in range(len(rings) if closed else len(rings)-1):
                b=i*n
                c=(i+1)%len(rings)*n
                faces.extend((b+k,b+(k+1)%n,c+(k+1)%n,c+k) for k in range(n))
            if not closed:
                faces.append(tuple(reversed(range(n))))
                faces.append(tuple(range((len(rings)-1)*n,len(rings)*n)))
        self.add([p for row in rings for p in row],faces,m,sm)
    def profile(self,a,b,rows,m,h=Y,n=16):
        a,b=V(a),V(b)
        x,y,d=basis(b-a,h)
        self.loft([[a+(b-a)*u+x*(i*w)+y*(j*r) for i,j in circle(n)] for u,w,r in rows],m)
    def ball(self,c,r,m,n=12,rows=8,axes=(X,Y,Z)):
        x,y,z=axes
        if isinstance(r,(float,int)):r=(r,r,r)
        x,y,z=x*r[0],y*r[1],z*r[2]
        rings=[]
        for i in range(rows+1):
            a=pi*(i/rows-.5)*.996
            center=V(c)+z*sin(a)
            rings.append([center+(x*u+y*v)*cos(a) for u,v in circle(n)])
        self.loft(rings,m)
    def rod(self,a,b,r,m,r2=None,n=10):
        if r2 is None:r2=r
        a,b=V(a),V(b)
        x,y,d=basis(b-a,Z)
        self.loft([[p+(x*i+y*j)*w for i,j in circle(n)] for p,w in ((a,r),(b,r2))],m)
    def line(self,pts,r,m,n=7,loop=False):
        rings=[]
        pts=list(map(V,pts))
        x=None
        for i,p in enumerate(pts):
            d=norm(pts[(i+1)%len(pts) if loop else min(i+1,len(pts)-1)]-pts[i-1 if (i or loop) else 0])
            if x is None or abs(dot(x,d))>.999:x=basis(d,Z)[0]
            x=norm(x-d*x.dot(d))
            y=d.cross(x)
            w=r[i] if isinstance(r,(list,tuple)) else r
            rings.append([p+(x*a+y*b)*w for a,b in circle(n)])
        self.loft(rings,m,True,loop)
    def mesh(self,name):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.v,[],self.faces)
        for m in self.ms:mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index',self.mi)
        mesh.polygons.foreach_set('use_smooth',self.smooth)
        mesh.update()
        o=obj(name,mesh)
        g=list(self.groups.items())+[('',len(self.v))]
        for (part,a),(_,b) in zip(g,g[1:]):
            if b>a:o.vertex_groups.new(name=part).add(list(range(a,b)),1,'REPLACE')
        return o
def show(o,start,end):
    for t,b in ((start-1,True),(start,False),(end,False),(end+1,True)):
        for k in ('hide_render','hide_viewport'):
            setattr(o,k,b)
            o.keyframe_insert(k,frame=t)
def poses(name,start,end,make):
    # Recompute joint frames at every sampled time, including contact frames.
    frames=[i for i in range(start,end+1) if i not in holds or i==start]
    g=Geo()
    make(g,phase(start))
    o=g.mesh(name)
    show(o,start,end)
    if len(frames)==1:return o
    o.shape_key_add(name='Basis')
    count=len(g.v)
    for t in frames[1:]:
        g=Geo(False)
        make(g,t)
        assert len(g.v)==count,(name,count,len(g.v),t)
        key=o.shape_key_add(name='Pose %03d'%t,from_mix=False)
        key.data.foreach_set('co',[x for p in g.v for x in p])
        key.value=0.
        key.keyframe_insert('value',frame=t-1)
        key.value=1.
        key.keyframe_insert('value',frame=t)
        if t+1 in holds:key.keyframe_insert('value',frame=t+1)
        key.value=0.
        key.keyframe_insert('value',frame=t+1+(t+1 in holds))
    return o
def change(o,t,loc=None,scale=None,rot=None):
    if loc is not None:
        o.location=origin+V(loc)
        o.keyframe_insert('location',frame=t)
    if scale is not None:
        o.scale=scale if isinstance(scale,(tuple,list,V)) else (scale,)*3
        o.keyframe_insert('scale',frame=t)
    if rot is not None:
        o.rotation_euler=rot
        o.keyframe_insert('rotation_euler',frame=t)

# Independent shoulder, elbow, wrist and finger chains, two-part legs.
def bend(a,b,pole,L=.296,M=.254):
    a,b=V(a),V(b)
    d=norm(b-a)
    D=min(L+M-.0001,max(.07,(b-a).length))
    c=(D*D+L*L-M*M)/(2*D)
    h=V(pole)
    return a+(b-a)*(c/D)+norm(h-d*h.dot(d))*sqrt(max(.0,L*L-c*c))
def head(g,c,front,up,m,mf,k=1,n=24):
    z=norm(up)
    x=norm(cross(z,front))
    y=z.cross(x)
    # Each front is a smooth ellipsoid with ONE flat, contrasting inset.
    profile=[(-.118,.011,.018,-.032),(-.112,.038,.045,-.028),(-.091,.057,.070,-.015),
        (-.057,.071,.086,-.004),(-.014,.080,.096,0),(.025,.081,.098,.003),
        (.057,.076,.089,.006),(.084,.064,.074,.007),(.104,.045,.052,.007),(.116,.022,.029,.006),(.119,.006,.008,.006)]
    g.group('Head')
    g.loft([[c+(z*t+x*(w*i)+y*(offset+max(-.078-offset,d*j)))*k for i,j in circle(n)] for t,w,d,offset in profile],m)
    # No face relief or anatomical features.
    g.add([c+(z*(.003+.054*v)+x*(.039*u)-y*.079)*k for u,v in circle(n)],[tuple(range(n))],mf)
def torso(g,p,sr,sl,h,face,up,matpair,k=1):
    m,mf=matpair
    c=(sr+sl)*.5
    x,y,z=basis(c-p,(c-p).cross(sl-sr))
    d=c-p
    g.group('Pelvis')
    g.ball(p,(.156*k,.106*k,.119*k),m,20,12,(x,y,z))
    g.group('Waist')
    g.profile(p,c,[(.04,.137*k,.096*k),(.19,.122*k,.089*k),(.30,.112*k,.084*k),(.43,.123*k,.091*k),(.51,.133*k,.096*k)],m,y,22)
    g.group('Ribcage')
    g.profile(p,c,[(.41,.117*k,.086*k),(.47,.136*k,.099*k),(.63,.151*k,.107*k),(.79,.161*k,.11*k),
                   (.91,.169*k,.10*k),(1,.162*k,.085*k),(1.047,.117*k,.07*k),(1.09,.06*k,.055*k)],m,y,24)
    g.group('Neck')
    g.profile(c,h,[(.0,.069*k,.065*k),(.33,.049*k,.05*k),(.82,.05*k,.053*k)],m,y)
    head(g,h,face,up,m,mf,k,32)
def segment(g,a,b,r0,r1,m,bulge=1,n=14):
    g.profile(a,b,[(0,.86*r0,.86*r0),(.12,r0,r0),(.34,r0*bulge,r0*bulge),
                     (.70,.30*r0+.70*r1,.30*r0+.70*r1),(1,.86*r1,.86*r1)],m,Y,n)
def arm(g,s,e,w,m,k=1,label='R'):
    g.group(label+'.UpperArm')
    g.ball(s,.063*k,m,16,10)
    segment(g,s,e,.057*k,.039*k,m)
    g.group(label+'.Forearm')
    g.ball(e,.04*k,m)
    segment(g,e,w,.040*k,.026*k,m,1.045)
    g.group(label+'.Wrist')
    g.ball(w,.025*k,m)
def leg(g,r,knee,ankle,toe,m,k=1,label='R',back=Y):
    g.group(label+'.Thigh')
    g.ball(r,.087*k,m)
    segment(g,r,knee,.084*k,.062*k,m,1.02,18)
    g.group(label+'.Shin')
    g.ball(knee,.064*k,m,16,10)
    segment(g,knee,ankle,.056*k,.035*k,m,1.10,16)
    g.group(label+'.Foot')
    g.ball(ankle,.035*k,m)
    a=norm(toe-ankle)
    x,y,z=basis(a,back)
    g.profile(ankle,toe,[(-.24,.015*k,.019*k),(-.15,.037*k,.043*k),(.06,.041*k,.049*k),
        (.38,.044*k,.037*k),(.75,.048*k,.03*k),(.97,.04*k,.025*k),(1.05,.014*k,.015*k)],m,back,16)
def hand(g,w,d,n,m,sgn=1,k=1,spread=.14,curl=.1,gesture=False,claw=False,rest=False):
    # d aims along the middle finger, n is the back of the hand.
    d=norm(d)
    a=norm(cross(n,d))
    n=d.cross(a)
    s=a*sgn
    g.group(('R' if sgn==1 else 'L')+'.Palm')
    g.profile(w,w+d*.09*k,[(0,.024*k,.019*k),(.32,.037*k,.022*k),(.73,.043*k,.019*k),(1,.037*k,.014*k)],m,n,12)
    for j in range(4):
        f=(j-1.5)/1.5
        p=w+(d*(.090-.009*f*f)+s*(.03*f))*k
        g.group(('R' if sgn==1 else 'L')+'.Digit%d'%j)
        length=[.068,.081,.089,.082][j]*k*(1.52 if claw else 1)
        bendangle=(1.33 if j<2 else .04) if gesture else curl
        for i,u in enumerate((.43,.34,.23)):
            q=p+norm((d+s*spread*f)*cos(bendangle*(i+.45))-n*sin(bendangle*(i+.45)))*length*u
            if rest:q.z=w.z-.01-.0027*i
            r=k*(.010-.0011*i)
            g.rod(p,q,r,m,r*.85,8)
            g.ball(p,r,m,8,5)
            p=q
        g.ball(p,.007*k,m,8,5)
    q=w+(s*.023+d*.022)*k
    for i,v in enumerate((s*.024+d*.022-n*.008,s*.021+d*.025-n*.011,s*.009+d*.025-n*.008)):
        if curl>.9 or gesture:v=d*.015-s*.015-n*.017 if i else s*.021+d*.025-n*.018
        p=q+v*k
        if rest:p.z=w.z-.009-.002*i
        g.rod(q,p,k*(.016-.002*i),m,k*(.013-.002*i))
        g.ball(p,k*(.013-.002*i),m,8,5)
        q=p
def groundhand(g,w,m,k=1,fan=1,angle=0,sgn=1):
    # All five fingertip pads share the same ground height at impact.
    x=V((cos(angle),sin(angle),0))*k*sgn
    y=V((sin(angle),-cos(angle),0))*k
    z=Z*k
    p=w+y*.065-z*.042
    g.group('Contact | metacarpals')
    g.profile(w,p,[(0,.026*k,.020*k),(.43,.038*k,.019*k),(.9,.045*k,.015*k),(1,.042*k,.012*k)],m,Z,18)
    for j,(dx,dy) in enumerate([(-.085,.110),(-.056,.142),(0,.159),(.052,.144),(.098,.066)]):
        a=p+x*((j-1.5)*.020)
        if j==4:a=w+x*.019+y*.012-z*.016
        b=w+x*dx*fan+y*dy-z*.064
        g.group('Contact | digit%d'%j)
        for l,u in enumerate([.4,.75,1]):
            q=interp(p+x*((j-1.5)*.020) if j<4 else w+x*.019+y*.012-z*.016,b,u)
            q.z=b.z+(.011,.002,0)[l]*k
            r=(.011-.0011*l+(.002 if j==4 else 0))*k
            g.rod(a,q,r,m,.93*r,12)
            g.ball(a,r,m,12,6)
            a=q
        g.ball(b,.009*k,m,12,8)

# Workshop: concrete portal frames, broken floor, old racks and benches.
def debris(g,x,y,w,rng,z=0):
    ar=rng.uniform(.48,1.0)
    profile=[(.0,.88),(.26,1),(.59,.63)]
    pts=[V((a*rng.uniform(.7,1.1),b*ar*rng.uniform(.7,1.1),0)) for a,b in circle(7)]
    g.loft([[V((x,y,z))+p*w*r+Z*h*w for p in pts] for h,r in profile],rng.choice([concrete,dark,wall,clay]),False)
def shelf(g,x,y,width=1.9,angle=0):
    rng=random.Random(805)
    a=V((cos(angle),sin(angle),0))
    b=Z.cross(a)
    def part(u,v,z,w,d,h,m):
        g.box(V((x,y,z))+u*a+v*b,(w,d,h),m,angle)
    for i in (-1,1):
        for j in (-1,1):part(i*width*.48,j*.235,1.06,.046,.05,2.12,wood)
    for i in range(5):
        h=.12+i*.478
        part(0,0,h,width,.52,.042,wood)
        for j in range(4):
            if rng.random()>.61:continue
            u=width*(j-1.5)/4
            z=rng.uniform(.12,.39)
            part(u,0,h+z/2+.025,width*.215,.37,z,rng.choice([dark,clay,concrete,stone]))
            part(u,-.19,h+z*.57,width*.086,.012,.04,chalk)
def bench(g,x,y,l=1.42):
    for i in (-1,1):
        for j in (-1,1):g.box((x+i*(l*.5-.08),y+j*.26,.37),(.067,.063,.74),wood)
    g.box((x,y,.74),(l,.68,.082),wood)
    g.box((x,y,.669),(l-.09,.59,.085),clay)
    g.box((x+.27,y,.79),(.42,.28,.025),dark)
    for i in (-1,1):
        g.box((x+.27+i*.16,y,.89),(.038,.11,.18),dark)
    g.box((x+.27,y,.991),(.366,.122,.061),dark)
    for j in range(3):
        g.box((x-.30,y-.1,.803+.05*j),(.35,.23,.048),chalk if j%2 else concrete,.1*j)
# Four hand-drawn seal-paint inscriptions. No system font is required.
painted=[
    [((4,0),(6,1.3)),((2.2,2.6),(5.1,2.6),(5.1,9),(3.4,8.6)),
     ((.5,4.4),(3.4,4.4),(2.3,6.6),(.42,8.2)),((8.9,2.55),(5.85,5.2)),((5.22,3.36),(6.93,6.55),(9.33,8.22))],
    [((4.44,0),(5.06,1.58)),((.92,3.61),(.92,1.76),(9.13,1.76),(9.13,3.51)),
     ((.7,4.33),(9.4,4.33)),((5.11,4.33),(5.11,9),(3.6,8.55))],
    [((.5,3.13),(9.5,3.13)),((5.2,.32),(4.99,3.52),(3.66,6.89),(.7,9.04)),
     ((5.06,3.44),(6.79,6.86),(9.53,9.08))],
    [((.31,2.86),(3.37,2.86)),((1.96,.13),(1.96,9.32)),((1.86,3.1),(.24,6.84)),
     ((1.94,3.17),(3.37,5.26)),((3.86,.34),(5,1.88)),((8.82,.21),(7.6,1.84)),
     ((3.49,2.42),(9.6,2.42)),((6.43,.01),(6.43,4.91)),((6.13,2.68),(3.6,4.92)),
     ((6.71,2.61),(9.6,4.64)),((3.29,5.92),(9.7,5.92)),((6.34,4.8),(4.77,7.12),(9.24,9.27)),
     ((8.51,5.96),(7.23,7.92),(3.58,9.2))]
]
def column(g,x,y,w=.6,h=3.7,lettered=True):
    g.box((x,y,h*.5),(w,w,h),wall)
    g.box((x,y,.08),(w+.06,w+.06,.16),concrete)
    g.box((x,y,h-.16),(w+.07,w+.07,.32),stone)
    for a in (X,-X,Y,-Y):
        u=a.cross(Z)
        g.block(V((x,y,1.49))+a*(w*.5+.003),u*w*.17,a*.004,Z*.88,stone)
        for j in range(4):
            c=V((x,y,2.14-j*.32))+a*(w*.5+.01)
            if not lettered:
                g.block(c,u*w*.086,a*.004,Z*.013,dark)
                continue
            for stroke in painted[j]:
                b=min(.024,w*.031)
                g.line([c-u*(xx-5)*b-Z*(yy-4.5)*b*1.2 for xx,yy in stroke],b*.52,side,6)
        g.block(V((x,y,.85))+a*(w*.5+.018),u*w*.156,a*.007,Z*.037,dark)
    g.box((x+w*.24,y-w*.5-.025,1.63),(.105,.02,.28),paper)
def window(g,x,y,z,w,h,m=pane):
    g.box((x,y,z),(w,.095,h),m)
    for i in range(4):g.box((x+(i/3-.5)*w,y-.08,z),(.045,.12,h+.12),dark)
    for j in range(3):g.box((x,y-.08,z+h*(j-1)/2),(w+.06,.12,.049),dark)
    g.box((x,y-.106,z-h*.5-.047),(w+.18,.25,.09),stone)
def lamp(g,c):
    c=V(c)
    g.rod(c,c+Z*.89,.012,dark)
    g.rod(c-Z*.07,c+Z*.08,.063,ink,.053)
    g.profile(c-Z*.18,c-Z*.046,[(0,.214,.214),(.23,.196,.196),(.80,.11,.11),(1,.061,.061)],wood,n=24)
    g.ball(c-Z*.175,(.085,.085,.055),sun)
    g.rod(c-Z*.19,c-Z*.181,.212,sun,n=24)
def striplight(g,p,a=0,l=1):
    g.box(p,(l,.24,.065),dark,a)
    g.box(V(p)-.042*Z,(l-.08,.18,.032),sun,a)
    for j in [-1,1]:
        q=V(p)+.35*l*j*V((cos(a),sin(a),0))
        g.rod(q,q+Z*1.4,.008,dark)
def gap(g):
    # Two independent slab edges, with a winding, recessed void between them.
    rng=random.Random(751)
    path=[(-7,.15),(-2.16,.026),(-1.32,-.036),(-.69,.028),(-.38,.019),(-.332,.032),(-.248,-.029),(-.190,-.012),(-.135,.004),(-.045,.029),(.004,.038),(.09,.022),(.18,-.011),(.252,.018),(.33,.002),(.5,-.04),(.82,.004),(2.1,.005),(7,.04)]
    rows=[]
    for (a,x),(b,x2) in zip(path,path[1:]):
        for i in range(7):
            rows.append((a+(b-a)*i/7,interp(x,x2,i/7)+rng.uniform(-.005,.005),rng.uniform(.0035,.011)))
    for sign in [-1,1]:
        for (a,x,r),(b,y,s) in zip(rows,rows[1:]):
            v=V((x+r*sign,a,0))
            w=V((y+s*sign,b,0))
            order=(0,1,2,3) if sign==1 else (3,2,1,0)
            g.add([v,V((7*sign,a,0)),V((7*sign,b,0)),w],[order],stone)
            g.add([w,v,v-Z*.041,w-Z*.041],[order],dark)
    g.box((0,0,-.091),(14,14,.1),shade)
    for i in [0,1,3,4,5,7]:
        a=i*pi/4+.04
        p=V((cos(a)*.49,sin(a)*.49,.001))
        pts=[p]
        for j in range(1,15):
            p=p+V((cos(a),sin(a),0))*.24+V((-sin(a),cos(a),0))*rng.uniform(-.069,.069)
            pts.append(p)
        for k,(a,b) in enumerate(zip(pts,pts[1:])):
            g.block((a+b)*.5,(b-a)*.51,norm(Z.cross(b-a))*.004*(1-k/16),.0006*Z,dark)
def hall(scale=1.,cracked=True):
    g=Geo()
    if cracked:gap(g)
    else:g.box((0,0,-.1),(14,14,.2),stone)
    g.box((0,0,3.91),(12,14,.24),wall)
    g.box((0,6.45,2),(10,.25,4),dark)
    g.box((0,6.284,1.23),(1.64,.13,2.46),pane)
    for i in [-1,1]:
        g.box((4.64*i,0,1.9),(.25,13,3.8),concrete)
        g.box((1.97*i,4.86,1.86),(2.5,.24,3.72),stone)
        g.box((2.35*i,0,3.66),(.43,13,.28),concrete)
        for y in [2.28,-2.36]:
            column(g,i*(2.29 if y>0 else 2.96)*scale,y,.66)
        column(g,i*1.49,4.65,.4)
        for y in [1.73,-.46,-2.68]:shelf(g,4.14*i,y,2,pi*.5*i)
        bench(g,3.45*i,1.04)
    g.box((0,2.26,3.44),(9.25,.6,.47),stone)
    lamp(g,(0,1.51,3.328))
    rng=random.Random(148)
    for _ in range(200):
        x,y=rng.uniform(-4,4),rng.uniform(-4,4)
        if x*x+y*y<1.22 or (x*x+y*y<8.4 and rng.random()<.87):continue
        if rng.random()<.38:
            g.box((x,y,.006),(.117,.258,.008),rng.choice([paper,paper,clay,chalk]),rng.random()*T)
        else:debris(g,x,y,rng.uniform(.018,.124),rng)
    return g.mesh('Workshop | aisle and structural bays')

def radial(a):return V((cos(a),sin(a),0))
def seal(t0,t1,expanding):
    # The central impressed seal, expanding trigram bands and radial medallions
    # are independent concentric mechanisms.
    def ring(g,r,w,m,n=8,offset=O,z=.006,angle=pi/8):
        pts=[offset+radial(angle+T*i/n)*r+Z*z for i in range(n)]
        for a,b in zip(pts,pts[1:]+pts[:1]):
            d=(b-a)*.51
            g.block((a+b)*.5,d,norm(Z.cross(d))*w*.5,Z*.0016,m)
    def stripe(g,a,d,r,w,m,z=.007):
        g.block(V(a)+Z*z,d*r*.5,Z.cross(d)*w*.5,Z*.0017,m)
    def glyph(g,p,d,l):
        t=Z.cross(d)
        for j in (-1,1):
            stripe(g,p+d*l*j*.24,t,l*.64,l*.056,cream)
            stripe(g,p+t*l*j*.23,d,l*.67,l*.043,cream)
            stripe(g,p+t*l*j*.10,d,l*.37,l*.037,cream)
        stripe(g,p,t,l*.88,l*.047,cream)
        stripe(g,p,d,l*.94,l*.044,gold)
    def place(g,name,keys):
        ob=g.mesh(name)
        if not expanding:
            ob.scale=(keys[-1][1],keys[-1][1],1)
        if expanding:
            show(ob,keys[0][0],t1)
            for t in range(keys[0][0],t1+1):
                v=val(phase(t),keys)
                change(ob,t,scale=(v,v,1))
    g=Geo()
    for r in [.036,.11,.141,.306,.341]:ring(g,r,.011 if r>.3 else .006,cream,64)
    for i in range(8):
        a=i*pi/4
        d=radial(a)
        glyph(g,d*.221,d,.12)
        d=radial(a+pi/8)
        stripe(g,d*.223,d,.163,.006,cream)
        stripe(g,d*.08,d,.06,.008,gold)
    place(g,'Seal | concentric core',[(12,.10),(15,.61),(17,1),(44,1),(58,1.27),(72,1.84),(85,1.96)])
    g=Geo()
    for r in [.37,.402,.688,.728]: ring(g,r,.009 if r>.4 else .006,cream)
    for i in range(8):
        d=radial(i*pi/4)
        p=Z.cross(d)
        for j in range(3):
            v=d*(.481+j*.064)
            if (i>>j)&1:stripe(g,v,p,.251,.044,cream)
            else:
                for sg in [-1,1]:stripe(g,v+p*sg*.070,p,.112,.044,cream)
        for sg in [-1,1]: glyph(g,d*.412+p*sg*.072,d,.067)
        glyph(g,radial((i+.5)*pi/4)*.69,d,.063)
    place(g,'Seal | Eight trigrams',[(23,1.28),(26,1.224),(31,1.05),(41,1.03),(46,1.10),(51,1.32),(56,1.83),(64,2.31),(72,2.65),(84,2.72)])
    g=Geo()
    for r in [.765,.811,.831]:ring(g,r,.006,cream)
    for i in range(8):
        d=radial(i*pi/4)
        p=Z.cross(d)
        for j in range(10):glyph(g,d*.727+p*(j-4.5)*.054,d,.048)
        c=d*.91
        ring(g,.105,.007,cream,32,c)
        ring(g,.114,.003,gold,32,c)
        glyph(g,c,d,.161)
        a=radial((i+.5)*pi/4)
        stripe(g,a*.921,a,.22,.003,cream)
        glyph(g,a*.957,a,.047)
        ring(g,.027,.003,cream,10,a*.957)
    place(g,'Seal | Outer register',[(52,.99),(58,1.65),(66,2.22),(73,2.61),(82,2.68)])
def flame(g,p,d,r,m,seed):
    # Sculpted, off-axis tongues. Local bending is varied for neighbouring lobes.
    x,y,z=basis(d,Y)
    rings=[]
    for j,(t,w) in enumerate([(0,.28),(.12,.81),(.33,1),(.59,.70),(.76,.41),(.92,.21),(1,.016)]):
        center=V(p)+V(d)*t+x*(r*t*(.34+sin(t*8+seed)))+y*(r*t*.38*cos(9*t+seed))
        rings.append([center+r*w*(1+.20*sin(a*3+b*6+seed+j))*(x*a+y*b*.76) for a,b in circle(8)])
    g.loft(rings,m)
def flames_ring():
    def emit(g,t):
        r,h=track(t,[(12,.105,.04),(14,.24,.108),(16,.383,.162),(19,.58,.197),(23,.86,.16),(27,1.12,.065),(32,1.28,.004)])
        for j in range(64):
            a=j*T/64
            d=radial(a)
            q=d*r*(1+.055*sin(11*a+.62*t))
            v=h*(.65+.34*sin(6*a+.75*t)+.18*cos(17*a+.86*t))
            # Keep the forward jet lower than the five contact pads.
            if d.y<0:v*=.19+.81*abs(d.x)
            flame(g,q,Z*v+d*(.57*v+.015),min(r*.09,h*.36),[gold,core,fire][j%3],j+t*.4)
        g.line([radial(T*i/96)*r+Z*.006 for i in range(96)],.012,core,6,True)
    poses('Fire | palm wave',12,32,emit)
    def corona(g,t):
        r=val(t,[(33,.83),(45,.83),(52,1.1),(58,1.36),(65,1.94),(72,2.28),(80,2.8),(89,3.27),(98,4.03)])
        path=[]
        for j in range(100):
            d=radial(j*T/100)
            v=(.031+.016*sin(j*.65+t*.52)+.012*cos(j*3+t*.71))*min(2.,r)
            q=d*(r+.47*v)+Z*.012
            path.append(q)
            flame(g,q,d*v+Z*v*1.21,r*.014,fire if j%3==1 else cream,j+.21*t)
        g.line(path,r*.009,gold,7,True)
    poses('Fire | perimeter',33,99,corona)

# The spectral figures have open ribs, mobile shoulders, jointed arms,
# five tapered digits, and individual tapering streamers.
def spirit(g,h,c,p,side,look,arms,k,trail,t,legs=(),rib=True):
    x,y,z=basis(c-p,(c-p).cross(side))
    head(g,h,look,Z-look*dot(Z,look)/max(.001,look.length_squared),frost,fface,.91*k,16)
    g.rod(c,h,.05*k,frost,.048*k)
    g.rod(p,c,.035*k,ice,.05*k)
    g.ball(p,(.114*k,.078*k,.098*k),frost,12,8,(x,y,z))
    g.ball(c,(.174*k,.089*k,.08*k),frost,14,8,(x,y,z))
    if rib:
        for j in range(6):
            v=interp(c,p,.085+.111*j)
            w=k*(.145-.011*j)
            g.line([v+(x*a+y*b*.706+z*(.4*b*b-.24))*w for a,b in circle(16)],.014*k,frost,6,True)
    else:g.profile(p,c,[(0,.092*k,.067*k),(.24,.072*k,.053*k),(.67,.142*k,.092*k),(.9,.15*k,.089*k)],frost,y)
    for j,(s,e,w,d) in enumerate(arms):
        segment(g,s,e,.041*k,.025*k,frost,1,9)
        segment(g,e,w,.030*k,.017*k,frost,1.05,9)
        g.ball(s,.05*k,frost,10,6)
        g.ball(e,.03*k,frost,8,6)
        f=norm(d)
        a,b,_=basis(f,y+.27*z)
        g.ball(w+f*.041*k,(.041*k,.022*k,.063*k),frost,9,6,(a,b,f))
        for j in range(-2,3):
            v=w+f*.076*k+a*j*.016*k
            u=(f*(1-.086*abs(j))+a*j*.249)*k
            g.line([v,v+u*.059,v+u*.104-b*.023*k,v+u*.127-b*.059*k],
                   [k*.011,k*.009,k*.007,.001],frost,6)
    for j,(knee,ank,toe) in enumerate(legs):
        base=p+x*(j-.5)*.145*k
        segment(g,base,knee,.054*k,.037*k,frost,1,10)
        g.ball(knee,.04*k,frost,9,6)
        segment(g,knee,ank,.036*k,.019*k,frost,1.24,10)
        g.profile(ank,toe,[(-.12,.02*k,.035*k),(.29,.032*k,.042*k),(1,.033*k,.019*k)],frost,Z,10)
    for j in range(4):
        q=interp(p,c,.13*j)
        path=[q+trail*(i/9)+k*(x*(.045*j+.114*sin(i*.95+j*2+t*.2))+y*(.064*sin(i+j+t*.126)))*(i/9) for i in range(10)]
        g.line(path,[k*(.062 if j==0 else .026)*(1-i/9.15) for i in range(10)],ice if j%2 else frost,7)
def flying(g,h,target,k,t,j,reach=.5):
    f=norm(target-h)
    x=norm(cross(Z,f))
    c=h-f*.148*k-Z*.053*k
    p=c-f*.38*k+Z*.10*k
    arms=[]
    for side in [-1,1]:
        v=sin(t*.22+j*1.6+side*1.5)
        s=c+x*side*.14*k
        e=s+(f*(-.04+.113*v)+x*side*.092-Z*.204)*k
        w=e+(f*.24-x*side*.10+Z*(.103*v+.056))*k
        w=interp(w,h+f*(.26*k)+x*.11*k*side-Z*.15*k,reach*.60)
        arms.append((s,e,w,f-x*.21*side+Z*v*.17))
    spirit(g,h,c,p,x,f,arms,k,(-1.33*f+Z*(.27+.12*sin(j+t*.15)))*k,t+j,rib=False)

# 01. Frontal medium view. The two hands meet in the light.
stage(1,1,6,'The closing circle')
hall(.94,False)
for t in range(1,7):
    f=phase(t)
    View((0,0,1.25),2.79,1800,632,365+val(f,[(1,0),(3,3),(5,2)])).key(t)
def gathering(g,t):
    u=progress(t,1,5)
    c=V((0,0,1.378-.04*u))
    a=c-X*.165
    b=c+X*.165
    p=V((0,0,.903-.041*u))
    torso(g,p,a,b,c+Z*.194-Y*.025,-Y-Z*.139,Z-Y*.12,(jade,jface))
    for i in (-1,1):
        s=c+X*.165*i
        e=c+X*i*.256-Y*.165-Z*(.199+.069*u)
        w=c+X*i*.123-Y*.331-Z*(.093+.094*u)
        arm(g,s,e,w,jade,1,str(i))
        hand(g,w,V((-i,-.26,.36)),V((0,-1,.25)),jade,-i,1,.10,1.04)
        r=p+.091*i*X
        leg(g,r,r-.441*Z,r-.832*Z,r-.87*Z-.17*Y,jade,1,str(i),Z)
    q=c-Y*.387-Z*(.06+.10*u)
    g.ball(q,.058,core,18,10)
    for j in range(13):
        v=X*cos(j*T/13)+Z*sin(j*T/13)
        flame(g,q,v*(.079+.018*sin(j+t)),.017,gold if j%3==0 else cream,j+t)
poses('Jade | gathering',1,6,gathering)
def gathering_spirits(g,t):
    view=views[t]
    for i,(u,v,dep) in enumerate([(104,141,-.38),(387,273,-.52),(428,463,-.68),(1259,63,-.26),(835,264,-.51),(1104,326,-.58),(777,457,-.75)]):
        s=1 if u<640 else -1
        h=view.at(u+s*6*(t-1),v+2*(t-1),dep)
        f=norm(V((s,(.65 if v>400 else -.36),(348-v)/312)))
        x=norm(cross(Z,f))
        c=h-f*.159-.055*Z
        p=c-f*.38-Z*(.21 if v>400 else -.018)
        arms=[]
        for j in [-1,1]:
            a=c+x*j*.12
            e=a+V((s*.056,-.048*j,-.111+.058*j))
            w=e+V((s*.081,.126*j,.158 if v>400 else .052))
            arms.append((a,e,w,f+Z*(.61 if v>400 else -.51)))
        spirit(g,h,c,p,x,f,arms,.76,-f*.89+Z*.21,t+i,rib=False)
    for i,(u,v,dx,dy) in enumerate([(421,99,-.2,-.9),(777,152,.2,-.9),(995,84,.45,-.9),(581,88,.9,.4),(487,294,.85,-.43),(719,255,.98,.2),(324,505,.27,.9),(918,471,-.42,.94)]):
        c=view.at(u+7*sin(t*.54+i),v+(4 if i%2 else -3)*t,-.26-.05*i if i<6 else -.955)
        x=norm(V((dx,.35*sin(i+t*.32),dy)))
        y=norm(cross(-Y,x))
        g.block(c,x*.059,y*.027,x.cross(y)*.002,paper)
        g.block(c-Y*.004,x*.041,y*.004,x.cross(y)*.002,side)
        if i in [0,1,2,6,7]:
            for j in [-1,0,1]:
                flame(g,c+X*.024*j-Y*.012,Z*(.117+.046*sin(t*.81+i+j)),.029,cream if not j else fire,t+j)
poses('Convergence | seven figures and airborne paper',1,6,gathering_spirits)

# 02. Floor-level plate through to a high, almost full-turn orbit.
stage(2,7,99,'The palm print')
hall()
route=[ # t, distance, focal px, palm x,y, azimuth, elevation, bank
 (7,.663,1020,609,441,0,10,0),(19,.677,1020,610,438,0,10.6,0),
 (22,.731,1020,610,428,0,11.6,0),(26,.857,1020,616,408,0,13,0),
 (28,.942,1010,611,400,1,13,2),(30,1.064,1010,603,390,4,14,5),
 (33,1.260,1030,577,361,13,17,13),(36,1.49,1080,556,342,30,22,17),
 (39,1.75,1120,542,310,56,31,15),(41,1.91,1150,546,285,80,35,10),
 (43,2.09,1160,577,269,110,40,3),(45,2.308,1160,633,276,157,43,-3),
 (46,2.36,1150,665,298,177,47,-3),(48,2.38,1130,719,321,204,46,-3),
 (50,2.38,1110,750,335,226,44,-2),(52,2.48,1070,759,331,241,41,-2),
 (55,2.628,1030,763,329,261,36,-3),(58,2.898,1000,752,343,282,35,-4),
 (61,3.305,986,721,368,302,34,-2),(64,3.858,970,686,388,322,34,0),
 (67,4.412,950,659,394,334,34,0),(70,4.967,935,642,387,348,34,0),
 (73,5.40,925,637,376,357,34,0),(76,5.68,922,636,368,360,34,0),
 (80,5.94,920,637,362,360,34,0),(84,6.14,915,636,361,360,34,0),
 (89,6.41,910,637,357,360,34,0),(98,6.735,910,639,354,360,34,0)]
for i in range(7,100): View(O,*track(phase(i),route)).key(i)
def imprint(g,p,rx,ry,a=0):
    # Subtle broad occlusion on the support plane, under the planted pads.
    for k,m,z in [(1.,soft,.00021),(.79,base,.0004)]:
        x,y=radial(a),radial(a+pi*.5)
        g.add([V((p.x,p.y,z))+x*(i*rx*k)+y*(j*ry*k) for i,j in circle(32)],[tuple(range(32))],m)
def kneeling(g,t):
    dz=val(t,[(7,.15),(9,.112),(10,.058),(11,.021),(12,0)])
    handz=val(t,[(7,.60),(9,.374),(10,.204),(11,.028),(12,0)])
    drive=progress(t,39,67)
    p=V((-.012,.607,.327+dz))
    imprint(g,V((.185,.275,0)),.049,.128,.26)
    imprint(g,V((-.135,.327,0)),.075,.113)
    imprint(g,V((-.105,.756,0)),.047,.068)
    imprint(g,V((-.001,-.001,0)),.103*max(.0001,progress(t,10,12)),.092*max(.0001,progress(t,10,12)))
    sr=V((-.092,.228,.576+dz))
    sl=V((.196,.389,.629+dz+.027*drive))
    h=V((.073,.15,.722+dz-.024*drive))
    torso(g,p,sr,sl,h,V((-.129,-.66,-.82)),V((-.12,-.62,.78)),(jade,jface))
    leg(g,p-.086*X,V((-.147,.30,.064+dz)),V((-.099,.714,.077)),V((-.123,.793,.028)),jade,1,'R',Z)
    leg(g,p+.096*X,V((.218,.209,.454+.039*dz)),V((.164,.36,.057)),V((.212,.179,.028)),jade,1,'L',Z)
    w=V((-.009,.069,.074+handz))
    e=bend(sr,w,(-.36,.94,-.28))
    arm(g,sr,e,w,jade)
    groundhand(g,w,jade,1,1.-.4*progress(handz,0,.28))
    w2=sl+norm(V(track(t,[(7,.84,.29,.18),(39,.84,.29,.18),(43,.78,.24,.231),(46,.86,.144,.249),(50,.68,.501,.21),(56,.44,.74,.16),(65,.302,.95,.292)])))*.527
    e2=bend(sl,w2,(.26,-.14,-.51))
    arm(g,sl,e2,w2,jade,1,'L')
    hand(g,w2,w2-e2+Z*.12,-Y+X*.3+Z*.812,jade,-1,1,.28,.043)
poses('Jade | impact, planted knee and outstretched arm',7,12,kneeling)
poses('Jade | held pose',13,38,kneeling)
poses('Jade | weight shift',39,67,kneeling)
poses('Jade | brace',68,99,kneeling)
seal(12,99,True)
flames_ring()
def surge(g,t):
    # Rays converge on the hand; leave clear space for her upstage arm.
    for i in range(25):
        a=i*T/25
        p=progress(t,88,98)
        d=norm(radial(a)+Z*(.33+.43*sin(a*9)))
        flame(g,Z*.059,d*(.04+p*(.66+.22*sin(i+.47*t))),p*.074+.003,core if i%2 else cream,t*.3+i)
    g.ball(Z*.09,.023+.396*p,core)
poses('Seal | flash',88,99,surge)
def inbound(g,t):
    view=views[84]
    for j,(u,v,dep) in enumerate([(309,294,.01),(358,190,.45),(498,179,.75),(577,132,1.17),(716,145,1.03),(891,155,.5),(976,210,.29),(818,334,-1.10)]):
        point=view.at(u,v,dep)
        target=Z*.28
        d=norm(point-target)
        f=val(t,[(67,2.04),(70,1.76),(74,1.43),(78,1.21),(84,1.0),(91,.665),(98,.43)])
        h=target+(point-target)*f+Z*(.038*sin(t*.31+j))
        flying(g,h,target,1.135,t,j,.38)
poses('Eight apparitions | dive',66,99,inbound)

# 03. Reverse through the archway. Three near figures and the swarm
# beyond. The lateral pulse precedes the front three separate ignitions.
stage(3,100,139,'Blast in the centre aisle')
hall(1.02)
seal(100,139,False)
for i in range(100,140):
    t=phase(i)
    r=val(t,[(100,8.06),(105,7.72),(111,7.27),(117,6.89),(124,6.25),(132,5.71),(139,5.30)])
    View((0,0,1.285),r,1070,641,369,el=.9).key(i)
def distant(g,t):
    p=Z*.90
    c=Z*1.364
    sr=c-X*.164
    sl=c+X*.164
    torso(g,p,sr,sl,c+Z*.199,-Y,Z,(jade,jface))
    for i in (-1,1):
        r=p+X*.09*i
        ankle=V((i*.108,0,.054))
        leg(g,r,r-Z*.43-.065*Y,ankle,ankle-.168*Y-.022*Z,jade,1,str(i),Z)
        s=c+X*.164*i
        w=V((.032*i,-.39,1.284+.09*i))
        arm(g,s,bend(s,w,(i*.78,.12,-.9)),w,jade,1,str(i))
        hand(g,w,V((-.1*i,-.2,1)),X*i,jade,-i,.91,.07,.64,True)
poses('Jade | behind flare',100,139,distant)
def rearspirits(g,t):
    for i in range(5):
        sign=1 if i%2==0 else -1
        h=V((sign*(.25+i*.153),.29-.25*i,1.17+.105*cos(i*1.7)))
        h.x*=1.-.052*(t-100)
        flying(g,h,Z*1.18,.95,t,i)
poses('Receding silhouettes',100,108,rearspirits)
def nearest(g,t):
    u=progress(t,101,109)
    v=progress(t,106,113)
    p=V((.224-.103*u,-4.27+.31*u,.907-.059*v))
    c=p+Z*(.578+.055*v)-X*.073+Y*(.133-.280*v)
    h=c+Z*.198+Y*(.121-.186*v)
    arms=[]
    legs=[]
    for j in [-1,1]:
        s=c+X*j*.18
        e=s+X*j*(.156+.077*v)-Z*(.25-.115*v)+Y*.067
        w=e-X*j*(.013-.143*v)-Z*(.22-.464*v)+Y*(.057-.19*v)
        arms.append((s,e,w,V((j*(.395-.09*v),.25,-1+2.1*v))))
        an=p+X*(j*.166-.042)-Z*(p.z-.047)+Y*(.31*j*u-.116)
        an.z+=.105*sin(u*pi) if j==1 else 0
        kn=p+X*(j*.096-.028)+Y*(.17+j*.091)-Z*.407
        legs.append((kn,an,an+Y*.19-Z*.024))
    spirit(g,h,c,p,X,Y+Z*(.18*v),arms,1.135,V((.29,-.83,-.51)),t,legs)
    offsets=[(len(g.v),p)]
    for j in (-1,1):
        p=V((j*(1.261-.359*u+.11*v),-3.49+.255*u,.806+.041*u))
        c=p+Z*(.53+.055*v)-X*j*(.269-.219*v)+Y*(.123-.114*v)
        h=c+Z*.193-X*j*(.103-.116*v)
        x=norm(X*.586+Y*j*.811)
        arms=[]
        legs=[]
        for a in [-1,1]:
            s=c+x*.165*a
            if a==-j:
                e=s+V((-.128*j,-.071,-.196+.106*v))
                w=e+V((-.246*j,.021,.079+.140*v))
                d=-X*j+Z*(.02+.63*v)
            else:
                e=s+V((.234*j,.081,-.132))
                w=e+V((.24*j,.071,-.12+.318*v))
                d=X*j-Z*(.53-1.23*v)
            arms.append((s,e,w,d))
            step=u if a==-j else 0.
            an=V((j*(1.29-.29*step)+a*(.104+.129*u),p.y+.05*a,.053+.157*sin(step*pi)))
            knee=interp(an,p,.49)-X*j*(.05+.107*u)+Y*.095+Z*.03
            legs.append((knee,an,an-X*j*.15+Y*.089-Z*.032))
        spirit(g,h,c,p,x,-X*j+.481*Y,arms,1.015,V((j*1.04,-.87,-.50+.19*sin(.28*t))),t+j,legs)
        offsets.append((len(g.v),p))
    # The lower limbs vanish last. Narrow their contours as the fire takes over.
    if t>115:
        f=progress(t,115,123)
        a=0
        for b,center in offsets:
            for j in range(a,b):
                g.v[j]=interp(g.v[j],center,f*(.72+.28*f))
            a=b
poses('Ribbed figures | recoil',100,122,nearest)
def blast(g,t):
    grow=val(t,[(100,.23),(104,.48),(108,.93),(115,1.28),(122,1.62),(132,.21),(139,.005)])
    for i in range(32):
        d=radial(i*2.39)
        q=V((0,-.72,1.14))+d*.35*grow
        u=norm(d*(.5+.4*cos(i)) + Z*sin(i*5.245+t*.213))
        flame(g,q,u*(.61+.53*abs(sin(i*1.92+.45*t)))*grow,.221*grow,[cream,core,gold,fire][i%4],i+t*.25)
    g.ball(V((0,-.7,1.21)),.423*grow,core)
    w=progress(t,103.7,106.75)
    for j in [-1,1]:
        path=[]
        for i in range(40):
            path.append(V((j*i*.128*w,-2.12-.038*i,1.39+.004*i+.048*w*sin(i*2+t*.91)+.063*w*sin(i*.45))))
        g.line(path,[max(.001,w*.093*(1+.30*cos(i*2.4+t))) for i in range(40)],gold)
        g.line([p-Y*.069*w for p in path],max(.0001,.048*w),core)
poses('Wave | horizontal breakout',100,129,blast)
def disintegration(g,t):
    rng=random.Random(901)
    for j in [-1,0,1]:
        c=V((.123 if not j else j*1.02,-4.17 if not j else -3.48,1.24))
        dt=t-109-abs(j)
        u=progress(dt,0,6)
        size=val(dt,[(0,.001),(1,.104),(3,.44),(7,.73),(12,1.0),(16,1.11),(21,.74),(26,.2),(30,.005)])
        for i in range(47):
            a=rng.uniform(0,T)
            d=norm(V((cos(a),rng.uniform(-.7,.7),sin(a)+.21)))
            r=rng.uniform(.56,1.42)
            p=c+u*d*(.141+.012*dt)*r+Z*(dt*.008)-Y*max(0,dt-11)*.043
            flame(g,p,d*(.47+sin(i+t*.455)*.132)*size+Z*.32*size,rng.uniform(.076,.206)*size,[fire,gold,cream,core,fire][i%5],i+t*.23)
        for i in range(12):
            rig=(.0001+progress(dt,4,9))*(1.-progress(dt,16,25))
            q=c+V((.29*sin(i*2.12),-.18+.14*cos(i*1.706),-.38-rig*.74+.32*(i%3)))
            flame(g,q,(Z*.65+X*(.133*sin(t*.5+i)))*rig,.112*rig,gold if i%2 else fire,t*.23+i)
        # Clusters follow the three break-up centres and billow out of the aisle.
        w=progress(dt,5,21)
        for i in range(31):
            a=rng.uniform(0,T)
            d=V((cos(a),rng.uniform(-.521,.431),sin(a)))
            r=rng.uniform(.061,.183)*(.011+w)
            p=c+d*(.12+.88*progress(dt,6,30))*rng.uniform(.5,1.37)
            p+=Z*.012*dt+Y*.05
            g.ball(p,(r,r*.87,r*(1.17+sin(t*.32+i)*.16)),[ash,dust,shade,ash][i%4],9,6)
        # Retain a V-shaped silhouette through the peak.
        for i in range(52):
            a=(i%26)/26
            e=1 if i<26 else -1
            onset=progress(dt,2,7)*(1.-progress(dt,14,23))
            r=rng.uniform(.018,.065)*(.001+onset)
            p=c+V((e*a*.579,-.38,.59*a*a-.041))
            p+=V((rng.uniform(-.074,.074),rng.uniform(-.053,.053),rng.uniform(-.09,.09)))
            p+=V((rng.uniform(-.08,.08),-.021,rng.uniform(-.077,.062)))*max(dt-12,0)
            g.ball(p,(r*.93,r,r*1.09),ash if i%4 else ink,7,5)
        for i in range(150):
            a=rng.uniform(0,T)
            v=V((cos(a),rng.uniform(-1,.55),sin(a)))*rng.uniform(.026,.129)
            sec=max(.0,dt-rng.uniform(0,10))
            p=c+v*sec-Z*.0022*sec**2
            scale=rng.uniform(.005,.024)*(.011+min(sec,1))
            rot=Q(norm(v),t*rng.uniform(.12,.32))
            g.block(p,rot@X*scale,rot@Y*scale*.33,rot@Z*scale*rng.uniform(1,2.37),[cream,core,gold,ash,paper,fire][i%6])
    # Delayed embers in front of the smoke, with a falling ballistic component.
    for i in range(246):
        a=rng.uniform(0,T)
        d=V((cos(a),rng.uniform(-.32,.17),sin(a)))
        sec=max(.0,t-rng.uniform(108,129))
        p=V((.05,-4.70,1.1))+d*(rng.uniform(.022,.117)*sec+.02)+Z*(.019*sec-.0011*sec*sec)
        r=rng.uniform(.003,.015)*min(1,sec*.4)
        if i%7==0:
            flame(g,p+Y*.074,Z*r*6+d*r*3,r*1.63,fire if i%3 else gold,i+t*.34)
        else:
            ang=t*.25+i
            g.block(p,radial(ang)*r,radial(ang+pi/2)*r*.61,Z*1.53*r, [cream,core,gold,ink,paper][i%5])
poses('Airborne ash, flashes and fragments',109,139,disintegration)

# A deeper bank of ash fills the gaps left as the frontal cloud passes.
# The two lobes part slightly, exposing only a sliver of the centre aisle.
def drift(g,t):
    rng=random.Random(623)
    f=progress(t,118,135)
    for j in [-1,1]:
        for i in range(35):
            a=i//7
            b=i%7
            x=j*(.106+a*.373+.268*progress(t,131,139)+rng.uniform(-.110,.110))
            y=rng.uniform(-3.34,-2.38)-.19*f
            z=.068+b*.329+rng.uniform(-.144,.144)+.237*f
            port=.079*f*sin(i*3.17+.132*t)
            c=V((x+j*port,y,z))
            r=rng.uniform(.253,.418)*(.01+progress(t,119+rng.random()*6,131))
            g.ball(c,(r*1.06,r*.84,r*(1.09+.14*cos(.42*t+i))),[ash,shade,ash,dust,ink][i%5],10,7)
    for i in range(12):
        a=i*2.39
        r=val(t,[(118,.001),(126,.038),(132,.061),(138,.018),(139,.013)])
        p=V((.21*cos(a)*f,-4.78+.055*sin(i),1.212+.088*sin(a)*f))
        flame(g,p,Z*(r*(3.4+sin(.58*t+i)))+X*cos(a)*r*1.6,r,fire if i%3 else gold,t*.29+i)
poses('Smoke | wake of the fire',118,139,drift)


# 04. Close tracking view: uncross, dip into a run, alternating arm swings.
stage(4,140,174,'Turn and sprint')
g=Geo()
g.box((0,2.85,1.75),(7,.19,3.5),concrete)
g.box((0,0,-.1),(7,7,.2),stone)
window(g,-.12,2.701,1.91,1.19,1.38)
column(g,-.758,1.925,.456)
shelf(g,1.253,2.30,1.49)
bench(g,1.31,1.66)
g.mesh('East wall | pillar, rack and window')
for i in range(140,175):
    t=phase(i)
    x=val(t,[(140,0),(149,.057),(156,.119),(164,.15),(174,.19)])
    v=val(t,[(140,356),(150,354),(158,311),(169,276),(174,271)])
    View((x,0,1.456),1.60,1970,640,v,el=-1).key(i)
def runner(g,t):
    view=views[t]
    u,v,yaw,roll,pitch=track(t,[
    (140,613,182,34,0,-3),(144,637,198,36,0,-1),(147,661,203,39,1,-2),
    (150,696,222,39,2,-3),(151,697,258,38,4,-4),(153,699,313,36,7,-5),
    (155,710,366,35,8,-4),(156,702,380,34,7,-5),(157,678,363,33,6,-5),
    (158,653,342,32,5,-5),(160,618,324,31,2,-2),(162,627,332,30,2,-3),
    (164,652,307,32,2,-3),(166,699,263,34,4,-4),(168,694,257,32,4,-4),
    (169,684,267,29,4,-4),(170,657,277,23,4,-4),(171,613,268,19,2,-3),
    (172,548,252,14,0,-4),(173,485,237,13,-1,-4),(174,454,233,16,-3,-2)])
    depth=val(t,[(140,0),(147,.028),(156,.038),(162,.053),(167,.025),(174,-.043)])
    h=view.at(u,v,depth)
    f=rad(yaw)
    face=V((sin(f),-cos(f),sin(rad(pitch))))
    up=V((sin(rad(roll)),sin(rad(pitch)),1))
    run=progress(t,145,155)
    lean=val(t,[(140,.00),(150,.039),(156,.145),(163,.106),(169,.128),(174,.04)])
    yawbody=rad(val(t,[(140,24),(145,33),(150,21),(157,-6),(160,17),(164,46),(167,40),(172,-14),(174,-11)]))
    x=radial(yawbody)
    c=h-Z*(.198-.035*run)+Y*(.038+.059*run)-X*(lean*.441)
    p=c-Z*.44+Y*lean-X*lean*.44
    sr=c-x*.161
    sl=c+x*.161
    torso(g,p,sr,sl,h,face,up,(jade,jface))
    # Wrist targets measured in the moving view, projected onto the arm plane.
    wr=track(t,[(140,850,423,-.31),(141,885,506,-.31),(142,898,648,-.30),(144,794,878,-.29),
        (147,521,1062,-.13),(151,301,1125,.063),(156,187,1020,.186),(158,125,887,.261),
        (160,296,1058,.082),(162,494,1030,-.174),(163,691,796,-.3),(164,735,602,-.365),
        (165,766,597,-.373),(166,770,687,-.341),(167,716,900,-.24),(169,405,1067,-.06),
        (171,206,900,.154),(173,125,873,.195),(174,161,938,.131)])
    wl=track(t,[(140,845,590,-.105),(141,840,655,-.096),(143,906,849,-.136),(146,930,1061,.091),
        (151,1011,1119,.21),(155,974,943,-.082),(156,906,742,-.207),(157,864,610,-.232),
        (158,790,701,-.195),(159,841,886,-.197),(162,854,1104,.124),(165,913,994,.319),
        (168,965,930,.098),(169,850,900,-.125),(170,764,667,-.212),(171,689,540,-.253),
        (172,580,546,-.238),(173,494,670,-.219),(174,454,882,-.159)])
    for s,j,wrist in ((sr,1,wr),(sl,-1,wl)):
        w=view.at(*wrist)
        if (w-s).length>.547:w=s+norm(w-s)*.547
        pole=V((-j*.48,.57,-1))
        if j==1 and t>=151:
            swing=max(0.,1.-abs(t-157)/4,1.-abs(t-172)/4)
            pole=interp(pole,V((-.97,.26,.55)),swing)
        e=bend(s,w,pole)
        arm(g,s,e,w,jade,1,str(j))
        if t<145:
            d=V((.54,-.24,.86-.34*progress(t,140,143))) if j>0 else V((-1,-.16,.17))
            hand(g,w,d,(-.5,-.93,.1),jade,j,1,.063,1.03,j>0)
        else:
            d=norm(w-e)+V((.2*j,-.03,.225))
            hand(g,w,d,(-j*.86,-.4,.16),jade,j,1,.08,.237)
poses('Jade | upper body and hands',140,174,runner)

# 05. Follow the blue wave. Layout is a continuous hall from the figure
# on the right, past the central light and jamb, to the pair of windows.
stage(5,175,217,'Crescent crossing the workshop')
# Frame, horizontal travel of the distant figure in pixels, vertical framing,
# and distance to the starting depth plane.
sweep=[(175,723,358,1.94),(176,757,358,1.99),(178,785,364,2.035),
       (179,792,372,2.11),(180,831,377,2.22),(181,859,384,2.34),
       (182,891,389,2.46),(184,924,392,2.51),(187,966,398,2.56),
       (192,1019,406,2.61),(196,1086,406,2.65),(199,1161,405,2.70),
       (201,1272,401,2.75),(203,1338,394,2.75),(204,1407,389,2.75),
       (206,1535,382,2.75),(207,1625,379,2.75),(208,1726,372,2.75),
       (210,1948,362,2.74),(211,2148,351,2.74),(212,2392,342,2.74),
       (214,2828,335,2.73),(215,3512,335,2.71),(216,3640,355,2.71)]
for i in range(175,218):
    t=phase(i)
    u,v,r=track(t,sweep)
    View(((640-u)*r/1500,0,1.332),r,1500,640,v,el=-1.3).key(i)
g=Geo()
g.box((-3.2,2.17,1.93),(14,.13,3.86),concrete)
g.box((-3.2,0,-.1),(14,6,.2),stone)
window(g,-3.79,.472,1.69,1.14,.86,sun)
window(g,-6.30,1.05,1.55,1.32,1.04,pane)
column(g,-5.05,1.34,.424,lettered=False)
column(g,-2.31,.75,.486,lettered=False)
g.box((-2.31,.474,1.43),(.28,.098,.182),dark)
bench(g,-3.8,1.027,1.76)
bench(g,-1.924,1.41,1.58)
shelf(g,-1.08,1.67,1.03)
striplight(g,(-1.62,.684,2.011),.77,.626)
for j in range(3):
    g.rod((-3.88,-.49,.903+.072*j),(-3.88,-.49,.97+.072*j),.077,chalk,n=18)
g.box((-3.91,-.463,.846),(1.1,.58,.1),wood)
for j in [-1,1]:
    g.box((-3.91+j*.46,-.463,.406),(.065,.51,.821),wood)
# Branching cracks on the wall, behind the right-hand silhouette.
rng=random.Random(271)
for j in range(9):
    a=j*T/9
    pts=[V((.37,2.094,1.489))]
    for k in range(9):
        a+=rng.uniform(-.53,.53)
        pts.append(pts[-1]+V((cos(a),0,sin(a)))*.23)
    g.line(pts,[.017-.0016*i for i in range(10)],dark,5)
g.mesh('North wall | split plaster, lights, tables and windows')
def guardian_points(t):
    u,v,r=track(t,sweep)
    # Screen controls on the -Y side of the actor. A single moving grip,
    # its companion hand and the two prop silhouettes are baked separately.
    px,py=track(t,[(175,469,431),(176,335,332),(178,309,261),(179,337,240),
                   (180,441,212),(181,508,211),(182,565,224),(184,596,223),
                   (187,644,228),(192,678,231),(196,742,232),(201,921,236),
                   (206,1169,231),(210,1557,217)])
    a=views[t].at(px,py,-.21-.16*progress(t,175,181))
    b=V((.143+.015*sin((t-175)*.12),-.21,1.089+.029*progress(t,175,181)))
    return a,b
def guardian(g,t):
    k=1.14
    p=V((.046,0,.994))
    c=V((-.015,.006,1.481))
    sr=c+V((-.191,.083,.007))
    sl=c+V((.182,-.095,-.008))
    h=c+V((-.085,-.082,.159))
    torso(g,p,sr,sl,h,(-.642,-.8,-.34),(-.134,-.247,1),(plum,pface),k)
    for j in (-1,1):
        hip=p+X*.105*j
        knee=p+V((j*.308-.045,-.174*j,-.426))
        ankle=p+V((j*.44,.036*j,-.924))
        leg(g,hip,knee,ankle,ankle+V((-.17,-.109,-.034)),plum,k,str(j),Z)
    a,b=guardian_points(t)
    for j,(s,q) in enumerate(((sr,a),(sl,b))):
        d=norm(q-s)
        w=q-.055*d+Z*.023
        e=bend(s,w,V((-.85 if not j else 1,.27,.23 if not j else .041)),.336,.294)
        if not j:
            guide=interp(s,w,.53)+V((.025,.181,-.01))
            e=interp(e,guide,progress(t,175,178))
        arm(g,s,e,w,plum,k,str(j))
        hand(g,w,d,V((-.11,-.99,.67)),plum,1 if not j else -1,k,.03,1.235)
poses('Garnet | braced stance',175,210,guardian)
def emblem(g,t):
    a,b=guardian_points(t)
    u=progress(t,178,181)
    d=norm(b-a)
    e=norm(interp(d,V((-.97,-.09,.19)),u))
    g.rod(a-e*.139,a+e*.081,.022,ink)
    g.rod(a+e*.071,a+e*.083,.048,paper,n=24)
    g.rod(b-X*.028,b+V((.48,.015,-.142)),.03,ink,.025)
    g.rod(b-X*.046,b-X*.017,.039,steel,n=18)
    if t<=178:tip=b-V((.077 if t==178 else 0,-.036,0))
    else:
        v=views[t]
        u1,v1=track(t,[(179,421,423),(180,211,316),(181,178,203),(182,205,177),
          (184,237,156),(187,284,162),(192,333,167),(196,365,173),(201,541,183),
          (206,819,187),(210,1174,191)])
        tip=v.at(u1,v1,-.397)
    start=a+e*.083
    mid=interp(start,tip,.5)
    if t==179:mid-=.182*X
    elif t==180:mid-=.083*X-Z*.065
    else:mid+=Z*(.042 if t>=181 else -.036)
    pts=[interp(interp(start,mid,i/19),interp(mid,tip,i/19),i/19) for i in range(20)]
    g.line(pts,[.014*(1-(i/19)**6)+.001 for i in range(20)],steel,10)
    g.line([p-Y*.011 for p in pts],[.006*(1-(i/19)**4)+.001 for i in range(20)],cyan,8)
poses('Garnet | paired props',175,210,emblem)
def ripple(g,v,left,top,right,bottom,thick,dep,tilt=0,drift=0,skew=0,finish=1):
    # The raised crescent has a narrow pale lip and a fuller blue inner edge.
    # Both ends taper. Curvature in depth changes the overlap with the actors.
    path=[]
    rr=[]
    for j in range(57):
        a=j/56*pi*finish-pi*.5
        s,c=sin(a),max(0.,cos(a))
        x=left+(right-left)*(1-c)+skew*s
        y=interp(top,bottom,.5*s+.5)+tilt*c
        z=dep-drift*s
        p=v.at(x,y,z)
        path.append(p)
        rr.append((.45+thick*c**1.32)*(.53+.52*c)*(v.r+z)/v.f*(1.-(j/56)**9 if finish<1 else 1))
    g.line(path,rr,blue,12)
    g.line([p-(v.x*.428+v.back*(-.766))*r for p,r in zip(path,rr)],[.60*i for i in rr],cyan,10)
def wave(g,t):
    p=track(t,[(179,365,240,832,491,4,-.224,-31,.077,13),
        (180,261,226,885,531,6,-.227,-46,.121,121),
        (181,216,211,881,528,12,-.261,-42,.141,109),
        (182,182,205,876,524,16,-.27,-31,.15,111),
        (187,149,203,857,525,21,-.289,-21,.16,121),
        (192,109,202,868,529,25,-.32,-13,.17,125),
        (196,79,200,869,536,27,-.35,-9,.17,127),
        (201,32,196,915,567,32,-.36,-5,.18,126),
        (206,21,186,1070,598,41,-.42,1,.18,152),
        (210,1,166,1146,605,46,-.469,0,.19,151),
        (212,-30,123,1268,524,47,-.465,-4,.17,175),
        (214,-382,112,1087,497,33,-.521,-12,.15,53),
        (215,16,364,574,505,17,-.62,3,.047,147),
        (216,156,364,531,481,11,-.68,7,.04,64)])
    ripple(g,views[t],*p)
poses('Wave | track over worktables',179,217,wave)
def reentry(g,t):
    view=views[t]
    u,v=track(t,[(214,-245,79),(215,544,87),(216,621,134)])
    h=view.at(u,v,-1.243)
    c=h-Z*.211+Y*.055
    p=c-Z*.447+X*.033
    sr=c-X*.103-Y*.122
    sl=c+X*.103+Y*.122
    torso(g,p,sr,sl,h,(.88,-.56,.08),(.042,.024,1),(jade,jface))
    for j,s in enumerate([sr,sl]):
        e=s+V((.031 if not j else -.036,-.04,-.282))
        w=e+V((.194 if not j else .035,.0,-.137 if not j else -.236))
        arm(g,s,e,w,jade,1,str(j))
        hand(g,w,w-e,-Y,jade,1 if not j else -1)
poses('Jade | by the windows',214,217,reentry)

# 06. Low return angle. The crest crosses in front of her raised arm,
# then clears her head as she loses balance.
stage(6,218,224,'Under the arc')
g=Geo()
g.box((0,1.978,1.81),(8,.126,3.62),concrete)
window(g,.298,1.81,1.937,1.19,.94,pane)
window(g,-1.85,1.81,1.925,1.16,.945,pane)
column(g,1.033,1.193,.422,lettered=False)
column(g,-1.12,1.193,.36,lettered=False)
shelf(g,-.798,1.45,.81)
striplight(g,(-.494,.561,1.963),-.792,.51)
g.mesh('Low bay | fluorescent fixture and casements')
for i in range(218,225):
    t=phase(i)
    dx,v,r=track(t,[(218,0,353,1.65),(219,-.049,363,1.68),(220,-.116,364,1.716),(222,-.423,334,1.87),(223,-.615,301,1.92)])
    View((dx,0,1.376),r,1390,640,v,el=-11,bank=-4).key(i)
def recoil(g,t):
    v=views[t]
    hu,hv,lean,yaw=track(t,[(218,443,195,.28,25),(219,388,215,.39,17),(220,388,232,.46,5),(222,436,197,.31,-13),(223,537,169,.047,-21)])
    h=v.at(hu,hv,.006)
    f=V((sin(rad(yaw)),-cos(rad(yaw)),.25+.38*progress(t,218,222)))
    up=norm(V((-lean,.17+.27*progress(t,218,222),1)))
    c=h-up*.206-.043*Z
    p=c-up*.447
    x=norm(V((1,.39-.57*progress(t,218,223),lean*.67)))
    sr=c-x*.163
    sl=c+x*.163
    torso(g,p,sr,sl,h,f,up,(jade,jface))
    wr=track(t,[(218,511,415,-.366),(219,432,361,-.392),(220,359,318,-.422),
        (222,338,239,-.397),(223,242,223,-.319)])
    wl=track(t,[(218,799,698,-.012),(219,739,616,-.062),(220,739,592,-.088),
        (222,835,454,-.145),(223,937,218,-.115)])
    for j,s,wrist in ((1,sr,wr),(-1,sl,wl)):
        w=v.at(*wrist)
        e=bend(s,w,(-j*.66,-.24,-.88))
        if j<0:e=interp(e,interp(s,w,.5)+V((.008,-.133,-.015)),.82)
        arm(g,s,e,w,jade,1,str(j))
        if j==1:
            d=V(track(t,[(218,.89,-.21,.37),(219,.75,-.32,.57),(220,.39,-.38,.87),(222,.101,-.29,1),(223,.10,-.33,.921)]))
            hand(g,w,d,(-.34,-.87,.23),jade,1,1,.09,.16+.93*progress(t,218,220))
        else:
            hand(g,w,norm(w-e)+V((-.14,0,0)),(-.12,-.91,.35),jade,-1,1,.123,.165)
        hip=p-x*.09*j
        leg(g,hip,hip-Z*.426-Y*.08,hip-Z*.838,hip-Z*.883-Y*.17,jade,1,str(j),Z)
poses('Jade | recoil',218,224,recoil)
def crosslight(g,t):
    p=track(t,[(218,805,271,1568,608,32,-.517,-12,.092,127),
       (219,242,247,1243,468,23,-.663,-18,-.434,-109),
       (220,52,219,1005,471,17,-.726,-1,-.619,-119),
       (222,-125,201,750,479,9,-.642,52,-.663,-74),
       (223,-46,165,447,482,7,.11,22,-.22,-88)])
    ripple(g,views[t],*p,finish=val(t,[(218,1),(219,.704),(220,.645),(222,.512),(223,.47)]))
poses('Wave | clears the head',218,224,crosslight)

# 07. On the slab. Her near hand makes first contact at 228, the
# farther hand catches at 230, the head reaches its low point at 236.
stage(7,225,238,'Landing')
g=Geo()
g.box((0,0,-.056),(5,5,.112),stone)
rng=random.Random(426)
for _ in range(230):
    x,y=rng.uniform(-.73,.65),rng.uniform(-.50,1.12)
    if (-.32<y<.20 and x>-.392):continue
    debris(g,x,y,rng.uniform(.001,.007),rng)
for a,b,r in [(-.317,.613,.031),(-.371,-.16,.041),(-.206,-.34,.019),(.495,.49,.024),(-.328,.641,.012)]:
    debris(g,a,b,r,rng)
g.box((-.012,1.325,.006),(.149,.099,.012),ash,.176)
g.mesh('Landing | floor chips')
for i in range(225,239):
    View((0,0,0),1.382,2045,640,val(i,[(225,445),(231,435),(238,416)]),el=21.8).key(i)
def landing(g,t):
    k=progress(t,225,231)
    nx,ny,nz=track(t,[(225,.319,-.24,.119),(226,.22,-.241,.096),(227,.111,-.251,.069),
            (228,-.017,-.264,.024),(229,-.048,-.266,.024),(230,-.061,-.267,.024),
            (233,-.065,-.268,.024),(236,-.071,-.269,.024),(238,-.086,-.272,.024)])
    near=V((nx,ny,nz))
    fx,fy,fz=track(t,[(225,.116,.111,.165),(226,.014,.112,.149),(227,-.083,.118,.132),
            (228,-.169,.12,.096),(229,-.252,.12,.059),(230,-.332,.11,.024),
            (232,-.404,.096,.024),(235,-.429,.089,.024),(238,-.447,.083,.024)])
    far=V((fx,fy,fz))
    x,z,pitch=track(t,[(225,.58,.626,.7),(228,.344,.493,.5),(230,.130,.402,.31),
          (231,.036,.326,.25),(232,-.021,.252,.12),(233,-.057,.177,.065),
          (234,-.071,.140,.05),(235,-.088,.117,.012),(236,-.102,.0915,-.135),
          (237,-.109,.124,.012),(238,-.115,.149,.082)])
    h=V((x,-.034,z))
    c=V((x+.20,-.009,max(.126,z*.61+.032)))
    p=c+V((.438,0,max(.114,c.z-.15)-c.z))
    imprint(g,h-X*.02,.106,.095)
    imprint(g,c+X*.061,.248,.172)
    sr=c+V((-.076,.151,-.025))
    sl=c+V((.082,-.155,.031))
    torso(g,p,sr,sl,h,V((-.26,-.565,-.742)),V((-1,.042,pitch)),(jade,jface))
    for j,(a,w) in enumerate([(sr,far),(sl,near)]):
        if j==0:
            e=bend(a,w,(.2,.87,-.46))
            e.z=max(.043,e.z)
        else:
            # Planted forearm rolls on its own elbow after contact.
            e=interp(bend(a,w,(.2,-.7,-.62)),V((nx+.206,-.337,.043)),progress(t,227,230))
            e.z=max(.043,e.z)
        arm(g,a,e,w,jade,1,str(j))
        imprint(g,w-X*.089,.114,.047)
        imprint(g,interp(w,e,.54),max(.037,(e-w).length*.66),.043, atan2(e.y-w.y,e.x-w.x))
        hand(g,w,(-1,.029 if not j else -.056,-.04),Z,jade,1 if not j else -1,1.01,.11,.021,rest=True)
poses('Jade | landing and rebound',225,238,landing)
def lastember(g,t):
    for i in range(-3,4):
        flame(g,V((i*.024,1.325,.012)),Z*(.071+.021*cos(i+t*.711)),.022,fire if i%2 else gold,t+i)
poses('Fallen paper | last embers',225,238,lastember)

# 08. Two-frame hold, arc against a chipped wall return.
stage(8,239,240,'Arc at the wall')
for i in (239,240):
    View((0,0,1.512),1.24,1160,640,356,az=-15).key(i)
g=Geo()
g.box((0,.189,1.57),(5,.365,3.14),concrete)
g.box((-.47,-.091,1.57),(.399,.218,3.14),stone)
g.box((.63,-.045,1.57),(.21,.12,3.14),dark)
rng=random.Random(392)
for i in range(38):
    x=rng.uniform(-.93,.94)
    z=rng.uniform(1.072,1.98)
    y=-.204 if -.67<x<-.27 else -.002
    p=V((x,y,z))
    g.line([p,p+V((.014,0,-.021)),p+V((.019,0,rng.uniform(-.084,-.025)))],[.0008,.003,.0002],dark,5)
g.mesh('Wall | plaster seams')
g=Geo()
ripple(g,views[239],582,125,1085,677,43,-.309,-7,.22,224)
g.mesh('Wave | last crescent')

# FINAL OUTPUT
sc.frame_set(1)
sc.camera=sc.timeline_markers[0].camera
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'))
bpy.ops.render.render(animation=True)
