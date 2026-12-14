"""CASE_02 | Four camera setups, 24 fps. Self-contained Workbench choreography.
Measurements are indexed from frame 1. The active gate is x=156..1117.
All geometry, including the mounted groups, is built below in metres.
"""
from pathlib import Path
from math import pi, sin, cos, sqrt, atan2, radians as rad, exp, asin, floor
import random
from functools import lru_cache
import bpy
import numpy as np
from mathutils import Vector as V, Matrix as M, Euler

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实古装战争电视剧画面，两侧有黑边，影像略柔和，日光下的黄土坡和枯草地以浅褐、沙黄为主。两名留须男子面色凝重，军士身着粗布衣和深色甲胄，远处的马队与各色旗幡层层相叠。',
                'watermark': '左上角有白色<text>CCTV '
                             '8</text>标志和<text>电视剧</text>字样，右上角有半透明<text>回看</text>、<text>高清</text>，右下角是中央带紫色<text>8</text>的黑白二维码。',
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 0.21,
                           'description': '中央稍偏左的中年男子面庞宽厚，肤色红褐，黑发向后紧束，眉长而浓，双眼微眯，神情冷峻。唇上短髭与下颌一大束深黑长须相接，须梢有浅褐色光泽。颈边露出灰绿色交领，肩头是深灰褐色厚衣和带金棕色竖纹的面料。右侧日光照亮额角与脸颊，背后是一片浅灰蓝天色。右边竖排白字黑边为<text>三国演义</text>。'},
                          {'shot_index': 2,
                           'start_time': 0.21,
                           'end_time': 3.54,
                           'description': '土坡前是一群混战的军士。前景中央的中年男子黑发高束，髻旁有浅灰蓝布巾，方脸黝红，眉心紧锁，嘴上留黑髭，下巴有一绺尖须。杏黄色宽袖粗布袍沾着褐红污痕，领口土黄，胸前是成排深灰方甲，腰带棕红。两柄长剑呈银灰色，柄为红棕色，接缝处泛金光。左缘男子着赭黄衣，左下方男子穿灰蓝布衫、额束浅色布带。右后方几人穿土黄色短衣，腰间有深色布带，发顶盘髻。黄土坎上还有几名灰蓝衣男子，身影较淡。强光来自画面右侧，背景灰黄朦胧。右侧竖排<text>三国演义</text>。'},
                          {'shot_index': 3,
                           'start_time': 3.54,
                           'end_time': 9.96,
                           'description': '成队骑兵在旷野上奔驰。前排左端的男子着藏蓝衣甲，胯下是红棕马；左起第二人头盔有红缨，深色甲下露墨绿衣摆，坐骑为深栗色。中间偏右的骑士头盔呈银灰色，身披黑褐甲，马匹为灰褐色；再右边的骑士身穿近黑色披风，坐骑乌黑。几人都是成年男子，马具为深色皮革。右后方有一匹显眼的白马，周围还有多名戴盔骑士和棕马。后排人群上方密布有飘带的长旗，其中青绿镶边的浅色大旗格外醒目，另有红黄、黑白诸色。坡地遍布浅黄枯草和裸露的灰棕土，天光发白，远处一片灰蒙蒙。右侧竖排<text>三国演义</text>。'},
                          {'shot_index': 4,
                           'start_time': 9.96,
                           'end_time': 10.0,
                           'description': '赭黄色土坡从左高处斜向右边，坡面布满砂砾、干草和深浅不一的冲沟，左下方的土层裸露，边沿参差，凹处呈暗褐色。上沿左侧成群的军士身穿灰褐色衣甲，轮廓暗沉；右侧较低的坡脊上还有一群深色衣甲的军士，头顶密集的旗杆间是暗红、土黄两色旗幡。浅灰黄的天空映出朦胧剪影，右边仍有竖排<text>三国演义</text>。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['远景人群和后排马匹数量、被遮挡的姿态、骑队步点及旗布形变为近似还原，未逐一对应。',
                                 '混战背景中偶尔露出的细长器物与被遮挡的局部交互未逐件重建。',
                                 '未模拟半透明扬尘，远景遮蔽以地形和明度差近似。',
                                 '片名字样、台标和二维码仅在文字中标注。'],
           'subjects': [{'anchor': '开头中央略偏左',
                         'appearance': '中年男子，黑发后束，红褐脸，长眉细眼，深黑长须，灰绿色领、深褐衣和棕金肩饰。'},
                        {'anchor': '土坎前景中央',
                         'appearance': '中年男子，发髻旁有灰蓝布巾，短髭尖须，杏黄宽袖、深灰方甲、棕红腰带，双剑银灰。'},
                        {'anchor': '土坎前左边缘', 'appearance': '深色束发的成年男子，赭黄色衣衫。'},
                        {'anchor': '土坎前左下方', 'appearance': '成年男子，黑发盘髻，额间浅色布带，灰蓝色粗布短衣。'},
                        {'anchor': '土坎前中央男子右后侧及右缘', 'appearance': '几名盘髻的成年男子，黄褐布衣，深色腰带和额带，间有红色衣缘。'},
                        {'anchor': '黄土坎顶及坎下较远处', 'appearance': '人群衣色灰蓝、棕灰，背景中轮廓偏淡。'},
                        {'anchor': '旷野前排左端', 'appearance': '藏蓝衣甲的成年骑士，圆顶盔，红棕马，深色辔头。'},
                        {'anchor': '旷野前排左起第二', 'appearance': '深色铠甲与墨绿衣摆的成年骑士，盔上红缨，深栗马。'},
                        {'anchor': '旷野前排中央偏右', 'appearance': '银灰盔、黑褐甲的成年骑士，灰褐马。'},
                        {'anchor': '旷野前排偏右近白马处', 'appearance': '深色盔、黑披风的成年骑士，乌黑马。'},
                        {'anchor': '旷野右后方白马处', 'appearance': '灰黑衣甲的成年骑士，白马的皮质缰绳颜色很深。'},
                        {'anchor': '旷野两侧与红黄、青绿旗幡下方', 'appearance': '其余军士有深灰、褐黑色盔甲，其间可辨棕色、深褐色马匹。'},
                        {'anchor': '末尾土坡左上缘', 'appearance': '密集的灰褐色衣甲军士，逆光下人影暗淡。'},
                        {'anchor': '末尾土坡右上方旗杆之间', 'appearance': '深色衣甲的军士，背后有一排赭红、黄色旗幡。'}]}}
OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.frame_start, sc.frame_end = 1, 240
rd = sc.render
rd.engine = 'BLENDER_WORKBENCH'
rd.resolution_x, rd.resolution_y, rd.resolution_percentage = 1280,720,100
rd.fps, rd.fps_base = 24, 1.
rd.image_settings.media_type = 'VIDEO'
rd.ffmpeg.format = 'MPEG4'
rd.ffmpeg.codec = 'H264'
rd.ffmpeg.constant_rate_factor = 'MEDIUM'
rd.ffmpeg.audio_codec = 'NONE'
rd.filepath = str(OUT/'L2.mp4')
rd.film_transparent = False
sc.world = bpy.data.worlds.new('Diffuse daylight')
sc.world.color = (.81,.848,.89)
sc.view_settings.view_transform = 'Standard'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'paint.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_shadows = False
sh.show_cavity = True
sh.cavity_type = 'SCREEN'
sh.curvature_ridge_factor = .52
sh.curvature_valley_factor = .60
sh.show_object_outline = False
sh.background_type = 'WORLD'
sc.display.render_aa = '5'
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
rng=random.Random(1073)
X=V((1,0,0)); Y=V((0,1,0)); Z=V((0,0,1)); O=V((0,0,0))
TAU=2*pi
def R(a=0,b=0,c=0):
    return Euler((rad(a),rad(b),rad(c)),'XYZ').to_matrix()
def norm(v):
    return v.normalized()
def cols(x,y,z):
    return M((x,y,z)).transposed()
def basis(w,ref=X):
    w=norm(w)
    if abs(ref.dot(w))>.985: ref=Y
    u=norm(ref-w*ref.dot(w))
    return cols(u,w.cross(u),w)
def T(seq,t):
    """Cubic Hermite interpolation, shape preserving at local extrema."""
    if t<=seq[0][0]: return seq[0][1:]
    if t>=seq[-1][0]: return seq[-1][1:]
    for i,r in enumerate(seq[1:]):
        if r[0]>=t: break
    p,a,b,q=seq[max(i-1,0)],seq[i],r,seq[min(i+2,len(seq)-1)]
    h=b[0]-a[0]; x=(t-a[0])/h
    def slope(s,u,v,k):
        if (v[k]-u[k])*(u[k]-s[k])<=0: return 0
        return (v[k]-s[k])/(v[0]-s[0])
    return [(a[k]+(b[k]-a[k])*(3-2*x)*x*x + h*x*(1-x)*
             ((1-x)*slope(p,a,b,k)-x*slope(a,b,q,k))) for k in range(1,len(a))]
def keys(ob,attr,frame,val):
    setattr(ob,attr,val)
    ob.keyframe_insert(attr,frame=frame)
