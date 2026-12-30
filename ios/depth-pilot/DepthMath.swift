import Foundation

struct Point {
    let x: Double, y: Double
    // Vision is bottom-left in the rotated (unmirrored) view.
    // The raw RGB and depth buffers use top-left coordinates.
    func raw(clockwise: Bool) -> Point {
        clockwise ? Point(x: 1-y, y: 1-x) : Point(x: y, y: x)
    }
}

struct Reading {
    let gap: Double, distance: Double
    static func estimate(_ a: Point, _ b: Point, z1: Double, z2: Double,
                         width: Double, height: Double, fx: Double, fy: Double) -> Reading? {
        guard fx > 0, fy > 0, width > 0, height > 0,
              [a.x,a.y,b.x,b.y].allSatisfy({ (0.03...0.97).contains($0) }),
              abs(z1-z2) <= 12 else { return nil }
        let z = (z1 + z2) / 2
        let x = (a.x-b.x)*width/fx
        let y = (a.y-b.y)*height/fy
        // First-order estimate at a common surface depth. No far-PD correction.
        let gap = hypot(x,y)*z
        guard (250...550).contains(z), (40...85).contains(gap) else { return nil }
        return Reading(gap: gap, distance: z)
    }
    static func median(_ values: [Double]) -> Double {
        let a = values.sorted()
        return (a[(a.count-1)/2] + a[a.count/2])/2
    }
    static func surface(_ values: [Double]) -> Double? {
        let samples = values.filter { $0.isFinite && (200...650).contains($0) }.sorted()
        guard samples.count >= 13, samples[3*samples.count/4]-samples[samples.count/4] <= 10 else { return nil }
        return median(samples)
    }
}

struct Burst {
    static let required = 12
    static func display(_ code: String) -> String {
        let fields = code.split(separator:"-")
        guard fields.count == 5, let gap = Int(fields[1]), let distance = Int(fields[2]) else { return "" }
        return "추정 \(gap/10).\(gap%10) mm  ·  거리 \(distance) mm"
    }
    private(set) var readings: [Reading] = []
    private var last = -Double.infinity
    mutating func append(_ r: Reading, at t: Double) -> String? {
        guard t.isFinite, t > last else { return nil }
        if t-last > 0.45 { readings.removeAll() }
        last = t
        readings.append(r)
        while readings.count > 1 {
            let p = readings.map { $0.gap }, d = readings.map { $0.distance }
            if p.max()! - p.min()! <= 2 && d.max()! - d.min()! <= 15 && readings.count <= Self.required { break }
            readings.removeFirst()
        }
        guard readings.count == Self.required else { return nil }
        let gaps = readings.map { $0.gap }
        let g = Int((Reading.median(gaps)*10).rounded())
        let d = Int(Reading.median(readings.map { $0.distance }).rounded())
        let s = Int(((gaps.max()! - gaps.min()!)*10).rounded())
        return String(format:"BV1-%03d-%03d-%03d-%02d",g,d,s,(31*g+17*d+7*s)%97)
    }
}

// Local face-model cross sections. Outputs describe the mesh, NOT physical
// skull width, bridge size, pupil measurements or a lens prescription.
struct FaceSection {
    let width: Double
    let relief: Double
    static func slice(_ points: [SIMD3<Float>], _ indices: [Int16], y: Double, center: Double) -> FaceSection? {
        guard y.isFinite, center.isFinite, indices.count % 3 == 0, !indices.isEmpty else { return nil }
        var lo = Double.infinity, hi = -Double.infinity
        var z = [Double](repeating: -.infinity, count: 3)
        for i in stride(from:0,to:indices.count,by:3) {
            let ids = [Int(indices[i]),Int(indices[i+1]),Int(indices[i+2])]
            guard ids.allSatisfy({ points.indices.contains($0) }) else { return nil }
            var cuts = [(Double, Double)]()
            for k in 0..<3 {
                let a = points[ids[k]], b = points[ids[(k+1)%3]]
                let ay = Double(a.y), by = Double(b.y)
                guard (ay <= y && y < by) || (by <= y && y < ay) else { continue }
                let t = (y-ay)/(by-ay)
                let x = Double(a.x)+(Double(b.x)-Double(a.x))*t
                let depth = Double(a.z)+(Double(b.z)-Double(a.z))*t
                guard x.isFinite, depth.isFinite else { return nil }
                cuts.append((x,depth))
                lo = min(lo,x)
                hi = max(hi,x)
            }
            guard cuts.count == 2 else { continue }
            let (x0,z0) = cuts[0], (x1,z1) = cuts[1]
            guard abs(x1-x0) > 1e-9 else { continue }
            for j in 0..<3 {
                let target = center + Double(j-1)*0.015
                let fraction = (target-x0)/(x1-x0)
                if (-1e-6...1.000001).contains(fraction) {
                    z[j] = max(z[j], z0 + fraction*(z1-z0))
                }
            }
        }
        guard z.allSatisfy({ $0.isFinite }) else { return nil }
        let width = (hi-lo)*1000
        let relief = (z[1] - (z[0]+z[2])/2)*1000
        guard (60...220).contains(width), (-20...60).contains(relief) else { return nil }
        return FaceSection(width:width,relief:relief)
    }
}

struct FaceProfile {
    let upper: FaceSection, lower: FaceSection
    static func sample(_ points:[SIMD3<Float>], _ indices:[Int16], x:Double, y:Double) -> FaceProfile? {
        guard let a = FaceSection.slice(points,indices,y:y-0.008,center:x),
              let b = FaceSection.slice(points,indices,y:y-0.014,center:x) else { return nil }
        return FaceProfile(upper:a,lower:b)
    }
    static func pack(_ samples:[FaceProfile]) -> String? {
        guard samples.count == 5 else { return nil }
        func tenths(_ get:(FaceProfile)->Double) -> Int {
            Int((Reading.median(samples.map(get))*10).rounded())
        }
        let a = tenths { $0.upper.width }, b = tenths { $0.lower.width }
        let c = tenths { $0.upper.relief } + 200, d = tenths { $0.lower.relief } + 200
        let check = (a*7+b*13+c*19+d*31)%97
        return String(format:"BF1-%04d-%04d-%03d-%03d-%02d",a,b,c,d,check)
    }
}

// Only the completed result of one mode can cross the handoff boundary.
struct DepthPacket: Encodable, Equatable {
    let kind:String
    let codes:[String]
    init?(shape:Bool,profile:String,readings:[String]){
        if shape {
            guard profile.hasPrefix("BF1-"), readings.isEmpty else {return nil}
            kind="shape"
            codes=[profile]
        } else {
            guard profile.isEmpty, readings.count==3, readings.allSatisfy({$0.hasPrefix("BV1-")}) else {return nil}
            kind="pd"
            codes=readings
        }
    }
}
