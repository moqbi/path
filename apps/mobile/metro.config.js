// إعدادُ Expo الافتراضيّ كما هو، ومعه معرّفُ تصحيحٍ في كلّ حزمة (القاعدة ٥١٠):
// به يطابق Sentry خرائطَ المصدر بالحزمة التي سقطت — في البناء وفي تحديثات OTA.
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

module.exports = getSentryExpoConfig(__dirname);
