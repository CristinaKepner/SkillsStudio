"""Two officers at the roadside. One continuous, eye-level, shoulder-height setup.
Rebuild from an empty file with Blender 5.2.2. World units are metres, +Z up,
+Y away from the camera. All animation is baked onto the scene objects.
"""
from pathlib import Path
from math import pi, sin, cos, sqrt, radians as rad, floor
from random import Random
from bisect import bisect_right
import bpy, bmesh
from mathutils import Vector as V, Quaternion as Q, Matrix

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实彩色战争片，画幅上下有黑边。浅蓝天幕下是连绵的深绿山林，泥泞土路旁堆着灰黄色碎石。左上方的日光照亮两名军官的钢盔和肩头，盔沿下阴影浓重。画面以橄榄绿、土褐色为主，带有细密的胶片颗粒。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 10.0,
                           'description': '左前方的中老年男子戴金边眼镜，深绿钢盔后有浅绿带，棕色军服背上斜跨棕黄皮带。偏右的中老年男子肤色红润，眉头紧锁，盔前三颗银星，褐色军服配卡其领带、彩色勋表和红边蓝底白字<text>A</text>臂章，黑皮手套旁可见棕色短杖。后方履带车上和路边的士兵穿土黄色军装，右侧篷车内是帆布包。下方白色双语字幕的中文为<text>而且我也会杀德军</text>、<text>给我40万加仑 '
                                          '我会推进到柏林</text>、<text>乔治 我不能这样</text>、<text>布拉德 '
                                          '齐格弗里德防线是空壳子</text>、<text>他们已经拆掉所有的装备送到东线</text>、<text>它长满了杂草而且牛群漫步 我两天之内就能穿越它</text>。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['远处乘员常被遮挡，人数、坐姿及微小动作按可辨轮廓近似。', '短杖只露出圆头和一小段杖身，画幅下方的握持位置及长度为估计。'],
           'subjects': [{'anchor': '左侧前景、背部占据左下方的军官', 'appearance': '中老年男性，浅肤色，鼻梁上有细金属框眼镜。深橄榄绿钢盔后绕浅绿系带，棕褐色厚布军服，肩背斜跨浅棕色皮带。'},
                        {'anchor': '中央偏右、面向左侧的军官',
                         'appearance': '中老年男性，肤色略红，方颌，眉间有深纹，神情坚决。墨绿色钢盔前有三枚银星，橄榄褐色军服配浅卡其领带、彩色勋表、红蓝白臂章与黑色皮手套。'},
                        {'anchor': '右侧篷车后方露出的履带车顶部', 'appearance': '多名成年男性，深浅不一的土黄和橄榄褐色军装，圆顶钢盔，长裤和深色靴子。'},
                        {'anchor': '左后方停放的车辆上', 'appearance': '数名穿深褐色军装的成年男性，钢盔带灰绿色反光。'},
                        {'anchor': '最左边土路边缘、停放车辆旁', 'appearance': '钢盔下脸部偏暗的成年男子，深棕色军装和长裤。'},
                        {'anchor': '两人之间的后方土路、枯树左侧较近处', 'appearance': '较高的成年男性，浅灰绿色钢盔、卡其上衣和深褐长裤。'},
                        {'anchor': '土路上较高士兵左后方', 'appearance': '略矮的成年男子，灰绿色钢盔，棕色上衣和深色长裤。'},
                        {'anchor': '枯树与立柱附近更远处', 'appearance': '稀疏的成年士兵，头盔和军服呈灰绿与暗褐色，细节模糊。'},
                        {'anchor': '右后方朝上车轮与篷车之间的远处车辆上', 'appearance': '几名成年士兵，卡其色上衣，深色头盔。'}],
           'on_screen_text': [{'start_frame': 1,
                               'end_frame': 24,
                               'upper': '<text>而且我也会杀德军</text>',
                               'lower': "<text>I'll kill Germans, too.</text>"},
                              {'start_frame': 26,
                               'end_frame': 76,
                               'upper': '<text>给我40万加仑 我会推进到柏林</text>',
                               'lower': "<text>Give me 400,000 gallons. I'll go to Berlin.</text>"},
                              {'start_frame': 79,
                               'end_frame': 118,
                               'upper': '<text>乔治 我不能这样</text>',
                               'lower': "<text>George, I can't do it.</text>"},
                              {'start_frame': 121,
                               'end_frame': 172,
                               'upper': '<text>布拉德 齐格弗里德防线是空壳子</text>',
                               'lower': '<text>Bradley, the Siegfried line is an empty shell.</text>'},
                              {'start_frame': 174,
                               'end_frame': 228,
                               'upper': '<text>他们已经拆掉所有的装备送到东线</text>',
                               'lower': "<text>They've stripped the equipment and sent it eastern front.</text>"},
                              {'start_frame': 230,
                               'end_frame': 240,
                               'upper': '<text>它长满了杂草而且牛群漫步 我两天之内就能穿越它</text>',
                               'lower': "<text>It's over growing crawling with cows. I can punch through in two days.</text>"}]}}

OUT = Path(__file__).resolve().parent

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = '01 | Roadside conversation'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = 1024
scene.render.resolution_y = 576
scene.render.resolution_percentage = 100
scene.render.fps = 24
scene.render.fps_base = 1
scene.frame_start, scene.frame_end = 1, 240
scene.render.film_transparent = False
scene.render.threads_mode = 'FIXED'
scene.render.threads = 3
scene.render.use_file_extension = True
scene.render.image_settings.media_type = 'VIDEO'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'
scene.render.ffmpeg.constant_rate_factor = 'MEDIUM'
scene.render.ffmpeg.audio_codec = 'NONE'
scene.render.filepath = str(OUT / 'L2.mp4')
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new("High cloud")
scene.world.color = (.77,.84,.92)
scene.display.render_aa = '5'
sh = scene.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'paint.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_shadows = False
sh.show_object_outline = False
sh.show_cavity = True
sh.cavity_type = 'BOTH'
sh.curvature_ridge_factor = .5
sh.curvature_valley_factor = .76
sh.cavity_ridge_factor = .22
sh.cavity_valley_factor = .76
scene.display.matcap_ssao_distance = .085
scene.display.matcap_ssao_samples = 4
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
rnd = Random(1047)

def group(name):
    global collection
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)

def material(name,rgb):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1)
    m.roughness=1
    return m

blue=material('A | dusty blue',(.212,.397,.542))
blue_f=material('A | forward plane',(.134,.304,.394))
clay=material('B | fired clay',(.728,.362,.198))
clay_f=material('B | forward plane',(.547,.233,.114))
stick=material('Polished wood proxy',(.315,.138,.063))
crew=[material('Field | %d'%i,c) for i,c in enumerate([
    (.564,.473,.341),(.249,.341,.291),(.389,.399,.317),(.35,.3,.25),(.273,.348,.375)])]
crewm=material('Field | forward plane',(.276,.285,.262))
dust=material('Light earth',(.70,.649,.527))
soil=material('Clay road',(.412,.369,.301))
sand=material('Scree',(.57,.523,.434))
chalk=material('Chalk',(.78,.724,.61))
dark=material('Recess',(.105,.131,.134))
steel=material('Vehicle slate',(.192,.225,.221))
trim=material('Vehicle edge',(.363,.40,.375))
hub=material('Road wheel',(.21,.25,.243))
canvas=material('Canopy',(.333,.363,.305))
sack=material('Baggage',(.709,.627,.453))
bark=material('Timber',(.302,.267,.226))
Z=V((0,0,1))
X=V((1,0,0))
Y=V((0,1,0))
zero=V((0,0,0))
def rx(d): return Q(X,rad(d))
def ry(d): return Q(Y,rad(d))
def rz(d): return Q(Z,rad(d))
def at(curve,t):
    """Time-aware cubic Hermite curves with held endpoints."""
    if t<=curve[0][0]:return curve[0][1:]
    if t>=curve[-1][0]:return curve[-1][1:]
    j=bisect_right(curve,(t,float('inf')))
    a,b=curve[j-1],curve[j]
    p,n=curve[max(j-2,0)],curve[min(j+1,len(curve)-1)]
    dt=b[0]-a[0]
    u=(t-a[0])/dt
    h=u*u*(3-2*u)
    l=u*(u-1)**2*dt/(b[0]-p[0])
    r=u*u*(u-1)*dt/(n[0]-a[0])
    return tuple(v+(w-v)*h+(w-prev)*l+(nxt-v)*r for prev,v,w,nxt in zip(p[1:],a[1:],b[1:],n[1:]))
