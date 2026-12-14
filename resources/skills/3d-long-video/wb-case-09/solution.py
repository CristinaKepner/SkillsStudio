"""Cabin turbulence | CASE_09 | Blender 5.2.2, meters, 24 fps.
All geometry and animation are constructed here. Run with --background --factory-startup.
Coordinates: cabin forward is local -Y, object left is +X. Timings are 1-based.
"""
from pathlib import Path
import bpy, bmesh, math, json
from mathutils import Vector as V, Matrix, Quaternion
from math import sin,cos,pi,radians as rad,sqrt
from functools import lru_cache

REPRESENTATION = "G2"

# CAPTION
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实灾难电影，客机在飞行中遭遇颠簸。深蓝织物座椅挤满狭长的客舱，灰白舱壁衬着发亮的舷窗。昏暗的蓝灰色调中，间歇的冷白强光映出几名年轻乘客紧张的神情。上下有黑边，中英文字幕居中，上行白字带蓝边，下行英文较小。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 0.041666666666666664,
                           'description': '过道两侧的深蓝高背椅背后嵌着灰色折叠桌板。左前方是黑色短发、穿深色上衣的乘客，右前方是灰褐短发男子。隔帘后隐约可见浅发乘务员的蓝色衣袖，旁边是银灰色柜门。下方字幕为<text>朋友们 '
                                          '可能飞机在下几分钟里 将会有点颠簸</text>\n'
                                          "<text>Folks, it appears we're gonna have a bit of a bumpy ride for the "
                                          'next few minutes.</text>'},
                          {'shot_index': 2,
                           'start_time': 0.041666666666666664,
                           'end_time': 2.625,
                           'description': '右侧靠前的青年男子黑褐短发略乱，眉浓，嘴微张，橄榄绿外套内是蓝色格纹衬衫。左侧邻座的年轻女子扎深色马尾，穿浅蓝针织衫，神色不安。右后方露出一名短卷发女乘客。舱内有蓝白闪光。字幕有<text>朋友们 '
                                          '可能飞机在下几分钟里 将会有点颠簸</text>\n'
                                          "<text>Folks, it appears we're gonna have a bit of a bumpy ride for the "
                                          'next few minutes.</text>和<text>请系好您的安全带 把面前的餐盘合好...</text>\n'
                                          '<text>Please fasten your seat belts and put your tray tables...</text>'},
                          {'shot_index': 3,
                           'start_time': 2.625,
                           'end_time': 4.583333333333333,
                           'description': '右侧年轻女子肤色白皙，深棕发束在脑后，浅蓝针织衫内露出细条纹尖领。左后方窗边的深肤色男青年留短发，戴方框眼镜，穿深蓝套衫、浅蓝衬衫和领带。左下方椅背遮住一部分亮白舷窗。字幕有<text>请系好您的安全带 '
                                          '把面前的餐盘合好...</text>\n'
                                          '<text>Please fasten your seat belts and put your tray '
                                          'tables...</text>和<text>...然后在座位上坐好 直到我们飞过气流为止 谢谢</text>\n'
                                          '<text>...and seat backs in their upright positions until we get through '
                                          'this. Thank you.</text>'},
                          {'shot_index': 4,
                           'start_time': 4.583333333333333,
                           'end_time': 7.625,
                           'description': '前方偏左的年轻男子有浓密的深褐色短发，面色发白，双唇微分，橄榄绿布外套的宽翻领下是深蓝格纹衬衫。右后方靠走道是浅棕短发男子，右边缘的中年男子鬓发灰白。几排深蓝座椅后，舷窗透出蓝白强光，浅灰舱壁上方有横排暖白灯。下方字幕为<text>...然后在座位上坐好 '
                                          '直到我们飞过气流为止 谢谢</text>\n'
                                          '<text>...and seat backs in their upright positions until we get through '
                                          'this. Thank you.</text>'},
                          {'shot_index': 5,
                           'start_time': 7.625,
                           'end_time': 8.75,
                           'description': '右侧近处的年轻女子深色头发在脑后扎紧，脸颊微红，眼睛睁大，嘴唇微张。雾蓝色针织衫内是蓝白细条纹衬衫，领口附近有一道银色反光。左后方的短发男青年肤色深，方框眼镜映着窗光，藏蓝色套衫内有浅蓝衬衫和深色领带。下方字幕为<text>...然后在座位上坐好 '
                                          '直到我们飞过气流为止 谢谢</text>\n'
                                          '<text>...and seat backs in their upright positions until we get through '
                                          'this. Thank you.</text>'},
                          {'shot_index': 6,
                           'start_time': 8.75,
                           'end_time': 9.833333333333334,
                           'description': '客舱过道两侧坐满乘客。左前方是深色短发、穿橄榄绿外套和蓝格衬衫的青年男子，表情惊愕，深色长裤与扶手之间有一只折口白纸袋。右前方男子身穿黑色西装、浅蓝衬衫和小花纹领带，腰间有银色带扣。两侧深蓝椅背之间露出后排乘客，乳白色弧形顶板上有成对的灯带和成排风口。下方字幕为<text>喔!</text>\n'
                                          '<text>Whoa!</text>'},
                          {'shot_index': 7,
                           'start_time': 9.833333333333334,
                           'end_time': 10.0,
                           'description': '两幅藏蓝隔帘中间露出配餐间。左侧女乘务员留金色齐肩短发，穿淡蓝色衬衫和深蓝马甲，身前有一只带深色把手的圆筒形容器。右侧女乘务员的金发拢在脑后，蓝色制服领口有深蓝丝巾。两人之间有灰色长方形托盘。近处有一碗半透明的冰块、浅色杯子和斜放的长柄器具，右边是横纹隔板。字幕为<text>喔!</text>\n'
                                          '<text>Whoa!</text>'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['远处只露出局部的乘客按排数和可见轮廓概括，个别后排乘客的细小动作及座位遮挡未逐人精确对应。',
                                 '配餐间圆筒的透明效果、乘务员发丝的摆动和衣物褶皱未表现，托盘倾角和小物件位置为近似。',
                                 '首帧柜门上的小图标未逐个表现。'],
           'subjects': [{'anchor': '开头左前方椅背上方', 'appearance': '黑色短发乘客，深色上衣，肩侧有蓝色。'},
                        {'anchor': '开头左排远处、隔帘左边', 'appearance': '深色短发男子，穿黑色外衣。'},
                        {'anchor': '开头右前方椅背上方', 'appearance': '灰褐色短发男子，深色外套。'},
                        {'anchor': '开头右侧较远的过道座椅', 'appearance': '浅棕发乘客，衣着暗，侧面被前排遮挡。'},
                        {'anchor': '开头隔帘后方', 'appearance': '浅发女乘务员，深蓝制服和蓝色衣袖。'},
                        {'anchor': '成对座位右侧靠前，过道两侧可见时在左前方', 'appearance': '年轻男子，白皙肤色，深褐短发和粗眉，蓝色格纹布衬衫、橄榄绿外套、深色长裤。'},
                        {'anchor': '青年男子左边的邻座，窗边两人中位于右侧', 'appearance': '年轻女子，深色马尾，浅蓝色针织衫和蓝白条纹衬衫，眉间带忧色。'},
                        {'anchor': '青年男子肩后靠右边缘', 'appearance': '中年女子，深色短卷发，穿深色外衣。'},
                        {'anchor': '两名青年身后椅背之间', 'appearance': '数名乘客，只露出局部深色头发及模糊的侧脸。'},
                        {'anchor': '浅蓝针织衫女子左后方，紧邻明亮舷窗', 'appearance': '深肤色年轻男子，极短黑发，方框眼镜，深蓝套衫、浅蓝衬衫和深色领带。'},
                        {'anchor': '橄榄绿外套男子单独靠前时，左后排', 'appearance': '棕色中长发女子及几位短发男子，深色衣物，轮廓模糊。'},
                        {'anchor': '橄榄绿外套男子右后方靠过道', 'appearance': '浅棕色短发成年男子，深色西装，浅色衬衫。'},
                        {'anchor': '橄榄绿外套男子右后方的亮窗前', 'appearance': '短发男乘客，深色上衣，面部处于阴影中。'},
                        {'anchor': '橄榄绿外套男子后方靠右边缘', 'appearance': '中年男乘客，黑发夹有灰白，深色外套。'},
                        {'anchor': '过道右前方，白纸袋对面', 'appearance': '短发成年男子，黑色西装、浅蓝衬衫、深色花纹领带，腰间有金属扣。'},
                        {'anchor': '过道左侧纵列，橄榄绿外套男子身后', 'appearance': '深色短发女乘客及数名穿深色外衣的乘客。'},
                        {'anchor': '过道右侧纵列，黑西装男子后方', 'appearance': '棕发戴眼镜的成年男子，其余乘客的深色衣领和头部局部可见。'},
                        {'anchor': '配餐间帘缝左侧、圆筒容器旁', 'appearance': '女乘务员，浅金色齐肩发，蓝衬衫和深蓝色马甲。'},
                        {'anchor': '配餐间帘缝右侧、置物架前', 'appearance': '女乘务员，金发束起，蓝色制服和深蓝色领巾。'}]}}
