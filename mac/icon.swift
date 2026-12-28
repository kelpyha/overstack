// Draws the app icon from the logo on a dark plate: swift icon.swift <logo.svg> <out.iconset>
import AppKit

let args = CommandLine.arguments
let logo = NSImage(contentsOfFile: args[1])!
let out = URL(fileURLWithPath: args[2])
try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

func render(_ px: Int, _ name: String) throws {
    let ctx = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpaceCreateDeviceRGB(),
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let u = CGFloat(px) / 1024
    ctx.interpolationQuality = .high
    ctx.addPath(CGPath(roundedRect: CGRect(x: 100 * u, y: 100 * u, width: 824 * u, height: 824 * u),
                       cornerWidth: 185 * u, cornerHeight: 185 * u, transform: nil))
    ctx.setFillColor(CGColor(red: 0.05, green: 0.01, blue: 0.13, alpha: 1))
    ctx.fillPath()
    // the logo is vector art, so each size is drawn fresh
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    logo.draw(in: NSRect(x: 152 * u, y: 152 * u, width: 720 * u, height: 720 * u))
    NSGraphicsContext.restoreGraphicsState()
    let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
    try rep.representation(using: .png, properties: [:])!.write(to: out.appendingPathComponent(name))
}

for size in [16, 32, 128, 256, 512] {
    try render(size, "icon_\(size)x\(size).png")
    try render(size * 2, "icon_\(size)x\(size)@2x.png")
}
