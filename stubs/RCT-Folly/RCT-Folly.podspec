Pod::Spec.new do |s|
  s.name             = 'RCT-Folly'
  s.version          = '2024.01.01.00'
  s.summary          = 'Stub — Folly is bundled in ReactNativeDependencies since RN 0.76'
  s.description      = 'Empty stub so react-native-iap can resolve its RCT-Folly dependency on React Native 0.76+.'
  s.license          = { :type => 'Apache 2.0' }
  s.homepage         = 'https://github.com/facebook/folly'
  s.author           = 'Meta Platforms, Inc.'
  s.source           = { :git => 'https://github.com/facebook/folly.git', :tag => s.version.to_s }
  s.ios.deployment_target = '13.4'
  s.source_files     = 'folly/**/*.h'
  s.header_dir       = 'folly'
  s.pod_target_xcconfig = {
    'CLANG_WARN_DOCUMENTATION_COMMENTS' => 'NO',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited)'
  }
end
