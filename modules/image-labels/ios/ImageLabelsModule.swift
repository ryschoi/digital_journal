import ExpoModulesCore
import Vision

/// What's in a photo, worked out on the device by Apple's Vision framework (the same labels Photos searches by).
/// Nothing is sent anywhere: the photo goes in as a JPEG and only the labels come back.
public class ImageLabelsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ImageLabels")

    /// `jpeg` is base64. Resolves to `{ labels, faces }`: each label Vision is fairly sure of, with its confidence
    /// (0 to 1), and how many faces are in it.
    AsyncFunction("label") { (jpeg: String) -> [String: Any] in
      guard let data = Data(base64Encoded: jpeg, options: .ignoreUnknownCharacters) else {
        throw UnreadablePhotoException()
      }
      let classify = VNClassifyImageRequest()
      let faces = VNDetectFaceRectanglesRequest()
      try VNImageRequestHandler(data: data, options: [:]).perform([classify, faces])

      var labels: [String: Double] = [:]
      for observation in classify.results ?? [] {
        // Apple's own filter for its classifier: only labels that are right at least 90% of the time when given. A bare
        // confidence cut-off lets through rare labels that are often wrong.
        guard observation.hasMinimumRecall(0.01, forPrecision: 0.9) else { continue }
        labels[observation.identifier] = Double(observation.confidence)
      }
      return ["labels": labels, "faces": faces.results?.count ?? 0]
    }
  }
}

internal final class UnreadablePhotoException: Exception {
  override var reason: String {
    "The photo couldn't be read"
  }
}
