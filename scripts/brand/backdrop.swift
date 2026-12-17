// Makes the app's backdrops from real photographs of forests.
// Each picture is developed twice: by day (light theme) and at dusk (dark theme),
// and framed twice: tall and narrow for a phone, and 3:4 for a tablet (shown whole
// when the tablet is upright, as a band of it when the tablet is on its side),
// plus a small thumbnail for the picker in Settings.
//
//   swiftc -O scripts/brand/backdrop.swift -o /tmp/backdrop
//   /tmp/backdrop path/to/photos assets/images/backdrops
//
// The photographs are not kept in the repository. Each one is listed in `PHOTOS` below
// with its page on Unsplash (all are under the Unsplash License). Download a picture at a
// width of 2000 px or more and save it in the photos folder as `<id>.jpg`. A picture that
// is missing from the folder is skipped, so one backdrop can be remade on its own.
//
// To add a backdrop: add a line to `PHOTOS`, run this, then add the same id to
// `src/features/backdrop/photos.ts` and its name to `src/i18n/fa.ts`.
// photos.ts also says, for each tablet picture, which band of it a landscape
// window shows (`focus`) and how strong the shade at its top is (`shade`): the
// tablet pictures carry no edge shade of their own, the app lays it to the window.
//
// Needs only the macOS system frameworks.

import CoreGraphics
import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers

// MARK: - The set

/// Which part of a photograph is kept, as fractions of its size (y from the top).
/// The frame is as tall as `height` allows and centred on `centerX`.
struct Frame {
  var centerX: CGFloat = 0.5
  var top: CGFloat = 0
  var height: CGFloat = 1
  /// Flips the picture, to move a bright patch away from the side where titles sit (the right, in Persian).
  var mirrored = false
}

struct Photo {
  let id: String
  /// The picture's page: unsplash.com/photos/<page>.
  let page: String
  var frame = Frame()
  /// The frame of the 3:4 tablet picture.
  var tablet = Frame()
  /// Stops added to the day and dusk exposure: below zero for a picture that is bright or misty.
  var day: CGFloat = 0
  var dusk: CGFloat = 0
  /// How much stronger than usual the shade at the top edge is (bright sky behind the titles).
  var top: CGFloat = 1
}

let PHOTOS: [Photo] = [
  // "Green trees on forest during daytime" by Adrian Infernus.
  Photo(id: "mossy-tree", page: "yEgTFsVpxcg", frame: Frame(height: 0.965, mirrored: true), tablet: Frame(top: 0.04, mirrored: true)),
  Photo(id: "sunbeams", page: "EK8N7-1bQQU", tablet: Frame(top: 0.067), dusk: -0.3, top: 1.25),
  Photo(id: "sunlit", page: "OTEXx8q84xA", tablet: Frame(top: 0.083), day: -0.1, dusk: -0.3, top: 1.35),
  Photo(id: "fern", page: "51_z-rWt45I", tablet: Frame(top: 0.055)),
  Photo(id: "mossy-grove", page: "t8kw0Mq4nk8", tablet: Frame(top: 0.055)),
  Photo(id: "misty", page: "4CwXcW2S5bM", tablet: Frame(top: 0.083), day: -0.15, dusk: -0.2, top: 1.3),
  // Framed above the boardwalk at the foot of the tree.
  Photo(id: "boughs", page: "9LYmFnSgFLA", frame: Frame(centerX: 0.45, height: 0.8), tablet: Frame(centerX: 0.45, height: 0.8)),
  Photo(id: "beech", page: "FZKufPD3Gco", tablet: Frame(top: 0.124)),
  Photo(id: "dappled", page: "xjKIdwop6bA", tablet: Frame(top: 0.111), day: 0.4, dusk: 0.4),
]

// MARK: - Framing

/// The screen the pictures are framed for, in points (a tall phone), and the width written out.
let SCREEN = CGSize(width: 430, height: 932)
let OUT_WIDTH: CGFloat = 1080
let OUT = CGSize(width: OUT_WIDTH, height: (OUT_WIDTH * SCREEN.height / SCREEN.width).rounded())
/// The tablet picture, as large as a source 2000 px wide allows.
let TABLET = CGSize(width: 2000, height: 2667)
let THUMB = CGSize(width: 240, height: 320)

// MARK: - Light

