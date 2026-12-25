// swift-tools-version: 6.1
import PackageDescription

let package = Package(
    name: "mofustack",
    platforms: [.macOS(.v10_15), .iOS(.v13), .tvOS(.v13), .watchOS(.v6), .visionOS(.v1)],
    products: [.library(name: "MofuSchema", targets: ["MofuSchema"])],
    targets: [.target(name: "MofuSchema", path: "native/swift/Sources/MofuSchema")]
)