OUT=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
rd=sc.render
rd.engine='BLENDER_WORKBENCH'
rd.resolution_x=1024
rd.resolution_y=576
rd.resolution_percentage=100
rd.fps=24
rd.fps_base=1
sc.frame_start=1
sc.frame_end=240
rd.image_settings.media_type='VIDEO'
rd.ffmpeg.format='MPEG4'
rd.ffmpeg.codec='H264'
rd.ffmpeg.constant_rate_factor='MEDIUM'
rd.ffmpeg.audio_codec='NONE'
rd.filepath=str(OUT/'L2.mp4')
rd.use_file_extension=True
rd.use_stamp=False
sc.display.render_aa='FXAA'
shade=sc.display.shading
shade.light='STUDIO'
shade.studio_light='paint.sl'
shade.color_type='MATERIAL'
shade.show_specular_highlight=False
shade.show_shadows=False
shade.show_cavity=True
shade.cavity_type='SCREEN'
shade.cavity_ridge_factor=.52
shade.cavity_valley_factor=1.23
shade.curvature_ridge_factor=.46
shade.curvature_valley_factor=.86
sc.display.matcap_ssao_distance=.115
sc.display.matcap_ssao_samples=10
shade.show_object_outline=False
sc.view_settings.view_transform='Standard'
sc.world=bpy.data.worlds.new('Soft skylight')
sc.world.color=(.66,.74,.82)
ZERO=V((0,0,0))
X=V((1,0,0));Y=V((0,1,0));Z=V((0,0,1))
I=Quaternion()
def rz(a): return Quaternion(Z,rad(a))
def rx(a): return Quaternion(X,rad(a))
def ry(a): return Quaternion(Y,rad(a))
def rot(yaw=0,nod=0,tilt=0):
    return rz(yaw)@rx(nod)@ry(tilt)
def clamp(t,a=0,b=1):return min(max(t,a),b)
def mix(a,b,t):return a+(b-a)*t
def key(table,t):
    # Nonuniform Hermite keys. Limit derivatives on reversals.
    j=0
    while j<len(table)-2 and table[j+1][0]<t:j+=1
    a,b=table[j:j+2]; z=table[max(0,j-1)]; c=table[min(j+2,len(table)-1)]
    dt=b[0]-a[0]; u=clamp((t-a[0])/dt)
    def one(k):
        l=(a[k]-z[k])/(a[0]-z[0]) if a!=z else 0
        m=(b[k]-a[k])/dt
        r=(c[k]-b[k])/(c[0]-b[0]) if c!=b else 0
        v=2*l*m/(l+m) if m*l>0 else 0
        w=2*m*r/(m+r) if m*r>0 else 0
        return mix(a[k],b[k],u*u*(3-2*u))+dt*u*(1-u)*((1-u)*v-u*w)
    return tuple(one(k) for k in range(1,len(a)))
def addkey(o,name,t):o.keyframe_insert(data_path=name,frame=t)
def pose(o,xyz,q=I,t=None,scale=None):
    o.location=xyz
    if o.rotation_quaternion.dot(q)<0: q=-q
    o.rotation_quaternion=q
    if scale is not None:o.scale=scale
    if t is not None:
        addkey(o,'location',t);addkey(o,'rotation_quaternion',t)
        if scale is not None:addkey(o,'scale',t)
    return o
def mat(name,col,light=True):
    m=bpy.data.materials.new(name)
    m.roughness=1.0
    m.diffuse_color=(*col,1)
    # Workbench material response to pulses of cool light outside the cabin
    pulses=[(18,0),(19,.42),(20,0),(21,.36),(22,.78),(23,.91),(24,.93),(25,.88),
        (26,.78),(27,.80),(28,.98),(29,.84),(30,.96),(31,.9),(32,.98),(33,.75),(34,1),
        (35,.89),(36,1),(37,.12),(38,0),(110,0),(111,.21),(115,.16),(116,0),
        (164,0),(165,.28),(166,.18),(167,.01),(168,.24),(169,.17),(170,.29),(171,.16),(172,.19),
        (173,.32),(174,.35),(175,.31),(176,0),(213,0),(214,.33),(215,.56),(216,.41),
        (217,.56),(220,.53),(224,.49),(229,.6),(233,.63),(234,.59),(235,0)]
    if light:
        for t,w in pulses:
            m.diffuse_color=tuple(mix(v,h,w) for v,h in zip(col,(.31+.68*col[0],.41+.73*col[1],.68+.79*col[2])))+(1,)
            addkey(m,'diffuse_color',t)
    return m
def person(color,name):
    return (mat(name,color),mat(name+' / front',tuple(x*.50 for x in color)),mat(name+' / joints',tuple(x*.81 for x in color)))
sam=person((.82,.401,.163),'A / ochre')
laura=person((.147,.58,.536),'B / jade')
brian=person((.382,.32,.607),'C / periwinkle')
guy=person((.295,.449,.633),'D / steel blue')
crew1=person((.602,.315,.39),'Crew / rose')
crew2=person((.253,.51,.66),'Crew / cerulean')
extras=[person(c,'Passenger %02d'%i) for i,c in enumerate([
    (.477,.514,.571),(.367,.49,.48),(.54,.465,.402),(.47,.414,.492),(.315,.396,.46)])]
wall=mat('Hull panels',(.648,.707,.76))
lining=mat('Recess',(.395,.489,.567))
porcelain=mat('Trim',(.878,.892,.874))
ceiling=mat('Headliner',(1.41,1.52,1.68))
groove=mat('Inset shadow',(.12,.171,.215))
metal=mat('Satin fittings',(.391,.429,.482))
seat=mat('Seat cushion',(.123,.205,.306))
piping=mat('Seat trim',(.212,.314,.415))
shell=mat('Seat shell',(.236,.31,.392))
arm=mat('Armrest',(.083,.134,.183))
tray=mat('Tray table',(.55,.624,.677))
floor=mat('Aisle',(.219,.275,.323))
curtain=mat('Divider',(.095,.148,.235))
glow=mat('Light strip',(1.36,1.28,.99))
sky=mat('Porthole',(1.47,1.64,1.8))
paper=mat('Paper',(.97,.936,.79))
black=mat('Matte',(0,0,0),False)
def obj(name,mesh=None,m=None,parent=None):
    o=bpy.data.objects.new(name,mesh);group.objects.link(o)
    if parent is not None:o.parent=parent
    o.rotation_mode='QUATERNION'
    if m is not None:
        if not len(mesh.materials):mesh.materials.append(m)
        o.material_slots[0].link='OBJECT';o.material_slots[0].material=m
    return o
def mesh(name,verts,faces,smooth=True):
    g=bpy.data.meshes.new(name)
    g.from_pydata(verts,[],faces)
    if smooth:
        for p in g.polygons:p.use_smooth=True
    g.update()
    return g
@lru_cache(None)
def block(size,bev,n):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:
        for i,s in enumerate(size):v.co[i]*=s
    if bev:
        bm.normal_update()
        bmesh.ops.bevel(bm,profile=.5,geom=list(bm.edges),offset=min(bev,.493*min(size)),segments=n,affect='EDGES')
    g=bpy.data.meshes.new('Rounded section')
    bm.to_mesh(g);bm.free()
    for p in g.polygons:p.use_smooth=all(abs(n)<.999 for n in p.normal)
    g.update()
    return g
def box(name,p,d,m,b=.008,q=I,parent=None,n=3):
    return pose(obj(name,block(tuple(d),b,n),m,parent),p,q)
def loft(name,rings,n=24,exponent=1):
    verts=[];faces=[]
    def power(x):return math.copysign(abs(x)**exponent,x)
    for j,(z,wide,thick,dy) in enumerate(rings):
        for i in range(n):
            a=2*pi*i/n
            verts.append((wide*power(cos(a)),dy+thick*power(sin(a)),z))
            if j:
                k=(j-1)*n+i;l=(j-1)*n+(i+1)%n
                faces.append((k,l,l+n,k+n))
    faces.append(tuple(reversed(range(n))))
    faces.append(tuple(range((len(rings)-1)*n,len(rings)*n)))
    g=mesh(name,verts,faces)
    g.polygons[-2].use_smooth=g.polygons[-1].use_smooth=False
    return g