struct RGB {
  let r, g, b: CGFloat
  init(_ hex: UInt32) {
    r = CGFloat((hex >> 16) & 0xff) / 255
    g = CGFloat((hex >> 8) & 0xff) / 255
    b = CGFloat(hex & 0xff) / 255
  }
  func cg(_ alpha: CGFloat = 1) -> CGColor { CGColor(srgbRed: r, green: g, blue: b, alpha: alpha) }
}

/// How a photograph is developed for one theme.
struct Light {
  let name: String
  /// Exposure in stops, then gamma (above 1 deepens the mid-tones).
  let exposure: CGFloat
  let gamma: CGFloat
  /// How far bright sky is pulled down (1 leaves it alone) and shadows are opened (0 leaves them alone).
  let highlights: CGFloat
  let shadows: CGFloat
  let vibrance: CGFloat
  let saturation: CGFloat
  let contrast: CGFloat
  /// Multipliers for red, green and blue: the colour of the light.
  let tint: (CGFloat, CGFloat, CGFloat)
  /// The colour laid over the edges, and how strongly at the top, the bottom and everywhere.
  let shade: RGB
  let top: CGFloat
  let bottom: CGFloat
  let veil: CGFloat
  /// JPEG quality of the phone picture and of the (much larger) tablet picture.
  let quality: CGFloat
  let tablet: CGFloat
}

let day = Light(
  name: "light",
  exposure: -0.3, gamma: 1.0,
  highlights: 0.72, shadows: 0,
  vibrance: 0.14, saturation: 1.04, contrast: 1.0,
  tint: (0.92, 1.0, 0.9),
  shade: RGB(0x04260F), top: 0.5, bottom: 0.38, veil: 0,
  quality: 0.66, tablet: 0.6
)

let dusk = Light(
  name: "dark",
  exposure: -1.35, gamma: 1.16,
  highlights: 0.5, shadows: 0.2,
  vibrance: 0.14, saturation: 0.96, contrast: 1.04,
  tint: (0.6, 1.0, 0.84),
  shade: RGB(0x010C06), top: 0.6, bottom: 0.45, veil: 0.03,
  quality: 0.7, tablet: 0.64
)

// MARK: - Developing

func filtered(_ image: CIImage, _ name: String, _ values: [String: Any]) -> CIImage {
  guard let filter = CIFilter(name: name) else { fatalError("missing filter \(name)") }
  filter.setValue(image, forKey: kCIInputImageKey)
  for (key, value) in values { filter.setValue(value, forKey: key) }
  guard let out = filter.outputImage else { fatalError("no output from \(name)") }
  return out
}

/// The part of the photograph inside `frame`, in the proportions of `shape`, developed for one theme.
func develop(_ source: CIImage, _ photo: Photo, _ light: Light, frame: Frame, shape: CGSize) -> CIImage {
  let size = source.extent.size
  // Frame: Core Image measures y from the bottom.
  var height = size.height * frame.height
  var width = height * shape.width / shape.height
  if width > size.width {
    width = size.width
    height = width * shape.height / shape.width
  }
  let x = min(max(0, size.width * frame.centerX - width / 2), size.width - width)
  let y = max(0, size.height * (1 - frame.top) - height)
  var image = source.cropped(to: CGRect(x: x, y: y, width: width, height: height))
    .transformed(by: CGAffineTransform(translationX: -x, y: -y))
  if frame.mirrored {
    image = image.transformed(by: CGAffineTransform(a: -1, b: 0, c: 0, d: 1, tx: width, ty: 0))
  }
  let exposure = light.exposure + (light.name == "light" ? photo.day : photo.dusk)
  image = filtered(image, "CIHighlightShadowAdjust", ["inputHighlightAmount": light.highlights, "inputShadowAmount": light.shadows])
  image = filtered(image, "CIExposureAdjust", [kCIInputEVKey: exposure])
  image = filtered(image, "CIGammaAdjust", ["inputPower": light.gamma])
  image = filtered(image, "CIVibrance", ["inputAmount": light.vibrance])
  image = filtered(image, "CIColorControls", [kCIInputSaturationKey: light.saturation, kCIInputContrastKey: light.contrast])
  image = filtered(image, "CIColorMatrix", [
    "inputRVector": CIVector(x: light.tint.0, y: 0, z: 0, w: 0),
    "inputGVector": CIVector(x: 0, y: light.tint.1, z: 0, w: 0),
    "inputBVector": CIVector(x: 0, y: 0, z: light.tint.2, w: 0),
  ])
  return image.cropped(to: CGRect(x: 0, y: 0, width: width, height: height))
}