def unit(v):return V(v).normalized()
def basis(x,z):
    z=unit(z)
    y=unit(z.cross(V(x)))
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()

def obj(name,mesh=None,parent=None):
    o=bpy.data.objects.new(name,mesh)
    collection.objects.link(o)
    o.rotation_mode='QUATERNION'
    if mesh is None:
        o.empty_display_type='PLAIN_AXES'
        o.empty_display_size=.065
    if parent is not None:o.parent=parent
    return o

def geo(name,verts,faces,mat,smooth=True,parent=None):
    me=bpy.data.meshes.new(name)
    me.from_pydata(verts,[],faces)
    me.materials.append(mat)
    if smooth:me.polygons.foreach_set('use_smooth',[True]*len(faces))
    me.update()
    return obj(name,me,parent)
def pose(o,pos=None,q=None,scale=None,f=None):
    if pos is not None:
        o.location=pos
        if f is not None:o.keyframe_insert('location',frame=f)
    if q is not None:
        if q.dot(o.rotation_quaternion)<0:q=-q
        o.rotation_quaternion=q
        if f is not None:o.keyframe_insert('rotation_quaternion',frame=f)
    if scale is not None:
        o.scale=scale
        if f is not None:o.keyframe_insert('scale',frame=f)
    return o
def loft(name,sections,mat,N=24,parent=None,smooth=True,power=1):
    if N>=40 and len(sections)>3:
        sections=[tuple(row)+(0,)*(5-len(row)) for row in sections]
        pts=[]
        for i in range(len(sections)-1):
            p,a,b,c=(sections[max(0,min(j,len(sections)-1))] for j in [i-1,i,i+1,i+2])
            for t in (0,1/3,2/3):
                pts.append(tuple(x+.5*t*(y-w+t*(2*w-5*x+4*y-z+t*(3*(x-y)+z-w)))
                                 for w,x,y,z in zip(p,a,b,c)))
        sections=pts+[sections[-1]]
    verts=[];faces=[]
    for j,row in enumerate(sections):
        z,a,b,*shift=row
        dy=shift[0] if shift else 0
        dx=shift[1] if len(shift)>1 else 0
        for i in range(N):
            t=2*pi*i/N
            x,y=cos(t),sin(t)
            if power!=1:
                x=abs(x)**power*(1 if x>=0 else -1)
                y=abs(y)**power*(1 if y>=0 else -1)
            verts.append((x*a+dx,y*b+dy,z))
            if j:
                k=j*N+i
                n=j*N+(i+1)%N
                faces.append((k-N,n-N,n,k))
    faces+=[list(reversed(range(N))), list(range(len(verts)-N,len(verts)))]
    return geo(name,verts,faces,mat,smooth,parent)
def box(name,pos,dims,mat,rounding=0,parent=None,q=None):
    v=[(x*dims[0]*.5,y*dims[1]*.5,z*dims[2]*.5)
       for z in (-1,1) for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    fa=[(0,3,2,1),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,i+4) for i in range(4)]
    o=geo(name,v,fa,mat,False,parent)
    if rounding:
        m=o.modifiers.new('Edge radius','BEVEL');m.width=rounding;m.segments=3;m.harden_normals=True
    return pose(o,pos,q)