@lru_cache(None)
def sphere(n):
    return loft('Ellipsoid',[(sin(pi*i/n),cos(pi*i/n),cos(pi*i/n),0) for i in range(1-n//2,n//2)],n)
def oval(name,p,d,m,q=I,parent=None,n=20):
    return pose(obj(name,sphere(n),m,parent),p,q,scale=d)
@lru_cache(None)
def cylinder(n):
    return loft('Rounded dowel',[(-.5,.93,.93,0),(-.485,1,1,0),(.485,1,1,0),(.5,.93,.93,0)],n)
def rod(name,a,b,r,m,parent=None,n=16):
    a=V(a);b=V(b);d=b-a
    return pose(obj(name,cylinder(n),m,parent),(a+b)/2,d.to_track_quat('Z','Y'),scale=(r,r,d.length))
@lru_cache(None)
def skull(body,front,res):
    # One flattened coloured plane cut into the smooth head, no facial features.
    rings=[(-.087,.041,.066,-.017),(-.0864,.045,.071,-.017),(-.083,.05,.078,-.016),
        (-.076,.057,.09,-.014),(-.064,.064,.102,-.011),(-.048,.07,.112,-.008),
        (-.023,.078,.117,-.002),(.0,.08,.113,.006),(.026,.079,.105,.012),
        (.05,.073,.095,.018),(.07,.064,.08,.022),(.087,.049,.062,.024),
        (.098,.031,.041,.026),(.104,.016,.021,.026),(.106,.008,.01,.026)]
    # Smooth the meridian by corner cutting while preserving its first planar ring.
    for _ in range(2):
        rings=[rings[0]]+[tuple(mix(s,t,w) for s,t in zip(a,b))
                    for a,b in zip(rings,rings[1:]) for w in (.25,.75)]+[rings[-1]]
    g=loft('Planar-front head',[(z,w,h,-dz) for z,w,h,dz in rings],res)
    g.transform(Matrix.Rotation(-pi/2,4,'X'))
    g.materials.append(body);g.materials.append(front)
    g.polygons[-2].material_index=1
    return g
@lru_cache(None)
def torso(kind,simple):
    w=.88 if kind else 1
    return loft('Ribcage',[(h,r*w,d*(.94 if kind else 1),dy) for h,r,d,dy in [
        (.021,.098,.083,0),(.065,.119,.098,0),(.139,.123,.103,0),(.21,.139,.118,-.001),
        (.278,.157,.132,-.005),(.315,.17,.134,-.004),(.367,.187,.115,.002),
        (.395,.184,.1,.003),(.417,.159,.087,.003),(.449,.076,.064,0),(.455,.048,.043,0)]],
        16 if simple else 36,.87)
@lru_cache(None)
def limb(typ,simple=False):
    profiles={
    'upper arm': [(0,.055),(.10,.059),(.20,.062),(.28,.064),(.38,.062),(.5,.058),(.72,.052),(.92,.043),(1.01,.037)],
    'forearm': [(-.05,.037),(.02,.044),(.17,.053),(.3,.051),(.5,.044),(.79,.034),(.97,.028),(1,.027)],
    'neck':[(-.24,.068),(0,.064),(.42,.056),(.83,.055),(1.04,.061)],
    'thigh':[(-.12,.058),(0,.089),(.23,.091),(.58,.079),(.88,.061),(1,.052)],
    'shin':[(-.04,.045),(.04,.05),(.26,.058),(.42,.054),(.64,.041),(.93,.031),(1,.031)]}
    return loft(typ,[(z,r,r*(1.12 if typ in ('thigh','shin','neck') else .96),0) for z,r in profiles[typ]],12 if simple else 24)
def span(o,a,b,sz,t=None):
    d=b-a
    return pose(o,(a),d.to_track_quat('Z','Y'),t,(sz,sz,d.length))
def orient(along,curl):
    z=V(along).normalized();x=V(curl).cross(z).normalized();y=z.cross(x)
    return Matrix((x,y,z)).transposed().to_quaternion()
class Hand:
    def __init__(self,name,pal,sz,detail):
        self.name=name
        self.root=obj(name+' / wrist');self.root.scale=(sz,)*3
        self.digits=[]
        oval(name+' / palm',(0,0,.042),(.042,.021,.054),pal[0],parent=self.root,n=20 if detail else 12)
        if detail:
            for i in range(4):
                p=self.root;segs=[]
                length=[.079,.087,.081,.066][i]
                for j,f in enumerate([.46,.32,.22]):
                    r=[.0103,.0097,.0089][j]*(.94 if i==3 else 1.)
                    kn=obj(name+' / digit %d.%d'%(i,j),parent=p)
                    kn.location=((-1.5+i)*.019,.001,[.078,.082,.079,.072][i]) if j==0 else (0,0,length*[.46,.32][j-1])
                    oval(name+' / phalanx',(0,0,length*f/2),(r,r,length*f/2+.007),pal[0],parent=kn,n=12)
                    segs.append(kn);p=kn
                self.digits.append(segs)
        else:
            oval(name+' / grip',(0,.007,.113),(.038,.018,.046),pal[0],parent=self.root,n=12)
        self.thumb=oval(name+' / thumb',(.038,.015,.051),(.014,.017,.04),pal[0],rx(-28)@ry(19),self.root,n=16)
    def set(self,w,d,c,side,t=None,bend=10,splay=3):
        pose(self.root,w,orient(d,c),t)
        self.thumb.location.x=.038*side
        self.thumb.rotation_quaternion=rx(-28)@ry(side*19)
        for i,segs in enumerate(self.digits):
            for j,s in enumerate(segs):
                s.rotation_quaternion=ry((i-1.5)*splay if j==0 else 0)@rx(-bend*[.68,1,.71][j])
                if t is not None:addkey(s,'rotation_quaternion',t)
class Human:
    def __init__(self,name,pal,hip,yaw,sz=1,female=False,detail=(),simple=False,seated=True):
        self.hip=V(hip)
        self.yaw=yaw
        self.q=rz(yaw); self.S=sz; self.fem=female
        self.r=sz*(.87 if female else 1)
        self.head=obj(name+' / head',skull(*pal[:2],20 if simple else 44))
        self.head.scale=(sz*(.96 if female else 1),sz,sz)
        self.torso=obj(name+' / torso',torso(female,simple),pal[0])
        self.neck=obj(name+' / neck',limb('neck',simple),pal[0])
        self.pelvis=oval(name+' / pelvis',hip,(sz*.158,.123*sz,.114*sz),pal[0],self.q,n=16 if simple else 28)
        self.arms={}
        for s in (-1,1):
            prefix=name+(' / R' if s<0 else ' / L')
            def seg(typ):return obj(prefix+' '+typ,limb(typ,simple),pal[0])
            def joint(k,r):return oval(prefix+' '+k,ZERO,(r*self.r,)*3,pal[2],n=16 if simple else 32)
            self.arms[s]=(joint('shoulder',.075),seg('upper arm'),joint('elbow',.044),seg('forearm'),joint('wrist',.029),
                Hand(prefix,pal,self.r,s in detail))
            h=self.hip+self.q@V((s*.087,0,-.025))
            if seated:
                k=h+self.q@V((s*.019,-.43*sz,-.06))
                a=k+self.q@V((s*.009,-.073,.078-k.z))
            else:
                k=h+self.q@V((s*.049,-.026,-.409*sz))
                a=k+self.q@V((s*.033,.052,.078-k.z))
            span(seg('thigh'),h,k,sz);span(seg('shin'),k,a,sz)
            joint('knee',.055).location=k;joint('ankle',.036).location=a
            oval(prefix+' foot',a+self.q@V((s*.013,-.067*sz,-.027)),(.048*sz,.124*sz,.052),pal[0],self.q@rz(s*8),n=16)
    def place(self,head,angle,t=None,twist=0,shrug=0,lean=None,waist=0):
        # Head and pelvis anchors define the spine with separate cervical flexion.
        self.h=V(head)
        self.hq=rot(*angle)
        pose(self.head,self.h,self.hq,t)
        self.bq=rz(self.yaw+twist)
        v=self.h-self.hip
        if lean is None:
            lean=self.hip+v*.744+self.bq@V((0,.026,.022+self.S*.002+shrug))
        self.base=V(lean)
        axis=(self.base-self.hip).normalized()
        tq=Z.rotation_difference(axis)@self.bq
        depth=(self.base-self.hip).length/.42
        pose(self.torso,self.hip+tq@V((0,waist,0)),tq,t,(self.S,self.S,depth))
        span(self.neck,self.base-tq@Z*.017,self.h+self.hq@V((0,.014,-.038*self.S)),self.r,t)
        self.tq=tq
    def shoulder(self,s):
        return self.base+self.tq@V((s*.181*self.r,.002,-.031*self.S))
    def arm(self,s,e,w,d,c,t=None,sh=None,bend=10,splay=3,thumb=None):
        u=self.shoulder(s) if sh is None else sh
        e=V(e);w=V(w)
        shoulder,upper,elbow,lower,wrist,hand=self.arms[s]
        pose(shoulder,u,I,t);span(upper,u,e,self.r,t)
        pose(elbow,e,I,t);span(lower,e,w,self.r,t)
        pose(wrist,w,I,t)
        hand.set(w,d,c,thumb if thumb else -s,t,bend,splay)
    def relax(self,s,t=None,w=None):
        q=self.q
        e=self.hip+q@V((s*.195*self.S,-.024,.132))
        if w is None:w=self.hip+q@V((s*.108,-.261,.075))
        self.arm(s,e,w,q@V((-s*.34,-1,-.2)),-Z,t)
    def sit(self,angle=None,tilt=0,turn=0):
        self.place(self.hip+self.q@V((tilt,.019,.645*self.S)),(self.yaw+turn,2,0) if angle is None else angle)
        for s in (-1,1):self.relax(s)

# Camera, cabin furniture and fittings shared by the seven setups.
class Setup:
    def __init__(self,idx,name,start,end,f,z,tilt=0,roll=0,y=0,x=0,yaw=0):
        global group
        self.origin=V(((idx-1)*32,0,0))
        group=bpy.data.collections.new('%02d  %s'%(idx,name));sc.collection.children.link(group)
        self.F=f;self.start=start;self.end=end
        self.title=name
        data=bpy.data.cameras.new(name);data.lens=f*36/1024
        data.sensor_width=36;data.clip_start=.012;data.clip_end=20
        self.camera=obj('Camera / '+name,data)
        marker=sc.timeline_markers.new(name,frame=start);marker.camera=self.camera
        self.pos=self.origin+V((x,y,z));self.init=(yaw,tilt,roll)
        self.camera_at()
        # Hard aperture at y=70.5..505.5, fixed in the camera's local space.
        for side in (-1,1):
            k=.06/f
            box('Scope matte',(0,side*316.5*k,-.0600005),(1100*k,198*k,.000001),black,0,parent=self.camera)
        box('Aisle deck',self.origin+Y*4-Z*.042,(10,18,.08),floor)
        box('Far bulkhead',self.origin+Y*14+Z*1.28,(16,.11,4.6),wall)
    def camera_at(self,t=None,dx=0,dy=0,roll=0,dolly=0,truck=0,crane=0,yaw=0,tilt=0):
        a,b,g=self.init
        self.q=rz(a+yaw+math.degrees(math.atan(dx/self.F)))@rx(90+b+tilt+math.degrees(math.atan(dy/self.F)))@rz(g+roll)
        self.cam=self.pos+V((truck,-dolly,crane))
        pose(self.camera,self.cam,self.q,t)
    def ray(self,x,y,d):
        return self.cam+self.q@V(((x-512)*d/self.F,(288-y)*d/self.F,-d))
    def point(self,x,y,z): return self.origin+V((x,y,z))
    def __iter__(self):return iter(range(self.start,self.end+1))
def chair(p,yaw=0,high=1.145,width=.507,full=False,back=False,arms=False):
    q=rz(yaw)
    def at(x,y,z):return V(p)+q@V((x,y,z))
    def part(name,x,y,z,d,m,b=.008,r=0):
        return box(name,at(x,y,z),d,m,b,q@rx(r),n=5 if b>.026 else 3)
    # Sloped seat pan and back with a separate pad, reveal and headrest.
    part('Seat / base',0,-.105,.325,(width-.045,.409,.16),shell,.032)
    part('Seat / pan',0,-.113,.4,(width-.018,.463,.108),seat,.047,-3)
    part('Seat / back shell',0,.168,(high+.436)/2,(width,.145,high-.436),shell,.062,-8)
    part('Seat / piping',0,.128,(high+.486)/2,(width-.006,.115,high-.48),piping,.055,-8)
    part('Seat / bolster',0,.11,(high+.476)/2,(width-.016,.13,high-.47),seat,.062,-8)
    if full:
        part('Seat / crown',0,.141,high-.119,(width-.039,.14,.228),seat,.062,-8)
        for sign in (-1,1):
            part('Seat / cheek',sign*(width/2-.044),.128,high-.128,(.067,.13,.223),seat,.033,-8)
            part('Seat / foot',sign*.164,-.083,.169,(.042,.256,.335),metal,.019)
    if back:
        part('Tray / hinge well',0,.275,high-.22,(width-.12,.041,.242),groove,.016,-8)
        part('Tray / stowed',0,.295,high-.22,(width-.143,.031,.217),tray,.013,-8)
        part('Tray / inset',0,.313,high-.22,(width-.172,.011,.184),metal,.004,-8)
        part('Tray / latch',0,.332,high-.109,(.061,.029,.028),arm,.01,-8)
        part('Tray / grip',0,.309,high-.28,(.112,.014,.013),tray,.006,-8)
    if arms:
        for sign in (-1,1):
            x=sign*(width/2-.018)
            part('Armrest / post',x,-.07,.535,(.061,.326,.212),shell,.025)
            part('Armrest / bumper',x,-.12,.605,(.079,.50,.097),metal,.026)
            part('Armrest / band',x,-.12,.58,(.081,.50,.014),arm,.006)
            part('Armrest / cushion',x,-.123,.664,(.081,.512,.052),arm,.023)
            part('Armrest / controls',x,-.373,.608,(.056,.012,.05),lining,.005)
            for k in [-1,1]:part('Control',x+.012*k,-.38,.61,(.012,.004,.009),groove,.002)

def seating(pos):
    return V((pos.x,pos.y,0))
def crowd(cam,name,spec,idx,yaw=35,sz=1,chairheight=1.14,fyaw=None):
    x,y,d=spec
    h=cam.ray(x,y,d)
    hip=h-Z*(.653*sz)
    p=Human(name,extras[idx%len(extras)],hip,yaw,sz,simple=True)
    p.sit((yaw if fyaw is None else fyaw,4,0))
    chair(seating(hip),yaw,chairheight)
    return p
def panels(mid,yaw,n,step,mirror=False):
    q=rz(yaw)
    # local X follows the wall; interior is -Y.
    def item(name,u,v,z,d,m,b=.006,r=0):
        return box(name,mid+q@V((u,v,z)),d,m,b,q@rx(r))
    item('Cabin / skin',0,.172,-.459,(step*(2*n+3),.054,1.6),wall)
    item('Baggage bin shadow',0,-.061,.079,(step*(2*n+3),.13,.036),groove)
    for i in range(-n,n+1):
        u=step*i
        item('Liner / surround',u,.056,-.665,(step-.004,.072,1.356),wall,.026,8)
        item('Lamp / bezel',u,-.084,.007,(step*.54,.024,.052),lining,.01,10)
        item('Lamp / diffuser',u,-.097,0,(step*.475,.013,.032),glow,.006,13)
        base_window=-.555 if yaw<0 else -.857
        item('Window / lip',u,.065,base_window,(step*.755,.072,.515),lining,.033,8)
        item('Window / reveal',u,.031,base_window-.008,(step*.687,.07,.482),porcelain,.035,8)
        item('Window / light',u,.000,base_window-.011,(step*.573,.064,.437),sky,.032,8)
        item('Overhead / joint',u,-.458,.164,(step-.004,.788,.126),wall,.04,6)
        item('Overhead / panel',u,-.538,.072,(step*.57,.266,.029),lining,.012,6)
        for j in (-1,0,1):
            item('Overhead / air jet',u+j*.068,-.53,.057,(.037,.083,.018),groove)
        item('Overhead / edge',u,-.882,.187,(step-.003,.096,.254),ceiling,.038,-24)
def porthole(center,yaw):
    q=rz(yaw)
    def part(n,a,b,z,d,m,r=.01,ang=0):
        return box(n,center+q@V((a,b,z)),d,m,r,q@rx(ang))
    part('Hull / skin',0,.196,-.2,(7,.059,2.7),lining)
    for i in range(-3,5):
        u=i*.543
        part('Hull / upper shell',u,.04,.446,(.539,.105,.802),wall,.023,12)
        part('Hull / lower shell',u,.094,-.528,(.539,.095,1.174),wall,.021)
        # Rounded window with nested, hollow, sculpted reveal and recessed light surface
        verts=[];faces=[];mats=[]
        for j,(w,h,r,y) in enumerate([(.49,.672,.095,.034),(.462,.647,.085,-.015),(.383,.448,.092,-.044),(.363,.427,.082,-.052),(.331,.393,.073,-.049),(.305,.363,.063,.012)]):
            for k in range(4):
                a=(k==0 or k==3);b=k<=1
                for m in range(9):
                    ang=pi/2*(k+m/8)
                    verts.append((u+(1 if a else -1)*(w/2-r)+r*cos(ang),y,-.190+(1 if b else -1)*(h/2-r)+r*sin(ang)))
            if j:
                for m in range(36):
                    a=(j-1)*36+m;b=(j-1)*36+(m+1)%36
                    faces.append((a,b,b+36,a+36));mats.append([wall,wall,lining,porcelain,lining][j-1])
        faces.append(tuple(range(180,216)));mats.append(sky)
        g=mesh('Window / recessed frame',verts,faces)
        for x in (porcelain,lining,wall,sky):g.materials.append(x)
        for p,m in zip(g.polygons,mats):p.material_index=g.materials.find(m.name)
        pose(obj('Porthole',g),center,q)
def partition(p,w,h,folds=12):
    for k in range(folds):
        x=w*((k+.5)/folds-.5)
        box('Curtain / fold',p+V((x,.016*cos(k*pi*.47),0)),(1.43*w/folds,.061,h),curtain,.03,rz(24*(-1)**k))
def curtain_strip(p,width,h):
    partition(p,width,h,max(4,int(width/.055)))

# Shot 1. Single tail frame of the preceding view down the cabin.
a=Setup(1,'Aisle to rear divider',1,1,1740,1.20,-1.7,4.5)
def rear_row(x,y,num):
    h=a.ray(x,y,num)
    idx=int(x//100)
    chair(seating(h),180,1.196,.475,True,True,True)
    person=Human('Rear row / %03d'%x,extras[idx%5],V((h.x,h.y,h.z-.65)),180,simple=True)
    person.sit((180+(-36 if x in (294,785) else 10),5,0))
for coords in [(-138,155,1.82),(141,147,2.11),(908,166,2.05),(1211,163,1.88),
        (294,167,2.93),(781,191,2.88),(72,157,3.6),(974,186,3.67)]:
    rear_row(*coords)
box('Bulkhead behind curtain',a.point(0,5.25,1.19),(6,.04,2.4),wall)
for x in (-1.362,1.36):
    box('Partition wall',a.point(x,4.03,1.22),(2.16,.094,2.44),arm)
    box('Door surround',a.point(math.copysign(.31,x),4,1.22),(.044,.081,2.4),metal)
curtain_strip(a.point(-.015,4,1.19),.156,2.38)
curtain_strip(a.point(.355,4.08,1.19),.15,2.38)
box('Galley / tower',a.point(-.213,4.98,1.06),(.158,.32,2.12),metal)
for j in range(5):
    box('Container',a.point(-.213,4.811,.46+.319*j),(.146,.026,.309),tray)
    box('Container / handle',a.point(-.213,4.791,.553+.319*j),(.106,.017,.049),groove)
for j in range(3):
    box('Signs',a.point(.084*j+.067,5.219,1.565),(.072,.023,.075),lining)
chair(a.point(.095,4.65,0),82,.99)
off=Human('Jump seat',crew2,a.point(.061,4.65,.597),86,.91,True,simple=True)
off.sit((97,7,0))
off.arm(1,a.point(.16,4.79,.804),a.point(.302,4.723,.764),X,-Z)

# Shot 2. Two seated friends. Hold, rise with the flash, then settle.
b=Setup(2,'Two seats / flash',2,63,1650,1.106,4,4.2)
baseS=b.ray(739,173,1.04)
baseL=b.ray(136,232,1.443)
def row(heading,base,name,pal,fem=False,sz=1,ht=1.14,detail=(),offset=(0,0,0)):
    hip=V((base.x,base.y,.562))+V(offset)
    chair(seating(hip),heading,ht,.529,True,False,True)
    return Human(name,pal,hip,heading,sz,fem,detail)
s=row(-38,baseS,'A / aisle',sam,ht=1.169,offset=(-.037,.018,0))
l=row(-38,baseL,'B / adjacent',laura,True,.939,1.186)
mid=b.ray(480,91,3.38)
panels(mid,49,5,.59)
for j,spec in enumerate([(378,329,2.54),(610,295,2.97),(831,296,2.53)]):
    crowd(b,'Back row %d'%j,spec,j+1,-32,.975,1.119,-31)
woman=crowd(b,'Distant aisle passenger',(1018,304,1.72),3,-32,.948,1.13,-16)
# Camera keys: pixel angular deflection across the lens, bank in degrees, dolly in metres.
bc=[(2,0,0,0,0),(5,-8,14,.2,.002),(8,-39,33,.1,.007),(11,-53,49,.35,.008),
    (14,-47,51,.55,.011),(17,-28,44,.95,.015),(21,-9,32,1.1,.022),(24,0,25,1.2,.029),
    (27,3,33,1,.041),(30,13,51,.7,.064),(33,27,74,.45,.088),
    (36,34,92,.45,.1),(40,41,109,.7,.113),(44,41,116,.1,.124),(47,38,113,-.5,.129),
    (50,34,105,-1.1,.13),(54,28,90,-1.9,.13),(58,31,83,-2.3,.129),(63,34,76,-3.05,.13)]
# x, y and signed orientation of the head centre. Z is the true camera depth.
bs=[(2,738,174,1.04,-14,1,9),(5,723,190,1.04,-14,1,8),(8,690,207,1.04,-14,1,8),
    (11,674,227,1.05,-14,1,7),(14,678,233,1.05,-14,1,7),(18,695,223,1.056,-14,2,6),
    (23,699,202,1.072,-14,3,6),(26,697,208,1.081,-15,3,6),(28,693,214,1.088,-17,3,6),
    (29,684,223,1.093,-21,4,6),(31,677,240,1.108,-37,5,5),(33,682,257,1.125,-54,2,2),
    (36,691,276,1.141,-61,0,1),(40,701,295,1.152,-61,1,0),(44,706,301,1.16,-60,3,-2),
    (48,705,297,1.16,-56,3,-2),(54,701,274,1.161,-50,3,-2),(59,706,261,1.16,-49,2,-3),
    (63,708,251,1.16,-49,1,-3)]
bl=[(2,138,230,1.443,-39,2,-5),(6,118,252,1.444,-33,2,-4),(10,86,275,1.45,-20,2,0),
    (14,92,282,1.456,-13,1,1),(17,110,275,1.46,-8,0,3),(19,122,262,1.46,2,0,3),
    (22,139,251,1.468,18,-2,3),(25,145,247,1.472,22,-2,4),(28,156,257,1.48,22,-1,4),
    (33,176,297,1.51,20,0,5),(38,186,325,1.531,13,2,5),(43,187,343,1.55,11,2,5),
    (47,181,342,1.55,13,1,4),(54,172,327,1.56,12,1,3),(63,173,320,1.56,11,1,2)]
for t in b:
    b.camera_at(t,*key(bc,t))
    for h,path in [(s,bs),(l,bl)]:
        x,y,d,turn,nod,lean=key(path,t)
        h.place(b.ray(x,y,d),(turn-6 if h==s else turn+14,nod,lean*.52),t,twist=8 if h==s else 6,shrug=.013)
        for side in [-1,1]:h.relax(side,t)
    wx,wy,wd,turn,nod=key([(2,1020,309,1.72,-17,4),(12,952,370,1.72,-29,5),
        (21,970,374,1.72,-63,11),(42,1028,423,1.84,-64,13),(51,1032,385,1.84,-48,7),
        (63,1044,340,1.85,-24,2)],t)
    woman.place(b.ray(wx,wy,wd),(turn,nod,3),t)
    for side in (-1,1):woman.relax(side,t)

# Shots 3 and 5 share a window row. Distant passenger turns down and across;
# the nearer passenger turns from the aisle and folds in over her lap.
cc=[(64,0,0,0),(67,-4,-4,0),(70,-2,-14,-.3),(73,2,-21,-.28),(76,3,-33,-.24),
    (79,2,-43,-.15),(82,1,-63,-.15),(85,0,-71,-.15),(88,-3,-75,.06),
    (92,-5,-77,.21),(97,-6,-82,.42),(100,-5,-76,.38),(103,-6,-68,.35),(106,-8,-63,.54),(110,-12,-56,.7)]
cl=[(64,695,251,1.215,25,-4,-3),(68,686,247,1.218,24,-3,-2),(70,685,238,1.22,19,-1,-2),
    (72,691,231,1.215,7,1,-1),(74,696,228,1.213,-6,4,1),(77,695,220,1.207,-12,7,2),
    (80,698,210,1.2,-16,9,4),(84,690,188,1.196,-19,11,4),(88,682,186,1.194,-20,10,3),
    (92,675,187,1.194,-23,9,2),(96,676,184,1.195,-31,9,1),(100,672,191,1.194,-33,8,1),
    (104,665,199,1.19,-34,8,1),(107,652,207,1.189,-34,7,2),(110,639,216,1.184,-32,6,3)]
cb=[(64,427,287,1.68,-58,5,0),(67,408,291,1.679,-58,14,0),(70,389,294,1.68,-57,22,1),
    (74,387,293,1.662,-55,23,1),(78,392,283,1.652,-52,22,2),(80,398,267,1.65,-46,21,0),
    (82,416,250,1.65,-30,19,-7),(85,426,237,1.647,-12,15,-11),(89,418,234,1.642,-10,14,-11),
    (91,411,235,1.639,-16,15,-9),(94,396,232,1.635,-35,21,-6),(97,384,236,1.631,-46,25,-1),
    (100,380,249,1.629,-46,26,-1),(103,381,262,1.623,-46,26,-2),(106,364,266,1.606,-48,29,-1),
    (110,328,256,1.567,-47,32,-3)]
ec=[(184,0,0,0),(186,-5,-4,0),(188,-7,-14,0),(190,-11,-21,.1),(193,-13,-29,.15),
    (195,-15,-34,.2),(196,-15,-32,.2),(198,-16,-18,.34),(200,-18,-9,.29),(201,-18,0,.3),
    (202,-18,14,.4),(203,-17,30,.53),(204,-17,6,.45),(205,-19,1,.41),(206,-22,12,.39),(208,-22,3,.29),(210,-20,4,.21)]
el=[(184,748,192,1.183,-44,0,0),(187,740,184,1.18,-45,1,1),(190,729,170,1.18,-45,1,2),
    (194,717,162,1.175,-44,2,1),(196,712,164,1.17,-44,3,1),(198,709,187,1.169,-44,4,2),
    (200,707,202,1.166,-43,4,2),(201,703,209,1.165,-43,3,2),(202,703,224,1.164,-43,2,1),
    (203,704,245,1.164,-42,1,1),(204,701,222,1.162,-42,1,2),(205,700,216,1.16,-41,0,2),
    (206,697,222,1.16,-41,-1,2),(208,693,214,1.159,-40,-2,2),(210,696,213,1.16,-39,-2,2)]
eb=[(184,447,229,1.682,-62,3,0),(190,443,208,1.683,-63,1,0),(195,439,196,1.685,-63,0,0),
    (199,443,224,1.683,-65,1,0),(202,446,249,1.681,-66,2,0),(203,447,269,1.681,-66,2,0),
    (205,446,242,1.679,-66,1,0),(206,442,250,1.679,-66,1,0),(210,445,236,1.68,-67,0,0)]
# Wrist + fingertip targets at the neckline
ehand=[(184,373,973,1.111,497,910,1.173,25),(189,376,917,1.106,504,814,1.158,26),
    (192,328,801,1.086,438,679,1.128,31),(194,312,681,1.068,430,553,1.129,34),
    (195,319,620,1.064,442,501,1.117,29),(196,327,583,1.061,463,453,1.108,24),
    (198,387,534,1.051,534,432,1.111,21),(200,442,526,1.044,598,454,1.102,16),
    (201,482,529,1.038,644,461,1.094,14),(202,522,547,1.034,663,483,1.108,13),
    (203,542,566,1.036,687,500,1.108,10),(204,555,542,1.039,701,476,1.113,8),
    (205,558,537,1.039,704,470,1.112,8),(206,564,550,1.038,710,483,1.112,8),
    (208,568,543,1.037,713,471,1.111,8),(210,566,540,1.037,713,469,1.111,8)]
def window_pair(i,camk,lpath,bpath):
    early=i==3
    c=Setup(i,'Porthole / glance' if early else 'Porthole / hand',64 if early else 184,110 if early else 210,
            1610,1.109 if early else 1.14,3.8 if early else 1.55,-2)
    h1=c.ray(*lpath[0][1:4]);h2=c.ray(*bpath[0][1:4])
    l=row(-61,h1,'B / middle seat',laura,True,.939,1.162 if early else 1.176,() if early else (-1,))
    m=row(-61,h2,'C / window seat',brian,False,.972,1.182)
    center=c.ray(137 if early else 96,343 if early else 319,2.03)
    porthole(center,26)
    # Leading seat's sloping back cuts across lower left.
    corner=c.ray(115 if early else 100,534,.73)
    q=ry(-22)@rz(-20)
    box('Near row / corner',corner+q@V((-.231,.009,-.15)),(.506,.16,.644),seat,.075,q,n=6)
    box('Near row / rim',corner+q@V((-.291,.054,-.159)),(.502,.077,.614),piping,.036,q)
    if not early:
        # A narrow, reflective sliver seen at the index finger.
        finger=l.arms[-1][-1].digits[0][0]
        rod('Small metal edge',(-.009,-.009,.008),(-.007,-.007,.041),.0017,metal,finger)
    for t in c:
        c.camera_at(t,*key(camk,t))
        x,y,d,turn,nod,bank=key(lpath,t)
        shrug,twist,reach=key([(64,0,0,0),(73,.004,2,.02),(80,.008,1,.035),(85,.015,0,.059),
                   (92,.008,-1,.029),(100,.007,1,.02),(105,.009,2,.043),(110,.019,7,.112)],t)
        l.place(c.ray(x,y,d),(turn if early else turn-5,nod,bank),t,twist=twist if early else 7,shrug=shrug-.018 if early else -.01)
        if early:
            l.relax(-1,t)
            l.arm(1,l.hip+l.q@V((.165,-.053-reach,.12)),l.hip+l.q@V((.073,-.264-reach,.082)),
                  l.q@V((-.3,-1,-.15)),-Z,t,l.shoulder(1)-l.q@Y*reach*.49+Z*shrug)
        else:
            l.relax(1,t)
            wx,wy,wz,tx,ty,tz,bend=key(ehand,t)
            factor_x=clamp((t-198)/5)*32;factor_y=clamp((t-196)/6)*16
            # Correct depth along the view ray to follow the ribcage surface.
            clearance=key([(184,0),(201,0),(202,.029),(203,.0475),(204,.057),(205,.0587),(206,.0654),(207,.066),(208,.0662),(209,.0645),(210,.0624)],t)[0]
            w=c.ray(wx+factor_x,wy+factor_y,wz-clearance)
            d=c.ray(tx+factor_x,ty+factor_y,tz-clearance)-w
            sh=l.shoulder(-1)
            factor=clamp((t-188)/10)
            elbow=sh+V((-.038-.05*factor,-.094-.085*factor,-.263+.05*factor))
            l.arm(-1,elbow,w,d,V((0,1,.05)),t,bend=bend,splay=2,thumb=-1)
        x,y,d,turn,nod,bank=key(bpath,t)
        m.place(c.ray(x,y,d),(turn+8*clamp((turn+40)/30),nod,bank),t,shrug=-.018,twist=clamp((turn+50)/40)*12)
        for side in (-1,1):m.relax(side,t)
    return c
c=window_pair(3,cc,cl,cb)
e=window_pair(5,ec,el,eb)

# Shot 4. Reverse on the aisle seat. Bank increases towards the second flash.
d=Setup(4,'Reverse / reach',111,183,1750,1.154,0,3.4)
dc=[(111,0,0,0),(114,2,-10,.06),(117,2,-10,.22),(120,-2,-15,.4),(123,-1,-9,1),
    (126,-1,-13,1.14),(129,-2,-18,1.26),(132,-5,-23,1.27),(135,-5,-22,1.44),
    (138,-4,-19,1.63),(141,1,-8,2.14),(144,11,-5,2.47),(147,19,-2,2.89),
    (150,23,-12,2.94),(153,21,-20,3.07),(156,20,-36,3.13),(159,22,-38,3.18),
    (162,23,-44,3.28),(165,24,-37,3.48),(168,22,-30,3.94),(171,19,-14,4.58),
    (174,18,4,5.29),(177,16,22,6.0),(180,21,34,6.61),(183,27,49,7.67)]
ds=[(111,493,143,1.085,52,9,3),(114,487,128,1.082,52,10,3),(117,478,119,1.083,52,10,3),
    (120,471,122,1.09,53,11,4),(123,469,139,1.097,53,11,4),(126,461,151,1.107,51,11,4),
    (128,444,154,1.115,43,10,3),(130,425,155,1.126,26,9,2),(132,401,158,1.13,13,8,1),
    (135,380,168,1.141,8,6,0),(138,368,184,1.15,7,6,-1),(141,375,204,1.153,6,6,-1),
    (144,394,218,1.149,10,7,-1),(147,404,230,1.147,17,7,-2),(150,398,229,1.15,20,8,-3),
    (153,378,213,1.155,21,7,-3),(156,352,196,1.164,24,6,-4),(159,346,190,1.173,28,5,-5),
    (162,345,183,1.18,34,2,-6),(165,333,171,1.193,37,-3,-7),(168,317,168,1.201,38,-7,-7),
    (171,315,180,1.205,38,-9,-7),(174,314,183,1.208,38,-12,-8),(177,315,198,1.213,39,-14,-9),
    (180,320,206,1.214,39,-15,-10),(183,329,213,1.218,39,-15,-11)]
# Acromion, humerus elevation and forearm extension on the close side.
dr=[(111,339,369,.925,33,47,-24,66),(113,349,348,.927,43,43,-14,65),
    (115,362,326,.924,50,37,-4,64),(117,368,316,.92,54,34,6,63),(119,373,324,.92,55,33,9,61),
    (121,375,331,.918,52,33,7,60),(124,366,359,.924,46,37,2,57),
    (126,345,378,.928,40,41,-5,54),(129,282,406,.948,30,47,-13,51),
    (132,222,428,.977,16,56,-21,47),(135,168,447,1.004,3,55,-19,43),
    (137,168,448,1.004,2,31,-14,41),(140,217,439,.977,5,-14,-6,47),
    (143,268,428,.954,9,-22,5,56),(146,285,443,.951,10,-12,9,59),
    (148,265,457,.956,6,0,2,56),(151,215,477,.982,1,18,-6,49),
    (154,174,486,1.01,-5,33,-10,43),(157,147,470,1.026,-9,42,-13,41),
    (161,139,448,1.041,-11,46,-13,41),(166,126,423,1.052,-12,48,-13,40),
    (170,122,422,1.058,-12,48,-13,40),(175,124,431,1.067,-11,48,-13,39),
    (183,134,447,1.074,-10,48,-13,38)]
man=row(48,d.ray(364,143,1.21),'A / reverse',sam,ht=1.145)
panels(d.ray(777,143,3.61),-42,8,.505)
for i,spec in enumerate([(-46,220,3.28),(79,249,3.43),(184,232,3.27),(242,207,2.92),(708,294,3.076),(931,322,2.37)]):
    p=crowd(d,'Across aisle %02d'%i,spec,i+1,52,.965,1.092 if i==5 else 1.124,51+i*2)
    if i==5:front=p
    if i==4:back=p
extra=Human('Passenger / steadying',extras[2],d.ray(505,223,2.38)-Z*.62,46,.971,detail=(-1,))
chair(seating(extra.hip),46,1.143,.498,True)
for t in d:
    dx,dy,rr=key(dc,t)
    rise=key([(111,0),(121,.004),(130,.024),(141,.059),(149,.078),(165,.085),(183,.09)],t)[0]
    d.camera_at(t,dx,dy-rise*485,rr,crane=rise)
    x,y,dep,turn,nod,bank=key(ds,t)
    ax,ay,ad,raise_a,reach_a,raise_b,twist=key(dr,t)
    sh=d.ray(ax,ay+13*clamp((t-127)/6),ad)
    h=d.ray(x,y,dep)
    # rotate the thorax into the reaching shoulder then recline into the backrest
    lead=clamp((raise_a-4)/48)
    man.place(h,(turn+4,nod,bank),t,twist=twist-man.yaw,shrug=.01*lead)
    el=sh+.307*V((sin(rad(raise_a))*cos(rad(reach_a)),-sin(rad(raise_a))*sin(rad(reach_a))-.17,-cos(rad(raise_a)))).normalized()
    if t<=132:
        ex,ey,ez=key([(111,633,667,.735),(113,710,580,.723),(115,795,524,.713),(117,820,502,.70),
                (119,821,511,.704),(121,798,523,.713),(124,753,568,.728),(127,644,667,.754),(132,307,889,.818)],t)
        el=mix(el,sh+(d.ray(ex,ey,ez)-sh).normalized()*.306,clamp((132-t)/5))
    fore_dir=V((.81,-.52,sin(rad(raise_b)))).normalized()
    w=el+.277*fore_dir
    man.arm(-1,el,w,fore_dir,-Z,t,sh=sh,bend=20)
    man.relax(1,t)
    fall=clamp((t-146)/25)
    front.place(front.hip+front.q@V((.005,-.064*fall,.644-.052*fall)),(65,4+19*fall,1),t)
    back.place(back.hip+back.q@V((0,-.032*fall,.644-.025*fall)),(67,8+9*fall,1),t)
    for side in (-1,1):
        front.relax(side,t);back.relax(side,t)
    lean=clamp((t-169)/12)
    extra.place(extra.hip+extra.q@V((-.022,-.038*lean,.631)),(43,6+4*lean,0),t,twist=13*lean)
    extra.relax(1,t)
    # The hand behind the main actor reaches over the next headrest.
    px,py,pz=key([(111,567,725,2.02),(163,575,717,2.02),(170,595,617,2.024),
        (172,610,546,2.025),(174,611,445,2.023),(176,623,398,2.026),(178,647,399,2.03),
        (180,664,439,2.039),(183,681,459,2.04)],t)
    ew=d.ray(px,py,pz+key([(111,0),(170,0),(175,.119),(179,.190),(180,.194),(181,.1989),(182,.1989),(183,.1991)],t)[0])
    eh=extra.shoulder(-1)
    ee=mix(eh,ew,.5)+V((-.033,-.041,-.175+.098*lean))
    extra.arm(-1,ee,ew,V((1,-.24,.41-.36*lean)),-Z,t,bend=11+9.8*lean,splay=7)

# Shot 6. A floor-level wide view. A vertical camera displacement produces
# much more movement in the two nearest seat backs than in the ceiling ribs.
f=Setup(6,'Low aisle / lurch',211,236,588,.55,21.4,-2.9,-1.08,.025,1.5)
def ceiling_run():
    cx=-.163
    def p(x,y,z):return f.point(x+cx,y,z)
    box('Ceiling / crown',p(0,5,2.205),(1.986,15,.088),ceiling,.038)
    box('Spine / channel',p(0,5,2.115),(.284,15,.076),lining,.027)
    for x in (-.032,-.016,0,.016,.032):box('Spine / groove',p(x,5,2.075),(.006,15,.008),metal,.002)
    for sign in (-1,1):
        box('Ceiling / luminous edge',p(sign*.183,5,2.137),(.082,15,.04),glow,.018)
        box('Header / seal',p(sign*.941,5,2.068),(.09,15,.067),groove,.021)
        box('Cabin / side',p(sign*2.002,5,1),(.111,15,2.34),wall)
        box('Bin / rail',p(sign*.997,5,2.031),(.067,15,.145),tray,.021)
        for j in range(-2,15):
            y=.023+j*.879
            box('Bin / individual lid',p(sign*1.415,y,2.042),(.858,.869,.22),wall,.045,ry(sign*12))
            box('Lid / lower trim',p(sign*1.37,y,1.925),(.55,.865,.05),lining,.019,ry(sign*12))
            box('Service unit / recess',p(sign*1.296,y+.189,1.864),(.442,.192,.069),groove,.026,ry(sign*12))
            for k in (-1,0,1):
                pc=p(sign*(1.287+.113*k),y+.209,1.821-k*.024)
                rod('Service unit / rim',pc,pc-Z*.014,.044,porcelain)
                rod('Service unit / socket',pc-Z*.014,pc-Z*.016,.032,metal)
                rod('Service unit / vent',pc-Z*.016,pc-Z*.021,.018,groove)
                box('Service unit / button',pc-Y*.068-Z*.021,(.056,.03,.009),glow,.004)
    for j in range(-1,10):
        y=1.178+j*1.36
        # arched transverse joint paired with a joint across the central rail
        box('Rib / centre',p(0,y,2.129),(1.30,.056,.066),wall,.025)
        for side in [-1,1]:
            box('Rib / tapered end',p(.767*side,y,2.098),(.284,.056,.066),wall,.024,ry(13*side))
        box('Spine / joint',p(0,y,2.079),(.28,.032,.015),lining,.005)
    box('Rear divider',p(0,11,1.07),(4.17,.08,2.14),wall)
    curtain_strip(p(-.07,10.924,1.03),.449,2.06)
ceiling_run()
# Staggered seats, aisle-side armrests, and a receding passenger group.
for side in (-1,1):
    sy=-.065 if side==1 else 0
    chair(f.point(side*.58,-.803+sy*.85,0),0,1.033,.525,False,False,True)
    box('Near row / padded corner',f.point(side*.58,-.653+sy*.85,.725),(.536,.185,.627),seat,.087,rx(-8),n=7)
    for j in range(12):
        y=j*.884+sy
        chair(f.point(side*.54,y,0),0,1.15,.511,j<5,False,j<=7)
        if j<5:chair(f.point(side*1.062,y,0),0,1.163,.51,j<2,False,False)
        if j>0:
            sz=[.941,1.002,.95,.985,.943,1.005][(j-1)%6]
            h=Human('Aisle / row %02d'%j,extras[(j+(2 if side>0 else 0))%5],
                f.point(side*.54,y,.56),0,sz,j%2==0,(int(-side),) if j==1 else (),simple=j>1)
            for t in ([211,215,218,221,223,226,229,232,236] if j<6 else [None]):
                v,bow=key([(211,.003,1),(215,.01,4),(219,.002,1),(221,.011,2),(223,-.019,4),
                            (225,-.044,8),(228,-.027,4),(231,.017,-3),(236,.008,1)],(t or 211)-j%3)
                shft=side*(.033*cos(j*1.66)+v-(.112 if j==1 else .044))
                h.place(h.hip+V((shft,v*.72,.656*sz+v*.57+(.058 if j==1 else 0))),
                    (side*(13*sin(j*1.8)+bow),bow+4*j%7,side*bow*.36),t,shrug=-v*.29)
                h.relax(side,t)
                w=h.hip+V((-side*.222,-.316,.158))
                h.arm(-side,h.hip+V((-side*.224,-.043,.141)),w,V((0,-1,-.62)),-Z,t,bend=39,thumb=-side)
L=Human('A / aisle left',sam,f.point(-.54,0,.568),0,1,False,(1,))
R=Human('D / aisle right',guy,f.point(.54,-.105,.571),0,1.047,False,(-1,))
# Light paper receptacle: gussets, shaped rim and hollow opening; pinched
# between the aisle hand and the thigh. Modelled in the plane of the grip.
def folded_bag():
    verts=[];faces=[]
    for j,(z,w,v) in enumerate([(-.094,.04,.009),(-.081,.052,.017),(-.025,.052,.012),
                           (.013,.049,.012),(.054,.05,.019),(.108,.05,.025),(.113,.053,.028),(.12,.053,.028),
                           (.12,.051,.026),(.107,.048,.023),(.049,.046,.015)]):
        for k,(x,y) in enumerate([(-1,-1),(1,-1),(.75,0),(1,1),(-1,1),(-.75,0)]):
            verts.append((w*x,v*y,z))
            if j:
                a=(j-1)*6+k;b=(j-1)*6+(k+1)%6
                faces.append((a,b,b+6,a+6))
    faces.append(tuple(reversed(range(6))))
    return obj('A / paper bag',mesh('Folded gussets',verts,faces,False),paper)
bag=folded_bag()
bag.scale=(.668,.83,.89)
for human in (L,R):
    q=rz(0)
    for s in (-1,1):
        rod('Lap restraint / strap',human.hip+V((s*.181,-.033,.018)),human.hip+V((0,-.137,.06)),.021,arm)
    box('Lap restraint / buckle',human.hip+V((0,-.156,.057)),(.105,.032,.065),metal,.011)
    box('Lap restraint / clip',human.hip+V((0,-.174,.057)),(.077,.014,.049),tray,.005)
for t in f:
    crane,tilt=key([(211,0,0),(213,0,0),(219,.004,.18),(220,.013,.22),(221,.027,.43),
        (223,.057,.87),(226,.105,1.81),(229,.147,2.64),(231,.166,3.04),(234,.182,3.26),(236,.181,3.1)],t)
    f.camera_at(t,crane=crane,tilt=tilt)
    sx,sy,sz,turn,nod,lean=key([(211,-.518,.006,1.256,-8,0,3),(216,-.516,.006,1.253,-9,-1,3),
        (220,-.517,.006,1.255,-9,0,3),(222,-.522,-.002,1.242,-9,1,2),
        (224,-.515,-.003,1.232,-8,1,1),(226,-.485,.019,1.229,-7,-5,-1),
        (228,-.456,.041,1.224,-9,-12,-3),(230,-.459,.055,1.219,-12,-17,-5),
        (233,-.468,.05,1.216,-14,-18,-6),(236,-.475,.052,1.216,-15,-17,-6)],t)
    L.place(f.point(sx,sy,sz),(turn,nod,lean),t,twist=-3,shrug=.002+crane*.086)
    L.arm(-1,f.point(-.764,-.072,.721),f.point(-.74,-.327,.713),V((.17,-1,-.5)),-Z,t,bend=37)
    press=clamp((t-220)/8)
    w=f.point(-.284+.004*press,-.337,.726-.002*press)
    L.arm(1,f.point(-.326,-.069,.724),w,V((.013,-1,-.50)),-Z,t,bend=41+5*press,thumb=1)
    pose(bag,f.point(-.324+.004*press,-.391,.622-.003*press),ry(-25+press*4)@rx(-5),t)
    dx,dy,dz,angle,tilt=key([(211,.599,-.144,1.305,59,-1),(215,.62,-.144,1.271,62,4),
             (217,.627,-.139,1.247,63,5),(220,.62,-.136,1.269,65,5),(222,.627,-.123,1.274,67,5),
             (226,.665,-.105,1.251,60,8),(231,.684,-.093,1.232,54,10),(236,.691,-.095,1.223,54,10)],t)
    R.place(f.point(dx,dy,dz),(angle,tilt,7),t,twist=15,shrug=-.026)
    R.arm(-1,f.point(.307,-.143,.733),f.point(.269,-.426,.709),V((-.05,-1,-.51)),-Z,t,bend=34,thumb=-1)
    R.relax(1,t)

# Shot 7. Galley. The last four frames include the turn, the tipping tray
# and a second passing hand. The divider hides most of the right attendant.
g=Setup(7,'Galley / tray',237,240,1510,1.411,1.35,1.0)
def torus(name,p,major,minor,m,q=I,parent=None):
    n=44;seg=10
    verts=[];faces=[]
    for i in range(n):
        for j in range(seg):
            a=2*pi*i/n;b=2*pi*j/seg
            verts.append(((major+minor*cos(b))*cos(a),(major+minor*cos(b))*sin(a),minor*sin(b)))
            v=i*seg+j;w=((i+1)%n)*seg+j
            faces.append((v,w,((i+1)%n)*seg+(j+1)%seg,i*seg+(j+1)%seg))
    return pose(obj(name,mesh(name,verts,faces),m,parent),p,q)
def vessel(name,r,h,m):
    # open, hollow taper with rolled lip and wall thickness
    ring=[(-h*.5,r*.74,r*.74,0),(-h*.46,r*.8,r*.8,0),(-h*.23,r*.948,r*.948,0),
        (.35*h,r*.977,r*.977,0),(.45*h,r,r,0),(.5*h,r,r,0),
        (.5*h,r*.932,r*.932,0),(.45*h,r*.932,r*.932,0),(-.28*h,r*.883,r*.883,0),
        (-.405*h,r*.743,r*.743,0)]
    o=obj(name,loft(name,ring,48),m)
    torus(name+' / lip',(0,0,.474*h),.977*r,.0036,porcelain,parent=o)
    return o
curtain_strip(g.ray(222,301,1.61),.249,1.93)
curtain_strip(g.ray(626,301,1.61),.098,1.93)
for sign in [-1,1]:
    u=.199 if sign==1 else -.468
    box('Galley / jamb',g.point(u,1.843,1.189),(.066,.167,2.369),wall,.012)
    box('Galley / sidewall',g.point(u+sign*.538,1.841,1.189),(1.023,.123,2.379),lining,.017)
    for j in range(31):
        box('Galley / tambour',g.point(u+sign*.547,1.77,1+j*.021),(1.012,.013,.0175),tray,.003)
    box('Seat / rear edge',g.ray(512+sign*(393 if sign==1 else 670),539,1.294),(.453,.125,.231),seat,.053)
box('Cupboard / back',g.point(0,2.845,1.29),(2.42,.079,2.52),lining)
box('Cupboard / left door',g.point(-.399,2.688,1.223),(.792,.069,2.426),wall,.018)
box('Cupboard / right door',g.point(.597,2.688,1.223),(.742,.069,2.426),wall,.018)
for k in range(3):
    box('Cupboard / shelf',g.point(.11,2.727,1.333+k*.204),(.252,.189,.012),tray,.004)
    box('Cupboard / rail',g.point(.115,2.634,1.353+k*.204),(.252,.013,.038),metal,.004)
for col in range(3):
    for level in range(2):
        x=.041+col*.067;z=1.589+.069*level
        rod('Stacked cup',g.point(x,2.649,z),g.point(x,2.779,z),.031,porcelain)
        torus('Rim',g.point(x,2.649,z),.031,.003,metal,rx(90))
box('Cabinet / pull',g.ray(465,330,2.625),(.24,.027,.016),metal,.005)
A=Human('Crew / left',crew1,g.point(-.238,2.291,.947),78,.94,True,(-1,1),False,False)
B=Human('Crew / right',crew2,g.point(.153,2.275,.938),-55,.95,True,(-1,1),False,False)
can=vessel('Galley / round container',.072,.136,metal)
box('Container / handle',(0,-.081,-.012),(.019,.044,.084),arm,.007,parent=can)
serving=obj('Galley / loose tray')
box('Tray / slab',ZERO,(.25,.143,.01),metal,.005,parent=serving)
for side in (-1,1):
    box('Tray / long flange',(0,side*.071,.007),(.25,.006,.016),lining,.002,parent=serving)
    box('Tray / end lip',(side*.122,0,.007),(.006,.14,.018),lining,.002,parent=serving)
# Soft silhouettes of the service items right in front of the camera.
bowl=vessel('Service / ice well',.089,.08,tray)
pose(bowl,g.ray(514,484,1.061))
for j in range(27):
    q=rz(j*137.508)@rx(j*53)@ry(j*26)
    r=.064*sqrt(j/27)
    box('Service / ice',V((cos(j*2.39996)*r,sin(j*2.39996)*r,.047-j*.0007)),
        (.024,.027,.026),porcelain,.006,q,parent=bowl)
cup=vessel('Service / beaker',.034,.106,porcelain)
pose(cup,g.ray(634,477,1.02))
box('Service / scoop',g.ray(672,387,1.066),(.041,.021,.134),metal,.007,ry(49))
box('Trolley',g.ray(570,579,1.097),(.431,.29,.119),tray,.018)
for t in g:
    j=t-237
    g.camera_at(t,(0,-3,-2,-1)[j],(0,0,1,0)[j])
    A.place(g.ray(407-6*j,158+4*j,2.218),(65+23*j,15+2*j,-2),t,twist=5*j)
    B.place(g.ray(589-3*j,156-2*j,2.254),(-37-4*j,14-3*j,-7),t,twist=2*j)
    # palm held against the cabinet face
    A.arm(1,g.ray(363,299,2.53),g.ray(404,215,2.616),V((1,.13,.55)),Y,t,bend=4,splay=11)
    A.arm(-1,g.ray(299,401,2.084),g.ray(371+6*j,422,2.008),V((1,-.093,-.18)),V((0,.21,1)),t,bend=29,splay=2)
    pose(can,g.ray(416+6*j,343-j,2.03),ry(17)@rx(79)@rz(4*j),t)
    B.arm(-1,g.ray(657,343,2.476),g.ray(580,218,2.56),V((-.73,.24,.31)),Y,t,bend=16,splay=3)
    wx,wy,tx,ty=[(488,273,517,217),(483,314,486,255),(491,339,474,290),(539,368,472,308)][j]
    bw=g.ray(wx,wy,1.955)
    B.arm(1,g.ray(559+11*j,319+j*16,2.01),bw,g.ray(tx,ty,1.955)-bw,Y,t,bend=18-j*3,splay=3+j)
    pose(serving,g.ray(522-12*j,[203,227,254,291][j],2.456),ry(10+5*j)@rx(-7-j*6),t)
sc.camera=a.camera
sc.frame_set(1)

# Final render
assert sc.render.engine=='BLENDER_WORKBENCH' and len(sc.timeline_markers)==7
(OUT/'caption_v3.json').write_text(json.dumps(TIER_CAPTION_V3, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
