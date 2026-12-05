param(
 [Parameter(Mandatory=$true)][string]$AndroidJar,
 [Parameter(Mandatory=$true)][string]$BuildTools,
 [string]$BuildRoot = '',
 [string]$OutputApk = '',
 [switch]$EnableWebDebugging
)
$ErrorActionPreference='Stop'
if (!$BuildRoot) { $BuildRoot = Join-Path $PSScriptRoot '..\..\work\apk-build' }
if (!$OutputApk) { $OutputApk = Join-Path $PSScriptRoot '..\YouTube-Loop-android.apk' }
$BuildRoot=[System.IO.Path]::GetFullPath($BuildRoot)
$OutputApk=[System.IO.Path]::GetFullPath($OutputApk)
$SigningKeyFile=Join-Path $BuildRoot 'debug.keystore'
New-Item -ItemType Directory -Force -Path $BuildRoot | Out-Null
# Keep the update signing key, but isolate every compilation from stale classes.
$BuildRoot=Join-Path $BuildRoot ('build-'+[guid]::NewGuid().ToString('N'))
$src=Join-Path $PSScriptRoot 'app\src\main'
New-Item -ItemType Directory -Force -Path $BuildRoot,"$BuildRoot\res","$BuildRoot\java","$BuildRoot\classes","$BuildRoot\dex" | Out-Null
function Check-Native { if ($LASTEXITCODE -ne 0) { throw "Build command failed: $LASTEXITCODE" } }
& "$BuildTools\aapt2.exe" compile --dir "$src\res" -o "$BuildRoot\res"; Check-Native
$flats = @(Get-ChildItem "$BuildRoot\res" -Filter '*.flat' | Select-Object -ExpandProperty FullName)
$debugOptions=@(); if ($EnableWebDebugging) { $debugOptions=@('--debug-mode') }
& "$BuildTools\aapt2.exe" link -o "$BuildRoot\base.apk" --manifest "$src\AndroidManifest.xml" -I $AndroidJar -A "$src\assets" --java "$BuildRoot\java" --auto-add-overlay @debugOptions @flats; Check-Native
$sources=@(Get-ChildItem "$src\java","$BuildRoot\java" -Filter '*.java' -Recurse | Select-Object -ExpandProperty FullName)
if ($EnableWebDebugging) {
 $debugJava=Join-Path $BuildRoot 'debug-java'
 New-Item -ItemType Directory -Force -Path $debugJava | Out-Null
 foreach($name in @('MainActivity.java','FloatingPanel.java')) {
  $originalJava=Join-Path $src "java\app\loopnote\mobile\$name"
  $debugCopy=Join-Path $debugJava $name
  $javaText=[System.IO.File]::ReadAllText($originalJava)
  if (!$javaText.Contains('WebView.setWebContentsDebuggingEnabled(false);')) { throw "Expected production debug-disabled setting in $name" }
  $javaText=$javaText.Replace('WebView.setWebContentsDebuggingEnabled(false);','WebView.setWebContentsDebuggingEnabled(true);')
  [System.IO.File]::WriteAllText($debugCopy,$javaText,[System.Text.UTF8Encoding]::new($false))
  $sources=@($sources | Where-Object { $_ -ne $originalJava }) + $debugCopy
 }
}
& javac -encoding UTF-8 -source 8 -target 8 -classpath $AndroidJar -d "$BuildRoot\classes" @sources; Check-Native
& jar "-J-Djava.io.tmpdir=$BuildRoot" cf "$BuildRoot\classes.jar" -C "$BuildRoot\classes" .; Check-Native
& "$BuildTools\d8.bat" --lib $AndroidJar --min-api 26 --output "$BuildRoot\dex" "$BuildRoot\classes.jar"; Check-Native
Copy-Item -LiteralPath "$BuildRoot\base.apk" -Destination "$BuildRoot\unsigned.apk" -Force
& jar "-J-Djava.io.tmpdir=$BuildRoot" uf "$BuildRoot\unsigned.apk" -C "$BuildRoot\dex" classes.dex; Check-Native
& "$BuildTools\zipalign.exe" -f -p 4 "$BuildRoot\unsigned.apk" "$BuildRoot\aligned.apk"; Check-Native
if (!(Test-Path -LiteralPath $SigningKeyFile)) {
 & keytool -genkeypair -keystore $SigningKeyFile -storepass android -keypass android -alias androiddebugkey -dname 'CN=Loopnote Development,O=Local,C=KR' -keyalg RSA -keysize 2048 -validity 10000 -noprompt; Check-Native
}
& "$BuildTools\apksigner.bat" sign --ks $SigningKeyFile --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out $OutputApk "$BuildRoot\aligned.apk"; Check-Native
& "$BuildTools\apksigner.bat" verify --verbose $OutputApk; Check-Native
Write-Output "APK: $OutputApk"
