"""ミライフの天文時計・花灯り・舗装の象嵌。Blender 5.x で実行。
blender -b -t 6 -P garden_models.py -- <出力フォルダ>
Blender の Y がキャンパスの北。正面 (南面) は -Y。
"""
import math
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mtb
import plaza_models

OUT = Path(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else sys.argv[1]).resolve()
TAU = math.tau
JADE = (0.052, 0.36, 0.39, 1)
INK = (0.036, 0.14, 0.22, 1)
MINT = (0.37, 0.83, 0.77, 1)
objects = []


def add(obj, tint=None):
    if tint:
        mtb.ensure_color(obj, "tint", tint)
    objects.append(obj)
    return obj


def save(name, ao=True):
    # Bake corner AO before grouping by material. No live lights or shadow maps for details.
    plaza_models.OUT = str(OUT)
    plaza_models.finish(name, objects, ao=ao, samples=24, lo=0.43)
    objects.clear()
    mtb.reset()


def pipe(points, r, mat="Gold", closed=False, tint=None, sides=8):
    return add(mtb.sweep("rib", points, mtb.circle_profile(r, sides), mat,
                         closed_path=closed, up=(0, 1, 0)), tint)


def blade(points, width, depth, mat, tint=None, taper=0.0):
    profile = mtb.rounded_rect_profile(width, depth, min(width, depth)*0.24, n=2)
    return add(mtb.sweep("arch", mtb.catmull(points, 4), profile, mat, up=(0, 1, 0),
                         scale_fn=lambda t: 1 - taper*t), tint)


def gem(pos, r, mat="Emissive", scale=(1, 1, 1)):
    add(mtb.uv_sphere("opal", r, mat, seg=12, rings=8, center=pos, scale=scale))


def pediment(x, y, profile, mat, n=24, tint=None):
    add(mtb.lathe("foot", profile, mat, n, center=(x, y, 0), cap_top=True,
                  cap_bottom=True), tint)


def crown():
    """Two arch planes, linked by a deep dial, branching leaves and side braces."""
    z = 17.8
    for s in (-1, 1):
        x = s*6.65
        pediment(x, 0, [(1.58, 0), (1.58, .35), (1.46, .48), (1.25, .53),
                        (1.14, 1.2), (1.1, 1.4)], "Stone")
        pediment(x, 0, [(1.50, .42), (1.50, .52), (1.25, .57)], "Gold")
        pediment(x, 0, [(1.22, .59), (1.13, 1.3)], "Stone", tint=JADE)
        pediment(x, 0, [(1.2, 1.28), (1.2, 1.45)], "Gold")
        for side in (-1, 1):
            y = side*.55
            spine = [(x, y, 1.35), (s*6.45, y, 5.8), (s*5.7, y, 9.2),
                     (s*3.65, y, 12.25), (0, y, 13.95)]
            blade(spine, 1.12, .82, "Stone", taper=.34)
            blade([(a, b+side*.416*(1-.34*i/4), c) for i, (a,b,c) in enumerate(spine)],
                  .30, .065, "Stone", JADE, taper=.4)
            blade([(x, y, 1.4), (s*7.18, y, 7.6), (s*8.54, y, 12.7),
                   (s*8.4, y, 17.5), (s*5.0, y, 23.7), (0,y,27.3)],
                  .78, .75, "Stone", taper=.72)
            pipe(mtb.catmull([(x, y, 1.4), (s*6.5, y, 7.4), (s*7.88, y, 13.0),
                              (s*7.75, y, 17), (s*4.5,y,23.2), (0,y,26.5)], 6), .087)
            blade([(s*8.62, y, 13.5), (s*6.8,y,12.4), (s*4.55,y,12.3),
                   (s*2.55,y,13.8)], .38, .45, "Gold")
            blade([(s*7.2, y, 8.45), (s*6.5,y,10.45), (s*5.75,y,11.5),
                   (s*3.6,y,12.45)], .47, .4, "Stone", MINT, taper=.72)
        for h, xx in ((6.0,7.0),(14.0,8.6),(17.2,8.48)):
            pipe([(s*xx,-.66,h),(s*xx,.66,h)],.16)
        # Three raised leaf-shaped mullions on each flank.
        for k in range(3):
            start = 7.8 + 1.22*k
            tip = 21.3 - k*1.6
            blade([(s*start,0,11.8+k*.7), (s*(start+.9),0,15.1),
                   (s*(start+1.0),0,tip-1.7), (s*(start+1.8),0,tip)],
                  .63, .85, "Stone", (MINT,JADE,MINT)[k], taper=.92)
            blade([(s*6.7,0,9.3), (s*(start+.3),0,12.5+k), (s*(start+1.8),0,tip)],
                  .4, .64, "Gold", taper=.77)
        for yy in (-.58,.58):
            blade([(s*8.35,yy,z), (s*6.5,yy,z-.85), (s*4.6,yy,z)],
                  .44,.5,"Stone")
        gem((s*8.5,0,17.45), .66, "EmissiveCool", (.83,1.65,1.33))

    def circle(r, y, size, mat, tint=None):
        pts = [(r*math.sin(i*TAU/80), y, z+r*math.cos(i*TAU/80)) for i in range(80)]
        pipe(pts, size, mat, True, tint)

    def disc(profile, mat, tint=None):
        o = add(mtb.lathe("dial", profile, mat, segments=80, cap_top=True, cap_bottom=True),tint)
        o.rotation_euler.x = math.pi/2
        o.location.z = z
        mtb.apply_transform(o)

    disc([(4.62,-.97), (4.79,-.82), (4.79,.82), (4.62,.97)], "Stone", INK)
    circle(4.82, 0, .32, "Gold")
    circle(5.8, 0, .105, "Gold")
    circle(6.04, 0, .11, "Stone")
    for k in range(24):
        a = k*TAU/24
        def ray(r, y=0):
            return (r*math.sin(a), y, z+r*math.cos(a))
        pipe([ray(4.95),ray(6.94 if k%3==0 else 6.1)], .11 if k%3==0 else .056)
        if k%3==0:
            gem(ray(6.94), .24, "OrbGlow")
    for sy in (-1, 1):
        circle(4.53, sy*.94, .175, "Gold")
        circle(3.31, sy*.98, .055, "Gold")
        circle(3.14, sy*.98, .045, "Stone", MINT)
        circle(.63, sy*.98, .084, "Gold")
        for k in range(60):
            a = k*TAU/60
            big = k%5==0
            def tick(r):
                return (r*math.sin(a),sy*1.025,z+r*math.cos(a))
            pipe([tick(3.54 if big else 4.02),tick(4.23)],.105 if big else .04,
                 "Emissive" if big else "Gold",sides=6)
            if big:
                gem(tick(3.51),.145,"Emissive")
                pipe([tick(.68),tick(2.9)], .027, "Stone", tint=JADE, sides=5)
        gem((0,sy*1.36,z),.33,"Gold",(1,.7,1))
    pediment(0,0,[(.19,23),(.55,24.6),(.30,26.1),(.45,27.27),
                  (.22,27.8),(.04,30.6)], "Gold", 16)
    gem((0,0,27.94), .57, "OrbGlow")
    # Lift the dial clear of the southern gate from the player's starting sightline.
    for obj in objects:
        for v in obj.data.vertices:
            v.co.z += 9 * max(0, min(1, (v.co.z - 1.45) / 8))
    save("SolsticeTower")


