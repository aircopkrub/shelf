"""Writes Bookbao.xcodeproj. Files added to App/ or Web/ are picked up by Xcode without running this again."""
import hashlib, os
os.chdir(os.path.dirname(os.path.abspath(__file__)) + '/..')
i = lambda s: hashlib.md5(s.encode()).hexdigest()[:24].upper()
common = '''ALWAYS_SEARCH_USER_PATHS = NO; CLANG_ENABLE_MODULES = YES; CLANG_ENABLE_OBJC_ARC = YES; ENABLE_USER_SCRIPT_SANDBOXING = YES;
IPHONEOS_DEPLOYMENT_TARGET = 17.0; SDKROOT = iphoneos; SWIFT_VERSION = 5.0;'''
target = '''ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; CODE_SIGN_STYLE = Automatic; GENERATE_INFOPLIST_FILE = YES; INFOPLIST_FILE = Config/Info.plist;
INFOPLIST_KEY_CFBundleDisplayName = Bookbao; INFOPLIST_KEY_LSApplicationCategoryType = "public.app-category.books";
INFOPLIST_KEY_UIApplicationSceneManifest_Generation = YES; INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone = "UIInterfaceOrientationPortrait UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad = "UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
LD_RUNPATH_SEARCH_PATHS = "$(inherited) @executable_path/Frameworks"; PRODUCT_BUNDLE_IDENTIFIER = "$(BAO_ID)"; PRODUCT_NAME = "$(TARGET_NAME)"; TARGETED_DEVICE_FAMILY = "1,2";'''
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
{i("prod")} = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = Bookbao.app; sourceTree = BUILT_PRODUCTS_DIR; }};
{i("app")} = {{isa = PBXFileSystemSynchronizedRootGroup; path = App; sourceTree = "<group>"; }};
{i("cfg")} = {{isa = PBXGroup; children = ({i("base")}, {i("plist")}); path = Config; sourceTree = "<group>"; }};
{i("prods")} = {{isa = PBXGroup; children = ({i("prod")}); name = Products; sourceTree = "<group>"; }};
{i("main")} = {{isa = PBXGroup; children = ({i("app")}, {i("web")}, {i("cfg")}, {i("prods")}); sourceTree = "<group>"; }};
{i("src")} = {{isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("fw")} = {{isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
{i("res")} = {{isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = ({i("webf")}); runOnlyForDeploymentPostprocessing = 0; }};
{i("tgt")} = {{isa = PBXNativeTarget; buildConfigurationList = {i("tl")}; buildPhases = ({i("src")}, {i("fw")}, {i("res")}); buildRules = (); dependencies = (); fileSystemSynchronizedGroups = ({i("app")}); name = Bookbao; productName = Bookbao; productReference = {i("prod")}; productType = "com.apple.product-type.application"; }};
{i("proj")} = {{isa = PBXProject; attributes = {{BuildIndependentTargetsInParallel = YES; LastUpgradeCheck = 2620; }}; buildConfigurationList = {i("pl")}; developmentRegion = en; hasScannedForEncodings = 0; knownRegions = (en, Base); mainGroup = {i("main")}; preferredProjectObjectVersion = 77; productRefGroup = {i("prods")}; projectDirPath = ""; projectRoot = ""; targets = ({i("tgt")}); }};
{conf("pl", "Debug", common + dbg, base)}{conf("pl", "Release", common + rel, base)}{conf("tl", "Debug", target)}{conf("tl", "Release", target)}{lst("pl")}{lst("tl")}}}; rootObject = {i("proj")}; }}
'''
os.makedirs('Bookbao.xcodeproj/xcshareddata/xcschemes', exist_ok=True)
open('Bookbao.xcodeproj/project.pbxproj', 'w').write(o)
r = f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{i("tgt")}" BuildableName="Bookbao.app" BlueprintName="Bookbao" ReferencedContainer="container:Bookbao.xcodeproj"/>'
open('Bookbao.xcodeproj/xcshareddata/xcschemes/Bookbao.xcscheme', 'w').write(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="2620" version="1.7"><BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries>
<BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{r}</BuildActionEntry></BuildActionEntries></BuildAction>
<LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB"><BuildableProductRunnable runnableDebuggingMode="0">{r}</BuildableProductRunnable></LaunchAction>
<ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/></Scheme>
''')