def group(s):
    global coll
    coll=bpy.data.collections.new(s)
    sc.collection.children.link(coll)
def new(name,data):
    obj=bpy.data.objects.new(name,data)
    coll.objects.link(obj)
    return obj

@lru_cache(None)
def mat(name,col):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*col,1.)
    m.roughness=1.
    return m
black=mat('Gate',(0.,0.,0.))
jade=mat('A / nephrite',(.185,.407,.368))
steelBlue=mat('B / lapis',(.185,.326,.511))
front=mat('Orientation plane',(.655,.739,.75))
pewter=mat('Prop | pewter',(.38,.45,.5))
inset=mat('Prop | edge',(.68,.72,.74))
handle=mat('Prop | dark wood',(.24,.165,.119))
bronze=mat('Prop | bronze',(.531,.36,.18))
dry=mat('Earth',(.596,.501,.399))
bank=mat('Loess',(.667,.554,.434))
far=mat('Distant rise',(.706,.728,.677))
shadow=mat('Ground contact',(.328,.276,.229))
clay=[
    mat('Ochre',(.58,.366,.167)), mat('Ash blue',(.302,.409,.504)),
    mat('Rose clay',(.547,.277,.233)),mat('Olive',(.327,.409,.265)),
    mat('Wheat',(.635,.454,.257)),mat('Dove',(.476,.51,.562)),
    mat('Blue grey',(.39,.483,.525)),mat('Russet',(.482,.301,.233)),
    mat('Stone',(.47,.44,.396)),mat('Moss',(.413,.459,.348))]
@lru_cache(None)
def rings(profile,n):
    # Elliptic cross sections along local Z. Channels: height, rx, ry, fore/aft offset.
    verts=[];faces=[]
    for k,row in enumerate(profile):
        z,rx,ry,*off=row
        for i in range(n):
            a=TAU*i/n
            verts.append((rx*cos(a),ry*sin(a)+(off[0] if off else 0),z))
            if k:
                j=(k-1)*n+i; h=(k-1)*n+(i+1)%n
                faces.append((j,h,h+n,j+n))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    return np.array(verts,np.float32),faces
def dimension(a):
    if isinstance(a,(int,float)): return (a,a,a)
    return tuple(a)
