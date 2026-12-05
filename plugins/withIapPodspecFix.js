// Simplified for Codemagic — only keeps patches needed for React Native 0.76.5 bugs.
// EAS-specific patches (Yoga 2.x headers, ReactAppDependencyProvider, RCT-Folly stub,
// Yoga.modulemap, xcconfig patching) have been removed: Codemagic uses standard CocoaPods
// which installs the correct Yoga 3.x with YGDisplayContents/ForceFlattenView already present.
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

      fs.writeFileSync(podfilePath, podfile, 'utf8');
      return config;
    },
  ]);
};
