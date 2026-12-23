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
