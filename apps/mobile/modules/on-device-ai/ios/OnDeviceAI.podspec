Pod::Spec.new do |s|
  s.name           = 'OnDeviceAI'
  s.version        = '0.1.0'
  s.summary        = 'Reads document details with Apple Foundation Models, on the device only'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'FamilyVault'
  s.homepage       = 'https://github.com/arunshankar22/family-vault'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.weak_frameworks = 'FoundationModels'
  s.source_files = '**/*.{h,m,mm,swift}'
end
