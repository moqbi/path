import ExpoModulesCore
import UIKit
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

/**
 * نطاقُ العمر من آبل (Declared Age Range — القاعدة ٥١١): النظامُ يعرض نافذتَه، وصاحبُ الحساب
 * يشارك نطاقَه أو يرفض. لا تاريخَ يصل — حدّان: `low` (فارغٌ = دون أدنى بوّابة) و`high`
 * (فارغٌ = بلغ أعلاها).
 *
 * البوّاباتُ ١٣ و١٦ و١٨: أدنى عمرٍ للتطبيق، ثمّ ما بينهما، ثمّ «اكتشف العالم» — وكلُّ نطاقٍ
 * سنتان فأكثر كما تشترط آبل. والنظامُ قد يُبدّلها بحسب أنظمة البلد.
 *
 * **ولا يُسقط شيئاً**: SDK بلا الإطار، أو iOS قبل ٢٦، أو جهازٌ لا تُتاح عليه، يردّ
 * `unavailable` فيبقى تاريخُ الميلاد وحده كما كان.
 */
public class AgeRangeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AgeRange")

    AsyncFunction("request") { () async -> [String: Any] in
      await AgeRangeModule.request()
    }
  }

  static let unavailable: [String: Any] = ["status": "unavailable"]

  static func request() async -> [String: Any] {
    #if canImport(DeclaredAgeRange)
    if #available(iOS 26.0, *) {
      guard let presenter = await MainActor.run(body: { top() }) else { return unavailable }
      do {
        let response = try await AgeRangeService.shared.requestAgeRange(ageGates: 13, 16, 18, in: presenter)
        switch response {
        case .declinedSharing:
          return ["status": "declined"]
        case .sharing(let range):
          var out: [String: Any] = ["status": "sharing", "declaration": declaration(range.ageRangeDeclaration)]
          if let low = range.lowerBound { out["low"] = low }
          if let high = range.upperBound { out["high"] = high }
          return out
        @unknown default:
          return unavailable
        }
      } catch {
        return ["status": "error", "message": String(describing: error)]
      }
    }
    #endif
    return unavailable
  }

  #if canImport(DeclaredAgeRange)
  @available(iOS 26.0, *)
  static func declaration(_ value: AgeRangeService.AgeRangeDeclaration?) -> String {
    guard let value else { return "unknown" }
    switch value {
    case .selfDeclared: return "self"
    case .guardianDeclared: return "guardian"
    default:
      // `.confirmed` من iOS 26.5 — لا يُسمّى هنا فيمرّ البناءُ بأيّ SDK.
      return String(describing: value).lowercased().contains("confirm") ? "confirmed" : "other"
    }
  }
  #endif

  /** أعلى ما يُعرض الآن — النافذةُ تُقدَّم منه. */
  @MainActor
  static func top() -> UIViewController? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
    guard var top = (windows.first(where: { $0.isKeyWindow }) ?? windows.first)?.rootViewController else { return nil }
    while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
    return top
  }
}
