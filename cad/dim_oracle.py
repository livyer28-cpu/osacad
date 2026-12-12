# Independent oracle: ezdxf reads the DXF our writer produced and compares it with the decoder's values (exp.json written by test_dimension_ezdxf.js).
import ezdxf,sys,math,json
bad=0
def chk(c,m):
    global bad
    print(("PASS " if c else "FAIL ")+m)
    if not c: bad+=1
for f in sys.argv[1:]:
    exp=json.load(open(f.rsplit('.dwg',1)[0]+'.dwg.exp.json'))
    doc=ezdxf.readfile(f); aud=doc.audit(); n=f.split('/')[-1]
    chk(len(aud.errors)==0,n+" ezdxf audit 0 errors")
    dims={d.dxf.geometry:d for d in doc.modelspace().query("DIMENSION")}
    carried=[x for x in exp["dims"] if x["name"] in dims]
    chk(len(dims)>0 and len(dims)<=len(exp["dims"]),n+" dimension count %d (decoder linear/aligned %d)"%(len(dims),len(exp["dims"])))
    for x in carried:
        d=dims[x["name"]]; b=doc.blocks.get(x["name"]); k={}
        for q in b: k[q.dxftype()]=k.get(q.dxftype(),0)+1
        chk(k==x["blk"],n+" %s block entities %s == decoder %s"%(x["name"],k,x["blk"]))
        if x.get("ang"):
            chk(d.dxf.dimstyle=="ISO-25" and (d.dxf.dimtype&7)==2,n+" %s angular style and type"%x["name"])
            chk(abs(d.dxf.actual_measurement-x["meas"])<1e-9,n+" %s angular measurement"%x["name"])
            continue
        if x.get("ord"):
            chk(d.dxf.dimstyle=="ISO-25" and (d.dxf.dimtype&7)==6,n+" %s ordinate style and type"%x["name"])
            q=d.dxf.defpoint2; xd=bool(d.dxf.dimtype&64)
            chk(abs(q.x-x["p13"][0])<1e-5 and abs(d.dxf.defpoint3.y-x["p14"][1])<1e-5,n+" %s ordinate points"%x["name"])
            chk(abs(d.dxf.actual_measurement-(q.x if xd else q.y))<1e-6 and abs(d.dxf.actual_measurement-x["meas"])<1e-6,n+" %s ordinate datum flag (%s) agrees with the measurement and the feature point"%(x["name"],"X" if xd else "Y"))
            continue
        chk(d.dxf.dimstyle=="ISO-25" and d.dxf.dimtype==x["type"],n+" %s style and type"%x["name"])
        p13=d.dxf.defpoint2; p14=d.dxf.defpoint3
        chk(abs(p13.x-x["p13"][0])<1e-5 and abs(p14.y-x["p14"][1])<1e-5,n+" %s definition points"%x["name"])
        chk(abs(math.dist((p13.x,p13.y),(p14.x,p14.y))-x["meas"])<1e-3 or x["type"]&7==0,n+" %s aligned measurement equals point distance"%x["name"])
        chk(abs(d.dxf.actual_measurement-x["meas"])<1e-6,n+" %s measurement value"%x["name"])
    zs=set()
    for x in carried:
        for q in doc.blocks.get(x["name"]):
            if q.dxftype()=="SOLID":
                for v in q.dxf.vtx0,q.dxf.vtx1,q.dxf.vtx2,q.dxf.vtx3: zs.add(round(v.z,9))
    chk(len(zs)>0 and zs<=set(round(v,9) for v in exp["solidZ"]),n+" SOLID vertex Z values %s are within the decoder's elevations %s"%(sorted(zs),sorted(exp["solidZ"])))
    ds=doc.dimstyles.get("ISO-25"); chk(ds is not None,n+" DIMSTYLE ISO-25 present")
    for k,v in exp["style"].items():
        got=ds.dxf.get(k.lower()); chk(got is not None and abs(float(got)-float(v))<1e-9,n+" %s %s == %s"%(k,got,v))
print("ORACLE","FAIL" if bad else "OK"); sys.exit(1 if bad else 0)