spheres={}
def ball(name,center,radii,mat,parent=None,q=None,N=20):
    key=(mat.name,N)
    if key in spheres:o=obj(name,spheres[key],parent)
    else:
        rings=[]
        for j in range(N//2+1):
            a=pi*(j/(N//2)-.5)*.999
            rings.append((sin(a),cos(a),cos(a)))
        o=loft(name,rings,mat,N,parent)
        spheres[key]=o.data
    if isinstance(radii,(float,int)):radii=(radii,)*3
    return pose(o,center,q,radii)
def axis(o,a,b,f=None):
    v=V(b)-V(a)
    return pose(o,a,Z.rotation_difference(v.normalized()),(1,1,v.length),f)
def rod(name,a,b,r,mat,parent=None,r2=None,N=14):
    r2 = r if r2 is None else r2
    o=loft(name,[(0,r,r),(1,r2,r2)],mat,N,parent)
    for face in o.data.polygons[-2:]:face.use_smooth=False
    return axis(o,a,b)

# The horizon, the post and the lorry show only slight drift. Frame numbers
# are one-based and the coordinates below use the whole 1024 by 576 gate.
group('00 | Camera and aperture')
F=1920.0
H=1.655
drift=[(1,0,0),(10,0,0),(21,0,-1.2),(30,.8,-1.3),(39,.2,0),
       (50,0,0),(64,-.5,.8),(88,-1,.8),(107,-2,.6),(121,-4,0),
       (150,-4,0),(154,-5,0),(159,-9,0),(167,-11.5,.5),(185,-11.6,.6),
       (208,-10.4,.7),(222,-10.6,.3),(232,-6.9,0),(240,-6.1,-.4)]
def world(x,y,d,f=1):
    a,b=at(drift,f)
    return V(((x-512-a)*d/F,d,H+(288+b-y)*d/F))
camdata=bpy.data.cameras.new('Telephoto • 67.5 mm')
camdata.lens=36*F/1024
camdata.sensor_width=36
camdata.sensor_fit='HORIZONTAL'
camdata.clip_start=.085
camdata.clip_end=400
camera=obj('01 | Continuous two-shot',camdata)
scene.camera=camera
for f in range(1,241):
    a,b=at(drift,f)
    pose(camera,(0,0,H),rz(a*180/(pi*F)) @ rx(90+b*180/(pi*F)),f=f)
scene.timeline_markers.new("01 | Road",frame=1).camera=camera
matte=material('Gate', (0,0,0))
for sign in (-1,1):
    # Top visible edge 54.6, bottom 521.4. Keep mattes locked to the lens.
    a,b=sign*233.4*.1/F,sign*310*.1/F
    geo('Gate matte',[(-.03,a,-.1),(.03,a,-.1),(.03,b,-.1),(-.03,b,-.1)],
        [(0,1,2,3)],matte,False,camera)

# Ring sections for a featureless anatomy. The facial plane is a single flat
# cut through the front, with no painted or modelled facial features.
def skull(name,mat,front,parent,N):
    rows=[(-.120,.015,.023,-.039),(-.116,.039,.052,-.036),
          (-.105,.054,.062,-.034),(-.087,.065,.075,-.025),
          (-.063,.076,.087,-.015),(-.040,.082,.096,-.008),
          (-.012,.087,.104,-.002),(.017,.089,.108,.002),
          (.039,.088,.106,.003),(.060,.083,.099,.005),
          (.078,.075,.090,.006),(.094,.064,.077,.006),
          (.107,.050,.060,.005),(.116,.033,.041,.004),
          (.121,.017,.022,.003),(.122,.004,.006,.003)]
    o=loft(name+' | head',rows,mat,N,parent)
    me=o.data
    me.materials.append(front)
    bm=bmesh.new()
    bm.from_mesh(me)
    g=bmesh.ops.bisect_plane(bm,geom=[*bm.verts,*bm.edges,*bm.faces],dist=1e-6,
        plane_co=(0,-.095,0),plane_no=(0,-1,-.054),clear_outer=True)
    rim=[e for e in g['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_valid and e.is_boundary]
    for cap in bmesh.ops.holes_fill(bm,edges=rim,sides=0)['faces']:
        cap.material_index=1
        cap.smooth=False
    bm.to_mesh(me)
    bm.free()
    me.update()
    return o

torso=[(-.409,.127,.098,.002),(-.389,.152,.110,.002),(-.32,.155,.114),
       (-.253,.158,.118),(-.18,.181,.127,-.004),(-.105,.193,.135,-.006),
       (-.053,.197,.132,-.002),(-.008,.198,.119,.005),
       (.028,.190,.105,.007),(.052,.165,.091,.007),
       (.069,.123,.076,.005),(.084,.084,.065,.004),(.092,.055,.050)]
pelvis=[(-.101,.057,.070),(-.089,.112,.1,.006),(-.053,.152,.116,.012),
        (.015,.162,.125,.014),(.083,.149,.108,.006),(.115,.106,.093)]
limbs={
    'neck':[(0,.064),(.18,.072),(.53,.065),(.8,.06),(1,.054)],
    'upper arm':[(-.186,.014),(-.14,.045),(-.057,.068),(.048,.078),(.15,.077),
                 (.29,.067),(.48,.063),(.67,.06),(.86,.05),(1,.042),(1.1,.022)],
    'forearm':[(-.117,.017),(-.086,.035),(.004,.048),(.18,.055),(.33,.053),
               (.56,.044),(.81,.034),(.97,.030),(1.06,.025)],
    'thigh':[(-.14,.048),(.04,.093),(.29,.093),(.65,.077),(.86,.063),(1,.052),(1.08,.03)],
    'shin':[(-.07,.023),(0,.058),(.23,.064),(.39,.062),(.64,.043),(.91,.034),(1.05,.033)]}
def shape(name,kind,mat,parent,N):
    return loft(name+' | '+kind,[(z,r,r) for z,r in limbs[kind]],mat,N,parent)
def joint(a,b,u,v,pole):
    diff=b-a
    d=max(diff.length,.0001)
    x=diff/d
    pole=V(pole)
    side=unit(pole-x*pole.dot(x))
    t=(u*u-v*v+d*d)/(2*d)
    return a+x*t+side*sqrt(max(0,u*u-t*t))

class Figure:
    def __init__(self,name,m,front,parent=None,hero=False):
        self.base=obj(name,parent=parent)
        p=self.base
        N=40 if hero else 12
        self.skull=skull(name,m,front,p,64 if hero else 16)
        self.neck=shape(name,'neck',m,p,N)
        self.body=loft(name+' | thorax',torso,m,N,p,power=.86)
        self.hips=loft(name+' | pelvis',pelvis,m,N,p,power=.86)
        self.limbs={}
        for s in [-1,1]:
            k=name+(' R' if s<0 else ' L')
            parts={part:shape(k,part,m,p,N) for part in ['upper arm','forearm','thigh','shin']}
            parts['foot']=ball(k+' | foot',zero,(.055,.136,.047),m,p,N=N)
            parts['elbow']=ball(k+' | elbow',zero,.045,m,p,N=N)
            parts['knee']=ball(k+' | knee',zero,.055,m,p,N=N)
            parts['ankle']=ball(k+' | ankle',zero,.04,m,p,N=N)
            parts['hand']=ball(k+' | palm',zero,(.042,.032,.086),m,p,N=N)
            self.limbs[s]=parts
    def upper(self,c,q,h,hq,f=None):
        pose(self.body,c,q,f=f)
        neckbase=c+q@V((0,0,.034))
        axis(self.neck,neckbase,h+hq@V((0,.018,-.029)),f)
        pose(self.skull,h,hq,f=f)
    def leg(self,s,hip,knee,ankle,footq,f=None):
        d=self.limbs[s]
        axis(d['thigh'],hip,knee,f)
        axis(d['shin'],knee,ankle,f)
        pose(d['knee'],knee,f=f)
        pose(d['ankle'],ankle,f=f)
        pose(d['foot'],ankle+footq@V((0,-.056,-.028)),footq,f=f)
    def arm(self,s,shoulder,e,w,along=None,f=None):
        d=self.limbs[s]
        axis(d['upper arm'],shoulder,e,f)
        pose(d['elbow'],e,f=f)
        axis(d['forearm'],e,w,f)
        if along is not None:
            along=unit(along)
            pose(d['hand'],w+along*.062,Z.rotation_difference(along),f=f)

# The near officer is seen almost in profile, then turns his back to us.
# head centre X/Y, depth, yaw, pitch (up), screen roll
A_head=[
 (1,262,214,1.92,84,-5,1),(4,261,218,1.91,100,-3,0),
 (8,245,217,1.87,112,-1,0),(12,222,211,1.84,113,-2,0),
 (17,207,200,1.812,114,-3,-2),(21,204,191,1.799,117,-1,-2),
 (24,212,187,1.798,120,0,-1),(28,235,184,1.797,123,-2,-1),
 (32,262,184,1.795,127,-3,0),(36,294,188,1.797,132,-4,4),
 (40,315,196,1.8,137,-6,9),(43,314,196,1.8,137,-6,9),
 (47,293,190,1.79,134,-5,7),(51,270,184,1.78,131,-3,6),
 (55,251,180,1.773,127,-1,4),(59,249,183,1.78,121,0,4),
 (64,262,186,1.79,120,0,4),(68,271,190,1.79,121,-2,5),
 (74,296,193,1.805,128,-3,7),(79,315,198,1.824,135,-5,10),
 (84,339,206,1.844,141,-6,11),(89,353,211,1.868,142,-6,11),
 (94,361,214,1.876,143,-6,12),(101,368,216,1.882,144,-5,13),
 (108,378,216,1.879,143,-6,14),(114,378,217,1.873,143,-6,13),
 (119,373,214,1.868,142,-5,12),(126,364,210,1.856,141,-5,12),
 (133,348,205,1.844,140,-5,11),(142,326,199,1.833,138,-4,10),
 (148,319,198,1.823,138,-4,9),(154,310,197,1.815,137,-4,8),
 (162,304,197,1.81,136,-4,8),(170,301,196,1.81,135,-4,7),
 (178,290,194,1.812,134,-2,6),(186,278,191,1.83,131,0,4),
 (194,274,190,1.835,130,1,3),(202,275,189,1.84,130,1,3),
 (211,284,190,1.83,129,1,3),(222,289,190,1.827,129,1,3),
 (228,303,194,1.823,133,-2,5),(231,310,197,1.828,134,-3,6),
 (234,293,195,1.843,130,-2,5),(237,269,192,1.85,122,-1,3),
 (240,242,191,1.865,115,0,1)]
# Shoulder girdle X/Y, depth, yaw, sideways tilt, bend.
A_body=[
 (1,164,390,1.96,89,5,10),(8,155,390,1.95,100,5,10),
 (15,149,389,1.93,106,5,7),(21,143,388,1.92,110,6,7),
 (26,145,389,1.91,118,7,6),(32,160,391,1.9,127,9,6),
 (40,186,395,1.895,135,10,9),(44,186,395,1.895,135,10,9),
 (52,164,391,1.88,129,7,8),(57,162,391,1.878,127,6,6),
 (65,174,396,1.88,126,7,7),(72,182,397,1.89,127,8,8),
 (79,186,395,1.908,130,9,9),(86,202,397,1.924,135,10,10),
 (97,213,398,1.945,138,11,12),(109,222,397,1.949,139,12,13),
 (118,222,396,1.94,138,12,13),(127,216,397,1.93,137,12,13),
 (136,206,397,1.923,135,11,12),(146,193,395,1.91,133,10,11),
 (156,184,394,1.902,132,10,10),(170,179,393,1.9,130,9,9),
 (181,170,392,1.9,128,8,8),(194,167,390,1.906,126,8,8),
 (203,170,390,1.91,127,8,8),(216,177,390,1.91,127,8,8),
 (223,179,390,1.911,127,8,8),(231,189,393,1.919,130,9,9),
 (235,180,391,1.925,128,8,9),(240,160,387,1.93,120,6,7)]

# Across the road: reaction, two distinct pointing beats, listen, shift
# weight, lean, two short arcs of the baton, open arms into the end frame.
B_head=[
 (1,618,273,2.482,-24,1,2),(5,615,273,2.484,-25,1,2),
 (12,613,273,2.485,-26,2,2),(16,615,271,2.481,-25,5,3),
 (20,621,269,2.48,-22,12,4),(23,620,267,2.48,-23,12,4),
 (27,623,267,2.48,-21,10,5),(31,625,270,2.481,-22,8,4),
 (37,620,274,2.48,-23,5,4),(42,620,275,2.48,-21,4,4),
 (45,621,275,2.48,-22,4,4),(47,623,276,2.48,-31,4,4),
 (50,631,276,2.47,-56,4,6),(52,635,274,2.46,-62,5,6),
 (54,636,271,2.454,-48,6,6),(57,636,268,2.45,-27,6,6),
 (60,635,269,2.452,-24,5,5),(65,631,271,2.452,-25,4,5),
 (72,627,274,2.45,-25,3,5),(79,621,278,2.46,-24,2,5),
 (85,615,283,2.474,-22,1,5),(93,616,284,2.48,-21,1,6),
 (101,617,284,2.482,-21,1,6),(104,621,284,2.49,-18,2,6),
 (107,636,282,2.5,-12,4,9),(110,652,279,2.511,-11,6,12),
 (114,679,276,2.512,-14,7,17),(118,704,273,2.509,-18,8,20),
 (122,726,270,2.496,-19,9,22),(126,739,271,2.478,-20,8,23),
 (129,738,272,2.469,-21,7,23),(132,726,275,2.458,-23,6,23),
 (136,699,280,2.431,-24,5,22),(140,667,284,2.398,-25,5,21),
 (144,643,288,2.373,-26,4,21),(148,633,291,2.368,-26,3,20),
 (153,625,294,2.361,-24,3,19),(157,624,296,2.36,-23,3,18),
 (161,624,297,2.362,-24,3,17),(163,624,295,2.37,-20,1,13),
 (166,623,286,2.386,-8,-4,5),(168,618,282,2.398,-5,-4,2),
 (171,612,278,2.411,-10,-1,1),(174,606,277,2.425,-19,3,0),
 (178,601,278,2.44,-24,4,-2),(183,594,281,2.44,-26,4,-4),
 (186,590,281,2.443,-27,4,-5),(189,587,281,2.459,-25,4,-10),
 (193,584,278,2.477,-22,5,-17),(197,585,278,2.475,-21,6,-16),
 (200,584,278,2.469,-22,5,-15),(205,582,277,2.457,-24,5,-11),
 (211,585,275,2.45,-25,6,-7),(217,591,274,2.441,-25,6,-5),
 (223,598,274,2.44,-24,5,-3),(227,602,275,2.445,-23,4,-2),
 (229,607,273,2.45,-20,3,-2),(232,620,265,2.468,-5,0,0),
 (234,626,261,2.478,-7,1,1),(237,627,258,2.482,-17,4,3),
 (240,628,257,2.48,-19,4,4)]
B_body=[
 (1,638,419,2.523,-6,-3,3),(14,638,419,2.524,-6,-3,3),
 (20,641,416,2.524,-6,-3,2),(25,639,412,2.523,-6,-3,1),
 (33,638,417,2.52,-6,-3,2),(42,637,422,2.52,-7,-3,3),
 (47,637,423,2.52,-8,-2,3),(52,642,420,2.52,-17,3,3),
 (57,645,412,2.52,-19,5,2),(62,646,415,2.52,-17,4,2),
 (71,642,421,2.52,-12,1,3),(79,634,426,2.514,-7,-2,4),
 (86,632,433,2.515,-6,-3,5),(104,632,434,2.519,-6,-3,5),
 (109,639,427,2.532,-4,0,3),(114,670,414,2.546,-5,4,2),
 (120,697,408,2.55,-8,7,1),(126,720,409,2.552,-10,9,2),
 (129,720,410,2.549,-11,10,2),(134,697,415,2.537,-11,10,3),
 (140,657,423,2.501,-12,11,6),(145,631,435,2.472,-13,11,8),
 (151,621,440,2.457,-14,11,10),(159,620,443,2.451,-13,11,10),
 (164,620,440,2.455,-13,10,9),(169,618,426,2.48,-15,7,6),
 (173,630,420,2.491,-24,2,5),(177,635,421,2.5,-30,0,6),
 (182,632,429,2.503,-24,2,7),(187,632,431,2.505,-25,3,7),
 (191,633,424,2.512,-30,1,6),(195,639,417,2.52,-40,-2,4),
 (198,639,416,2.52,-42,-3,4),(201,637,418,2.516,-40,-2,5),
 (206,627,423,2.512,-32,1,5),(211,624,425,2.51,-25,3,5),
 (218,625,427,2.509,-21,4,5),(227,628,430,2.508,-17,4,5),
 (230,632,424,2.51,-13,4,4),(233,637,410,2.52,-10,4,2),
 (236,643,400,2.534,-10,3,0),(240,642,393,2.53,-12,1,0)]

# World directions of upper arm, forearm and palm. Blend in direction
# space, then restore both anatomical lengths, even during the fast sweep.
point=[
 (1,-.25,-.12,-.96, -.09,-.36,-.93, 0,-.26,-1),
 (17,-.25,-.13,-.96, -.10,-.43,-.91, -.05,-.37,-1),
 (19,-.32,-.25,-.91, -.12,-.82,-.53, -.06,-.95,-.3),
 (20,-.38,-.43,-.81, -.15,-.96,-.25, -.08,-.94,.12),
 (21,-.41,-.55,-.73, -.12,-1,.09, -.1,-.88,.51),
 (22,-.42,-.64,-.635, -.09,-.957,.29, -.08,-.83,.62),
 (23,-.425,-.693,-.59, -.08,-.919,.384, -.056,-.77,.66),
 (24,-.424,-.71,-.56, -.085,-.932,.35, -.055,-.8,.62),
 (25,-.426,-.71,-.56, -.062,-.941,.31, -.07,-.81,.54),
 (26,-.41,-.7,-.595, .018,-.969,.244, -.015,-.89,.48),
 (28,-.34,-.55,-.76, .09,-.994,.061, .055,-.95,.32),
 (30,-.315,-.34,-.882, .09,-.938,-.35, .039,-1,-.15),
 (34,-.35,-.24,-.91, -.09,-.75,-.64, 0,-.86,-.5),
 (40,-.33,-.2,-.92, -.14,-.63,-.76, -.07,-.7,-.7),
 (47,-.27,-.14,-.96, -.18,-.56,-.8, -.12,-.6,-.8),
 (49,-.25,.095,-.96, -.25,-.17,-.97, -.18,-.18,-1),
 (51,-.39,.34,-.85, -.49,.27,-.78, -.58,.3,-.74),
 (53,-.57,.64,-.419, -.65,.65,-.37, -.64,.69,-.3),
 (55,-.574,.81,.011, -.66,.75,.04, -.62,.79,.05),
 (57,-.51,.835,.176, -.584,.799,.14, -.58,.8,.17),
 (58,-.47,.849,.203, -.568,.787,.225, -.58,.79,.22),
 (59,-.49,.846,.18, -.594,.777,.196, -.601,.78,.20),
 (61,-.55,.82,-.016, -.703,.71,.052, -.7,.71,.08),
 (63,-.56,.757,-.312, -.75,.58,-.22, -.78,.55,-.25),
 (65,-.5,.6,-.61, -.86,.29,-.42, -.79,.24,-.55),
 (68,-.45,.22,-.86, -.57,-.32,-.78, -.49,-.34,-.8),
 (73,-.41,-.08,-.91, -.22,-.52,-.79, -.11,-.68,-.8),
 (78,-.38,-.06,-.922, .26,-.53,-.81, .28,-.42,-.8),
 (84,-.31,-.01,-.95, .41,-.39,-.83, .38,-.38,-.8),
 (103,-.30,.01,-.95, .43,-.3,-.85, .38,-.33,-.85),
 (112,-.347,.08,-.93, .4,-.44,-.8, .38,-.34,-.8),
 (126,-.29,.19,-.94, .42,-.49,-.75, .39,-.39,-.85),
 (143,-.24,.21,-.948, .44,-.49,-.75, .39,-.39,-.85),
 (162,-.25,.22,-.94, .44,-.48,-.75, .36,-.39,-.85),
 (171,-.16,.13,-.98, .2,-.59,-.782, .23,-.53,-.8),
 (180,-.1,.08,-.99, .12,-.48,-.86, .08,-.44,-.9),
 (195,-.08,.08,-.99, .12,-.42,-.89, .05,-.41,-.9),
 (212,-.13,.11,-.99, .09,-.38,-.94,.05,-.36,-.94),
 (227,-.22,.08,-.97, .05,-.34,-.94,.01,-.35,-.94),
 (233,-.32,-.08,-.94, -.24,-.51,-.81, -.28,-.46,-.84),
 (236,-.55,-.32,-.759, -.58,-.62,-.547, -.6,-.6,-.58),
 (240,-.77,-.46,-.443, -.62,-.71,-.334, -.63,-.72,-.34)]
def pointing_hand(actor):
    h=actor.limbs[-1]['hand']
    h.scale=(.042,.029,.055)
    p=obj('R | articulation at wrist',parent=actor.base)
    h.parent=p
    h.location=(0,0,.047)
    ball('R | thenar',(.025,-.012,.044),(.022,.022,.038),clay,p,ry(9))
    for i in range(3):
        x=-.031+i*.021
        k=.003*i
        a=(x,.004,.067+k)
        b=(x-.002,-.027,.084+k*1.8)
        c=(x,-.043,.061+k)
        for u,v in ((a,b),(b,c),(c,(x,-.03,.046))):
            rod('R | curled digit',u,v,.012,clay,p)
            ball('R | joint',v,.012,clay,p)
    rod('R | thumb',(.032,-.016,.044),(.013,-.046,.063),.014,clay,p)
    ball('R | thumb pad',(.013,-.046,.063),(.022,.012,.014),clay,p)
    proximal=obj('R | index knuckle',parent=p)
    proximal.location=(.027,0,.078)
    distal=obj('R | index bend',parent=proximal)
    distal.location=(0,0,.043)
    for node,length,r in [(proximal,.043,.012),(distal,.045,.0105)]:
        rod('R | index segment',zero,(0,0,length),r,clay,node,r*.87)
        ball('R | joint',(0,0,length),r*.9,clay,node)
    for f,bend,side in [(1,63,0),(19,61,1),(21,20,-11),(23,8,-24),(25,12,-24),
                       (27,16,-20),(31,51,-12),(34,63,0),(52,54,0),(56,8,-5),(60,9,-5),(66,62,0)]:
        pose(proximal,q=ry(side)@rx(bend),f=f)
        pose(distal,q=ry(side*.36)@rx(26+bend*.59),f=f)
    return p

# The short exposed end of the stick remains in the left fist. Its larger
# movement and most of the hand are below the bottom of the film aperture.
def grip(actor):
    palm=actor.limbs[1]['hand']
    carrier=obj('L | grip pivot', parent=actor.base)
    palm.parent=carrier
    pose(palm,(0,.019,0),scale=(.049,.031,.047))
    rod('Baton | shaft',(0,0,-.46),(0,0,.15),.0075,stick,carrier,.008,N=24)
    rod('Baton | collar',(0,0,.125),(0,0,.15),.010,stick,carrier,N=24)
    ball('Baton | rounded end',(0,0,.152),(.011,.011,.016),stick,carrier)
    for i in range(4):
        z=.033-i*.022
        ball('L | curled finger',(-.02,-.003,z),(.014,.027,.012),clay,carrier)
        ball('L | finger pad',(.002,-.022,z),(.026,.012,.012),clay,carrier)
    ball('L | thumb',(.026,-.009,.018),(.017,.03,.015),clay,carrier,rz(25))
    return carrier

# Upper arm direction and forearm direction while the arm is at the side.
akimbo=[
 (1,.60,.085,-.798, -.49,-.39,-.774),(40,.62,.09,-.78, -.51,-.42,-.75),
 (58,.67,.02,-.75, -.53,-.43,-.73),(72,.62,.07,-.78, -.52,-.45,-.73),
 (90,.57,.095,-.81, -.5,-.41,-.765),(107,.584,.12,-.805,-.45,-.4,-.8),
 (114,.54,.055,-.83, -.43,-.45,-.78),(120,.43,-.1,-.89, -.45,-.52,-.71),
 (126,.192,-.23,-.95, -.3,-.59,-.74),(142,.17,-.19,-.97, -.32,-.64,-.69),
 (165,.18,-.24,-.96, -.36,-.65,-.67),(176,.08,-.27,-.96, -.39,-.65,-.66),
 (187,.09,-.21,-.97, -.37,-.69,-.61),(197,-.03,-.23,-.97,-.52,-.63,-.58),
 (214,.14,-.24,-.96,-.28,-.51,-.81),(229,.12,-.21,-.97,-.24,-.44,-.87),
 (234,.26,-.17,-.95, -.04,-.57,-.82),(237,.51,-.32,-.78, .14,-.7,-.70),
 (240,.72,-.33,-.58, .25,-.78,-.58)]
# f, IK influence, stick tip (u,v,d), direction, elbow pole in world axes.
arcs=[(168,0,654,668,2.10,-.91,.05,.41,.7,-.22,-.92),
 (172,.6,577,636,2.05,-.9,.06,.41,.69,-.2,-.94),
 (175,1,508,555,2.01,-.91,.03,.42,.6,-.22,-.95),
 (176,1,465,500,2.01,-.91,.03,.42,.57,-.2,-.95),
 (177,1,432,474,2.00,-.91,.04,.419,.53,-.18,-.95),
 (178,1,434,478,2.01,-.916,.04,.404,.52,-.18,-.95),
 (179,1,437,492,2.01,-.93,.02,.373,.55,-.18,-.95),
 (180,1,453,514,2.02,-.93,.01,.373,.55,-.18,-.95),
 (182,.82,481,576,2.04,-.94,.03,.341,.62,-.18,-.95),
 (186,.1,529,682,2.08,-.96,.05,.28,.67,-.18,-.95),
 (189,.2,508,670,2.08,-.95,.05,.31,.4,-.22,-.95),
 (192,.84,482,623,2.08,-.896,.08,.425,.15,-.25,-.98),
 (195,1,447,555,2.066,-.724,.08,.69,-.19,-.47,-.94),
 (196,1,433,507,2.058,-.642,.07,.758,-.31,-.56,-.91),
 (197,1,429,476,2.05,-.605,.064,.795,-.38,-.59,-.9),
 (198,1,433,473,2.05,-.586,.055,.807,-.41,-.59,-.88),
 (199,1,435,485,2.05,-.608,.051,.792,-.38,-.58,-.91),
 (200,1,438,511,2.05,-.646,.047,.762,-.32,-.54,-.92),
 (202,1,455,563,2.06,-.73,.05,.68,-.19,-.45,-.96),
 (206,.65,476,634,2.06,-.824,.05,.56,.05,-.42,-.92),
 (212,0,530,708,2.1,-.88,.04,.457,.42,-.39,-.87)]
def animate_lead(actor,near):
    if not near:
        index=pointing_hand(actor)
        baton=grip(actor)
    yaw=118 if near else -12
    ground=world(145,288,1.9) if near else world(645,288,2.49)
    ground.z=0
    for f in range(1,241):
        x,y,d,turn,roll,bend=at(A_body if near else B_body,f)
        c=world(x+at([(1,12),(25,14),(42,12),(68,13),(80,11),(95,-1),(122,1),(138,6),(160,12),(185,19),(221,20),(232,20),(240,31)],f)[0] if near else x,y+9 if near else y,d,f)
        q=ry(roll)@rz(turn)@rx(bend)
        if near: actor.body.scale=(1.02,1.14,1)
        x,y,d,turn2,pitch,lean=at(A_head if near else B_head,f)
        h=world(x,y+8 if near else y,d,f)
        hq=ry(lean)@rz(turn2 if near else turn2*1.15)@rx(-pitch)
        actor.upper(c,q,h,hq,f)
        hiprot=rz(yaw+.25*(turn-yaw))
        pelvis_p=c+q@V((0,0,-.44))
        pelvis_p.z-=.034
        pose(actor.hips,pelvis_p,hiprot,f=f)
        for s in (-1,1):
            a=ground+rz(yaw)@V((s*.163,s*.066,.075))
            hp=pelvis_p+hiprot@V((s*.089,0,-.006))
            knee=joint(hp,a,.46,.457,hiprot@V((s*.22,-1,.05)))
            actor.leg(s,hp,knee,a,rz(yaw+s*10),f)
            shldr=c+q@V((s*(.198 if near else .186),.004,-.002))
            if near:
                e=shldr+q@unit((s*.143,-.045,-1))*.316
                w=e+q@unit((s*.002,-.39,-1))*.27
                actor.arm(s,shldr,e,w,w-e,f)
            elif s<0:
                t,=at([(1,1),(17,17),(19,19.42),(21,21.92),(22,22.56),(23,22.97),
                       (24,23.85),(25,24.69),(26,25.49),(27,26.18),(28,26.84),(30,29.37),
                       (32,32),(240,240)],f)
                vec=at(point,t)
                dh,dx=at([(19,0,0),(21,.125,.088),(21.9,.18,.111),(22.6,.215,.085),
                          (23,.225,.065),(24,.228,.06),(25,.228,.061),(26,.226,.074),
                          (27,.187,.11),(28,.15,.08),(31,0,0),(52,0,0),(55,-.07,0),
                          (58,-.153,-.028),(61,-.093,0),(65,0,0)],t)
                # Retreat of the elbow as the hand returns to the waist.
                fold,=at([(68,0),(74,.48),(79,.88),(82,.6),(88,.15),(103,.12),(113,.36),
                          (121,.84),(129,.97),(141,.93),(150,.89),(162,.84),(169,.57),(178,0)],f)
                up=unit((vec[0]+dx,vec[1]-max(0,dh*.6),vec[2]+dh))
                e=shldr+unit(up.lerp(V((-.224,.815,-.534)),fold))*.31
                w=e+unit((vec[3]+dx*.25,vec[4],vec[5]+dh*.47))*.271
                actor.arm(s,shldr,e,w,None,f)
                pose(index,w,basis(X,vec[6:]),f=f)
            else:
                vec=at(akimbo,f)
                e=shldr+unit(vec[:3])*.31
                w=e+unit(vec[3:])*.271
                alpha,u,v,dep,xx,yy,zz,*pole=at(arcs,f)
                alpha=max(0,min(1,alpha))
                pull,=at([(169,0),(176,.13),(182,.03),(188,0),(192,.31),(197,.69),(200,.58),(206,.11),(211,0)],f)
                pole[0]-=pull
                pole[1]+=pull*.35
                shldr+=V((-pull*.079,-pull*.063,0))
                stickaxis=unit((xx,yy,zz))
                target=world(u,v,dep,f)-stickaxis*.155
                direction=unit(target-shldr)
                goal=target-(direction*.046)
                elbow=joint(shldr,goal,.31,.271,pole)
                e=shldr+.31*unit((e-shldr).lerp(elbow-shldr,alpha))
                w=e+.271*unit((w-(shldr+unit(vec[:3])*.31)).lerp(goal-elbow,alpha))
                actor.arm(s,shldr,e,w,None,f)
                palm=w+.046*unit((w-e).normalized().lerp(direction,alpha))
                pose(baton,palm,basis(X,stickaxis),f=f)

group('10 | Officer A • foreground')
A=Figure('A',blue,blue_f,hero=True)
animate_lead(A,True)
group('11 | Officer B • facing left')
B=Figure('B',clay,clay_f,hero=True)
animate_lead(B,False)

# Rural road. Perspective layers: near chalk bank, canvas cover with a
# recessed opening, rutted lane, standing figures, trees, receding ridges.
group("20 | Banks • lane • distant hills")
hill=material('Haze',(.59,.681,.713))
wood=material('Tree line',(.373,.498,.485))
leaf=material('Hedgerow',(.285,.391,.364))
shade=material('Earth in shade',(.283,.28,.239))
def bank(label,profile,depth,mat,roughness,step,drop):
    verts=[]; faces=[]
    bands=[(-.22,drop),(-.125,drop*.53),(-.06,drop*.18),(0,0),(.04,drop*.10),(.19,drop)]
    distant=depth>40
    for j,x in enumerate(range(profile[0][0],profile[-1][0]+1,step)):
        base=at(profile,x)[0]+rnd.uniform(-roughness,roughness)
        for k,(o,dy) in enumerate(bands):
            f=depth*(1+o+rnd.uniform(-.002,.002))
            if distant: f=depth*(1+o)
            if distant:
                verts.append(world(x,base+dy,f))
            else:
                verts.append(world(x+rnd.uniform(-step*.18,step*.18),base+dy+rnd.uniform(-roughness,roughness)*.55,f))
            if j and k:
                i=j*len(bands)+k
                faces.extend([(i-7,i-1,i),(i-7,i,i-6)])
    o=geo(label,verts,faces,mat,True)
    if distant:
        for v in o.data.vertices:
            # Vary small-scale contour only at the crest. Suppress
            # down-slope corrugations from long rows of faces.
            if v.index%6!=3:
                k=round(v.co.x*F/v.co.y+512)
                v.co.z=H+(288-at(profile,k)[0]-bands[v.index%6][1])*v.co.y/F
        o.data.update()
    return o
bank('Far hills',[(-100,120),(10,131),(100,153),(182,149),(290,150),(403,164),(517,165),
    (632,181),(745,177),(819,181),(908,198),(969,193),(1150,217)],105,hill,.64,17,210)
bank('Wooded ridge',[(-90,124),(5,133),(123,159),(217,161),(368,171),(477,166),
    (560,180),(650,187),(714,200),(850,202),(947,218),(1155,194)],75,wood,1.5,14,210)
bank('Brush',[(-120,243),(65,254),(186,262),(355,289),(473,277),(551,273),
    (652,262),(822,287),(925,255),(1155,239)],53,leaf,3,14,110)
bank('Ruts beyond lane',[(-120,349),(180,370),(365,367),(533,388),
    (690,380),(886,386),(1170,353)],29,soil,6,12,70)
bank('Light embankment',[(-120,503),(60,473),(261,532),(369,492),(464,437),
    (544,424),(635,449),(730,480),(874,471),(951,474),(1130,543)],10.4,dust,4,10,155)
box('Roadbed',(0,10,-.155),(36,66,.31),soil)
# Distant shoulder of the road is raised at left.
bank('Raised left verge',[(-100,338),(42,358),(167,364),(253,377),(369,418),
              (460,442),(510,449)],24.05,sand,3,9,135)
# Small rocks bedded in the angular near slope.
for i in range(96):
    x=rnd.uniform(325,1080)
    y=at([(320,529),(454,455),(547,445),(815,491),(930,492),(1068,542)],x)[0]+rnd.uniform(-10,74)
    r=rnd.uniform(.013,.065)
    ball('Pebble',world(x,y,rnd.uniform(9.49,9.83)),(r*1.49,r*1.8,r*.91),rnd.choice([chalk,sand,dust]),q=ry(rnd.randrange(-33,33)),N=8)
# Post and forked tree are independent depth landmarks.
def landmark(x1,y1,x2,y2,z,r,m,t=None):
    return rod('Timber detail',world(x1,y1,z),world(x2,y2,z),r,m,r2=t,N=9)
landmark(631,420,634,154,32,.088,bark,.068)
for y,r in [(168,.124),(195,.108),(205,.115)]:
    landmark(635,y+4,635,y-4,32,r,dark)
def twig(x,y,angle,length,r,n,d):
    u=x+sin(angle)*length
    v=y-cos(angle)*length
    landmark(x,y,u,v,d,r,bark,r*.68)
    if n:
        for k in (-1,1):
            twig(u,v,angle+rnd.uniform(.14,.68)*k,length*rnd.uniform(.56,.8),r*.64,n-1,d)
twig(586,373,-.17,71,.118,5,38)
twig(579,327,-.58,52,.085,4,38)
twig(574,307,.05,48,.069,4,38)
twig(579,302,.39,42,.064,4,38)
# Stationary canvas-backed lorry on the right. Loft the U section of
# the canopy around the bay, giving it a return lip, ribs, and thickness.
group("21 | Open cargo bay at right")
profile=[(803,510),(811,421),(829,354),(842,330),(863,315),(910,307),
         (988,304),(1068,307),(1112,315),(1141,335),(1169,435),(1176,510)]
def hoop(name,start,end,offset,m):
    vs=[];fs=[]
    for x,y in profile:
        inset=9 if name=='Rib' else 0
        for depth,shift in ((start,inset),(end,inset),(end,offset),(start,offset)):
            u=(x-985)*13.7/F * (1-shift*.005)+(985-512)*13.7/F
            v=H+(288-y-shift)*13.7/F
            vs.append((u+(depth-13.7)*.22,depth,v+.084*(depth-13.7)))
        k=len(vs)-4
        if k:
            for j in range(4):
                n=(j+1)%4
                fs.append((k-4+j,k-4+n,k+n,k+j))
    return geo(name,vs,fs,m,True)
hoop('Vault of canvas',13.7,16.8,21,canvas)
hoop('Front welt',13.64,13.77,24,trim)
hoop('Rear support',16.32,16.46,25,steel)
for i in [14.05,14.91,15.78]:
    hoop('Rib',i,i+.064,27,hub)
box('Cargo bed',(3.54,15.1,.26),(2.07,3.3,.19),steel,.025)
box('Shade in cargo bay',(4.45,16.26,.79),(2.4,.098,1.37),dark,.03)
for x in [2.54,2.77,3.03,3.24,3.5,3.74,3.99,4.22,4.45]:
    box('Inner boards',(x+.74,16.14,.81),(.224,.06,1.3),dark,.015)
for i,(x,y,w,h,d,tilt) in enumerate([(915,453,106,91,14.1,8),(1018,465,67,98,14,-14),(1096,471,112,101,14.1,7),
                                       (893,434,69,72,14.82,-6),(999,444,85,79,14.73,9)]):
    dpx=d/F
    l=loft('Stowed bag',[(-h*.5*dpx,w*.38*dpx,.145),(-h*.43*dpx,w*.49*dpx,.18),
            (0,w*.49*dpx,.20),(h*.39*dpx,w*.43*dpx,.154),(h*.49*dpx,w*.39*dpx,.093),
            (h*.52*dpx,w*.28*dpx,.061)],sack if i%2==0 else dust,16,power=.63)
    pose(l,world(x,y,d),ry(tilt))
    box('Bag seam',world(x,y-h*.48,d),(w*.72*dpx,.104,.033),sand,.01,q=ry(tilt))

group('30 | Passing vehicle')
car=obj('Carrier • travelling right to left')
# First wheel in screen x, depth of the wheel plane, vertical offset of
# the road and body pitch. Travel is slightly downhill then uphill.
path=[(1,911,21.2,-.106,.6),(15,781,21.16,-.09,.9),(25,713,21.14,-.082,1.2),
      (41,602,21.07,-.067,1.8),(55,500,20.97,-.038,1.82),(64,436,20.94,-.032,1.86),
      (74,368,20.86,-.016,2.0),(81,322,20.77,.019,2.5),(96,224,20.6,.026,2.9),
      (110,133,20.53,.036,3.30),(118,85,20.49,.067,3.25),(130,8,20.43,.138,2.9),
      (139,-44,20.43,.16,2.87),(146,-87,20.41,.154,2.87),(154,-140,20.44,.125,3.4),
      (166,-218,20.53,.114,3.7),(180,-303,20.59,.078,3.81),(195,-394,20.64,.061,3.65),
      (210,-473,20.68,.026,3.46),(240,-640,20.77,0,3.34)]
def hull(name,outline,y0,y1,mat,parent):
    n=len(outline)
    vertices=[(x,y,z) for y in (y0,y1) for x,z in outline]
    faces=[tuple(range(n)),tuple(range(n,2*n))[::-1]]
    for k in range(n):
        j=(k+1)%n
        faces.append((k,n+k,n+j,j))
    return geo(name,vertices,faces,mat,False,parent)
def tread(y,p):
    outline=[(-.41,.79),(-.365,.592),(-.03,.19),(.226,.064),(.34,.04),(3.44,.04),
             (3.68,.12),(4.14,.48),(4.205,.745),(4.11,1.024),(3.91,1.132),(-.091,1.132),(-.35,1.01)]
    hull('Tread mass',outline,y,y+.35,dark,p)
    for i,(x,z) in enumerate(outline):
        u,w=outline[(i+1)%len(outline)]
        rod('Tread edge',(x,y-.018,z),(u,y-.018,w),.037,hub,p,N=8)
    box('Top rail',(1.966,y+.137,1.182),(4.38,.497,.064),trim,.018,p)
    for x in [.58,1.83,3.09]:
        rod('Small roller',(x,y-.07,.93),(x,y,.93),.115,steel,p)
        rod('Roller centre',(x,y-.081,.93),(x,y,.93),.065,trim,p)
wheels=[]
def wheel(p,x,y,z,r):
    wo=obj('Rolling wheel',parent=p)
    pose(wo,(x,y,z))
    for i,(radial,dy,mt) in enumerate([(1,.008,hub),(.921,.028,trim),(.802,.047,hub),(.575,.063,steel),(.216,.085,trim)]):
        rod('Concentric rim',(0,-dy-.037,0),(0,.08,0),radial*r,mt,wo,N=28)
    for j in range(5):
        a=2*pi*j/5
        rod('Hub stud',(.41*r*cos(a),-.12,.41*r*sin(a)),(.41*r*cos(a),-.089,.41*r*sin(a)),.021,hub,wo,N=8)
    wheels.append((wo,r))
tread(0,car)
tread(1.82,car)
for x,z,r in [(0,.76,.301),(.34,.304,.282),(.96,.304,.282),(1.57,.304,.282),
              (2.18,.304,.282),(2.79,.304,.282),(3.4,.304,.282),(3.90,.729,.326)]:
    wheel(car,x,-.02,z,r)
hull('Chassis',[(-.39,.59),(3.82,.48),(4.46,.742),(4.414,1.14),(3.82,1.345),(.545,1.345),(-.235,1.145)],.34,1.89,steel,car)
box('Rear deck',(3.608,1.07,1.225),(1.678,1.971,.145),steel,.03,car)
box('Rear trim',(4.311,1.047,1.065),(.317,2.146,.11),trim,.023,car)
box('Rear stowage',(4.416,.55,.847),(.39,.61,.49),hub,.064,car)
box('Rear case',(3.35,.52,1.555),(.59,.42,.56),trim,.05,car,ry(5))
box('Stowage belt',(3.23,.51,1.552),(.084,.51,.58),steel,.023,car,ry(5))
box('Step',(.641,.275,1.302),(.6,.25,.056),trim,.012,car)
lo=loft('Raised passenger platform',[(1.28,.912,.673),(1.399,.954,.68),(1.791,.957,.701),
          (2.036,.926,.663),(2.09,.902,.653)],steel,20,car,power=.75)
lo.location=(1.967,1.125,0)
box('Deck bench',(2.053,1.12,2.077),(2.33,1.53,.093),trim,.044,car)
box('Lower perch',(2.02,.309,1.91),(.675,.266,.113),steel,.025,car)
box('Rear perch',(3.061,.431,1.814),(.438,.384,.127),steel,.025,car)
rod('Silhouette',(.962,1.282,1.562),(-2.15,1.282,2.73),.071,steel,car,.031)
rod('Deck rim',(3.697,.098,1.337),(3.697,.098,1.934),.027,hub,car)
rod('Rail',(3.697,.098,1.93),(3.697,1.33,1.93),.029,hub,car)
for f in range(1,241):
    x,dep,road,pl=at(path,f)
    pos=world(x,288,dep,f)
    pos.z=road+.009*sin(f*.54)
    pose(car,pos,ry(pl+.22*sin(f*.247)),f=f)
    for o,r in wheels:
        pose(o,q=Q(Y,pos.x/r),f=f)
# Background personnel. The base is the foot contact origin or seat
# centre. The pelvis, torso and head each have their own pose.
def rider(name,parent,seat,yaw,lean,i):
    t=Figure(name,crew[i%len(crew)],crewm,parent)
    pose(t.base,seat,rz(yaw))
    pose(t.hips,(0,0,.084),rx(2))
    for s in (-1,1):
        hf=V((s*.098,-.004,.062))
        kn=hf+unit((s*.22,-1,-.245-i%3*.12))*.417
        foot=kn+unit((s*.056,-.14+i%3*.15,-1))*.404
        t.leg(s,hf,kn,foot,rz(14*s)@rx(26-i%3*6))
    for f in list(range(1,241,9))+[240]:
        sw=sin(f*.145+i*2.6)
        q=ry(2*sw)@rx(lean+1.68*sin(f*.172+i))
        chest=V((0,0,.078))+q@V((0,0,.446))
        h=chest+q@V((0,-.038,.177))
        t.upper(chest,q,h,q@rz(11*sw+(i%3-1)*18)@rx(-lean*.45),f)
        for s in (-1,1):
            root=chest+q@V((s*.182,0,0))
            rest=V((s*.198,-.32,.129-i%3*.039))
            if (i+s)%4==0: rest=V((s*.238,.01,.024))
            if (i+2*s)%5==0: rest=chest+q@V((-.072*s,-.171,-.134))
            e=joint(root,rest,.29,.257,(s*.44,.36,-1))
            t.arm(s,root,e,rest,(0,-.5,-1),f)
    return t
for i,(x,y,z,angle,lean) in enumerate([
        (1.07,1.05,2.103,-85,11),(1.597,1.676,2.12,-132,2),
        (2.134,1.684,2.13,148,8),(2.79,1.431,2.121,88,-4),
        (1.400,.506,2.113,-51,14),(2.024,.255,1.95,-7,7),
        (2.584,.490,2.111,24,10),(3.167,.436,1.866,12,14)]):
    rider('Rider %d'%(i+1),car,(x,y,z),angle,lean,i)

group('31 | Other traffic and parked vehicles')
def parked(name,x,base,depth,scale,turn):
    base_obj=obj(name)
    pose(base_obj,world(x,base,depth),rz(turn),(scale,)*3)
    box('Underbody',(0,0,.688),(3.51,2.036,.619),steel,.124,base_obj)
    for t in (-1,1):
        box('Wheel arch',(0,t*.968,1.005),(3.932,.513,.147),trim,.032,base_obj)
        box('Running gear',(0,t*.985,.565),(3.681,.41,.782),hub,.209,base_obj)
        for k in range(5):
            x=(k-2)*.721
            rod('Wheel',(x,t*1.198,.439),(x,t*1.247,.439),.324,steel,base_obj)
            rod('Axle',(x,t*1.241,.439),(x,t*1.258,.439),.125,trim,base_obj)
    box('Engine cover',(-.087,0,1.129),(3.747,1.813,.259),steel,.092,base_obj)
    ledge=loft('Upper deck',[(1.25,.98,.745),(1.399,1,.757),(1.776,.799,.629),
               (1.818,.726,.619)],steel,10,base_obj,smooth=False,power=.72)
    ledge.location=(-.037,0,0)
    box('Rear case',(1.5,0,1.417),(.717,1.42,.36),hub,.037,base_obj)
    return base_obj
# Stone supporting the raised left verge and the parked vehicle.
bank("Verge apron",[(-121,356),(40,360),(186,361),(301,381),(469,415),(630,418)],28.9,soil,1.8,10,84)
static=parked('Parked vehicle | left',171,364,31.5,1,14)
for i,(x,y,z,yaw) in enumerate([(-.72,-.095,1.81,158),(.287,-.394,1.798,-42),(.815,-.242,1.647,-1)]):
    rider('Left crew %d'%(i+1),static,(x,y,z),yaw,11,i+1)
leaving=parked('Further hull',543,396,34.75,.872,-15)
for f,x,y in [(1,543,396),(13,575,396),(28,620,396),(44,683,396),(62,765,396),(81,868,396),(130,1121,396),(240,1738,396)]:
    pose(leaving,world(x,y,34.75,f),f=f)
# A more distant group crosses the gap behind the upturned wheels.
distant_truck=parked('Far traffic',555,405,38.5,.632,-2)
for i in range(3):
    rider('Distant passenger %d'%i,distant_truck,(-.694+i*.643,-.3,1.73),35+i*15,8,i+1)
for f,x in [(1,540),(40,622),(80,720),(98,759),(112,779),(125,800),(140,846),(164,927),(240,1195)]:
    pose(distant_truck,world(x,405,38.5,f),f=f)
# Only the rim of an upturned vehicle is visible to the right of the post.
wreck=obj('Roadside chassis')
pose(wreck,world(745,411,27.7),ry(-7))
box('Inverted bed',(0,0,.275),(2.78,1.81,.439),steel,.071,wreck)
for x in [-.89,-.18,.66,.99]:
    rod('Tyre',(x,-.83,.646),(x,-.515,.646),.312,hub,wreck)
    rod('Wheel recess',(x,-.84,.646),(x,-.81,.646),.221,dark,wreck)

group("32 | Personnel at the roadside")
def pedestrian(name,motion,depth,ybase,scale,yaw,color,signaller=False):
    actor=Figure(name,crew[color],crewm)
    frames=list(range(1,241,3))+[240]
    refx=motion[0][1]
    p0=world(refx,ybase,depth)
    stride=.331
    for f in frames:
        x=at(motion,f)[0]
        travel=abs(x-refx)*depth/(F*scale)
        step=travel/stride
        t=step*pi
        moving=min(1,abs(at(motion,f+4)[0]-at(motion,f-4)[0])*.19)
        # Lateral route with alternating planted feet and swing arcs.
        root=world(x,ybase,depth)
        pose(actor.base,root,rz(yaw),(scale,)*3,f)
        hip=V((.024*sin(t)*moving,-.022,.923-.032*moving*cos(t)**2))
        twist=rz(4*cos(t)*moving)
        pose(actor.hips,hip,twist,f=f)
        shift=0
        if signaller:
            shift=at([(1,0),(25,-20),(40,0),(76,10),(122,0),(177,-5),
                      (191,12),(212,-26),(221,-42),(234,0)],f)[0]
        q=ry(sin(f*.09)*1.2)@rz(shift-6*moving*cos(t))@rx(2+6*moving)
        c=hip+q@V((0,0,.463))
        h=c+q@V((0,-.024,.18))
        actor.upper(c,q,h,q@rz(shift*.44+12*sin(f*.073))@rx(5*sin(f*.12)),f)
        for s in (-1,1):
            k=(step+(1 if s>0 else 0))%2
            swing=max(0,k-1)
            forward=(k-.5 if k<=1 else .5+swing-2*swing*swing*(3-2*swing))*stride
            a=V((s*.13,s*.052*(1-moving)+forward*moving,.076+.137*sin(swing*pi)*moving))
            hp=hip+twist@V((s*.09,0,-.01))
            actor.leg(s,hp,joint(hp,a,.435,.433,(s*.14,-1,.03)),a,rz(s*9)@rx(18*sin(swing*2*pi)*moving),f)
            start=c+q@V((s*.188,0,0))
            eb=start+unit((s*.105,-s*cos(t)*.32*moving+.055,-1))*.303
            hand=eb+unit((s*.012,-s*cos(t)*.46*moving-.29,-1))*.257
            if signaller and s==1:
                # The traffic signal is visible twice between the shoulders.
                u,v,w=at([(1,.249,-.394,-.22),(9,.236,-.29,-.36),(23,.235,-.16,-.502),
                    (29,.235,-.17,-.461),(35,.192,-.54,-.051),(44,.239,-.146,-.513),
                    (56,.261,-.094,-.52),(167,.263,-.085,-.535),
                    (178,.285,.065,-.48),(186,.33,.436,-.151),(190,.346,.484,-.092),
                    (194,.331,.443,-.136),(202,.34,.398,-.092),(210,.292,.004,-.482),
                    (215,.264,-.388,-.212),(220,.192,-.343,.126),(223,.16,-.359,.075),
                    (228,.256,-.263,-.455),(235,.25,-.065,-.514),(240,.246,.085,-.523)],f)
                hand=c+V((u,v,w))
                eb=joint(start,hand,.30,.26,(.9,.11,-1))
            actor.arm(s,start,eb,hand,hand-eb,f)
    return actor
pedestrian('Road marshal',[(1,506),(51,507),(140,502),(181,504),(215,502),(240,505)],25.66,411,.936,-43,2,True)
pedestrian('Crossing behind marshal',[(1,488),(43,488),(98,493),(145,492),(157,484),
            (165,473),(178,461),(186,458),(196,460),(206,464),(216,459),(227,446),(240,445)],27.61,402,.831,-90,3)
pedestrian('Left roadside',[(1,-54),(44,-21),(61,-5),(76,11),(86,25),(95,32),(109,34),
            (126,32),(139,33),(156,45),(172,69),(184,85),(208,122),(240,159)],28.8,360,.968,76,3)
pedestrian('At tree',[(1,529),(75,548),(133,562),(228,563)],36.44,376,.665,-36,1)
pedestrian('Behind post',[(1,662),(110,662),(134,661),(240,670)],32.22,394,.938,-51,2)

# END_BUILD
scene.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        area.spaces.active.region_3d.view_perspective = 'CAMERA'
        area.spaces.active.overlay.show_overlays = False
        area.spaces.active.shading.color_type = 'MATERIAL'
        area.spaces.active.shading.studio_light = 'paint.sl'
        area.spaces.active.shading.show_specular_highlight = False
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'scene.blend'),compress=True,copy=True)
bpy.ops.render.render(animation=True)
