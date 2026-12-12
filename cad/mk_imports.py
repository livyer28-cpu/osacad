import ezdxf
d=ezdxf.new("R2000"); m=d.modelspace()
m.add_line((0,0),(3,4),dxfattribs={"layer":"A"}); m.add_ellipse((0,0),(2,0),0.5)
m.add_lwpolyline([(0,0,0,0,0.5),(2,0),(2,2)],format="xyseb"); 
m.add_line((1,1),(5,5),dxfattribs={"color":1})
d.blocks.new("B1").add_circle((0,0),1); m.add_blockref("B1",(10,10))
m.add_mtext("hello").set_location((1,1))
d.saveas("/tmp/imp_lossy.dxf")
d=ezdxf.new("R2000"); m=d.modelspace(); m.add_line((0,0),(3,4)); m.add_ellipse((0,0),(2,0),0.5); m.add_spline([(0,0),(1,2),(3,1)]); m.add_point((1,1)); m.add_line((0,0),(1,1))
d.saveas("/tmp/imp_ok.dxf")
