import Foundation
import MofuSchema

let input = Data(#"{"name":"Mofu 🐾","bio":null}"#.utf8)
let profile = try MofuJSON.decode(Profile.self, from: input)
let output = try JSONEncoder().encode(profile)
print(String(decoding: output, as: UTF8.self))
