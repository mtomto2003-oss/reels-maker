param([string]$Sdk=$env:ANDROID_HOME)
$ErrorActionPreference='Stop'
if(!$Sdk){$Sdk='D:\Android\Sdk'}
$root=$PSScriptRoot
$bt=Join-Path $Sdk 'build-tools\36.0.0'
$jar=Join-Path $Sdk 'platforms\android-35\android.jar'
$build=Join-Path $root 'build'
$classes=Join-Path $build 'classes'
$dex=Join-Path $build 'dex'
New-Item -ItemType Directory -Path $build,$classes,$dex -Force | Out-Null
function Require-Success { if($LASTEXITCODE -ne 0){throw "Build step failed ($LASTEXITCODE)"} }
& "$bt\aapt2.exe" compile --dir "$root\res" -o "$build\res.zip"; Require-Success
& "$bt\aapt2.exe" link -o "$build\resources.apk" -I $jar --manifest "$root\AndroidManifest.xml" "$build\res.zip"; Require-Success
& javac -encoding UTF-8 -source 8 -target 8 -classpath $jar -d $classes "$root\src\com\reelsmaker\share\MainActivity.java" "$root\src\com\reelsmaker\share\PosterVideo.java"; Require-Success
& jar.exe cf "$build\classes.jar" -C $classes .; Require-Success
& "$bt\d8.bat" --lib $jar --min-api 26 --output $dex "$build\classes.jar"; Require-Success
Copy-Item "$build\resources.apk" "$build\unaligned.apk" -Force
& python -c "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],'a',zipfile.ZIP_DEFLATED); z.write(sys.argv[2],'classes.dex'); z.close()" "$build\unaligned.apk" "$dex\classes.dex"; Require-Success
& "$bt\zipalign.exe" -f 4 "$build\unaligned.apk" "$build\aligned.apk"; Require-Success
# Dedicated signing key, local to the operator. Never check it into source.
$sign=Join-Path $env:LOCALAPPDATA 'ReelsMakerSigning'
New-Item -ItemType Directory -Path $sign -Force | Out-Null
$store=Join-Path $sign 'reels-maker.p12';$pass=Join-Path $sign 'password.txt'
if(!(Test-Path $store)){
 if(Test-Path $pass){throw 'Existing password without keystore; inspect signing directory.'}
 $pw=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
 [IO.File]::WriteAllText($pass,$pw,[Text.UTF8Encoding]::new($false))
 & keytool -genkeypair -keystore $store -storetype PKCS12 '-storepass:file' $pass '-keypass:file' $pass -alias reels-maker -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Reels Maker,O=Reels Maker'; Require-Success
}
if(!(Test-Path $pass)){throw 'Signing password is missing.'}
$out=Join-Path $build 'Reels-Maker-1.0.apk'
& "$bt\apksigner.bat" sign --ks $store --ks-key-alias reels-maker --ks-pass "file:$pass" --out $out "$build\aligned.apk"; Require-Success
& "$bt\apksigner.bat" verify --verbose $out; Require-Success
Get-Item $out | Select-Object FullName,Length