@lru_cache(None)
def sphere(n):
    k=max(4,n//2)
    return tuple((sin(a),cos(a),cos(a)) for a in [pi*(i/k-.5) for i in range(k+1)])
I=M.Identity(3)
class Form:
    """Assemble a set of joint-local components into a single editable mesh.
    Absolute pose keys store solved joints, so the saved file has no handlers."""
    def __init__(self,n=10,top=True):
        self.n=n; self.top=top; self.v=[]; self.nv=0
        self.faces=[]; self.mi=[]; self.smooth=[]; self.mats={}
    def add(self,pts,faces,m,smooth=False):
        if self.top:
            self.faces.extend([tuple(i+self.nv for i in f) for f in faces])
            self.mi.extend([self.mats.setdefault(m,len(self.mats))]*len(faces))
            self.smooth.extend([smooth]*len(faces))
        self.v.append(pts)
        self.nv+=len(pts)
    def surf(self,profile,pos,rot,scale,m,n=None,smooth=True):
        vert,f=rings(tuple(profile),n or self.n)
        self.add(vert @ (np.asarray(rot,dtype=np.float32)*np.asarray(dimension(scale),dtype=np.float32)).T+
                 np.asarray(pos,dtype=np.float32),f,m,smooth)
    def ell(self,pos,scale,m,rot=I,n=None):
        n=n or self.n
        self.surf(sphere(n),pos,rot,scale,m,n)
    def rod(self,a,b,r,m,r2=None,n=None,ref=X):
        if r2 is None:r2=r
        self.surf(((0,1,1),(1,r2/r,r2/r)),a,basis(b-a,ref),(r,r,(b-a).length),m,n)
    def box(self,pos,scale,m,rot=I):
        q=np.array([(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)],dtype=np.float32)
        self.add(q*.5*np.array(scale)@np.array(rot).T+np.array(pos),
                 [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m)
    def pipe(self,pts,r,m,n=6):
        st=[]; fs=[]
        for k,v in enumerate(pts):
            d=pts[min(k+1,len(pts)-1)]-pts[max(k-1,0)]
            rot=basis(d)
            for j in range(n):
                a=TAU*j/n
                st.append(v+rot@V((cos(a)*r,sin(a)*r,0)))
                if k:
                    l=(k-1)*n+j; z=(k-1)*n+(j+1)%n
                    fs.append((l,z,z+n,l+n))
        self.add(st,fs,m,True)
    def coords(self):
        return np.concatenate(self.v,axis=0,dtype=np.float32)
    def build(self,name):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.coords().tolist(),[],self.faces)
        for m in self.mats:mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index',np.array(self.mi,dtype=np.int32))
        mesh.polygons.foreach_set('use_smooth',np.array(self.smooth,dtype=np.bool_))
        mesh.update()
        return new(name,mesh)
def posemesh(name,frames,draw,n=10):
    for i,t in enumerate(frames):
        g=Form(n,i==0)
        draw(g,t)
        if i==0:
            obj=g.build(name)
            key=obj.shape_key_add(name='Pose %03d'%t,from_mix=False)
            data=obj.data.shape_keys
            data.use_relative=False
        else:
            key=obj.shape_key_add(name='Pose %03d'%t,from_mix=False)
            key.data.foreach_set('co',g.coords().ravel())
        key.interpolation='KEY_LINEAR'
        keys(data,'eval_time',t,key.frame)
    return obj
def sequence(a,b,step=1):
    return [*range(a,b,step),b]
def setup_camera(label,beg,end,move):
    cam=new(label,bpy.data.cameras.new(label))
    cam.data.sensor_width=36
    cam.data.clip_start=.76 if beg!=86 else 1.85
    cam.data.clip_end=275
    mark=sc.timeline_markers.new(label,frame=beg)
    mark.camera=cam
    if beg==1:sc.camera=cam
    sides=Form()
    for x,w in [(-.569, .170),(.566,.178)]:
        sides.box(V((x,0,-.00005)),(w,.745,.0001),black)
    gate=sides.build('4 by 3 | film aperture')
    gate.parent=cam
    gate.scale=(.30,)*3
    for t in range(beg,end+1):
        pos,pan,angle,fx=move(t)
        keys(cam,'location',t,pos)
        keys(cam,'rotation_euler',t,(pi/2+angle,0,pan))
        keys(cam.data,'lens',t,fx*36/1280)
        keys(gate,'location',t,(0,0,-fx*.00030))
    return cam
def unproject(view,u,v,dep):
    C,pan,tilt,fx=view
    return C+Euler((tilt,0,pan)).to_matrix()@V(((u-484)*dep/fx,dep,(360-v)*dep/fx))

# Body frame faces -Y. The cranium is a single smooth loft, with a flat
# narrow plane let into the front to make rotations readable from a distance.
head_sections=(
 (-.122,.021,.03,-.034),(-.116,.039,.052,-.03),(-.096,.057,.066,-.022),
 (-.065,.076,.081,-.011),(-.022,.088,.094),(.025,.089,.099,.004),
 (.055,.085,.095,.004),(.079,.076,.083,.005),(.099,.059,.065,.006),
 (.112,.038,.042,.006),(.118,.019,.022,.006),(.12,.006,.007,.006))
chest_sections=(
 (-.357,.113,.082),(-.317,.136,.097),(-.259,.147,.106),(-.17,.176,.121),
 (-.095,.197,.126,-.006),(-.049,.205,.122,-.005),(-.013,.205,.106),
 (.016,.177,.091),(.033,.112,.08),(.049,.068,.061))
hips_sections=(
 (-.121,.072,.073),(-.10,.118,.085),(-.062,.15,.108),(-.017,.163,.122),
 (.034,.158,.117),(.084,.145,.104),(.108,.13,.092),(.119,.111,.077))
upper=((-.12,.19,.19),(-.08,.63,.63),(.002,.93,.91),(.14,1.10,1.05),
       (.34,.99,.985),(.54,.974,.93),(.83,.776,.71),(.997,.647,.637),(1.073,.367,.369))
lower=((- .08,.5,.5),(0,.78,.77),(.15,.96,1),(.32,.96,.93),(.68,.70,.643),
       (.93,.611,.51),(1,.54,.50),(1.045,.39,.37))
def head(g,center,rot,m):
    if g.n>16:
        profile=[]
        for k,sec in enumerate(head_sections[:-1]):
            def four(a):
                return (*a,0.) if len(a)==3 else a
            v=four(sec); w=four(head_sections[k+1])
            prev=four(head_sections[max(0,k-1)])
            nxt=four(head_sections[min(len(head_sections)-1,k+2)])
            profile.append(v)
            profile.append(tuple((9*(a+b)-c-d)/16 for a,b,c,d in zip(v,w,prev,nxt)))
        g.surf((*profile,head_sections[-1]),center,rot,1,m)
    else:
        g.surf(head_sections,center,rot,1,m)
    quad=[center+rot@V((x,-.096+z*.017,z)) for x,z in
          [(-.013,-.044),(.013,-.044),(.018,.051),(-.018,.051)]]
    g.add(quad,[(0,1,2,3)],front)
def core(g,p,clav,rot,h,hrot,m):
    g.surf(hips_sections,p,rot,1,m)
    g.ell(p.lerp(clav,.339),(.141,.100,.164),m,rot)
    g.surf(chest_sections,clav,rot,1,m)
    neckend=h+hrot@V((0,.01,-.061))
    neckbase=clav+rot@V((0,.011,-.01))
    g.surf(((0,.072,.07),(.36,.062,.065),(.72,.061,.064),(1,.063,.064)),
           neckbase,basis(neckend-neckbase),(1,1,(neckend-neckbase).length),m)
    head(g,h,hrot,m)
def segment(g,a,b,m,r,prof,ref):
    g.surf(prof,a,basis(b-a,ref),(r,r,max(.025,(b-a).length)),m)
def arm(g,m,s,e,w,lateral):
    g.ell(s,(.076,.074,.076),m)
    segment(g,s,e,m,.067,upper,lateral)
    g.ell(e,.048,m)
    segment(g,e,w,m,.057,lower,lateral)
    g.ell(w,.033,m)
def leg(g,m,h,k,a,ft):
    segment(g,h,k,m,.093,upper,ft@X)
    g.ell(k,.066,m)
    segment(g,k,a,m,.072,lower,ft@X)
    g.ell(a,.047,m)
    g.surf(((-.082,.047,.113,-.061),(-.073,.056,.125,-.063),
            (-.05,.057,.131,-.064),(-.023,.054,.108,-.047),
            (.009,.05,.064,-.015),(.04,.037,.042)),a,ft,1,m)
def ik(a,c,hint,l1=.316,l2=.305):
    ab=c-a; d=max(.0001,ab.length); u=ab/d
    q=(l1*l1-l2*l2+d*d)/(2*d)
    if d>=l1+l2:q=d*l1/(l1+l2)
    return a+u*q+norm(hint-u*hint.dot(u))*sqrt(max(.00001,l1*l1-q*q))
def fist(g,m,center,wrist,axis,detailed=False):
    ax=norm(axis)
    a=norm(wrist-center)
    b=norm(a-ax*ax.dot(a))
    palm=cols(ax,b,ax.cross(b))
    g.ell(center.lerp(wrist,.45),(.052,.044,.04),m,palm)
    if not detailed:
        g.ell(center,(.05,.042,.045),m,palm)
        return
    for k in range(4):
        x=(k-1.5)*.021
        joint=center+palm@V((x,-.012,.023))
        mid=center+palm@V((x,-.032,.006))
        tip=center+palm@V((x,-.018,-.02))
        for A,B in [(center+palm@V((x,.021,.024)),joint),(joint,mid),(mid,tip)]:
            g.rod(A,B,.0113,m,n=10)
            g.ell(B,.01145,m,n=10)
    s=center+palm@V((.039,.026,-.016))
    t=center+palm@V((.013,-.016,-.03))
    g.rod(s,t,.015,m,n=14)
    g.ell(t,.015,m,n=14)
def stage_prop(g,c,u):
    # Two rigid, contrasting silhouette props tracked to the palms.
    v=norm(u)
    g.rod(c-.116*v,c+.088*v,.017,handle,n=14)
    g.rod(c-.122*v,c-.098*v,.021,bronze,n=18)
    g.rod(c+.061*v,c+.084*v,.032,bronze,n=18)
    rot=basis(v,Y)
    g.surf(((.08,.009,.021),(.118,.008,.022),(.744,.006,.017),(.816,.004,.014),(.866,.002,.002)),
           c,rot,1,pewter,n=6,smooth=False)
    g.rod(c+.122*v+rot@V((0,.021,0)),c+.816*v+rot@V((0,.014,0)),.0016,inset,n=5)

group('01    /    Portrait     1 - 5')
setup_camera('01 | Portrait',1,5,lambda t:(V((0,0,1.435)),0,.037,5870))
def portrait(g,t):
    a=R(-1,-5,14)
    h=unproject((V((0,0,1.435)),0,.037,5870),398+.4*t,165+.85*t,2.51)
    s=h+V((.024,.042,-.192))
    p=s-a@Z*.487
    core(g,p,s,a,h,R(1+.2*t,-9+.37*t,16.5+.43*t),jade)
    for d in (-1,1):
        sh=s+a@V((d*.198,0,0));el=sh+a@V((d*.076,-.059,-.296))
        wr=el+a@V((d*.042,-.19,-.20))
        arm(g,jade,sh,el,wr,a@X)
        fist(g,jade,wr-Z*.056,wr,Y)
        leg(g,jade,p+a@X*(d*.097),p+a@V((d*.132,-.113,-.407)),
            p+a@V((d*.174,-.026,-.846)),a)
posemesh('A | Portrait',range(1,6),portrait,40)

group('02    /    The earth bank     6 - 85')
# Tripod pivot at 1.26 m. Measured bank drift in image pixels. The steep
# optical change after the turn has a brief settling correction at 56..66.
aim=[
 (6,0,0,1),(12,38,-2,1),(16,72,-7,1),(21,93,-21,1),
 (23,118,-31,1),(25,191,-67,1),(27,288,-96,1),(29,393,-132,1),
 (32,472,-174,1),(36,505,-217,1),(40,511,-229,1),(45,521,-221,1),
 (46,536,-212,1.044),(47,549,-202,1.105),(48,560,-195,1.18),
 (49,573,-182,1.34),(50,580,-179,1.446),(51,585,-177,1.556),
 (52,591,-171,1.662),(53,595,-165,1.737),(54,596,-159,1.775),
 (55,597,-155,1.79),(57,596,-145,1.79),(59,592,-139,1.79),
 (61,593,-140,1.79),(63,592,-146,1.79),(66,590,-157,1.79),
 (69,594,-151,1.79),(73,595,-147,1.79),(76,593,-149,1.79),
 (79,588,-150,1.79),(85,586,-146,1.79)]
def duel_view(t):
    x,y,mag=T(aim,t)
    return V((100,0,1.26)),x/4400,.057+y/4400,4400*mag
setup_camera('02 | Medium to portrait',6,85,duel_view)
# Center of head, its yaw/pitch/cant, center of shoulder line, torso yaw,
# sideways lean, head distance. Coordinates refer to the active 962 x 720 image.
body=[
 (6,441,184,-26,-21,9,400,367,12,17,5.12),
 (8,450,185,-35,-17,7,430,368,7,12,5.12),
 (10,443,194,-42,-12,5,442,369,3,5,5.10),
 (12,404,201,-51,-7,0,426,367,-1,-1,5.04),
 (14,350,217,-60,-1,-6,391,373,-4,-7,4.97),
 (16,296,230,-64,1,-9,346,394,-8,-10,4.9),
 (18,239,236,-68,4,-11,291,409,-10,-12,4.86),
 (21,147,268,-69,8,-12,205,430,-16,-13,4.8),
 (23,98,287,-69,10,-9,157,450,-23,-12,4.77),
 (24,93,302,-70,11,-7,146,457,-29,-8,4.74),
 (25,114,312,-66,16,-6,169,459,-34,-6,4.7),
 (27,156,307,-62,21,-5,212,446,-43,-5,4.65),
 (30,220,292,-61,20,-6,282,425,-55,-5,4.56),
 (33,275,267,-60,24,-6,345,414,-64,-7,4.51),
 (36,300,244,-63,27,-6,368,393,-65,-8,4.45),
 (37,304,234,-59,25,-8,372,382,-64,-7,4.42),
 (38,306,231,-51,21,-10,372,380,-60,-8,4.4),
 (39,306,225,-40,16,-11,372,378,-56,-9,4.38),
 (40,309,219,-28,12,-14,371,376,-49,-10,4.36),
 (41,309,219,-14,8,-15,368,378,-42,-10,4.34),
 (42,318,220,-2,4,-14,368,380,-34,-10,4.32),
 (43,327,216,5,2,-14,376,380,-27,-10,4.31),
 (45,352,216,9,1,-14,388,389,-20,-10,4.30),
 (46,360,221,10,0,-13,399,400,-19,-10,4.30),
 (47,369,223,10,0,-13,412,407,-18,-10,4.3),
 (48,373,217,10,0,-13,421,418,-18,-10,4.3),
 (49,378,207,10,0,-13,432,433,-18,-10,4.30),
 (50,379,201,10,0,-13,437,445,-18,-10,4.30),
 (51,380,196,10,0,-13,442,459,-18,-10,4.30),
 (52,382,190,10,0,-13,448,470,-18,-10,4.30),
 (53,385,189,10,0,-13,454,480,-18,-10,4.30),
 (54,386,191,10,0,-13,457,489,-18,-10,4.30),
 (56,388,213,10.5,.5,-13,459,514,-18,-10,4.30),
 (59,385,243,11,1,-13,456,544,-18,-10,4.30),
 (61,384,242,11,1,-13,455,543,-18,-10,4.30),
 (63,384,230,11,1,-13,455,531,-18,-10,4.30),
 (66,378,210,11.3,1,-13.5,449,511,-18,-10,4.30),
 (70,386,221,11.3,1,-13.8,457,522,-18,-10,4.30),
 (74,386,221,11.4,1,-14,457,522,-18,-10,4.30),
 (78,375,219,11.4,1,-14,446,520,-18,-10,4.30),
 (82,372,223,11.5,1,-14.1,443,524,-18,-10,4.30),
 (85,371,229,11.5,1.2,-14.2,442,530,-18,-10,4.30)]
# Elbow and palm tracks in gate space, signed depth offset at each joint,
# screen angle and depth component of the long prop.
right_track=[
 (6,277,184,-.236,429,14,-.201,2,.19),
 (7,288,174,-.225,392,-49,-.185,-17,.28),
 (8,292,173,-.236,343,-91,-.126,-43,.36),
 (9,265,173,-.242,299,-87,-.116,-75,.53),
 (10,247,196,-.245,263,-45,-.184,-109,.66),
 (11,227,214,-.26,219,12,-.24,-129,.78),
 (12,208,236,-.26,185,44,-.235,-139,.86),
 (13,190,275,-.262,154,76,-.243,-145,.89),
 (15,156,362,-.30,107,184,-.266,-149,.92),
 (17,111,437,-.308,44,313,-.288,-133,.93),
 (19,55,507,-.273,-37,481,-.318,-118,.92),
 (21,-71,562,-.23,-192,637,-.277,-113,.89),
 (24,-150,642,-.15,-295,790,-.251,-95,.84),
 (28,-130,677,-.113,-278,789,-.233,-76,.81),
 (31,-42,666,-.16,-258,745,-.202,-104,.85),
 (34,105,624,-.171,-131,681,-.183,-132,.86),
 (36,168,598,-.167,-50,657,-.196,-137,.811),
 (37,176,585,-.177,-4,625,-.26,-138,.789),
 (38,190,582,-.199,43,602,-.264,-137,.748),
 (39,205,580,-.21,111,576,-.292,-134,.69),
 (40,180,574,-.22,78,551,-.269,-129,.61),
 (41,133,548,-.24,29,482,-.257,-122,.51),
 (42,99,489,-.26,-47,381,-.247,-116,.40),
 (43,41,429,-.202,-116,303,-.242,-111,.33),
 (44,-22,371,-.172,-197,237,-.211,-108,.26),
 (45,-68,307,-.092,-278,190,-.18,-105,.2)]
left_track=[
 (6,544,491,-.215,732,371,-.21,90,-.05),
 (7,595,463,-.233,733,277,-.219,75,-.12),
 (8,641,385,-.252,716,186,-.232,59,-.28),
 (9,645,310,-.285,682,114,-.232,42,-.42),
 (10,644,263,-.269,634,55,-.247,25,-.57),
 (11,624,205,-.252,589,12,-.237,11,-.79),
 (12,606,174,-.248,532,-27,-.23,-20,-.89),
 (13,577,156,-.207,474,-57,-.22,-72,-.949),
 (14,545,142,-.191,424,-43,-.22,-137,-.90),
 (15,506,141,-.189,374,-11,-.239,-166,-.801),
 (16,480,156,-.20,330,16,-.239,-179,-.631),
 (17,450,172,-.219,284,42,-.226,-185,-.41),
 (18,414,184,-.223,249,71,-.236,-188,-.325),
 (19,388,199,-.232,216,110,-.258,-190,-.29),
 (21,333,272,-.239,157,205,-.252,-190,-.247),
 (23,293,368,-.293,131,349,-.293,-186,-.22),
 (24,295,419,-.291,132,431,-.281,-184,-.21),
 (25,316,492,-.279,161,542,-.278,-183,-.21),
 (26,334,522,-.283,177,592,-.249,-184,-.215),
 (28,374,551,-.26,232,644,-.264,-185,-.236),
 (30,429,582,-.251,280,692,-.26,-185,-.248),
 (33,485,555,-.241,340,707,-.244,-185,-.233),
 (36,520,537,-.246,399,702,-.258,-185,-.215),
 (37,531,535,-.24,433,699,-.27,-185,-.216),
 (38,570,530,-.247,481,693,-.285,-185,-.256),
 (39,613,514,-.244,530,688,-.272,-185,-.294),
 (40,670,504,-.243,589,694,-.271,-184,-.395),
 (41,720,491,-.228,671,700,-.255,-184,-.525),
 (42,759,480,-.211,756,721,-.202,-183,-.655),
 (43,787,474,-.193,821,757,-.14,-183,-.704),
 (44,803,470,-.142,874,767,-.112,-186,-.75),
 (45,823,467,-.134,934,769,-.118,-194,-.79)]
def torso_pose(t):
    x,y,yaw,pitch,cant,cx,cy,twist,lean,d=T(body,t)
    view=duel_view(t)
    h=unproject(view,x,y,d)
    s=unproject(view,cx,cy,d+.058)
    r=R(4,lean+T([(39,0),(45,15)],t)[0],twist+view[1]*180/pi)
    return h,s,r,R(pitch,cant,yaw+view[1]*180/pi+T([(15,0),(19,5),(23,9),(29,6),(37,0)],t)[0]),view
def pose_arm(side,t):
    h,s,r,hr,view=torso_pose(t)
    shoulder=s+r@V((side*.195,0,T([(39,0),(45,.03)],t)[0] if side<0 else 0))
    if t>45:
        # Keep the two extended arms attached through the zoom.
        _,e,w,c,v=pose_arm(side,45)
        change=r@torso_pose(45)[2].transposed()
        old=torso_pose(45)[1]
        return (shoulder,*(s+change@(j-old) for j in (e,w,c)),change@v)
    ex,ey,de,x,y,dh,theta,vy=T(right_track if side<0 else left_track,t)
    inv=Euler((view[2],0,view[1])).to_matrix()
    depth=(shoulder-view[0]).dot(inv@Y)+de
    e=unproject(view,ex,ey,depth)
    c=unproject(view,x,y,depth+dh)
    # 3D pole-vector solution, biased towards the measured elbow in projection.
    el=ik(shoulder,c,e-shoulder,.31,.33)
    e=e.lerp(el,.36)
    if side<0: e+=Z*T([(41,0),(45,.056)],t)[0]
    w=c+norm(e-c)*.066
    v=inv@V((cos(rad(theta))*sqrt(1-vy*vy),vy,-sin(rad(theta))*sqrt(1-vy*vy)))
    return shoulder,e,w,c,v
def hero(g,t):
    h,s,r,hr,view=torso_pose(t)
    p=s-r@Z*.49+X*T([(39,0),(45,.021)],t)[0]
    core(g,p,s,r,h,hr,steelBlue)
    for d in (-1,1):
        a,e,w,c,v=pose_arm(d,t)
        arm(g,steelBlue,a,e,w,r@X)
        fist(g,steelBlue,c,w,v,True)
        stride=sin((min(t,37)-8)*pi/16)*.18
        leg(g,steelBlue,p+r@X*(d*.095),p+r@V((d*.173,-.157+d*stride*.6,-.397)),
            p+r@V((d*.244,d*stride,-.801)),r)
samples=sequence(6,56)+sequence(58,85,2)
posemesh('B | Foreground actor',samples,hero,28)
for d in (-1,1):
    def prop(g,t):
        *_,c,v=pose_arm(d,t)
        stage_prop(g,c,v)
    posemesh('B | Rigid prop %s'%d,samples,prop)

def footman(g,p,orient,bend,phase,m,reach=0,stride=.22,headturn=0):
    # Reusable articulated gait. Feet at ground level when weight-bearing.
    yaw=R(0,0,orient)
    a=R(bend,3*sin(phase),orient+8*sin(phase))
    hips=p+Z*(.898-.12*(bend/75)**2-.038*cos(phase*2))
    clav=hips+a@Z*.486
    h=clav+a@V((0,-.053,.186))
    core(g,hips,clav,a,h,R(bend*.56,-4,orient+headturn),m)
    for j in (-1,1):
        hip=hips+yaw@V((j*.104,0,0))
        foot=p+yaw@V((j*.174,j*stride*sin(phase),.082+.16*max(0,j*cos(phase))))
        knee=ik(hip,foot,yaw@V((j*.28,-1,0)),.428,.418)
        leg(g,m,hip,knee,foot,yaw@R(7*j*cos(phase),0,j*9))
        shoulder=clav+a@X*(j*.195)
        swing=sin(phase+j*1.57)
        at=reach if j<0 else .48*reach+.52*swing
        hand=shoulder+yaw@V((j*(.17+.06*cos(phase)),-.33-.17*sin(phase+j),-.21+.39*at))
        el=ik(shoulder,hand,yaw@V((j*.69,.61,-.7)),.308,.317)
        w=hand+norm(el-hand)*.056
        arm(g,m,shoulder,el,w,a@X)
        fist(g,m,hand,w,Z)
    return h
# The top ledge is shared by the silhouettes crossing behind the earth bank.
# It projects at y≈380 at the first pose and rises to y≈155 during the pan.
terrain=Form(8)
terrain.box(V((98,10,-.214)),(34,22,.4),dry)
crest=1.966
terrain.box(V((98,25,crest/2-.056)),(31,18,crest+.012),bank)
def slab(g,vertices,material,smooth=True):
    nv=len(vertices[0]); nf=len(vertices)
    faces=[(i*nv+j,i*nv+j+1,(i+1)*nv+j+1,(i+1)*nv+j)
           for i in range(nf-1) for j in range(nv-1)]
    g.add([p for row in vertices for p in row],faces,material,smooth)
ridge=[]
for r in range(8):
    row=[]
    for j in range(171):
        x=87+j*.126
        z=crest+.034*sin(x*2)+.029*sin(x*5)+.019*sin(x*19)
        y=15.975+.044*sin(x*2.63)+.04*sin(x*18)+.058*sin(x*4)
        dz=[-1.95,-.85,-.4,-.14,-.065,-.026,0,-.008][r]
        dy=[-.48,-.33,-.23,-.18,-.112,-.047,0,.61][r]
        row.append((x,y+dy+rng.uniform(-.033,.033),z+dz+rng.uniform(-.017,.017)))
    ridge.append(row)
slab(terrain,ridge,bank)
for j in range(29):
    terrain.ell(V((95+rng.uniform(-4,6),24+rng.uniform(-1,2),1.75)),
                (rng.uniform(.7,1.2),.98,rng.uniform(.59,1.56)),far,n=16)
terrain.rod(V((97.13,15,.03)),V((97.4,15,3.7)),.022,handle)
terrain.build('Terrace | cut bank, post and far rise')
for j in range(4):
    def crowd(g,t):
        x=[98.72,99.42,99.95,100.43][j]+.19*sin(.14*t+2*j)-.009*(t-20)
        y=[18.73,18.47,17.91,16.68][j]
        ph=.39*t+1.43*j
        footman(g,V((x,y,crest-.056)),[72,103,-116,-66][j],16+13*sin(ph*.52),ph,clay[[6,8,5,1][j]],1.19*sin(ph*.5+j))
    posemesh('Ridge | %02d'%j,sequence(6,85,3),crowd,8)
# Blocking of the more prominent extras, with their own crouch and turn profiles.
# Head marks, range, orientation and flexion in degrees. Most leave the gate during the lens change.
extras=[
 (0,7.25,[(6,19,364,62,17),(12,86,399,69,21),(16,65,494,100,43),(20,-38,557,92,65),(25,-81,460,112,40),(40,-356,390,90,28),(85,-620,300,100,21)]),
 (1,6.27,[(6,157,508,-50,53),(10,137,583,-54,69),(13,29,634,-74,68),(17,-112,641,-86,72),(23,-204,469,-151,49),(27,-61,387,-145,28),(30,12,300,-138,15),(33,16,243,-140,19),(36,-10,286,-153,35),(40,-160,404,-150,49),(48,-362,333,-120,30),(85,-628,260,-120,30)]),
 (4,8.8,[(6,603,424,154,26),(12,539,469,160,39),(16,486,501,144,46),(21,356,428,157,21),(24,404,364,169,26),(29,557,508,155,61),(35,630,546,202,63),(45,816,646,214,61),(85,1306,770,181,27)]),
 (2,8.15,[(6,729,402,105,15),(12,810,363,80,11),(17,813,377,47,15),(22,868,384,85,21),(25,965,384,110,25),(32,1316,430,115,16),(85,1800,237,140,17)]),
 (7,7.54,[(6,415,664,-72,61),(16,489,717,-84,83),(21,530,677,-80,72),(24,573,589,-79,61),(27,570,499,-76,56),(31,676,375,-71,48),(34,731,326,-66,37),(37,745,268,-71,14),(40,764,263,-80,15),(43,730,301,-65,26),(46,701,395,-107,40),(49,808,439,-152,38),(53,835,395,-160,24),(56,768,406,-125,20),(65,1135,403,-158,32),(85,1682,383,-130,33)]),
 (5,10.7,[(6,271,562,77,38),(16,235,437,48,29),(23,356,421,51,18),(32,517,427,63,23),(41,692,345,93,27),(49,831,399,113,23),(56,797,419,135,37),(67,444,453,81,46),(78,153,336,59,34),(85,54,352,76,25)]),
 (8,11.8,[(6,778,472,-96,31),(26,556,495,-82,36),(36,443,385,-99,28),(42,310,401,-61,22),(48,111,378,-71,42),(56,-85,396,-90,30),(85,-290,459,-79,35)]),
 (3,12.4,[(6,1109,440,-125,21),(21,789,488,-135,41),(29,845,457,-132,29),(39,936,414,-106,41),(48,973,397,-146,27),(55,973,402,-75,34),(69,741,467,-96,31),(85,810,433,-75,37)])]
for j,(ci,dep,path) in enumerate(extras):
    def background(g,t):
        x,y,yaw,bend=T(path,t)
        ph=t*.346+j*1.4
        view=duel_view(t)
        dest=unproject(view,x,y,dep+.23*sin(.116*t+j))
        a=R(bend,3*sin(ph),yaw+8*sin(ph))
        p=dest-a@V((0,-.053,.672))-Z*(.898-.12*(bend/75)**2-.038*cos(ph*2))
        reach=1.24*sin(ph*.64+j*.71)
        if j==4:reach=-.54+.32*sin(ph)
        if j==0:reach=-.49+.32*sin(ph)
        if j==3:reach=.36+.51*sin(ph-.41)
        footman(g,p,yaw,bend,ph,clay[ci],reach,.284,10*sin(ph))
    posemesh('Infield | %02d'%j,sequence(6,85,2),background,10)

group('03    /    Field and standards     86 - 239')
# The long-lens setup. Drift and relative focal length sampled against
# a patch of foreground stubble, not against the approaching formation.
lens3=[(86,0,0,1),(89,7.7,-.3,1),(92,12.7,-2.2,1.002),(95,11.7,-2.2,1.003),
 (98,6.5,-1,1.004),(101,7.3,-1.1,1.005),(105,11,1.6,1.005),(110,9,.7,1.005),
 (116,-3.7,4.8,1.006),(119,-2.2,4.5,1.006),(123,3.4,4.4,1.005),
 (128,1,10.2,1.002),(131,-.8,9.9,.999),(136,1.6,8.5,.993),(140,1.3,7.5,.99),
 (143,-2.6,10.4,.986),(146,-11.4,12.1,.983),(149,-15.1,9.8,.98),
 (155,-17.9,4.1,.974),(161,-26.4,5,.969),(167,-31.4,7.3,.963),(171,-29,7.5,.958),
 (176,-36.4,12.2,.954),(182,-46.5,13.9,.947),(188,-36.8,15,.941),
 (194,-37.2,16.5,.935),(197,-39.9,13.3,.931),(200,-44.7,2.2,.927),
 (203,-43.9,-6.5,.924),(206,-45,-7.9,.921),(210,-45,-7,.917),(213,-40,-5,.914),
 (215,-33,-.4,.912),(218,-29.5,9.6,.908),(221,-26.5,9.3,.905),
 (224,-16.8,9,.901),(227,-16.4,10.3,.898),(230,-12.4,7.6,.895),
 (233,-3.4,4.3,.891),(236,.9,3.2,.888),(239,1.7,3,.885)]
ORIGIN=V((300,0,1.55))
F=9400.
def fields(t):
    dx,dy,s=T(lens3,t)
    return dx+(1-s)*17,dy+(1-s)*193,F*s
def cavalry_view(t):
    dx,dy,f=fields(t)
    return ORIGIN,dx/f,dy/f,f
setup_camera('03 | Field',86,239,cavalry_view)
def world_x(t,u,y):
    dx,dy,f=fields(t)
    return (u-640-dx)*y/f
profile3=[
 (20,1010),(31,750),(40,623),(48,539),(55,499),(60,459),(65,394),(69,369),
 (74,344),(79,327),(84,311),(88,292),(93,298),(98,309),(102,314),(106,319),
 (112,326),(118,331),(127,328),(137,347),(150,376),(180,412)]
def level(x,y):
    # Undulating slope; the high point hides the lower legs until the crest.
    pix=T(profile3,y)[0]
    pix+=min(1,max(0,(108-y)/12))*max(0,1-abs(y-91)/21)*(-2.7*x)
    pix+=exp(-((y-67)/7.3)**2)*(-58*exp(-((x+2.64)/1.03)**2)+32*exp(-((x+.91)/.78)**2))
    pix+=2.3*sin(1.54*x+.45*y)+1.48*sin(.69*x-.91*y)
    return 1.55+(360-pix)*y/F
def fieldpt(x,y,h=0):
    return V((x,y,level(x,y)+h))
soil=[mat('Dust %d'%i,(.574+w,.481+w,.399+w)) for i,w in enumerate([.045,.01,-.037,.068])]
grass=[mat('Stubble %d'%i,(.591+w,.508+w,.409+w)) for i,w in enumerate([-.082,-.052,-.025,.028])]
pasture=Form()
# Ground support, real depth and foremost lip.
grid=[]
for j in range(254):
    y=24+.44*j
    row=[]
    for i in range(87):
        x=(i-43)*y*.00155
        row.append(fieldpt(x,y))
    grid.append(row)
slab(pasture,grid,dry)
# Strips and patches running with the relief, then sporadic small tufts.
def patch(g,x,y,wx,wy,h,m,n=9):
    pts=[fieldpt(x,y,h)]
    for i in range(n):
        a=TAU*i/n
        pts.append(fieldpt(x+wx*cos(a),y+wy*sin(a),h*.60))
    g.add(pts,[(0,1+i,1+(i+1)%n) for i in range(n)],m)
for i in range(750):
    y=rng.uniform(30,105)
    x=rng.uniform(-.066,.066)*y
    patch(pasture,x,y,rng.uniform(.05,.37),rng.uniform(.09,.67),.008,rng.choice(soil),8)
for i in range(3500):
    y=rng.uniform(29,98)
    x=rng.uniform(-.063,.063)*y
    p=fieldpt(x,y,-.008)
    scale=rng.uniform(.019,.108)*(.63 if y<75 else 1)
    m=rng.choice(grass)
    verts=[]; faces=[]
    for j in range(4):
        w=rng.uniform(.0012,.006)
        root=p+V((rng.uniform(-.018,.018),0,0))
        tip=root+V((rng.uniform(-.55,.81),rng.uniform(-.3,.3),rng.uniform(.42,1.1)))*scale
        verts.extend((root-X*w,root+X*w,tip))
        faces.append((3*j,3*j+1,3*j+2))
    pasture.add(verts,faces,m)
earth=pasture.build('Steppe | crest, wheel ruts and stubble')
earth.location.x=300

# In metres. The first four are the individual leading paths, from left to right.
# Following ranks turn, open up, and re-occlude behind the foremost mounts.
beats=[86,98,110,122,134,146,158,170,182,194,206,218,230,239]
lanes=[
 (112,69,[295,289,271,255,257,249,248,253,264,278,272,280,294,303]),
 (112,64,[464,466,449,444,452,453,450,449,454,460,461,462,495,523]),
 (111,65.7,[605,622,645,648,650,646,632,639,643,661,671,685,715,737]),
 (113,66,[708,728,744,754,771,772,768,775,788,812,836,857,879,901]),
 (121.5,73,[776,789,775,762,771,790,809,839,855,880,895,896,880,852]),
 (117,80.55,[942,951,949,949,945,932,931,916,954,963,979,989,1007,1025]),
 (120,84.7,[1127,1137,1100,1072,1063,1032,998,980,965,956,950,947,943,943]),
 (120,76.2,[422,385,354,315,294,279,271,265,241,230,223,214,213,218]),
 (129.5,77,[882,871,855,830,770,696,621,578,562,549,544,550,560,566]),
 (130,89,[1007,1005,995,976,960,939,931,909,899,901,898,902,903,907]),
 (132,96,[723,698,679,659,631,614,598,572,540,512,477,434,399,368]),
 (134.5,92,[540,544,546,536,524,511,487,462,449,436,410,393,364,343]),
 (138,99,[1063,1077,1088,1090,1082,1074,1075,1087,1082,1075,1069,1078,1091,1097]),
 (131,88,[376,350,329,301,269,242,208,182,170,164,177,195,201,218]),
 (134,103,[823,810,805,788,777,762,745,741,741,744,754,773,792,809]),
 (145,109,[678,681,681,683,687,678,650,601,591,574,573,596,594,587]),
 (146,108,[967,975,977,969,963,957,944,920,886,856,840,819,794,769]),
 (140,99,[494,477,464,451,429,402,382,352,346,346,323,312,289,268])]
def horse_route(row):
    start,end,xs=row
    marks=[]
    for u,t in zip(xs,beats):
        y=start+(end-start)*(t-86)/153+4.35*sin(pi*(t-86)/153)+ (9*(t-86)/153 if start>129 else 0.)
        marks.append((t,world_x(t,u,y),y))
    return marks
routes=list(map(horse_route,lanes))
mounts=[mat('Horse %02d'%i,col) for i,col in enumerate([
 (.388,.209,.137),(.272,.157,.122),(.218,.208,.215),(.109,.122,.153),
 (.795,.80,.785),(.374,.209,.148),(.405,.267,.161),(.336,.207,.169),
 (.394,.32,.231),(.31,.302,.287),(.34,.308,.287),(.45,.375,.318),
 (.34,.283,.264),(.398,.338,.289),(.431,.407,.394),(.35,.30,.264),
 (.457,.383,.315),(.498,.397,.329)])]
riders=[mat('Mounted %02d'%i,col) for i,col in enumerate([
 (.194,.305,.459),(.135,.365,.307),(.359,.274,.389),(.235,.317,.355),
 (.389,.46,.512),(.339,.294,.238),(.316,.359,.444),(.43,.281,.213),
 (.565,.349,.15),(.422,.438,.429),(.421,.446,.511),(.442,.368,.284),
 (.306,.361,.426),(.424,.334,.34),(.369,.378,.403),(.463,.422,.392),
 (.427,.336,.332),(.356,.417,.381)])]
tack=mat('Saddlery',(.144,.103,.087))
trim=mat('Saddle trim',(.502,.377,.22))
hoof=mat('Hoof',(.13,.132,.139))
equine=[(-.888,.064,.083),(-.854,.157,.181),(-.749,.283,.297),(-.575,.326,.354),
        (-.4,.346,.38),(-.19,.378,.365),(.02,.393,.384),(.234,.372,.368),
        (.45,.345,.345),(.661,.363,.367),(.808,.334,.321),(.925,.236,.245),(.972,.095,.13)]
neckhorse=[(0,.259,.372),(.19,.253,.361),(.36,.224,.34),(.52,.196,.312),
           (.69,.165,.26),(.87,.132,.188),(1,.128,.137)]
horseface=[(-.026,.081,.075),(.01,.112,.111),(.12,.153,.169),(.30,.16,.165),
           (.52,.124,.132),(.79,.10,.113),(.91,.114,.095),(1,.09,.073)]
hoofpath=[
 (0,-.392,.003,-5),(.085,-.132,0,0),(.18,.184,0,1),(.241,.382,.029,9),
 (.32,.519,.143,39),(.44,.44,.328,58),(.55,.168,.46,73),
 (.64,-.166,.425,64),(.76,-.458,.269,31),(.86,-.544,.113,10),(.943,-.502,.039,1),(1,-.392,.003,-5)]
backpath=[
 (0,-.392,0,0),(.11,-.006,.0,1),(.22,.375,.009,8),(.32,.646,.108,35),
 (.44,.471,.274,53),(.57,.141,.345,57),(.70,-.278,.26,42),(.82,-.522,.123,22),
 (.93,-.501,.042,7),(1,-.392,0,0)]
def path_pose(route,t):
    x,y=T(route,t)
    ahead=T(route,t+2)[0]-T(route,t-2)[0]
    forward=T(route,t-2)[1]-T(route,t+2)[1]
    return x,y,atan2(ahead,max(.01,forward))
def mount_leg(g,m,i,d,fore,cyc,bob,rise,shift,t):
    x=d*(.187 if fore else .202)
    y=-.588 if fore else .63
    p=(cyc+(.143*d if fore else .50+.091*d))%1
    dy,h,f=T(hoofpath if fore else backpath,p)
    foot=V((x*.815+.037*d*sin(TAU*p)+shift*.39,y+dy,.067+h))
    # Solve the support interval in world coordinates: match the footprint
    # to a fixed point on the slope, then blend into the recovery arc.
    route=routes[i]
    x0,y0,theta=path_pose(route,t)
    yaw=R(0,0,theta*180/pi)
    origin=fieldpt(x0,y0)
    planted=(p+.32)%1-.32
    period=12.3+(i%3)*.47
    mid=t+(.104-planted)*period
    weight=max(0.,min(1.,1.0-(abs(planted-.104)-.11)/.13))
    if 86<=mid<=239 and weight>0:
        mx,my,a=path_pose(route,mid)
        mark=fieldpt(mx,my)+R(0,0,a*180/pi)@V((x*.877,y,.067))
        local=yaw.transposed()@(mark-origin)
        foot.x+=weight*(local.x-foot.x)
        foot.y+=weight*(local.y-foot.y)
    contact=origin+yaw@foot
    foot.z+=level(contact.x,contact.y)-origin.z
    fet=foot+R(f,0,0)@V((0,.037,.119))
    g.surf(((-.067,.067,.083,-.021),(-.04,.067,.078,-.017),(.02,.056,.066),(.045,.05,.054)),
           foot,R(f,0,0),1,hoof)
    g.ell(fet,.061,m)
    g.rod(foot,fet,.052,m,.046)
    if fore:
        hip=V((x+shift,y+.042,1.278+bob+rise))
        elbow=hip+V((0,.074+.32*dy,-.35-.064*sin(TAU*p)))
        carpus=ik(elbow,fet,-Y,.427,.372)
        g.ell(hip,(.165,.245,.354),m,R(-12,0,0))
        segment(g,hip,elbow,m,.144,upper,X)
        segment(g,elbow,carpus,m,.095,lower,X)
    else:
        hip=V((x+shift,y,1.31+bob-rise))
        stifle=hip+V((0,-.161+.36*dy,-.41+.056*sin(TAU*p)))
        carpus=ik(stifle,fet,Y,.42,.387)
        g.ell(hip,(.171,.268,.309),m,R(19,0,0))
        segment(g,hip,stifle,m,.136,upper,X)
        segment(g,stifle,carpus,m,.11,lower,X)
    g.ell(carpus,.067,m)
    g.rod(carpus,fet,.054,m,.037)
@lru_cache(None)
def depth_color(m,i):
    a=.63 if i>=10 else .36 if i>=7 else .11 if i>=5 else 0.
    if not a:return m
    return mat('Air | '+m.name+str(i),tuple((1-a)*v+a*d for v,d in zip(m.diffuse_color,(.664,.622,.59))))
def horse_pair(g,t,i):
    # Independent 4-beat foot contacts and aerial interval; rider absorbs the
    # rise in the hips and elbows. Straps and reins terminate on the moving limbs.
    m=depth_color(mounts[i],i); r=depth_color(riders[i],i)
    cyc=(t-86)/(12.3+(i%3)*.47)+[.13,.42,.72,.05,.56,.24,.35,.68,.32][i%9]
    p=cyc*TAU
    roll=.026*sin(p+.38)
    bob=-.073*cos(p-.38)+.018*sin(2*p)
    rise=.069*sin(p-.7)
    rot=R(-rise*78,roll*96,2*sin(p*.5+i))
    chest=V((roll,0,1.205+bob))
    g.surf(equine,chest,rot@R(-90,0,0),1,m)
    for d in (-1,1):
        for fore in (True,False):mount_leg(g,m,i,d,fore,cyc,bob,rise,roll,t)
    # Tail, arched neck, poll, ears, muzzle and tack.
    rump=chest+rot@V((0,.854,.229))
    g.pipe([rump,rump+V((.034, .146,-.117)),rump+V((.14*sin(p*.51),.494,-.435)),
            rump+V((.217*sin(p*.51+.44),.864,-.568+.079*cos(p)))],.065,hoof)
    start=chest+rot@V((0,-.456,.021))
    poll=V((roll+.06*sin(p*.47+i),-.879+.073*sin(p),2.004+bob+rise+.038*sin(p+.16)))
    ng=basis(poll-start)
    g.surf(neckhorse,start,ng,(1,1,(poll-start).length),m)
    g.ell(start.lerp(poll,.65)+ng@V((0,.203,0)),(.083,.086,.431),hoof,ng)
    hr=R(149+11*sin(p-.5),10*cos(p*.5),10*sin(p*.32+i))
    g.surf(horseface,poll,hr,(1,1,.555),m)
    nose=poll+hr@Z*.486
    g.ell(nose,(.112,.093,.089),m,hr)
    g.surf(((0,.111,.117),(.03,.117,.112)),poll+hr@Z*.394,hr,1,tack)
    g.surf(((0,.165,.176),(.022,.165,.176)),poll+hr@Z*.093,hr,1,tack)
    for d in (-1,1):
        ear=poll+hr@V((d*.091,0,.023))
        g.surf(((0,.031,.042),(.053,.044,.054),(.144,.02,.024),(.178,.004,.009)),
               ear,R(15+6*cos(p),d*13,0),1,m)
        g.pipe([ear,poll+hr@V((d*.164,0,.139)),poll+hr@V((d*.123,0,.281)),
                poll+hr@V((d*.114,.0,.418))],.012,tack)
    # Saddle shell with raised rear and front lips.
    pad=chest+rot@V((0,.075,.342))
    g.ell(pad,(.34,.387,.103),tack,rot)
    for off in (-.21,.26):
        g.ell(pad+rot@V((0,off,.063)),(.234,.085,.1),trim,rot)
    hip=pad+V((.031*sin(p-.8),0,.182+.045*cos(p+.45)))
    tilt=12+9*cos(p+.2)+5*sin(i*2)
    torso=R(tilt,4*sin(p-.54),6*sin(.57*p+i))
    clav=hip+torso@Z*.504
    headpos=clav+torso@V((0,-.055,.198))
    core(g,hip,clav,torso,headpos,R(4+3*sin(p),3*sin(p),7*sin(p*.41+i)),r)
    for d in (-1,1):
        upperhip=hip+torso@X*(.117*d)
        knee=chest+rot@V((d*.417,-.153,.284+.032*cos(p-.47)))
        ankle=knee+V((d*(.022+.027*cos(p+.5)),.079+.067*sin(p),-.386))
        leg(g,r,upperhip,knee,ankle,R(0,0,d*17))
        g.pipe([pad+rot@V((d*.205,.083,.046)),knee+V((-.038*d,.067,.027)),
                ankle+V((-.055*d,-.05,-.075)),ankle+V((.063*d,-.05,-.075)),
                ankle+V((.082*d,-.049,-.017))],.015,tack)
        sh=clav+torso@X*(d*.197)
        spread=.041*sin(p+1.8*d)
        wrist_height=.315+.071*sin(p+.77*d)
        # Separate brief visible raised-arm accents in the first two lanes.
        pulse=0.
        if i==0 and d>0:pulse=T([(86,0),(182,0),(192,1),(195,.87),(202,0),(239,0)],t)[0]
        if i==1 and d<0:pulse=T([(86,0),(178,0),(187,.51),(195,0),(211,.05),(219,.63),(228,0),(239,0)],t)[0]
        hand=hip+V((d*(.169+spread+.16*pulse),-.443+.035*cos(p+d)+.138*pulse,
                    wrist_height+.43*pulse))
        el=ik(sh,hand,V((d*1.18,.29,-.65+.39*sin(p))),.308,.346)
        wr=hand+norm(el-hand)*.062
        arm(g,r,sh,el,wr,torso@X)
        fist(g,r,hand,wr,-Y)
        bit=poll+hr@V((d*.118,.031,.423))
        g.pipe([bit,bit.lerp(hand,.31)+V((.105*d,0,-.075)),
                bit.lerp(hand,.66)+V((.089*d,0,-.128)),hand],.0095,tack)
for i,route in enumerate(routes):
    horse=posemesh('Mounted group %02d | horse, rider and reins'%(i+1),
                 sequence(86,239,1 if i<5 else 2),lambda g,t:horse_pair(g,t,i),12 if i<5 else 8)
    for t in sequence(86,239):
        x,y,u=path_pose(route,t)
        pos=V((300+x,y,level(x,y)))
        keys(horse,'location',t,pos)
        keys(horse,'rotation_euler',t,(0.,0.,u))
def cast(g,t):
    for route in routes:
        x,y=T(route,t)
        patch(g,x,y,.393,.873,.018,shadow,12)
        patch(g,x+.235,y+.134,.499,1.037,.012,soil[2],12)
contact=posemesh('Mounts | contact patches',sequence(86,239,2),cast,6)
contact.location.x=300

# Standard bearers and their cloth. A crosswind travels down each streamer
# with a phase delay; the hoist edge stays on its pole as the bearer moves.
flagmat=[
 mat('Vermilion',(.617,.237,.167)),mat('Saffron',(.701,.483,.196)),
 mat('Verdigris',(.171,.526,.388)),mat('Charcoal blue',(.171,.207,.266)),
 mat('Sienna',(.529,.265,.194)),mat('Ink',(.23,.258,.296))]
linen=mat('Pale flag fields',(.759,.694,.574))
pole=mat('Standards',(.279,.203,.141))
def flag(g,base,tip,shade,phase,w,h,trailing,amplitude):
    g.rod(base,tip,.022,pole,.016,n=7)
    axis=norm(tip-base)
    g.ell(tip,(.043,.043,.071),bronze)
    normal=norm(V((.69+.25*cos(phase/2),.44+.59*sin(phase/3),0)))
    side=norm(axis.cross(normal))
    def drape(u,v):
        ang=phase-6.7*u+.58*v
        lift=(.208*sin(ang)-.39-.28*cos(phase*.44))*u**1.32+.045*sin(phase*.4)*u
        wave=.205*sin(ang)*min(u*3.1,1)*amplitude
        slope=axis*(-h*(v+.039)+lift)
        return tip+slope+w*(normal*(u*(.92+.075*cos(ang)))+side*wave)
    for j in range(6):
        pts=[]; faces=[]
        for k in range(9):
            u=k/8
            for l in range(2):
                pts.append(drape(u,(j+l)/6))
            if k:
                f=k*2-2; faces.append((f,f+2,f+3,f+1))
        g.add(pts,faces,shade if j in (0,5) or not trailing else linen,True)
    for j in range(trailing):
        v=j/max(1,trailing-1)
        pts=[]; faces=[]
        for k in range(7):
            u=1+k*.109
            for l in range(2):
                pos=drape(u,v+.059*l)
                pos.z+=.12*(u-1)*sin(phase*2-3*u+j)
                pts.append(pos)
            if k:
                f=2*k-2;faces.append((f,f+2,f+3,f+1))
        g.add(pts,faces,shade,True)
flag_tracks=[
 (2,[754,775,770,745,719,667,625,591,548,505,484,471,464,465],4.29,131,1.05,1.98,4),
 (3,[577,585,590,586,560,538,496,455,412,379,336,297,263,245],4.39,141,.82,1.62,3),
 (1,[855,859,876,871,834,791,760,732,724,706,677,695,755,817],4.13,135,.96,1.84,3),
 (0,[190,210,220,216,201,182,158,142,133,112,104,91,84,78],4.25,143,.72,1.8,3),
 (3,[359,364,379,363,322,298,264,248,220,196,180,163,157,144],4.47,147,.71,1.6,3),
 (4,[295,319,347,362,395,415,449,476,514,559,570,604,635,661],4.47,149,.88,1.52,2)]
for j,(x,c) in enumerate([(244,0),(277,1),(320,4),(453,0),(478,3),(511,5),(661,4),(688,0),
                         (786,0),(827,0),(889,4),(912,1),(958,0),(978,4),(1000,3),
                         (1028,1),(1051,3),(1096,3),(1143,4),(1203,2),(1241,0),(1304,1)]):
    trail=[]; v=rng.uniform(-1.24,.46)
    for t in beats: trail.append(x+(t-86)*v+fields(t)[0]+13*sin(j+.049*t))
    flag_tracks.append((c,trail,rng.uniform(4.04,4.82),rng.uniform(141,159),
                        rng.uniform(.44,.87),rng.uniform(1.27,1.97),rng.choice((0,2,3))))
for j in range(7):
    x0=[408,545,645,738,822,903,1072][j]
    x1=[206,282,341,390,642,689,1000][j]
    flag_tracks.append(([3,0,3,5,4,3,0][j],[x0+(x1-x0)*(t-86)/153 for t in beats],
               4.36+.49*sin(j*2),156+.89*j,.69+.13*sin(j),1.68,3))
def banner_march(g,t):
    for i,(c,xs,height,y0,width,size,tails) in enumerate(flag_tracks):
        y=y0-(t-86)*(.163 if i<3 else .123)
        phi=t*(.26+.031*(i%4))+i*1.47
        x=world_x(t,T(list(zip(beats,xs)),t)[0],y)
        tip=fieldpt(x,y,height+.10*sin(phi)+.067*cos(.146*t+i))
        base=fieldpt(x+.096*cos(.223*t+i)+.355*sin(.091*t+i),y-.28,-.06)
        flag(g,base,tip,flagmat[c],phi,width,size,tails,1)
        if i<3:
            for d in (-1,1):
                g.pipe([tip,tip+V((.086*d,0,.039)),tip+V((.117*d,0,.174))],.019,bronze)
def marchers(g,t):
    for i,(c,xs,height,y0,width,size,tails) in enumerate(flag_tracks):
        y=y0-(t-86)*(.163 if i<3 else .123)
        x=world_x(t,T(list(zip(beats,xs)),t)[0],y)
        base=fieldpt(x+.096*cos(.223*t+i)+.355*sin(.091*t+i),y-.28)
        p=base+V((-.13,.29,.0))
        phase=.349*t+.79*i
        m=depth_color(clay[(3*i+2)%len(clay)],11)
        r=R(11,3*cos(phase),6*sin(phase))
        hp=p+Z*(.88-.038*cos(phase*2))
        s=hp+r@Z*.492
        core(g,hp,s,r,s+r@V((0,-.047,.195)),R(4,0,11*sin(phase*.5)),m)
        for d in (-1,1):
            dhip=hp+X*(d*.105)
            foot=p+V((d*.156,.296*d*sin(phase),.082+max(d*cos(phase),0)*.12))
            leg(g,m,dhip,ik(dhip,foot,-Y,.42,.425),foot,I)
            shoulder=s+r@X*(d*.19)
            grip=base.lerp(fieldpt(x,y,height)+Z*(.10*sin(t*(.26+.031*(i%4))+i*1.47)+.067*cos(.146*t+i)),(1.24+d*.207)/height)
            el=ik(shoulder,grip,V((d*.86,.24,-.78)))
            wrist=grip+norm(el-grip)*.055
            arm(g,m,shoulder,el,wrist,r@X)
            fist(g,m,grip,wrist,Z)
# Tapering thickness, cut edges, and individually moving streamers.
flags=posemesh('March | standards and forked streamers',sequence(86,239,2),banner_march,7)
flags.location.x=300
troops=posemesh('March | rear ranks',sequence(86,239,4),marchers,6)
troops.location.x=300

# Pale distant low banks behind the formation close the notch at the horizon.
back=Form()
for j in range(27):
    x=-11+j*.892
    back.ell(V((x,161+1.7*sin(j),level(x,161)+.23)),
             (1.7,2.25,1.99+.36*sin(.7*j)),far,n=14)
back.build('Beyond the field').location.x=300

group('04    /    Eroded escarpment     240')
def escarpment(t):
    return V((600,0,1.57)),0,.081,3580.
setup_camera('04 | Ridge cut',240,240,escarpment)
edge=[(-140,85),(0,68),(112,69),(218,85),(328,119),(408,149),
      (476,159),(557,185),(649,207),(771,215),(893,219),(984,210),(1100,199)]
def skyline(u):
    return T(edge,u)[0]+1.5*sin(.034*u)+.89*sin(.118*u)
def lip(u):
    return unproject(escarpment(240),u,skyline(u),63)
cliff=Form(7)
rows=[]
# A real return between ledges carves the gully under the left and middle lip.
for j in range(47):
    v=j/46
    row=[]
    for i in range(141):
        u=-66+8*i+rng.uniform(-2.75,2.75)
        trough=exp(-((u-249)/301)**4)
        off=1.68*sin(.03*u+.6*j)+1.41*cos(.13*u+.41*j)
        y=skyline(u)+v*(814-skyline(u))+off
        depth=63-15*v+(3.26*exp(-((v-.58-.00017*(u-247))/.129)**2)-
                 1.2*exp(-((v-.32)/.064)**2))*trough
        depth+=rng.uniform(-.058,.058)+.21*sin(.035*u+.1*j)
        row.append(unproject(escarpment(240),u,y,depth))
    rows.append(row)
slab(cliff,rows,bank,True)
for j in range(1330):
    v=rng.randrange(1,42)
    p=rng.randrange(6,136)
    point=rows[v][p]
    wx=rng.uniform(.027,.123)
    cliff.ell(point,(wx,wx,rng.uniform(.03,.12)),rng.choice(soil),n=6)
for j in range(51):
    p=rows[rng.randrange(14,31)][rng.randrange(9,80)]
    cliff.ell(p,(rng.uniform(.12,.42),.36,rng.uniform(.16,.43)),dry,R(-5,rng.uniform(-43,43),0),8)
for rowi in (11,18):
    r=[]
    for a in range(7):
        line=[]
        for i in range(3,84):
            y=int(3.3*sin(i*.072)+rowi+2*sin(.168*i))
            st=rows[y][i]
            width=sin((i-3)/81*pi)
            low=st+V((.075*sin(i),-.39-rng.random()*.21,-.15))*width
            bed=rows[min(44,y+11)][i]
            if a==0:point=rows[y-3][i]
            elif a==1:point=st
            elif a==2:point=low
            elif a==3:point=low+V((.042,.31,-.78))*width
            elif a==4:point=low+V((0,.43,-1.06))*width
            elif a==5:point=bed+V((0,-.19,.07))*width
            else:point=rows[min(45,y+12)][i]
            line.append(point)
        r.append(line)
    for a in range(6):
        slab(cliff,r[a:a+2],soil[2] if a in (2,3) else bank)
cliff.build('Gully | sediment ledges and talus')
frieze=Form(7)
for j in range(64):
    if j<25:u=rng.uniform(0,394)
    else:u=rng.uniform(470,974)
    base=lip(u)
    base.y+=rng.uniform(.18,3.1)
    base.z-=rng.uniform(.22,.82)
    footman(frieze,base,rng.uniform(-37,78),rng.uniform(3,39),j*1.336,
            clay[j%len(clay)],rng.uniform(.01,1.02))
for j,u in enumerate([535,619,687,748,786,836,851,887,915]):
    p=lip(u)+Y*1.9
    tip=p+V((rng.uniform(-.68,.1),.38,rng.uniform(3.08,4.11)))
    flag(frieze,p,tip,flagmat[j%2],j*.73,.52+.26*sin(j)**2,1.56,0,.48)
frieze.build('Last frame | crowded skyline and standards')

# DELIVERY
sc.frame_set(1)
assert sc.render.engine == 'BLENDER_WORKBENCH'
assert [(m.frame,m.camera is not None) for m in sorted(sc.timeline_markers,key=lambda k:k.frame)]==[(1,True),(6,True),(86,True),(240,True)]
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
