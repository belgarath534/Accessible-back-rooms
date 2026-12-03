require 'json'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
Pod::Spec.new do |s|
  s.name = 'LeoKokoro'
  s.version = package['version']
  s.summary = package['description']
  s.license = 'MIT'
  s.homepage = 'https://github.com/belgarath534/Accessible-back-rooms'
  s.author = 'Leo Productions'
  s.source = { :git => 'https://github.com/belgarath534/Accessible-back-rooms.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.swift'
  s.ios.deployment_target = '15.0'
  s.dependency 'Capacitor'
  # sherpa-onnx v1.13.8 and onnxruntime 1.28.2 (static), fetched by ios/fetch-frameworks.sh
  s.vendored_frameworks = 'ios/Frameworks/SherpaOnnxC.xcframework', 'ios/Frameworks/onnxruntime.xcframework'
  s.frameworks = 'Foundation', 'AVFoundation', 'CoreML', 'Accelerate'
  s.libraries = 'c++'
  s.swift_version = '5.9'
end