def hands():
    # One hand pointing north (Unity +Y), scaled independently for hour and minute.
    blade([(0,0,-.69),(0,0,.45),(0,0,2.45),(0,0,3.33),(0,0,3.99)],
          .24,.09,"Emissive",taper=.64)
    for s in (-1,1):
        pipe([(0,0,2.77),(s*.19,0,3.22),(0,0,3.99)],.061)
    gem((0,0,-.72),.17,"Gold",(1,.30,1))
    save("SolsticeHands",ao=False)


def light():
    pediment(0,0,[(.27,0),(.27,.09),(.135,.2),(.094,.65),(.114,.71)],"Stone",10)
    pediment(0,0,[(.253,.108),(.194,.165)],"Gold",10)
    pediment(0,0,[(.135,.36),(.12,.6)],"Stone",10,JADE)
    pediment(0,0,[(.12,.68),(.22,.79),(.23,.85)],"Gold",10)
    add(mtb.uv_sphere("bud",.245,"Emissive",seg=10,rings=5,center=(0,0,1.07),scale=(1,1,1.35)))
    for i in range(5):
        a = TAU*i/5
        points = [(r*math.cos(a),r*math.sin(a),h) for r,h in
                  ((.11,.7),(.24,.92),(.29,1.13),(.31,1.22))]
        add(mtb.sweep("sepal",points,mtb.circle_profile(.064,5),"Stone",
                      scale_fn=lambda t:1-.91*t))
    save("PetalLantern")


