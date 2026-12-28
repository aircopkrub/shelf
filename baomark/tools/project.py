"""Writes Baomark.xcodeproj. Files added to App/ or Web/ are picked up by Xcode without running this again."""
import hashlib, os
os.chdir(os.path.dirname(os.path.abspath(__file__)) + '/..')
i = lambda s: hashlib.md5(s.encode()).hexdigest()[:24].upper()
common = '''ALWAYS_SEARCH_USER_PATHS = NO; CLANG_ENABLE_MODULES = YES; CLANG_ENABLE_OBJC_ARC = YES; ENABLE_USER_SCRIPT_SANDBOXING = YES;
IPHONEOS_DEPLOYMENT_TARGET = 17.0; SDKROOT = iphoneos; SWIFT_VERSION = 5.0;'''
target = '''ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; CODE_SIGN_STYLE = Automatic; GENERATE_INFOPLIST_FILE = YES; INFOPLIST_FILE = Config/Info.plist; CODE_SIGN_ENTITLEMENTS = Config/Baomark.entitlements;
INFOPLIST_KEY_CFBundleDisplayName = Baomark; INFOPLIST_KEY_LSApplicationCategoryType = "public.app-category.books";
INFOPLIST_KEY_UIApplicationSceneManifest_Generation = YES; INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone = "UIInterfaceOrientationPortrait UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad = "UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
LD_RUNPATH_SEARCH_PATHS = "$(inherited) @executable_path/Frameworks"; PRODUCT_BUNDLE_IDENTIFIER = "$(BAO_ID)"; PRODUCT_NAME = "$(TARGET_NAME)"; TARGETED_DEVICE_FAMILY = "1,2";'''
tests = '''CODE_SIGN_STYLE = Automatic; GENERATE_INFOPLIST_FILE = YES; PRODUCT_BUNDLE_IDENTIFIER = "$(BAO_ID).tests"; PRODUCT_NAME = "$(TARGET_NAME)"; TARGETED_DEVICE_FAMILY = "1,2";
BUNDLE_LOADER = "$(TEST_HOST)"; TEST_HOST = "$(BUILT_PRODUCTS_DIR)/Baomark.app/Baomark";'''
dbg = 'DEBUG_INFORMATION_FORMAT = dwarf; ENABLE_TESTABILITY = YES; ONLY_ACTIVE_ARCH = YES; SWIFT_ACTIVE_COMPILATION_CONDITIONS = "DEBUG $(inherited)"; SWIFT_OPTIMIZATION_LEVEL = "-Onone"; GCC_OPTIMIZATION_LEVEL = 0;'
rel = 'DEBUG_INFORMATION_FORMAT = "dwarf-with-dsym"; SWIFT_COMPILATION_MODE = wholemodule; VALIDATE_PRODUCT = YES;'
conf = lambda k, n, body, base='': f'{i(k + n)} /* {n} */ = {{isa = XCBuildConfiguration; {base} buildSettings = {{{body}}}; name = {n}; }};\n'
lst = lambda k: f'{i(k)} = {{isa = XCConfigurationList; buildConfigurations = ({i(k + "Debug")}, {i(k + "Release")}); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; }};\n'
base = f'baseConfigurationReference = {i("base")};'
o = f'''// !$*UTF8*$!
{{ archiveVersion = 1; classes = {{}}; objectVersion = 77; objects = {{
{i("webf")} = {{isa = PBXBuildFile; fileRef = {i("web")}; }};
{i("base")} = {{isa = PBXFileReference; lastKnownFileType = text.xcconfig; path = Base.xcconfig; sourceTree = "<group>"; }};
{i("plist")} = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; }};
{i("web")} = {{isa = PBXFileReference; lastKnownFileType = folder; path = Web; sourceTree = "<group>"; }};
{i("prod")} = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = Baomark.app; sourceTree = BUILT_PRODUCTS_DIR; }};
{i("store")} = {{isa = PBXFileReference; lastKnownFileType = text; path = Baomark.storekit; sourceTree = "<group>"; }};
{i("tprod")} = {{isa = PBXFileReference; explicitFileType = wrapper.cfbundle; includeInIndex = 0; path = BaomarkTests.xctest; sourceTree = BUILT_PRODUCTS_DIR; }};
{i("tests")} = {{isa = PBXFileSystemSynchronizedRootGroup; path = Tests; sourceTree = "<group>"; }};
{i("app")} = {{isa = PBXFileSystemSynchronizedRootGroup; path = App; sourceTree = "<group>"; }};
{i("cfg")} = {{isa = PBXGroup; children = ({i("base")}, {i("plist")}, {i("store")}); path = Config; sourceTree = "<group>"; }};
{i("prods")} = {{isa = PBXGroup; children = ({i("prod")}, {i("tprod")}); name = Products; sourceTree = "<group>"; }};
{i("main")} = {{isa = PBXGroup; children = ({i("app")}, {i("web")}, {i("tests")}, {i("cfg")}, {i("prods")}); sourceTree = "<group>"; }};
{i("src")} = {{isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("fw")} = {{isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("res")} = {{isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = ({i("webf")}); runOnlyForDeploymentPostprocessing = 0; }};
{i("tgt")} = {{isa = PBXNativeTarget; buildConfigurationList = {i("tl")}; buildPhases = ({i("src")}, {i("fw")}, {i("res")}); buildRules = (); dependencies = (); fileSystemSynchronizedGroups = ({i("app")}); name = Baomark; productName = Baomark; productReference = {i("prod")}; productType = "com.apple.product-type.application"; }};
{i("tsrc")} = {{isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("tfw")} = {{isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("tres")} = {{isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("proxy")} = {{isa = PBXContainerItemProxy; containerPortal = {i("proj")}; proxyType = 1; remoteGlobalIDString = {i("tgt")}; remoteInfo = Baomark; }};
{i("dep")} = {{isa = PBXTargetDependency; target = {i("tgt")}; targetProxy = {i("proxy")}; }};
{i("ttgt")} = {{isa = PBXNativeTarget; buildConfigurationList = {i("sl")}; buildPhases = ({i("tsrc")}, {i("tfw")}, {i("tres")}); buildRules = (); dependencies = ({i("dep")}); fileSystemSynchronizedGroups = ({i("tests")}); name = BaomarkTests; productName = BaomarkTests; productReference = {i("tprod")}; productType = "com.apple.product-type.bundle.unit-test"; }};
{i("proj")} = {{isa = PBXProject; attributes = {{BuildIndependentTargetsInParallel = YES; LastUpgradeCheck = 2620; }}; buildConfigurationList = {i("pl")}; developmentRegion = en; hasScannedForEncodings = 0; knownRegions = (en, Base); mainGroup = {i("main")}; preferredProjectObjectVersion = 77; productRefGroup = {i("prods")}; projectDirPath = ""; projectRoot = ""; targets = ({i("tgt")}, {i("ttgt")}); }};
{conf("pl", "Debug", common + dbg, base)}{conf("pl", "Release", common + rel, base)}{conf("tl", "Debug", target)}{conf("tl", "Release", target)}{conf("sl", "Debug", tests)}{conf("sl", "Release", tests)}{lst("pl")}{lst("tl")}{lst("sl")}}}; rootObject = {i("proj")}; }}
'''
os.makedirs('Baomark.xcodeproj/xcshareddata/xcschemes', exist_ok=True)
open('Baomark.xcodeproj/project.pbxproj', 'w').write(o)
r = f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{i("tgt")}" BuildableName="Baomark.app" BlueprintName="Baomark" ReferencedContainer="container:Baomark.xcodeproj"/>'
open('Baomark.xcodeproj/xcshareddata/xcschemes/Baomark.xcscheme', 'w').write(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="2620" version="1.7"><BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries>
<BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{r}</BuildActionEntry></BuildActionEntries></BuildAction>
<TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"><Testables><TestableReference skipped="NO"><BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{i("ttgt")}" BuildableName="BaomarkTests.xctest" BlueprintName="BaomarkTests" ReferencedContainer="container:Baomark.xcodeproj"/></TestableReference></Testables></TestAction>
<LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB"><BuildableProductRunnable runnableDebuggingMode="0">{r}</BuildableProductRunnable><StoreKitConfigurationFileReference identifier="../../Config/Baomark.storekit"></StoreKitConfigurationFileReference></LaunchAction>
<ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/></Scheme>
''')
