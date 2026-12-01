const { withGradleProperties } = require("expo/config-plugins");

/**
 * ذاكرةُ Gradle على عامل EAS (القاعدة ٤٤١).
 *
 * أوّلُ بناءٍ لأندرويد مات فيه خادمُ Gradle بلا خطأٍ يُقرأ («daemon disappeared»)
 * وسط تجميع الوحدات: Gradle وخادمُ Kotlin وعمّالٌ متوازون معاً تجاوزوا ذاكرة
 * العامل فقتلهم النظام. فيُحدّ Gradle بأربعة، ويُجمَّع Kotlin داخله لا في خادمٍ
 * ثانٍ، ويُقلَّل التوازي — أبطأُ قليلاً ولا يُقتل.
 *
 * وبناءُ ٠٫١٫٦ لهواوي أُلغي عند ٤٥ دقيقة وهو في R8: Metaspace نفد (١ غيغا)،
 * وترجمةُ C++ (VisionCamera وReanimated وSkia) لأربع معماريّات أخذت أكثرَ الوقت —
 * x86 وx86_64 للمحاكيات وحدها. فالمعماريّةُ arm64-v8a في غير التطوير (القاعدة ٤٤١).
 */
const PROPS = {
  "org.gradle.jvmargs": "-Xmx5g -XX:MaxMetaspaceSize=2g -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8",
  "org.gradle.workers.max": "2",
  "org.gradle.parallel": "false",
  "kotlin.compiler.execution.strategy": "in-process",
};

module.exports = function withGradleMemory(config) {
  const props = { ...PROPS };
  if (process.env.EAS_BUILD_PROFILE && process.env.EAS_BUILD_PROFILE !== "development") {
    props.reactNativeArchitectures = "arm64-v8a";
  }
  return withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(props)) {
      const at = cfg.modResults.findIndex((p) => p.type === "property" && p.key === key);
      const item = { type: "property", key, value };
      if (at >= 0) cfg.modResults[at] = item;
      else cfg.modResults.push(item);
    }
    return cfg;
  });
};
