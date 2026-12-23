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
