import Foundation
let a = Point(x:0.42, y:0.50), b = Point(x:0.58, y:0.50)
for cw in [true,false] {
    let u = a.raw(clockwise:cw), v = b.raw(clockwise:cw)
    precondition(abs(u.y - (cw ? 0.58 : 0.42)) < 1e-8 && u.x == 0.5)
    let r = Reading.estimate(u,v,z1:399,z2:401,width:1440,height:1080,fx:1080,fy:1080)!
    precondition(abs(r.gap-64)<1e-6)
    precondition(Reading.estimate(u,v,z1:390,z2:410,width:1440,height:1080,fx:1080,fy:1080) == nil)
}
precondition(Reading.surface([Double](repeating:400,count:12)+[.nan,.infinity,0]) == nil)
precondition(Reading.surface([Double](repeating:400,count:24)+[290]) == 400)
var series = Burst()
let r = Reading(gap:64,distance:400)
for i in 0..<11 { precondition(series.append(r,at:Double(i)*0.1) == nil) }
precondition(series.append(r,at:1) == nil)
precondition(series.append(r,at:1.1) == "BV1-640-400-000-62")
precondition(series.append(Reading(gap:70,distance:400),at:1.2) == nil && series.readings.count == 1)
_ = series.append(r,at:2.5)
precondition(series.readings.count == 1)
precondition(Burst.display("BV1-640-400-000-62") == "추정 64.0 mm  ·  거리 400 mm")
precondition(Burst.display("bad") == "")
print("DepthMath OK")

// Synthetic ridge of height 10 mm with 140 mm horizontal span.
var vertices = [SIMD3<Float>]()
var triangles = [Int16]()
for x: Float in [-0.07,-0.015,0,0.015,0.07] {
    let z: Float = x == 0 ? 0.01 : 0
    vertices.append(SIMD3(x,-0.03,z))
    vertices.append(SIMD3(x,0.03,z))
}
for i: Int16 in [0,2,4,6] {
    triangles += [i,i+1,i+2,i+2,i+1,i+3]
}
let section = FaceProfile.sample(vertices,triangles,x:0,y:0)!
precondition(abs(section.upper.width-140)<0.001 && abs(section.lower.relief-10)<0.001)
precondition(FaceProfile.sample(vertices,triangles,x:0.06,y:0) == nil)
precondition(FaceProfile.sample(vertices,triangles,x:0,y:0.1) == nil)
precondition(FaceProfile.sample(vertices,[0,-1,2],x:0,y:0) == nil)
precondition(FaceProfile.pack([section]) == nil)
precondition(FaceProfile.pack(Array(repeating:section,count:5)) == "BF1-1400-1400-300-300-29")
print("FaceProfile OK")
let bf = "BF1-1400-1400-300-300-29"
let pd = "BV1-640-400-000-62"
precondition(DepthPacket(shape:true,profile:bf,readings:[])?.codes == [bf])
precondition(DepthPacket(shape:false,profile:"",readings:[pd,pd]) == nil)
precondition(DepthPacket(shape:false,profile:bf,readings:[pd,pd,pd]) == nil)
precondition(DepthPacket(shape:false,profile:"",readings:[pd,pd,pd])?.kind == "pd")
let encoded = try JSONEncoder().encode(DepthPacket(shape:true,profile:bf,readings:[])!)
let object = try JSONSerialization.jsonObject(with:encoded) as! [String:Any]
precondition(Set(object.keys) == Set(["kind","codes"]))
print("DepthPacket OK")
