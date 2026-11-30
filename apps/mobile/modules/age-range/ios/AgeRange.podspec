Pod::Spec.new do |s|
  s.name           = 'AgeRange'
  s.version        = '1.0.0'
  s.summary        = 'Apple Declared Age Range for ATHAR Moments'
  s.description    = 'Asks the system for the age range the person shares with the app (iOS 26+).'
  s.author         = 'ATHAR'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'
  # يُربط ضعيفاً: يُبنى ويُقلع على ما قبل iOS 26 بلا الإطار.
  s.weak_frameworks = 'DeclaredAgeRange'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
