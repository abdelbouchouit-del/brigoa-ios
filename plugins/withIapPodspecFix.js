// Patches for React Native 0.76.5 bugs on Codemagic (mac_mini_m2, standard CocoaPods).
// Handles: RCTLayout.m -Wreturn-type, GCC_WARN_ABOUT_RETURN_TYPE, ReactAppDependencyProvider.
const { withDangerousMod } = require('@expo/config-plugins');
const path = require('path');
const fs = require('fs');

module.exports = function withIapPodspecFix(config) {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const projectRoot = config.modRequest.projectRoot;

      // --- Patch RCTLayout.m — add explicit return fallbacks (-Werror,-Wreturn-type) ---
      // Bug in React Native 0.76.5: RCTYogaDisplayTypeFromReactDisplayType and
      // RCTReactDisplayTypeFromYogaDisplayType have switch statements with no default case.
      // Clang with -Werror promotes the missing-return warning to a fatal error.
      const rctLayoutPath = path.join(projectRoot, 'node_modules', 'react-native', 'React', 'Views', 'RCTLayout.m');
      const rctLayoutMarker = '__rctlayout_wreturn_fix__';
      if (fs.existsSync(rctLayoutPath)) {
        let rctLayout = fs.readFileSync(rctLayoutPath, 'utf8');
        if (!rctLayout.includes(rctLayoutMarker)) {
          rctLayout = rctLayout
            .replace(
              '      RCTAssert(NO, @"RCTDisplayTypeInline cannot be converted to YGDisplay value.");\n      return YGDisplayNone;\n  }\n}',
              '      RCTAssert(NO, @"RCTDisplayTypeInline cannot be converted to YGDisplay value.");\n      return YGDisplayNone;\n  }\n  return YGDisplayNone; // ' + rctLayoutMarker + '\n}'
            )
            .replace(
              '      RCTAssert(NO, @"YGDisplayContents cannot be converted to RCTDisplayType value.");\n      return RCTDisplayTypeNone;\n  }\n}',
              '      RCTAssert(NO, @"YGDisplayContents cannot be converted to RCTDisplayType value.");\n      return RCTDisplayTypeNone;\n  }\n  return RCTDisplayTypeNone; // ' + rctLayoutMarker + '\n}'
            );
          fs.writeFileSync(rctLayoutPath, rctLayout, 'utf8');
          console.log('[withIapPodspecFix] RCTLayout.m: added explicit return fallbacks for -Wreturn-type');
        } else {
          console.log('[withIapPodspecFix] RCTLayout.m: already patched');
        }
      } else {
        console.log('[withIapPodspecFix] WARNING: RCTLayout.m not found at:', rctLayoutPath);
      }

      // --- Patch Podfile — inject GCC_WARN_ABOUT_RETURN_TYPE fix into post_install ---
      // Safety net for any other -Wreturn-type issues in React-Core on RN 0.76.5.
      const platformProjectRoot = config.modRequest.platformProjectRoot;
      const podfilePath = path.join(platformProjectRoot, 'Podfile');

      if (!fs.existsSync(podfilePath)) {
        console.log('[withIapPodspecFix] Podfile not found — skipping');
        return config;
      }

      let podfile = fs.readFileSync(podfilePath, 'utf8');
      const gccWarnMarker = '# __gcc_warn_react_core__';

      if (!podfile.includes(gccWarnMarker)) {
        const gccWarnCode = `
  ${gccWarnMarker}
  installer.pods_project.targets.each do |_target|
    next unless _target.name == "React-Core"
    _target.build_configurations.each do |_config|
      _config.build_settings['GCC_WARN_ABOUT_RETURN_TYPE'] = 'NO'
    end
  end
  puts "[withIapPodspecFix] GCC_WARN_ABOUT_RETURN_TYPE = NO applied to React-Core"
`;
        const rnPostInstallIdx = podfile.indexOf('react_native_post_install(');
        if (rnPostInstallIdx !== -1) {
          let depth = 0;
          let pos = rnPostInstallIdx;
          while (pos < podfile.length) {
            if (podfile[pos] === '(') depth++;
            else if (podfile[pos] === ')') { depth--; if (depth === 0) break; }
            pos++;
          }
          const lineEnd = podfile.indexOf('\n', pos);
          const insertAt = lineEnd === -1 ? podfile.length : lineEnd + 1;
          podfile = podfile.slice(0, insertAt) + gccWarnCode + podfile.slice(insertAt);
          console.log('[withIapPodspecFix] Injected GCC_WARN_ABOUT_RETURN_TYPE fix into post_install');
        } else {
          console.log('[withIapPodspecFix] WARNING: react_native_post_install not found — skipping GCC_WARN patch');
        }
      } else {
        console.log('[withIapPodspecFix] GCC_WARN patch already in Podfile');
      }

      // --- Generate ReactAppDependencyProvider (RN 0.76 / npm pkg doesn't ship templates) ---
      // The templates/ dir is in the git repo but NOT in the npm package, so the Node.js
      // codegen cannot generate these files. We hardcode them here during expo prebuild so
      // they are present before pod install runs use_react_native! codegen.
      const generatedDir = path.join(platformProjectRoot, 'build', 'generated', 'ios');
      const podspecPath = path.join(generatedDir, 'ReactAppDependencyProvider.podspec');
      if (!fs.existsSync(podspecPath)) {
        fs.mkdirSync(generatedDir, { recursive: true });
        const rnPkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'node_modules', 'react-native', 'package.json'), 'utf8'));
        const ver = rnPkg.version;

        fs.writeFileSync(path.join(generatedDir, 'RCTAppDependencyProvider.h'),
          '/*\n * Copyright (c) Meta Platforms, Inc. and affiliates.\n' +
          ' *\n * This source code is licensed under the MIT license found in the\n' +
          ' * LICENSE file in the root directory of this source tree.\n */\n\n\n' +
          '#import <Foundation/Foundation.h>\n\n' +
          '#if __has_include(<React-RCTAppDelegate/RCTDependencyProvider.h>)\n' +
          '#import <React-RCTAppDelegate/RCTDependencyProvider.h>\n' +
          '#elif __has_include(<React_RCTAppDelegate/RCTDependencyProvider.h>)\n' +
          '#import <React_RCTAppDelegate/RCTDependencyProvider.h>\n' +
          '#else\n' +
          '#import "RCTDependencyProvider.h"\n' +
          '#endif\n\n' +
          'NS_ASSUME_NONNULL_BEGIN\n\n' +
          '@interface RCTAppDependencyProvider : NSObject <RCTDependencyProvider>\n\n' +
          '@end\n\n' +
          'NS_ASSUME_NONNULL_END\n'
        );

        fs.writeFileSync(path.join(generatedDir, 'RCTAppDependencyProvider.mm'),
          '/*\n * Copyright (c) Meta Platforms, Inc. and affiliates.\n' +
          ' *\n * This source code is licensed under the MIT license found in the\n' +
          ' * LICENSE file in the root directory of this source tree.\n */\n\n' +
          '#import "RCTAppDependencyProvider.h"\n' +
          '#import <ReactCodegen/RCTModulesConformingToProtocolsProvider.h>\n' +
          '#import <ReactCodegen/RCTThirdPartyComponentsProvider.h>\n' +
          '#import <ReactCodegen/RCTUnstableModulesRequiringMainQueueSetupProvider.h>\n' +
          '#import <ReactCodegen/RCTModuleProviders.h>\n\n' +
          '@implementation RCTAppDependencyProvider\n\n' +
          '- (nonnull NSArray<NSString *> *)URLRequestHandlerClassNames {\n' +
          '  return RCTModulesConformingToProtocolsProvider.URLRequestHandlerClassNames;\n}\n\n' +
          '- (nonnull NSArray<NSString *> *)imageDataDecoderClassNames {\n' +
          '  return RCTModulesConformingToProtocolsProvider.imageDataDecoderClassNames;\n}\n\n' +
          '- (nonnull NSArray<NSString *> *)imageURLLoaderClassNames {\n' +
          '  return RCTModulesConformingToProtocolsProvider.imageURLLoaderClassNames;\n}\n\n' +
          '- (nonnull NSArray<NSString *> *)unstableModulesRequiringMainQueueSetup {\n' +
          '  return RCTUnstableModulesRequiringMainQueueSetupProvider.modules;\n}\n\n' +
          '- (nonnull NSDictionary<NSString *,Class<RCTComponentViewProtocol>> *)thirdPartyFabricComponents {\n' +
          '  return RCTThirdPartyComponentsProvider.thirdPartyFabricComponents;\n}\n\n' +
          '- (nonnull NSDictionary<NSString *, id<RCTModuleProvider>> *)moduleProviders {\n' +
          '  return RCTModuleProviders.moduleProviders;\n}\n\n' +
          '@end\n'
        );

        fs.writeFileSync(podspecPath,
          '# Copyright (c) Meta Platforms, Inc. and affiliates.\n' +
          '#\n' +
          '# This source code is licensed under the MIT license found in the\n' +
          '# LICENSE file in the root directory of this source tree.\n\n' +
          'version = "' + ver + '"\n' +
          "source = { :git => 'https://github.com/facebook/react-native.git' }\n" +
          "if version == '1000.0.0'\n" +
          "  source[:commit] = `git rev-parse HEAD`.strip if system(\"git rev-parse --git-dir > /dev/null 2>&1\")\n" +
          'else\n' +
          '  source[:tag] = "v#{version}"\n' +
          'end\n\n' +
          'Pod::Spec.new do |s|\n' +
          '  s.name                   = "ReactAppDependencyProvider"\n' +
          '  s.version                = version\n' +
          '  s.summary                = "The third party dependency provider for the app"\n' +
          '  s.homepage               = "https://reactnative.dev/"\n' +
          '  s.documentation_url      = "https://reactnative.dev/"\n' +
          '  s.license                = "MIT"\n' +
          '  s.author                 = "Meta Platforms, Inc. and its affiliates"\n' +
          '  s.platforms              = min_supported_versions\n' +
          '  s.source                 = source\n' +
          '  s.source_files           = "**/RCTAppDependencyProvider.{h,mm}"\n\n' +
          "  # This guard prevent to install the dependencies when we run `pod install` in the old architecture.\n" +
          '  s.pod_target_xcconfig    = {\n' +
          '    "CLANG_CXX_LANGUAGE_STANDARD" => rct_cxx_language_standard(),\n' +
          '    "DEFINES_MODULE" => "YES"\n' +
          '  }\n\n' +
          '  s.dependency "ReactCodegen"\n' +
          'end\n'
        );
        console.log('[withIapPodspecFix] Generated ReactAppDependencyProvider files v' + ver);
      } else {
        console.log('[withIapPodspecFix] ReactAppDependencyProvider.podspec already present');
      }

      // Inject pod reference into Podfile if not already there
      const podRef = "pod 'ReactAppDependencyProvider'";
      if (!podfile.includes(podRef)) {
        const podLine = "pod 'ReactAppDependencyProvider', :path => './build/generated/ios'\n\n";
        podfile = podfile.replace(/^target /m, podLine + 'target ');
        console.log('[withIapPodspecFix] Injected ReactAppDependencyProvider pod into Podfile');
      } else {
        console.log('[withIapPodspecFix] ReactAppDependencyProvider already in Podfile');
      }

      // --- Inject Ruby fix into Podfile — runs AFTER use_react_native! codegen during pod install ---
      // use_react_native! wipes ios/build/generated/ios/ during pod install evaluation.
      // Ruby code injected here runs immediately after use_react_native! returns, before CocoaPods
      // analyzes dependencies — so the podspec exists when CocoaPods needs it.
      const rnadpRubyMarker = '# __rnadp_podfile_fix__';
      if (!podfile.includes(rnadpRubyMarker)) {
        const rnPkgForRuby = JSON.parse(fs.readFileSync(path.join(projectRoot, 'node_modules', 'react-native', 'package.json'), 'utf8'));
        const rnadpVer = rnPkgForRuby.version;

        // Build file contents (use base64 in Ruby to avoid string escaping issues)
        const hContent =
          '/*\n * Copyright (c) Meta Platforms, Inc. and affiliates.\n' +
          ' * This source code is licensed under the MIT license.\n */\n\n\n' +
          '#import <Foundation/Foundation.h>\n\n' +
          '#if __has_include(<React-RCTAppDelegate/RCTDependencyProvider.h>)\n' +
          '#import <React-RCTAppDelegate/RCTDependencyProvider.h>\n' +
          '#elif __has_include(<React_RCTAppDelegate/RCTDependencyProvider.h>)\n' +
          '#import <React_RCTAppDelegate/RCTDependencyProvider.h>\n' +
          '#else\n' +
          '#import "RCTDependencyProvider.h"\n' +
          '#endif\n\n' +
          'NS_ASSUME_NONNULL_BEGIN\n\n' +
          '@interface RCTAppDependencyProvider : NSObject <RCTDependencyProvider>\n\n' +
          '@end\n\n' +
          'NS_ASSUME_NONNULL_END\n';

        const mmContent =
          '/*\n * Copyright (c) Meta Platforms, Inc. and affiliates.\n' +
          ' * This source code is licensed under the MIT license.\n */\n\n' +
          '#import "RCTAppDependencyProvider.h"\n' +
          '#import <ReactCodegen/RCTModulesConformingToProtocolsProvider.h>\n' +
          '#import <ReactCodegen/RCTThirdPartyComponentsProvider.h>\n' +
          '#import <ReactCodegen/RCTUnstableModulesRequiringMainQueueSetupProvider.h>\n' +
          '#import <ReactCodegen/RCTModuleProviders.h>\n\n' +
          '@implementation RCTAppDependencyProvider\n\n' +
          '- (nonnull NSArray<NSString *> *)URLRequestHandlerClassNames {\n' +
          '  return RCTModulesConformingToProtocolsProvider.URLRequestHandlerClassNames;\n}\n\n' +
          '- (nonnull NSArray<NSString *> *)imageDataDecoderClassNames {\n' +
          '  return RCTModulesConformingToProtocolsProvider.imageDataDecoderClassNames;\n}\n\n' +
          '- (nonnull NSArray<NSString *> *)imageURLLoaderClassNames {\n' +
          '  return RCTModulesConformingToProtocolsProvider.imageURLLoaderClassNames;\n}\n\n' +
          '- (nonnull NSArray<NSString *> *)unstableModulesRequiringMainQueueSetup {\n' +
          '  return RCTUnstableModulesRequiringMainQueueSetupProvider.modules;\n}\n\n' +
          '- (nonnull NSDictionary<NSString *,Class<RCTComponentViewProtocol>> *)thirdPartyFabricComponents {\n' +
          '  return RCTThirdPartyComponentsProvider.thirdPartyFabricComponents;\n}\n\n' +
          '- (nonnull NSDictionary<NSString *, id<RCTModuleProvider>> *)moduleProviders {\n' +
          '  return RCTModuleProviders.moduleProviders;\n}\n\n' +
          '@end\n';

        const psContent =
          '# Copyright (c) Meta Platforms, Inc. and affiliates.\n' +
          '# Licensed under the MIT license.\n\n' +
          'version = "' + rnadpVer + '"\n' +
          "source = { :git => 'https://github.com/facebook/react-native.git' }\n" +
          "if version == '1000.0.0'\n" +
          "  source[:commit] = `git rev-parse HEAD`.strip if system(\"git rev-parse --git-dir > /dev/null 2>&1\")\n" +
          'else\n' +
          '  source[:tag] = "v#{version}"\n' +
          'end\n\n' +
          'Pod::Spec.new do |s|\n' +
          '  s.name                   = "ReactAppDependencyProvider"\n' +
          '  s.version                = version\n' +
          '  s.summary                = "The third party dependency provider for the app"\n' +
          '  s.homepage               = "https://reactnative.dev/"\n' +
          '  s.license                = "MIT"\n' +
          '  s.author                 = "Meta Platforms, Inc. and its affiliates"\n' +
          '  s.platforms              = min_supported_versions\n' +
          '  s.source                 = source\n' +
          '  s.source_files           = "**/RCTAppDependencyProvider.{h,mm}"\n\n' +
          '  s.pod_target_xcconfig    = {\n' +
          '    "CLANG_CXX_LANGUAGE_STANDARD" => rct_cxx_language_standard(),\n' +
          '    "DEFINES_MODULE" => "YES"\n' +
          '  }\n\n' +
          '  s.dependency "ReactCodegen"\n' +
          'end\n';

        const hB64 = Buffer.from(hContent).toString('base64');
        const mmB64 = Buffer.from(mmContent).toString('base64');
        const psB64 = Buffer.from(psContent).toString('base64');

        // Ruby code that runs DURING pod install Podfile evaluation, right after use_react_native!
        const rubyFix =
          '\n  ' + rnadpRubyMarker + '\n' +
          '  # Recreates ReactAppDependencyProvider files after use_react_native! codegen wipes them.\n' +
          '  begin\n' +
          "    require 'fileutils'\n" +
          "    require 'base64'\n" +
          '    _d = File.expand_path(\'./build/generated/ios\', __dir__)\n' +
          '    FileUtils.mkdir_p(_d)\n' +
          '    unless File.exist?(File.join(_d, \'ReactAppDependencyProvider.podspec\'))\n' +
          "      File.write(File.join(_d, 'RCTAppDependencyProvider.h'), Base64.decode64('" + hB64 + "'))\n" +
          "      File.write(File.join(_d, 'RCTAppDependencyProvider.mm'), Base64.decode64('" + mmB64 + "'))\n" +
          "      File.write(File.join(_d, 'ReactAppDependencyProvider.podspec'), Base64.decode64('" + psB64 + "'))\n" +
          "      puts '[withIapPodspecFix] ReactAppDependencyProvider v" + rnadpVer + " created'\n" +
          '    else\n' +
          "      puts '[withIapPodspecFix] ReactAppDependencyProvider.podspec already present'\n" +
          '    end\n' +
          '  rescue => _rnadp_e\n' +
          "    puts '[withIapPodspecFix] WARNING: ' + _rnadp_e.message\n" +
          '  end\n';

        // Inject right before post_install block (which is AFTER use_react_native! in the Podfile)
        const postInstallPattern = /^  post_install do \|installer\|/m;
        if (podfile.match(postInstallPattern)) {
          podfile = podfile.replace(postInstallPattern, rubyFix + '\n  post_install do |installer|');
          console.log('[withIapPodspecFix] Injected ReactAppDependencyProvider Ruby fix into Podfile');
        } else {
          console.log('[withIapPodspecFix] WARNING: post_install not found in Podfile — skipping Ruby injection');
        }
      } else {
        console.log('[withIapPodspecFix] ReactAppDependencyProvider Ruby fix already in Podfile');
      }

      fs.writeFileSync(podfilePath, podfile, 'utf8');
      return config;
    },
  ]);
};