def compass():
    """Two-tone compass rose, aligned with the four portals and diagonal paths."""
    for radius, width, mat, tint in [(6.46,.08,"Stone",JADE),(6.59,.04,"Gold",None),
                                      (7.32,.10,"Gold",None),(7.47,.07,"Stone",JADE),
                                      (9.83,.05,"Gold",None),(12.98,.06,"Gold",None),
                                      (16.97,.09,"Gold",None),(17.14,.12,"Stone",MINT)]:
        add(mtb.lathe("band",[(radius+width,0),(radius,0)],mat,segments=160),tint)
    for i in range(96):
        a = TAU*i/96
        def p(r, w=0):
            return (math.sin(a)*r+math.cos(a)*w, math.cos(a)*r-math.sin(a)*w, 0)
        def face(pts, mat, tint=None):
            add(mtb.obj_from_arrays("inlay",pts,[range(len(pts))],mat),tint)
        length = .25 if i%3 else .46
        face([p(6.7,-.05),p(6.7,.05),p(6.7+length,.035),p(6.7+length,-.035)],"Gold")
        if i%3:
            continue
        r = 9.68 if i%12==0 else 9.05 if i%6==0 else 8.24
        w = .49 if i%6==0 else .22
        face([p(7.63),p(7.91,w),p(r)],"Stone",JADE if i%6==0 else MINT)
        face([p(7.63),p(r),p(7.91,-w)],"Gold")
        if i%6==0:
            face([p(15.3),p(16.3,.39),p(16.82),p(16.3,-.39)],"Gold")
    save("GardenCompass",ao=False)


def jets():
    """UV.x = time along the ballistic arc; UV.y selects stream or impact foam."""
    verts, faces, uvs = [], [], []
    def quad(a,b,c,d,ua,ub,vc,vd):
        faces.append((a,b,c,d))
        uvs.extend((ua,ub,vc,vd))
    for k in range(16):
        a = k*TAU/16
        side = (math.cos(a),-math.sin(a))
        def point(r, w, h):
            return (r*math.sin(a)+w*side[0], r*math.cos(a)+w*side[1], h)
        # Outer jets arc inwards. Alternating short sheets fall out of the top dish.
        high = k%2 == 0
        r0,r1,h0,lift = (5.16,2.82,.41,2.36) if high else (1.94,3.66,1.965,.41)
        count, sides = 20, 7
        for i in range(count+1):
            t = i/count
            radius = (.068 if high else .104)*(1-.28*t)
            r,h = r0+(r1-r0)*t, h0+(.405-h0)*t+4*lift*t*(1-t)
            pitch = math.atan2(.405-h0+4*lift*(1-2*t), r1-r0)
            idx = len(verts)
            for j in range(sides):
                u = TAU*j/sides
                b = math.sin(u)*radius
                verts.append(point(r-b*math.sin(pitch), math.cos(u)*radius, h+b*math.cos(pitch)))
            if i:
                for j in range(sides):
                    b,c = idx+j,idx+(j+1)%sides
                    t0 = t-1/count
                    quad(b-sides,c-sides,c,b,(t0,0),(t0,0),(t,0),(t,0))
        # A single disc per landing. Animated rings are evaluated in the shader.
        i = len(verts)
        for j in range(17):
            u = j*TAU/16
            for f in (0.025,.59):
                verts.append(point(r1+f*math.sin(u), f*math.cos(u), .459))
            if j:
                v = i+j*2
                quad(v-2,v-1,v+1,v,(0,1),(1,1),(1,1),(0,1))
    add(mtb.obj_from_arrays("jets",verts,faces,"Water",uvs=uvs))
    save("FountainJets",ao=False)


def lilies():
    # Cut notches, raised rims and two rows of curved petals on each rosette.
    for x,y,r,ang in [(0,0,.43,0),(.55,.23,.26,1.8),(-.17,.6,.31,3.4),(-.47,-.27,.205,2.2)]:
        verts = [(x,y,0)]
        for i in range(19):
            a = ang + i*5.78/18
            verts.append((x+r*math.cos(a),y+r*math.sin(a),.032+.014*math.cos(a*5)))
        add(mtb.obj_from_arrays("pad",verts,[(0,j+1,j+2) for j in range(18)],"Stone"),
            (.075,.50+.11*math.sin(ang),.24,1))
    for j in range(16):
        a = j*TAU/8+j//8*.37
        verts = []
        for r,w,h in [(.016,.016,.052),(.092,.065,.085),(.16,.044,.15),(.191,.004,.194)]:
            r *= 1-j//8*.42
            for sign in (-1,0,1):
                verts.append((r*math.cos(a)-sign*w*math.sin(a), r*math.sin(a)+sign*w*math.cos(a),
                              h*(1+j//8*.31)+abs(sign)*.018))
        faces = [(i,i+3,i+4,i+1) for i in (0,1,3,4,6,7)]
        add(mtb.obj_from_arrays("petal",verts,faces+[f[::-1] for f in faces],"Stone",smooth=False),
            (1,.42,.64,1) if j<8 else (1,.83,.89,1))
    gem((0,0,.142),.061,"Gold")
    save("Lotus",ao=False)


if __name__ == "__main__":
    mtb.reset()
    crown()
    hands()
    light()
    compass()
    jets()
    lilies()