let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

func canvas(_ size: CGSize) -> CGContext {
  let ctx = CGContext(
    data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
    space: sRGB, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
  )!
  ctx.interpolationQuality = .high
  return ctx
}

/// Scales the developed picture to the output size. The phone picture also gets the shade over its edges:
/// deeper at the top, where the status bar and titles sit, and at the bottom, under the tab bar.
/// (The tablet picture is shown at more than one shape, so the app shades its edges itself.)
func finish(_ image: CGImage, _ photo: Photo, _ light: Light, size OUT: CGSize, edges: Bool) -> CGImage {
  let ctx = canvas(OUT)
  ctx.draw(image, in: CGRect(origin: .zero, size: OUT))
  // From here on y runs down from the top.
  ctx.translateBy(x: 0, y: OUT.height)
  ctx.scaleBy(x: 1, y: -1)
  ctx.setFillColor(light.shade.cg(light.veil))
  ctx.fill(CGRect(origin: .zero, size: OUT))
  guard edges else { return ctx.makeImage()! }
  func band(from: CGFloat, to: CGFloat, _ stops: [(CGFloat, CGFloat)]) {
    let colors = stops.map { light.shade.cg(min(0.92, $0.1)) } as CFArray
    let gradient = CGGradient(colorsSpace: sRGB, colors: colors, locations: stops.map { $0.0 })!
    ctx.drawLinearGradient(gradient, start: CGPoint(x: 0, y: OUT.height * from), end: CGPoint(x: 0, y: OUT.height * to), options: [])
  }
  let top = light.top * photo.top
  band(from: 0, to: 0.36, [(0, top), (0.3, top * 0.62), (0.68, top * 0.2), (1, 0)])
  band(from: 1, to: 0.7, [(0, light.bottom), (0.4, light.bottom * 0.45), (1, 0)])
  return ctx.makeImage()!
}

/// The middle of the finished day picture, small, for the picker in Settings.
func thumbnail(_ image: CGImage) -> CGImage {
  let ctx = canvas(THUMB)
  let scale = THUMB.width / CGFloat(image.width)
  let height = CGFloat(image.height) * scale
  // A little above the middle: the crown of a tree says more than its foot.
  ctx.draw(image, in: CGRect(x: 0, y: (THUMB.height - height) * 0.62, width: THUMB.width, height: height))
  return ctx.makeImage()!
}

func save(_ image: CGImage, to path: String, quality: CGFloat) {
  let url = URL(fileURLWithPath: path) as CFURL
  guard let dest = CGImageDestinationCreateWithURL(url, UTType.jpeg.identifier as CFString, 1, nil) else {
    fatalError("cannot write \(path)")
  }
  CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
  guard CGImageDestinationFinalize(dest) else { fatalError("cannot write \(path)") }
}

// MARK: - Main

let args = CommandLine.arguments
guard args.count >= 2 else {
  print("usage: backdrop <photos folder> [output folder]")
  exit(1)
}
let folder = args.count > 2 ? args[2] : "assets/images/backdrops"
try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
let renderer = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.linearSRGB)!])

for photo in PHOTOS {
  guard let source = CIImage(contentsOf: URL(fileURLWithPath: "\(args[1])/\(photo.id).jpg")) else {
    print("skipped \(photo.id): no \(photo.id).jpg in \(args[1])")
    continue
  }
  for light in [day, dusk] {
    func render(_ frame: Frame, _ shape: CGSize) -> CGImage {
      let developed = develop(source, photo, light, frame: frame, shape: shape)
      guard let rendered = renderer.createCGImage(developed, from: developed.extent, format: .RGBA8, colorSpace: sRGB) else {
        fatalError("could not render \(photo.id) for the \(light.name) theme")
      }
      return rendered
    }
    let finished = finish(render(photo.frame, SCREEN), photo, light, size: OUT, edges: true)
    save(finished, to: "\(folder)/\(photo.id)-\(light.name).jpg", quality: light.quality)
    if light.name == "light" { save(thumbnail(finished), to: "\(folder)/\(photo.id)-thumb.jpg", quality: 0.72) }
    let tablet = finish(render(photo.tablet, TABLET), photo, light, size: TABLET, edges: false)
    save(tablet, to: "\(folder)/\(photo.id)-tablet-\(light.name).jpg", quality: light.tablet)
  }
  print("made \(photo.id)")
}
