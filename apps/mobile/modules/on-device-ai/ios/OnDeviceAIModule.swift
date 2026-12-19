import ExpoModulesCore
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Reads the details of a document from text that was already read on this phone, using
/// Apple's on-device Foundation Model (Apple Intelligence, iOS 26+). The model runs on the
/// device only; this module never uses the network and has no cloud fallback.
public class OnDeviceAIModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OnDeviceAI")

    /// "available", "unsupported" (device or iOS too old), "off" (Apple Intelligence turned off)
    /// or "preparing" (the model is still downloading).
    AsyncFunction("status") { () -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        switch SystemLanguageModel.default.availability {
        case .available:
          return "available"
        case .unavailable(let reason):
          switch reason {
          case .appleIntelligenceNotEnabled: return "off"
          case .modelNotReady: return "preparing"
          default: return "unsupported"
          }
        @unknown default:
          return "unsupported"
        }
      }
      #endif
      return "unsupported"
    }

    /// Returns the details as a JSON string (see ExtractedDocument). Guided generation makes the
    /// model fill exactly these fields, so there is nothing to parse loosely.
    AsyncFunction("extract") { (instructions: String, text: String) async throws -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        guard case .available = SystemLanguageModel.default.availability else {
          throw Exception(name: "Unavailable", description: "Apple Intelligence is not available on this iPhone")
        }
        let session = LanguageModelSession(instructions: instructions)
        let response = try await session.respond(
          to: text,
          generating: ExtractedDocument.self,
          options: GenerationOptions(temperature: 0)
        )
        let doc = response.content
        let object: [String: Any] = [
          "kind": doc.kind,
          "category": doc.category,
          "docType": doc.docType,
          "title": doc.title,
          "issuer": doc.issuer,
          "documentNumber": doc.documentNumber,
          "expiryDate": doc.expiryDate,
          "tags": doc.tags,
          "details": doc.details.map { ["label": $0.label, "value": $0.value, "sensitive": $0.sensitive] },
        ]
        let data = try JSONSerialization.data(withJSONObject: object)
        return String(data: data, encoding: .utf8) ?? "{}"
      }
      #endif
      throw Exception(name: "Unavailable", description: "Needs iOS 26 with Apple Intelligence")
    }
  }
}

#if canImport(FoundationModels)
@available(iOS 26.0, *)
@Generable
struct ExtractedDocument {
  @Guide(description: "What the document is, in a few words, e.g. Singapore Employment Pass, Home insurance policy, Bank statement")
  var kind: String
  @Guide(description: "One of: banking, insurance, investments, property, bills, children, care, overseas, digital, documents. Use documents for IDs, passports, visas, work passes, licences, certificates, payslips and other personal papers.")
  var category: String
  @Guide(description: "For personal documents only, one of: identity, education, work, other. Empty string otherwise.")
  var docType: String
  @Guide(description: "Short name for the document, e.g. Australian passport, Car insurance with AAMI")
  var title: String
  @Guide(description: "Organisation that issued it or provides it. Empty string if not printed.")
  var issuer: String
  @Guide(description: "The main document, policy, card or account number exactly as printed. Empty string if none.")
  var documentNumber: String
  @Guide(description: "Expiry, valid-to or cover end date as YYYY-MM-DD. Empty string if not printed.")
  var expiryDate: String
  @Guide(description: "Up to 4 short words to search by", .maximumCount(4))
  var tags: [String]
  @Guide(description: "Other labelled details printed on it, such as name, employer, date of birth, premium, BSB", .maximumCount(8))
  var details: [ExtractedDetail]
}

@available(iOS 26.0, *)
@Generable
struct ExtractedDetail {
  @Guide(description: "The printed label, e.g. Employer")
  var label: String
  @Guide(description: "The value exactly as printed")
  var value: String
  @Guide(description: "True for account numbers, ID numbers, dates of birth and other details to hide until tapped")
  var sensitive: Bool
}
#endif
