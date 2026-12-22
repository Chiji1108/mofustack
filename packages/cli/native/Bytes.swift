extension MofuRules {
    static func bytes(min: Double? = nil, max: Double? = nil) -> MofuRule<Data> {
        exact({ (text: String) throws(MofuValidationError) -> Data in
            guard let data = Data(base64Encoded: text),
                  data.base64EncodedString().utf8.elementsEqual(text.utf8) else {
                throw mofuError("bytes.base64")
            }
            return data
        }, check: { mofuBounds(Double($0.count), min, max, "bytes.minLength", "bytes.maxLength") })
    }
}
